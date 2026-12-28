import { BearerGuard, IsMaintenanceGuard } from '@common/guards';
import { IsSuperAdminGuard } from '@common/guards/is-super-admin.guard';
import { RequestWithInfo } from '@common/types/request-with-info';
import { userIdOf } from '@modules/common-service/helpers/portal-list.helper';
import { tempStorage } from '@modules/upload/custom-upload.controller';
import { UploadedDiskFile } from '@modules/upload/custom-upload.service';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { CreateNewsDto, SearchNewsDto } from './dto/news.dto';
import { NEWS_MAX_FILE_SIZE } from './news-content.helper';
import { NewsService } from './news.service';

const UPLOAD_OPTIONS = {
  storage: tempStorage,
  limits: { fileSize: NEWS_MAX_FILE_SIZE },
  // Without it a Vietnamese file name is stored as broken characters
  defParamCharset: 'utf8',
};

@Controller('news')
@ApiTags('news')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard)
export class NewsController {
  constructor(private readonly service: NewsService) {}

  @Get()
  findAll(@Query() query: SearchNewsDto) {
    return this.service.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return this.service.findOne(id, userIdOf(req));
  }

  @Post()
  @HttpCode(200)
  @UseGuards(IsSuperAdminGuard)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FilesInterceptor('files', undefined, UPLOAD_OPTIONS))
  create(@Body() body: CreateNewsDto, @UploadedFiles() files: UploadedDiskFile[], @Req() req: RequestWithInfo) {
    return this.service.create(body, files ?? [], req.info);
  }

  @Delete(':id')
  @UseGuards(IsSuperAdminGuard)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }
}
