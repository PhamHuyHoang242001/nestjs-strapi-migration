import { BearerGuard, IsMaintenanceGuard } from '@common/guards';
import { PortalListQueryDto } from '@modules/common-service/dto/portal-list-query.dto';
import { Controller, Get, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AiCatalogService } from './ai-catalog.service';
import { SearchAiModelDto } from './dto/search-ai-model.dto';

// The `/all` routes stay above `/:id`, or Nest would read "all" as an id
@Controller()
@ApiTags('ai-catalog')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard)
export class AiCatalogController {
  constructor(private readonly service: AiCatalogService) {}

  @Get('ai-generative/all')
  findGeneratives(@Query() query: PortalListQueryDto) {
    return this.service.findGeneratives(query);
  }

  @Get('ai-generative/:id')
  findGenerative(@Param('id', ParseIntPipe) id: number) {
    return this.service.findGenerative(id);
  }

  @Get('ai-model/all')
  findModels(@Query() query: SearchAiModelDto) {
    return this.service.findModels(query);
  }

  @Get('ai-model/:id')
  findModel(@Param('id', ParseIntPipe) id: number) {
    return this.service.findModel(id);
  }

  @Get('ai-usecase/:ai_model_id/all')
  findUsecases(@Param('ai_model_id', ParseIntPipe) aiModelId: number, @Query() query: PortalListQueryDto) {
    return this.service.findUsecases(aiModelId, query);
  }

  @Get('ai-usecase/:id')
  findUsecase(@Param('id', ParseIntPipe) id: number) {
    return this.service.findUsecase(id);
  }
}
