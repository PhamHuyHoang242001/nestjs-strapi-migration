import { BACKEND_URL } from '@configuration/env.config';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const MINUTE = 60 * 1000;
export const TOKEN_TIMEOUT_MS = MINUTE;
export const PROFILE_TIMEOUT_MS = 15 * MINUTE;
export const EXTRACT_TIMEOUT_MS = 20 * MINUTE;

// Read on every call, so a missing variable only affects the route that needs it
@Injectable()
export class AiServiceConfig {
  constructor(private readonly config: ConfigService) {}

  read() {
    return {
      backendUrl: BACKEND_URL,
      tokenEndpoint: this.config.get<string>('DATABRICK_TOKEN_ENDPOINT', ''),
      grantType: this.config.get<string>('DATABRICK_GRANT_TYPE', 'client_credentials'),
      scope: this.config.get<string>('DATABRICK_SCOPE', ''),
      clientId: this.config.get<string>('DATABRICK_CLIENT_ID', ''),
      clientSecret: this.config.get<string>('DATABRICK_SECRET_KEY', ''),
      // Only for an internal host with a self-signed certificate
      tlsInsecure: this.config.get<string>('DATABRICK_TLS_INSECURE', '').toLowerCase() === 'true',
    };
  }
}
