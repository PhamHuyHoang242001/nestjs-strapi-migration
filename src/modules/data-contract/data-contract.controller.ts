import { BearerGuard, IsMaintenanceGuard } from '@common/guards';
import { RequestWithInfo } from '@common/types/request-with-info';
import { userIdOf } from '@modules/common-service/helpers/portal-list.helper';
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Readable } from 'stream';
import { DataContractService } from './data-contract.service';
import { SearchDataContractDto, SubscribeDataContractDto } from './dto/data-contract.dto';

const toDownload = ({ fileName, body }: { fileName: string; body: Readable }) =>
  new StreamableFile(body, {
    type: 'application/vnd.ms-excel',
    // The name comes from an S3 key; quotes or line breaks would break the header
    disposition: `attachment; filename="${fileName.replace(/[^\w.\- ]/g, '_')}"`,
  });

@Controller('data-contracts')
@ApiTags('data-contracts')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard)
export class DataContractController {
  constructor(private readonly service: DataContractService) {}

  @Get('list')
  findAll(@Query() query: SearchDataContractDto, @Req() req: RequestWithInfo) {
    return this.service.findAll(query, userIdOf(req));
  }

  @Get('contract/:id')
  findOne(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return this.service.findOne(id, userIdOf(req));
  }

  @Post('subscriptions')
  @HttpCode(200)
  subscribe(@Body() body: SubscribeDataContractDto, @Req() req: RequestWithInfo) {
    return this.service.subscribe(body.dataContractDocumentId, userIdOf(req));
  }

  @Get('sample/:id')
  @Header('Access-Control-Expose-Headers', 'Content-Disposition')
  async downloadSample(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return toDownload(await this.service.openSample(id, userIdOf(req)));
  }

  @Get('result/:id')
  @Header('Access-Control-Expose-Headers', 'Content-Disposition')
  async downloadResult(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return toDownload(await this.service.openResult(id, userIdOf(req)));
  }
}
