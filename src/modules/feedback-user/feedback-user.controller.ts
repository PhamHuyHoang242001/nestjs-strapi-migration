import { BearerGuard, IsMaintenanceGuard } from '@common/guards';
import { RequestWithInfo } from '@common/types/request-with-info';
import { userIdOf } from '@modules/common-service/helpers/portal-list.helper';
import { FeedbackUser } from '@modules/databases/feedback-user.entity';
import { Body, Controller, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { CreateFeedbackDto } from './dto/create-feedback.dto';

@Controller('feedback')
@ApiTags('feedback')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard)
export class FeedbackUserController {
  constructor(private readonly dataSource: DataSource) {}

  @Post()
  @HttpCode(200)
  async create(@Body() { description, rating }: CreateFeedbackDto, @Req() req: RequestWithInfo) {
    const { id } = await this.dataSource.manager.save(FeedbackUser, { description, rating, user_id: userIdOf(req) });
    return { data: { id } };
  }
}
