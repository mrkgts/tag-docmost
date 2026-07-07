import { AuditService } from './audit.service';
import { AuditEvent, EXCLUDED_AUDIT_EVENTS } from '../../common/events/audit-events';

describe('AuditService', () => {
  function setup(ctx: any) {
    const cls = { get: jest.fn().mockReturnValue(ctx), set: jest.fn() };
    const auditRepo = {
      insert: jest.fn().mockResolvedValue(undefined),
      insertMany: jest.fn().mockResolvedValue(undefined),
      setWorkspaceAuditRetention: jest.fn().mockResolvedValue(undefined),
      getWorkspaceAuditRetention: jest.fn().mockResolvedValue(30),
    };
    const service = new AuditService(cls as any, auditRepo as any);
    return { service, auditRepo, cls };
  }

  const ctx = {
    workspaceId: 'ws-1',
    actorId: 'user-1',
    actorType: 'user',
    ipAddress: '10.0.0.1',
    userAgent: 'jest',
  };

  it('writes a log resolved from the CLS request context', async () => {
    const { service, auditRepo } = setup(ctx);
    await service.log({
      event: AuditEvent.SPACE_CREATED,
      resourceType: 'space',
      resourceId: 'space-1',
    });
    expect(auditRepo.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'ws-1',
        actorId: 'user-1',
        actorType: 'user',
        event: AuditEvent.SPACE_CREATED,
        resourceType: 'space',
        resourceId: 'space-1',
        ipAddress: '10.0.0.1',
      }),
    );
  });

  it('skips when there is no workspace in context', async () => {
    const { service, auditRepo } = setup(undefined);
    await service.log({ event: AuditEvent.SPACE_CREATED, resourceType: 'space' });
    expect(auditRepo.insert).not.toHaveBeenCalled();
  });

  it('drops excluded (noisy) events', async () => {
    const excluded = [...EXCLUDED_AUDIT_EVENTS][0];
    const { service, auditRepo } = setup(ctx);
    await service.log({ event: excluded as any, resourceType: 'page' });
    expect(auditRepo.insert).not.toHaveBeenCalled();
  });

  it('logWithContext works without a request (background jobs)', async () => {
    const { service, auditRepo } = setup(undefined);
    await service.logWithContext(
      { event: AuditEvent.PAGE_IMPORTED, resourceType: 'page', resourceId: 'p1' },
      { workspaceId: 'ws-9', actorId: 'u9', actorType: 'user' },
    );
    expect(auditRepo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: 'ws-9', event: AuditEvent.PAGE_IMPORTED }),
    );
  });

  it('never throws into the caller when the write fails', async () => {
    const { service, auditRepo } = setup(ctx);
    auditRepo.insert.mockRejectedValueOnce(new Error('db down'));
    await expect(
      service.log({ event: AuditEvent.SPACE_CREATED, resourceType: 'space' }),
    ).resolves.toBeUndefined();
  });

  it('setActorType mutates and persists the CLS context', () => {
    const mutable = { ...ctx };
    const { service, cls } = setup(mutable);
    service.setActorType('api_key');
    expect(mutable.actorType).toBe('api_key');
    expect(cls.set).toHaveBeenCalled();
  });
});
