import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PagePermissionService } from './page-permission.service';

/**
 * DB-free unit tests for the orchestration logic: seeding on first restriction,
 * add/remove reconciliation, and the last-writer lockout guards. Repo + ability
 * are mocked; the SQL itself is covered by the (core) PagePermissionRepo.
 */
describe('PagePermissionService', () => {
  const page = {
    id: 'page-1',
    slugId: 'slug-1',
    title: 'Page 1',
    spaceId: 'space-1',
    workspaceId: 'ws-1',
    parentPageId: null,
  } as any;

  const user = { id: 'user-1' } as any;

  function setup(overrides: {
    canRead?: boolean;
    isSpaceAdmin?: boolean;
    canEditPage?: boolean;
    access?: any;
    writersAfter?: number;
  }) {
    const {
      canRead = true,
      isSpaceAdmin = true,
      canEditPage = true,
      access = { id: 'access-1' },
      writersAfter = 1,
    } = overrides;

    const ability = {
      can: (_action: string, subject: string) =>
        subject === 'member' ? isSpaceAdmin : canEditPage,
      cannot: (_action: string, _subject: string) => !canRead,
    };

    const db = {
      transaction: () => ({
        execute: (cb: (trx: any) => Promise<any>) => cb({} as any),
      }),
    };

    const pageRepo = { findById: jest.fn().mockResolvedValue(page) };

    const pagePermissionRepo = {
      findPageAccessByPageId: jest.fn().mockResolvedValue(access),
      insertPageAccess: jest.fn().mockResolvedValue({ id: 'access-new' }),
      insertPagePermissions: jest.fn().mockResolvedValue(undefined),
      deletePageAccess: jest.fn().mockResolvedValue(undefined),
      deletePagePermissionsByUserIds: jest.fn().mockResolvedValue(undefined),
      deletePagePermissionsByGroupIds: jest.fn().mockResolvedValue(undefined),
      updatePagePermissionRole: jest.fn().mockResolvedValue(undefined),
      countWritersByPageAccessId: jest.fn().mockResolvedValue(writersAfter),
    };

    const pageAccessService = {
      validateCanEdit: jest
        .fn()
        .mockImplementation(() =>
          canEditPage ? Promise.resolve({}) : Promise.reject(new Error()),
        ),
    };

    const spaceAbility = {
      createForUser: jest.fn().mockResolvedValue(ability),
    };

    const service = new PagePermissionService(
      db as any,
      pageRepo as any,
      pagePermissionRepo as any,
      pageAccessService as any,
      spaceAbility as any,
    );

    return { service, pagePermissionRepo, pageAccessService };
  }

  it('restrict creates page_access and seeds the acting user as writer', async () => {
    const { service, pagePermissionRepo } = setup({ access: null });
    await service.restrict('slug-1', user);

    expect(pagePermissionRepo.insertPageAccess).toHaveBeenCalledWith(
      expect.objectContaining({
        pageId: 'page-1',
        accessLevel: 'restricted',
        creatorId: 'user-1',
      }),
      expect.anything(),
    );
    expect(pagePermissionRepo.insertPagePermissions).toHaveBeenCalledWith(
      [expect.objectContaining({ userId: 'user-1', role: 'writer' })],
      expect.anything(),
    );
  });

  it('restrict is idempotent when already restricted', async () => {
    const { service, pagePermissionRepo } = setup({ access: { id: 'a1' } });
    await service.restrict('slug-1', user);
    expect(pagePermissionRepo.insertPageAccess).not.toHaveBeenCalled();
  });

  it('addPermissions reconciles principals before inserting requested role', async () => {
    const { service, pagePermissionRepo } = setup({ access: { id: 'a1' } });
    await service.addPermissions(
      { pageId: 'slug-1', role: 'reader', userIds: ['u2'], groupIds: ['g1'] },
      user,
    );

    expect(
      pagePermissionRepo.deletePagePermissionsByUserIds,
    ).toHaveBeenCalledWith('a1', ['u2'], expect.anything());
    expect(pagePermissionRepo.insertPagePermissions).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ userId: 'u2', role: 'reader' }),
        expect.objectContaining({ groupId: 'g1', role: 'reader' }),
      ]),
      expect.anything(),
    );
  });

  it('removePermissions blocks removing the last writer', async () => {
    const { service } = setup({ access: { id: 'a1' }, writersAfter: 0 });
    await expect(
      service.removePermissions({ pageId: 'slug-1', userIds: ['u2'] }, user),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('updateRole blocks demoting the last writer', async () => {
    const { service } = setup({ access: { id: 'a1' }, writersAfter: 0 });
    await expect(
      service.updateRole(
        { pageId: 'slug-1', role: 'reader', userId: 'u2' },
        user,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('denies management to a non-admin who cannot edit the page', async () => {
    const { service } = setup({ isSpaceAdmin: false, canEditPage: false });
    await expect(service.unrestrict('slug-1', user)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('getRestrictionInfo reports canManage for space admins', async () => {
    const { service } = setup({ isSpaceAdmin: true, access: { id: 'a1' } });
    // getUserPageAccessLevel is on the repo; add it for this call
    (service as any).pagePermissionRepo.getUserPageAccessLevel = jest
      .fn()
      .mockResolvedValue({
        hasDirectRestriction: true,
        hasInheritedRestriction: false,
        hasAnyRestriction: true,
        canAccess: true,
        canEdit: true,
      });
    const info = await service.getRestrictionInfo('slug-1', user);
    expect(info.userAccess.canManage).toBe(true);
    expect(info.hasDirectRestriction).toBe(true);
    expect(info.restrictionId).toBe('a1');
  });
});
