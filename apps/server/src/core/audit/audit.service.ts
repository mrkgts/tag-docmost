import { Injectable, Logger } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import {
  AuditLogContext,
  IAuditService,
} from '../../integrations/audit/audit.service';
import {
  ActorType,
  AuditLogData,
  AuditLogPayload,
  EXCLUDED_AUDIT_EVENTS,
} from '../../common/events/audit-events';
import {
  AuditContext,
  AUDIT_CONTEXT_KEY,
} from '../../common/middlewares/audit-context.middleware';
import { AuditRepo } from './audit.repo';
import { AuditLogQueryDto } from './dto/audit.dto';

/**
 * Real audit-log service (core-licensed). Replaces the NoopAuditService that
 * silently discarded every event, and adds the read/retention side that
 * previously lived in the removed EE server bundle.
 *
 * Write path: the ~15 existing core call sites invoke `log(payload)` with no
 * actor/workspace — those are resolved per-request from the CLS AuditContext
 * seeded by AuditContextMiddleware (+ AuditActorInterceptor). Background jobs
 * that have no request context use `logWithContext(payload, ctx)`.
 *
 * Audit writes never throw into the caller: a failed log must not fail the
 * user action that triggered it.
 */
@Injectable()
export class AuditService implements IAuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    private readonly cls: ClsService,
    private readonly auditRepo: AuditRepo,
  ) {}

  private currentContext(): AuditContext | undefined {
    try {
      return this.cls.get<AuditContext>(AUDIT_CONTEXT_KEY);
    } catch {
      return undefined;
    }
  }

  private toRow(data: AuditLogData) {
    return {
      workspaceId: data.workspaceId,
      actorId: data.actorId ?? null,
      actorType: data.actorType ?? 'user',
      event: data.event,
      resourceType: data.resourceType,
      resourceId: data.resourceId ?? null,
      spaceId: data.spaceId ?? null,
      changes: data.changes ?? null,
      metadata: data.metadata ?? null,
      ipAddress: data.ipAddress ?? null,
    };
  }

  async log(payload: AuditLogPayload): Promise<void> {
    const ctx = this.currentContext();
    if (!ctx?.workspaceId) {
      // No request context (or unauthenticated) — nothing to attribute to.
      return;
    }
    await this.logWithContext(payload, {
      workspaceId: ctx.workspaceId,
      actorId: ctx.actorId ?? undefined,
      actorType: ctx.actorType,
      ipAddress: ctx.ipAddress ?? undefined,
      userAgent: ctx.userAgent ?? undefined,
    });
  }

  async logWithContext(
    payload: AuditLogPayload,
    context: AuditLogContext,
  ): Promise<void> {
    if (EXCLUDED_AUDIT_EVENTS.has(payload.event)) return;
    if (!context.workspaceId) return;

    try {
      await this.auditRepo.insert(
        this.toRow({
          ...payload,
          workspaceId: context.workspaceId,
          actorId: context.actorId,
          actorType: context.actorType ?? 'user',
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        }),
      );
    } catch (err) {
      this.logger.warn(
        `Failed to write audit log (${payload.event}): ${(err as Error)?.message ?? err}`,
      );
    }
  }

  async logBatchWithContext(
    payloads: AuditLogPayload[],
    context: AuditLogContext,
  ): Promise<void> {
    if (!context.workspaceId) return;
    const rows = payloads
      .filter((p) => !EXCLUDED_AUDIT_EVENTS.has(p.event))
      .map((p) =>
        this.toRow({
          ...p,
          workspaceId: context.workspaceId,
          actorId: context.actorId,
          actorType: context.actorType ?? 'user',
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        }),
      );
    if (rows.length === 0) return;
    try {
      await this.auditRepo.insertMany(rows);
    } catch (err) {
      this.logger.warn(
        `Failed to write audit batch: ${(err as Error)?.message ?? err}`,
      );
    }
  }

  setActorId(actorId: string): void {
    const ctx = this.currentContext();
    if (ctx) {
      ctx.actorId = actorId;
      this.cls.set(AUDIT_CONTEXT_KEY, ctx);
    }
  }

  setActorType(actorType: ActorType): void {
    const ctx = this.currentContext();
    if (ctx) {
      ctx.actorType = actorType;
      this.cls.set(AUDIT_CONTEXT_KEY, ctx);
    }
  }

  async updateRetention(
    workspaceId: string,
    retentionDays: number,
  ): Promise<void> {
    await this.auditRepo.setWorkspaceAuditRetention(workspaceId, retentionDays);
  }

  // ---- read side (controller) ----

  listLogs(workspaceId: string, params: AuditLogQueryDto) {
    return this.auditRepo.findLogs(workspaceId, params);
  }

  async getRetention(workspaceId: string): Promise<{ retentionDays: number }> {
    const days = await this.auditRepo.getWorkspaceAuditRetention(workspaceId);
    return { retentionDays: days ?? 0 };
  }
}
