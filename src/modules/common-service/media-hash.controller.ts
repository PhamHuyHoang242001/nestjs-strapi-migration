import { BearerGuard, IsMaintenanceGuard } from '@common/guards';
import { RedisAdapter } from '@common/infrastructure/redis.adapter';
import { REDIS_REPORT_EXPIRE_TIME } from '@configuration/env.config';
import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import * as crypto from 'crypto';
import { GenerateMediaHashDto } from './dto/generate-media-hash.dto';

// The variable has no default in env.config; without one the key would never expire
const EXPIRE_SECONDS = REDIS_REPORT_EXPIRE_TIME > 0 ? REDIS_REPORT_EXPIRE_TIME : 300;

// Stores which record a file link is about and gives back a short code for it. Nothing opens a file
// with the code alone, so it grants no access by itself.
@Controller()
@ApiTags('Common Service')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard)
export class MediaHashController {
  @Post('common-service/generate-media-hash')
  @HttpCode(200)
  generateForUser(@Body() body: GenerateMediaHashDto) {
    return this.generate(body, 'user');
  }

  @Post('admin/common-service/generate-media-hash')
  @HttpCode(200)
  generateForAdmin(@Body() body: GenerateMediaHashDto) {
    return this.generate(body, 'admin');
  }

  // Same key and value as the old backend
  private async generate({ data_id, data_type, key }: GenerateMediaHashDto, client_type: 'user' | 'admin') {
    const hash = crypto.randomBytes(8).toString('base64url').slice(0, 10);
    await RedisAdapter.set(hash, JSON.stringify({ data_id, data_type, key, client_type }), EXPIRE_SECONDS);
    return { data: { hash } };
  }
}
