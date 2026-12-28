import { BearerGuard, IsMaintenanceGuard } from '@common/guards';
import { ServiceTokenGuard } from '@common/guards/service-token.guard';
import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { FindVocHistoryDto, VocWebhookDto } from './dto/voc.dto';
import { VocHistoryService } from './voc-history.service';

@Controller()
@ApiTags('ai-app-voc')
@ApiBearerAuth()
export class VocController {
  constructor(private readonly service: VocHistoryService) {}

  // Called by another system: needs an active service token, a user's login token is refused
  @Post('ai-app/voc/webhook')
  @HttpCode(200)
  @UseGuards(ServiceTokenGuard)
  webhook(@Body() body: VocWebhookDto) {
    return this.service.save(body);
  }

  @Get('voc-history/detail')
  @UseGuards(BearerGuard, IsMaintenanceGuard)
  findOne(@Query() query: FindVocHistoryDto) {
    return this.service.findOne(query);
  }
}
