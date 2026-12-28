import { configProvider } from '@configuration/config.provider';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { LoggerMiddleware } from './common/middlewares/logger.middleware';
import ormConfig from './configuration/orm.config';
import { PermissionModule } from '@modules/permission/permission.module';
import { MulterModule } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { addTransactionalDataSource, getDataSourceByName } from 'typeorm-transactional';
import { MAX_SIZE_EXCEL, THROTTLE_MESSAGE } from './constant';
import { RoleModule } from './modules/role/role.module';
import { TokenModule } from './modules/token/token.module';
import { UsersModule } from './modules/users/users.module';
import { SettingsModule } from './modules/settings/settings.module';
import { UploadsModule } from '@modules/upload/uploads.module';
import { CommonServiceModule } from '@modules/common-service/common-service.module';
import { AuthModule } from '@modules/auth/auth.module';
import * as session from 'express-session';
import * as passport from 'passport';
import * as cookieParser from 'cookie-parser';
import { randomBytes } from 'crypto';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { AdminsModule } from '@modules/admins/admins.module';
import { ModuleManagementModule } from '@modules/module/module-management.module';
import { PermissionMatrixModule } from '@modules/permission-matrix/permission-matrix.module';
import { ChangeHistoryModule } from '@modules/change-history/change-history.module';
import { DataAccessModule } from '@modules/data-access/data-access.module';
import { BiccDepartmentModule } from '@modules/bicc-department/bicc-department.module';
import { BiPaymentModule } from '@modules/bi-payment/bi-payment.module';
import { BiHubDiagnosticReportModule } from '@modules/bi-hub-diagnostic-report/bi-hub-diagnostic-report.module';
import { BiHubDescriptiveReportModule } from '@modules/bi-hub-descriptive-report/bi-hub-descriptive-report.module';
import { DescriptiveTransformFileResolver } from '@modules/bi-hub-descriptive-report/descriptive-transform-file.resolver';
import { MaToolReportModule } from '@modules/ma-tool-report/ma-tool-report.module';
import { TransformFileModule } from '@common/transform-file';
import { DiagnosticTransformFileResolver } from '@modules/bi-hub-diagnostic-report/diagnostic-transform-file.resolver';
import { BIHubDiagnosticReport } from '@modules/databases/bi-diagnostic-report.entity';
import { BIHubDiagnosticHistoryReport } from '@modules/databases/bi-diagnostic-history-report.entity';
import { BiDiagnosticLog } from '@modules/databases/bi-diagnostic-log.entity';
import { AuthorizationModule } from '@common/authorization';
import { MicroCacheModule } from '@common/micro-cache';
import { ServiceTokenModule } from '@modules/service-token/service-token.module';
import { DataSelfServeModule } from '@modules/data-self-serve/data-self-serve.module';
import { SbvRptCvtOutputModule } from '@modules/sbv-rpt-cvt-output/sbv-rpt-cvt-output.module';
import { SkillPackageModule } from '@modules/skill-package/skill-package.module';
import { PromptLibraryModule } from '@modules/prompt-library/prompt-library.module';
import { ApiCatalogModule } from '@modules/api-catalog/api-catalog.module';
import { CoworkerModule } from '@modules/coworker/coworker.module';
import { DataHubModule } from '@modules/data-hub/data-hub.module';
import { LatestArtifactsModule } from '@modules/latest-artifacts/latest-artifacts.module';
import { AssetHubCatalogModule } from '@modules/asset-hub-catalog/asset-hub-catalog.module';
import { CategoryModule } from '@modules/category/category.module';
import { DomainModule } from '@modules/domain/domain.module';
import { ConfigsModule } from '@modules/configs/configs.module';
import { MaToolConfigModule } from '@modules/ma-tool-config/ma-tool-config.module';
import { MaToolDataServiceCenterModule } from '@modules/ma-tool-data-service-center/ma-tool-data-service-center.module';
import { MaToolWorkspaceModule } from '@modules/ma-tool-workspace/ma-tool-workspace.module';
import { MaToolTemplateModule } from '@modules/ma-tool-template/ma-tool-template.module';
import { MaToolDocumentModule } from '@modules/ma-tool-document/ma-tool-document.module';
import { AiAppModule } from '@modules/ai-app/ai-app.module';
import { AiCatalogModule } from '@modules/ai-catalog/ai-catalog.module';
import { WinnovateModule } from '@modules/winnovate/winnovate.module';
import { NewsModule } from '@modules/news/news.module';
import { DataContractModule } from '@modules/data-contract/data-contract.module';
import { FeedbackUserModule } from '@modules/feedback-user/feedback-user.module';
import { PortalContentTransformFileResolver } from '@modules/upload/portal-content-transform-file.resolver';
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    TypeOrmModule.forRootAsync({
      useFactory() {
        return ormConfig;
      },
      dataSourceFactory(options) {
        if (!options) {
          throw new Error('Invalid options passed');
        }

        // TypeOrm retries the factory on connection failure; addTransactionalDataSource is not
        // idempotent and throws "already added" on the second call, masking the real error.
        // Reuse the already-registered default DataSource when present.
        const existing = getDataSourceByName('default');
        if (existing) {
          return Promise.resolve(existing);
        }

        return Promise.resolve(addTransactionalDataSource(new DataSource(options)));
      },
    }),
    MulterModule.register({
      limits: {
        fileSize: MAX_SIZE_EXCEL,
      },
    }),
    ThrottlerModule.forRoot({
      throttlers: [
        {
          ttl: 60000,
          limit: 10000,
        },
      ],
      errorMessage: THROTTLE_MESSAGE,
    }),
    ScheduleModule.forRoot(),
    UsersModule,
    AuthModule,
    TokenModule,
    RoleModule,
    PermissionModule,
    SettingsModule,
    UploadsModule,
    CommonServiceModule,
    AdminsModule,
    ModuleManagementModule,
    PermissionMatrixModule,
    ChangeHistoryModule,
    DataAccessModule,
    BiccDepartmentModule,
    BiPaymentModule,
    BiHubDiagnosticReportModule,
    BiHubDescriptiveReportModule,
    MaToolReportModule,
    TransformFileModule.register({
      imports: [TypeOrmModule.forFeature([BIHubDiagnosticReport, BIHubDiagnosticHistoryReport, BiDiagnosticLog])],
      resolvers: [
        DiagnosticTransformFileResolver,
        DescriptiveTransformFileResolver,
        PortalContentTransformFileResolver,
      ],
    }),
    AuthorizationModule,
    MicroCacheModule,
    DataSelfServeModule,
    SbvRptCvtOutputModule,
    ServiceTokenModule,
    SkillPackageModule,
    PromptLibraryModule,
    ApiCatalogModule,
    CoworkerModule,
    DataHubModule,
    LatestArtifactsModule,
    AssetHubCatalogModule,
    CategoryModule,
    DomainModule,
    ConfigsModule,
    MaToolConfigModule,
    MaToolDataServiceCenterModule,
    MaToolWorkspaceModule,
    MaToolTemplateModule,
    MaToolDocumentModule,
    AiAppModule,
    AiCatalogModule,
    WinnovateModule,
    NewsModule,
    DataContractModule,
    FeedbackUserModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    configProvider,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    const secretKey = randomBytes(32).toString('hex');
    consumer
      // eslint-disable-next-line @typescript-eslint/no-unsafe-call
      .apply(cookieParser(), session({ secret: secretKey, resave: false, saveUninitialized: false }))
      .forRoutes('*');
    // Initialize Passport
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
    consumer.apply((passport as any).initialize()).forRoutes('*');
    consumer.apply(LoggerMiddleware).forRoutes('*');
    consumer.apply(LoggerMiddleware).forRoutes('*');
  }
}
