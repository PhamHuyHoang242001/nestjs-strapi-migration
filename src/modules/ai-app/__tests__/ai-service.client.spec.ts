import { BadGatewayException, GatewayTimeoutException, Logger, ServiceUnavailableException } from '@nestjs/common';
import axios from 'axios';
import { AiServiceClient } from '../ai-service.client';

describe('AiServiceClient', () => {
  const api = { id: 9, endpoint: 'https://ai.test/run', method: 'POST', token_key: ' x-key ', token_value: ' old ' };
  const update = jest.fn();
  let row: any;
  let settings: any;
  let request: jest.SpyInstance;
  let error: jest.SpyInstance;
  let client: AiServiceClient;

  beforeEach(() => {
    row = { ...api };
    settings = {
      tokenEndpoint: 'https://token.test',
      grantType: 'g',
      scope: 's',
      clientId: 'id',
      clientSecret: 'secret',
    };
    const builder: any = { getOne: () => Promise.resolve(row) };
    for (const method of ['innerJoin', 'select', 'where', 'orderBy']) builder[method] = () => builder;
    const dataSource = { createQueryBuilder: () => builder, manager: { update } };
    client = new AiServiceClient(dataSource as any, { read: () => settings } as any);
    request = jest.spyOn(axios, 'request').mockResolvedValue({ data: { ok: 1 } });
    error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    update.mockReset();
  });
  afterEach(() => jest.restoreAllMocks());

  it('sends the stored key to the stored address, with a timeout and no redirects', async () => {
    expect(await client.extract(1, { url: 'u' })).toEqual({ data: { ok: 1 }, endpoint: api.endpoint });
    const sent = request.mock.calls[0][0];
    expect(sent).toMatchObject({ method: 'POST', url: api.endpoint, data: { url: 'u' }, maxRedirects: 0 });
    expect(sent.headers).toEqual({ 'x-key': 'old' });
    expect(sent.timeout).toBeGreaterThan(0);
  });

  it('renews an expired key first and stores it', async () => {
    row.token_expired_at = new Date(Date.now() - 1000);
    request.mockResolvedValueOnce({ data: { token_type: 'Bearer', access_token: 'new', expires_in: 3600 } });
    await client.invokeProfile(1, {});
    expect(request.mock.calls.map(([config]) => config.url)).toEqual(['https://token.test', api.endpoint]);
    expect(request.mock.calls[1][0].headers).toEqual({ 'x-key': 'Bearer new' });
    expect(request.mock.calls[1][0].httpsAgent.options.rejectUnauthorized).toBe(true);
    const [, id, saved] = update.mock.calls[0];
    expect(id).toBe(9);
    expect(saved.token_value).toBe('Bearer new');
    expect(saved.token_expired_at.getTime()).toBeLessThanOrEqual(Date.now() + 3540 * 1000);
  });

  it('keeps a key that is still valid', async () => {
    row.token_expired_at = new Date(Date.now() + 60_000);
    await client.invokeProfile(1, {});
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('answers 503 when the token settings are missing', async () => {
    settings.clientSecret = '';
    await expect(client.invokeProfile(1, {})).rejects.toThrow(ServiceUnavailableException);
    expect(request).not.toHaveBeenCalled();
  });

  it('hides the error of the AI service and never logs the body or the key', async () => {
    request.mockRejectedValueOnce({
      response: { status: 500, data: 'trace' },
      config: { data: 'body', headers: 'old' },
    });
    await expect(client.extract(1, { secret: 'body' })).rejects.toThrow(new BadGatewayException('AI service error'));
    request.mockRejectedValueOnce({ code: 'ECONNABORTED' });
    await expect(client.extract(1, {})).rejects.toThrow(GatewayTimeoutException);
    expect(error.mock.calls).toEqual([['AI app 1: request failed (500)'], ['AI app 1: request failed (ECONNABORTED)']]);
  });
});
