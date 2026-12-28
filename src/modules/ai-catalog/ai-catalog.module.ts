import { AdminRepository } from '@modules/admins/repository/admin.repository';
import { UserRepository } from '@modules/users/repository/users.repository';
import { Module } from '@nestjs/common';
import { AiCatalogController } from './ai-catalog.controller';
import { AiCatalogService } from './ai-catalog.service';

@Module({
  controllers: [AiCatalogController],
  providers: [AiCatalogService, AdminRepository, UserRepository],
})
export class AiCatalogModule {}
