import { Global, Module } from '@nestjs/common';
import { AUDIT_SERVICE } from '../../integrations/audit/audit.service';
import { AuditService } from './audit.service';
import { AuditRepo } from './audit.repo';
import { AuditController } from './audit.controller';

/**
 * Real audit module (core). Replaces NoopAuditModule: binds the AUDIT_SERVICE
 * token (injected across ~15 core controllers/services) to the writing
 * AuditService, and exposes the owner-only read/retention endpoints.
 */
@Global()
@Module({
  controllers: [AuditController],
  providers: [
    AuditRepo,
    AuditService,
    { provide: AUDIT_SERVICE, useExisting: AuditService },
  ],
  exports: [AUDIT_SERVICE, AuditService],
})
export class AuditModule {}
