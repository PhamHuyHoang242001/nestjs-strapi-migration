import { AdminRepository } from '@modules/admins/repository/admin.repository';
import { UploadsModule } from '@modules/upload/uploads.module';
import { UserRepository } from '@modules/users/repository/users.repository';
import { Module } from '@nestjs/common';
import { NewsController } from './news.controller';
import { NewsService } from './news.service';

@Module({
  imports: [UploadsModule],
  controllers: [NewsController],
  providers: [NewsService, AdminRepository, UserRepository],
})
export class NewsModule {}
