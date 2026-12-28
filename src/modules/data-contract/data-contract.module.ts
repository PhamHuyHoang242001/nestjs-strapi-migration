import { AdminRepository } from '@modules/admins/repository/admin.repository';
import { UserRepository } from '@modules/users/repository/users.repository';
import { Module } from '@nestjs/common';
import { DataContractS3Service } from './data-contract-s3.service';
import { DataContractController } from './data-contract.controller';
import { DataContractService } from './data-contract.service';

@Module({
  controllers: [DataContractController],
  providers: [DataContractService, DataContractS3Service, AdminRepository, UserRepository],
})
export class DataContractModule {}
