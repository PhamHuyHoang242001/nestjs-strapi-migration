import { AdminRepository } from '@modules/admins/repository/admin.repository';
import { UserRepository } from '@modules/users/repository/users.repository';
import { Module } from '@nestjs/common';
import { FeedbackUserController } from './feedback-user.controller';

@Module({
  controllers: [FeedbackUserController],
  providers: [AdminRepository, UserRepository],
})
export class FeedbackUserModule {}
