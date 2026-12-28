import { PermissionGuard, RequirePermission } from '@common/authorization';
import { BearerGuard, IsMaintenanceGuard } from '@common/guards';
import { IsSuperAdminGuard } from '@common/guards/is-super-admin.guard';
import { RedisAdapter } from '@common/infrastructure/redis.adapter';
import { Controller, Delete, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ConfigsService } from './configs.service';
import { ConfigKeyDto, ConfigKeysDto, UnlinkRedisKeyDto } from './dto/config.dto';

/** Config reads by key on the paths the portal and the admin site already call. */
@ApiTags('Configs')
@ApiBearerAuth()
@Controller()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
export class ConfigLookupController {
  constructor(private readonly configsService: ConfigsService) {}

  @Get('config')
  @ApiOperation({ summary: 'One config by key (any signed-in user)' })
  findByKey(@Query() query: ConfigKeyDto) {
    return this.configsService.findByKey(query.key);
  }

  @Get('config/many')
  @ApiOperation({ summary: 'Several configs by key (any signed-in user)' })
  findByKeys(@Query() query: ConfigKeysDto) {
    return this.configsService.findByKeys(query.keys);
  }

  @Get('admin/config/many')
  @RequirePermission('config_common_config_view')
  findByKeysForAdmin(@Query() query: ConfigKeysDto) {
    return this.configsService.findByKeys(query.keys);
  }

  @Get('admin/config/all')
  @RequirePermission('config_common_config_view')
  findAll() {
    return this.configsService.findAll();
  }

  // A pattern can match sessions and permission caches of every user, so no role permission is enough.
  @Delete('config/redis-key')
  @UseGuards(IsSuperAdminGuard)
  async unlinkRedisKey(@Query() query: UnlinkRedisKeyDto) {
    return { data: await RedisAdapter.unlinkKeyByPattern(query.pattern) };
  }
}
