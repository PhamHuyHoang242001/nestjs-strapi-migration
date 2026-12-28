import { Config } from '@modules/databases/config.entity';
import { User } from '@modules/databases/user.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigLookupController } from './config-lookup.controller';
import { ConfigsController } from './configs.controller';
import { ConfigsService } from './configs.service';

@Module({
  imports: [TypeOrmModule.forFeature([Config, User])],
  controllers: [ConfigsController, ConfigLookupController],
  providers: [ConfigsService],
  exports: [ConfigsService],
})
export class ConfigsModule {}
