import { Global, Module } from '@nestjs/common';
import { EnvironmentService } from './environment.service';
import { ConfigModule } from '@nestjs/config';
import { validate } from './environment.validation';
import { envPath } from '../../common/helpers';
import { DomainService } from './domain.service';
import { LicenseCheckService } from './license-check.service';
import { FeatureFlagsService } from './feature-flags.service';

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      expandVariables: true,
      envFilePath: envPath,
      validate,
    }),
  ],
  providers: [
    EnvironmentService,
    DomainService,
    FeatureFlagsService,
    LicenseCheckService,
  ],
  exports: [
    EnvironmentService,
    DomainService,
    FeatureFlagsService,
    LicenseCheckService,
  ],
})
export class EnvironmentModule {}
