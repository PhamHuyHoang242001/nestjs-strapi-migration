import { AdminRepository } from '@modules/admins/repository/admin.repository';
import { ServiceTokenModule } from '@modules/service-token/service-token.module';
import { UserRepository } from '@modules/users/repository/users.repository';
import { Module } from '@nestjs/common';
import { AiAppExtractService } from './ai-app-extract.service';
import { AiAppInteractionService } from './ai-app-interaction.service';
import { AiAppController } from './ai-app.controller';
import { AiAppService } from './ai-app.service';
import { AiServiceClient } from './ai-service.client';
import { AiServiceConfig } from './ai-service.config';
import { VocHistoryService } from './voc-history.service';
import { VocController } from './voc.controller';

@Module({
  imports: [ServiceTokenModule],
  controllers: [VocController, AiAppController],
  providers: [
    AiAppService,
    AiAppInteractionService,
    AiAppExtractService,
    AiServiceClient,
    AiServiceConfig,
    VocHistoryService,
    AdminRepository,
    UserRepository,
  ],
})
export class AiAppModule {}
