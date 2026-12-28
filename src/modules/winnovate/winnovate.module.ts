import { AdminRepository } from '@modules/admins/repository/admin.repository';
import { UserRepository } from '@modules/users/repository/users.repository';
import { Module } from '@nestjs/common';
import { WinnovateCatalogController } from './winnovate-catalog.controller';
import { WinnovateCatalogService } from './winnovate-catalog.service';
import { WinnovateIdeaController } from './winnovate-idea.controller';
import { WinnovateIdeaService } from './winnovate-idea.service';

@Module({
  controllers: [WinnovateCatalogController, WinnovateIdeaController],
  providers: [WinnovateCatalogService, WinnovateIdeaService, AdminRepository, UserRepository],
})
export class WinnovateModule {}
