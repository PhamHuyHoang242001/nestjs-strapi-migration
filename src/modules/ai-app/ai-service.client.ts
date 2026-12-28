import { AiAppApi } from '@modules/databases/ai-app-api.entity';
import {
  BadGatewayException,
  GatewayTimeoutException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import axios, { AxiosRequestConfig } from 'axios';
import * as dayjs from 'dayjs';
import * as https from 'https';
import { DataSource } from 'typeorm';
import { AiServiceConfig, EXTRACT_TIMEOUT_MS, PROFILE_TIMEOUT_MS, TOKEN_TIMEOUT_MS } from './ai-service.config';

export interface AiServiceResult {
  data: any;
  endpoint: string;
}

// Calls the AI service of an app. The address and key always come from `ai_app_apis`, never from the request.
@Injectable()
export class AiServiceClient {
  private readonly logger = new Logger(AiServiceClient.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: AiServiceConfig,
  ) {}

  async extract(aiAppId: number, body: object): Promise<AiServiceResult> {
    const api = await this.findApi(aiAppId);
    return this.call(aiAppId, api, body, { timeout: EXTRACT_TIMEOUT_MS });
  }

  /** Same call for the Databricks model, whose key expires and is renewed here. */
  async invokeProfile(aiAppId: number, body: object): Promise<AiServiceResult> {
    const api = await this.findApi(aiAppId);
    if (!api.token_expired_at || dayjs(api.token_expired_at).isBefore(dayjs())) {
      api.token_value = await this.renewToken(aiAppId, api.id);
    }
    return this.call(aiAppId, api, body, { timeout: PROFILE_TIMEOUT_MS, httpsAgent: this.databricksAgent() });
  }

  private async findApi(aiAppId: number): Promise<AiAppApi> {
    const api = await this.dataSource
      .createQueryBuilder(AiAppApi, 'api')
      .innerJoin('api.ai_app', 'app', 'app.is_deleted IS NOT TRUE')
      .select(['api.id', 'api.endpoint', 'api.method', 'api.token_key', 'api.token_value', 'api.token_expired_at'])
      .where('api.ai_app_id = :aiAppId AND api.is_deleted IS NOT TRUE', { aiAppId })
      .orderBy('api.id', 'DESC')
      .getOne();
    if (!api) throw new NotFoundException('AI app not found');
    return api;
  }

  private async call(aiAppId: number, api: AiAppApi, body: object, options: AxiosRequestConfig) {
    const tokenKey = api.token_key?.trim();
    const { data } = await this.send(`AI app ${aiAppId}`, {
      method: api.method || 'POST',
      url: api.endpoint,
      data: body,
      headers: tokenKey ? { [tokenKey]: (api.token_value ?? '').trim() } : {},
      ...options,
    });
    return { data, endpoint: api.endpoint };
  }

  private async renewToken(aiAppId: number, apiId: number): Promise<string> {
    const config = this.config.read();
    if (!config.tokenEndpoint || !config.clientId || !config.clientSecret) {
      this.logger.error('DATABRICK_* variables are missing');
      throw new ServiceUnavailableException('AI service is not configured');
    }
    const { data } = await this.send(`token of AI app ${aiAppId}`, {
      method: 'POST',
      url: config.tokenEndpoint,
      timeout: TOKEN_TIMEOUT_MS,
      httpsAgent: this.databricksAgent(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      data: new URLSearchParams({
        grant_type: config.grantType,
        scope: config.scope,
        client_id: config.clientId,
        client_secret: config.clientSecret,
      }).toString(),
    });
    if (!data?.access_token) throw new BadGatewayException('AI service error');

    const tokenValue = `${data.token_type} ${data.access_token}`;
    // Renewed one minute early, so a key never expires during a call
    const expiredAt = dayjs().add(Number(data.expires_in || 0) - 60, 'second');
    await this.dataSource.manager.update(AiAppApi, apiId, {
      token_value: tokenValue,
      token_expired_at: expiredAt.toDate(),
    });
    return tokenValue;
  }

  // Redirects are refused: axios would send the custom key header to the new address too
  private async send(label: string, request: AxiosRequestConfig) {
    try {
      return await axios.request({ ...request, maxRedirects: 0 });
    } catch (err) {
      // Status and error code only: the axios error also holds the body and the key
      const reason = err?.response?.status ?? err?.code ?? 'unknown';
      this.logger.error(`${label}: request failed (${reason})`);
      if (err?.code === 'ECONNABORTED' || err?.code === 'ETIMEDOUT') {
        throw new GatewayTimeoutException('AI service timed out');
      }
      throw new BadGatewayException('AI service error');
    }
  }

  private databricksAgent(): https.Agent {
    return new https.Agent({ rejectUnauthorized: !this.config.read().tlsInsecure });
  }
}
