import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { PagePermissionRepo } from '@docmost/db/repos/page/page-permission.repo';
import {
  InsertablePagePermission,
  Page,
  User,
} from '@docmost/db/types/entity.types';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';
import SpaceAbilityFactory from '../../casl/abilities/space-ability.factory';
import {
  SpaceCaslAction,
  SpaceCaslSubject,
} from '../../casl/interfaces/space-ability.type';
import { PageAccessService } from './page-access.service';
import {
  AddPagePermissionDto,
  RemovePagePermissionDto,
  UpdatePagePermissionRoleDto,
} from './dto/page-permission.dto';

const ACCESS_LEVEL_RESTRICTED = 'restricted';

export interface PageRestrictionInfo {
  restrictionId?: string;
  hasDirectRestriction: boolean;
  hasInheritedRestriction: boolean;
  inheritedFrom?: { id: string; slugId: string; title: string };
  userAccess: { canView: boolean; canEdit: boolean; canManage: boolean };
}

/**
 * Management (write) side of page-level permissions.
 *
 * The read/enforcement side lives in {@link PageAccessService} +
 * {@link PagePermissionRepo}; this service orchestrates those existing,
 * core-licensed data-layer methods to create/modify restrictions. It replaces
 * the equivalent logic that previously shipped in the (removed) EE server
 * bundle, re-authored here under the core licence.
 *
 * Model:
 *  - A page is "restricted" when a `page_access` row exists for it. Access is
 *    then governed by explicit `page_permissions` (user/group → reader|writer),
 *    inherited down the page tree.
 *  - "writer" implies manage-access rights on the page; space admins always
 *    manage. The acting user is seeded as a writer when a restriction is first
 *    created, to prevent self-lockout.
 */
@Injectable()
export class PagePermissionService {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly pageRepo: PageRepo,
    private readonly pagePermissionRepo: PagePermissionRepo,
    private readonly pageAccessService: PageAccessService,
    private readonly spaceAbility: SpaceAbilityFactory,
  ) {}

  private async resolvePage(pageId: string): Promise<Page> {
    const page = await this.pageRepo.findById(pageId);
    if (!page) {
      throw new NotFoundException('Page not found');
    }
    return page;
  }

  /**
   * A user may manage a page's permissions if they are a space admin, or they
   * hold effective edit rights on the page (space editor when unrestricted, or
   * page writer when restricted).
   */
  private async canManage(page: Page, user: User): Promise<boolean> {
    const ability = await this.spaceAbility.createForUser(user, page.spaceId);
    if (ability.cannot(SpaceCaslAction.Read, SpaceCaslSubject.Page)) {
      return false;
    }
    if (ability.can(SpaceCaslAction.Manage, SpaceCaslSubject.Member)) {
      return true;
    }
    try {
      await this.pageAccessService.validateCanEdit(page, user);
      return true;
    } catch {
      return false;
    }
  }

  private async requireCanManage(page: Page, user: User): Promise<void> {
    if (!(await this.canManage(page, user))) {
      throw new ForbiddenException(
        'You do not have permission to manage access for this page',
      );
    }
  }

  /** Mark a page restricted (idempotent), seeding the acting user as writer. */
  async restrict(pageId: string, user: User): Promise<void> {
    const page = await this.resolvePage(pageId);
    await this.requireCanManage(page, user);

    await this.db.transaction().execute(async (trx) => {
      const existing = await this.pagePermissionRepo.findPageAccessByPageId(
        page.id,
        trx,
      );
      if (existing) return;

      const access = await this.pagePermissionRepo.insertPageAccess(
        {
          pageId: page.id,
          workspaceId: page.workspaceId,
          spaceId: page.spaceId,
          accessLevel: ACCESS_LEVEL_RESTRICTED,
          creatorId: user.id,
        },
        trx,
      );

      await this.pagePermissionRepo.insertPagePermissions(
        [
          {
            pageAccessId: access.id,
            userId: user.id,
            role: 'writer',
            addedById: user.id,
          },
        ],
        trx,
      );
    });
  }

  /** Remove a page's restriction entirely (cascades its permissions). */
  async unrestrict(pageId: string, user: User): Promise<void> {
    const page = await this.resolvePage(pageId);
    await this.requireCanManage(page, user);
    await this.pagePermissionRepo.deletePageAccess(page.id);
  }

  async addPermissions(dto: AddPagePermissionDto, user: User): Promise<void> {
    const page = await this.resolvePage(dto.pageId);
    await this.requireCanManage(page, user);

    const userIds = dto.userIds ?? [];
    const groupIds = dto.groupIds ?? [];
    if (userIds.length === 0 && groupIds.length === 0) {
      throw new BadRequestException('No users or groups provided');
    }

    await this.db.transaction().execute(async (trx) => {
      let access = await this.pagePermissionRepo.findPageAccessByPageId(
        page.id,
        trx,
      );

      if (!access) {
        access = await this.pagePermissionRepo.insertPageAccess(
          {
            pageId: page.id,
            workspaceId: page.workspaceId,
            spaceId: page.spaceId,
            accessLevel: ACCESS_LEVEL_RESTRICTED,
            creatorId: user.id,
          },
          trx,
        );
        // Seed the acting user as writer so they keep manage rights. If they
        // are also in the explicit list below, the explicit role wins (the
        // delete-then-insert reconciliation removes this seed first).
        await this.pagePermissionRepo.insertPagePermissions(
          [
            {
              pageAccessId: access.id,
              userId: user.id,
              role: 'writer',
              addedById: user.id,
            },
          ],
          trx,
        );
      }

      // Reconcile: clear any existing rows for these principals, then insert
      // with the requested role (avoids unique-constraint violations on repeat).
      await this.pagePermissionRepo.deletePagePermissionsByUserIds(
        access.id,
        userIds,
        trx,
      );
      await this.pagePermissionRepo.deletePagePermissionsByGroupIds(
        access.id,
        groupIds,
        trx,
      );

      const permissions: InsertablePagePermission[] = [
        ...userIds.map((userId) => ({
          pageAccessId: access.id,
          userId,
          role: dto.role,
          addedById: user.id,
        })),
        ...groupIds.map((groupId) => ({
          pageAccessId: access.id,
          groupId,
          role: dto.role,
          addedById: user.id,
        })),
      ];

      await this.pagePermissionRepo.insertPagePermissions(permissions, trx);
    });
  }

  async removePermissions(
    dto: RemovePagePermissionDto,
    user: User,
  ): Promise<void> {
    const page = await this.resolvePage(dto.pageId);
    await this.requireCanManage(page, user);

    const userIds = dto.userIds ?? [];
    const groupIds = dto.groupIds ?? [];
    if (userIds.length === 0 && groupIds.length === 0) {
      throw new BadRequestException('No users or groups provided');
    }

    const access = await this.pagePermissionRepo.findPageAccessByPageId(
      page.id,
    );
    if (!access) return;

    await this.db.transaction().execute(async (trx) => {
      await this.pagePermissionRepo.deletePagePermissionsByUserIds(
        access.id,
        userIds,
        trx,
      );
      await this.pagePermissionRepo.deletePagePermissionsByGroupIds(
        access.id,
        groupIds,
        trx,
      );

      // Guard against removing the last writer, which would strip everyone of
      // manage rights and leave the restriction unmanageable.
      const writers = await this.pagePermissionRepo.countWritersByPageAccessId(
        access.id,
        { trx },
      );
      if (writers === 0) {
        throw new BadRequestException(
          'Cannot remove the last editor of a restricted page. ' +
            'Add another editor first, or remove the restriction.',
        );
      }
    });
  }

  async updateRole(
    dto: UpdatePagePermissionRoleDto,
    user: User,
  ): Promise<void> {
    const page = await this.resolvePage(dto.pageId);
    await this.requireCanManage(page, user);

    if (!dto.userId && !dto.groupId) {
      throw new BadRequestException('A userId or groupId is required');
    }

    const access = await this.pagePermissionRepo.findPageAccessByPageId(
      page.id,
    );
    if (!access) {
      throw new NotFoundException('Page is not restricted');
    }

    await this.db.transaction().execute(async (trx) => {
      await this.pagePermissionRepo.updatePagePermissionRole(
        access.id,
        dto.role,
        { userId: dto.userId, groupId: dto.groupId },
        trx,
      );

      const writers = await this.pagePermissionRepo.countWritersByPageAccessId(
        access.id,
        { trx },
      );
      if (writers === 0) {
        throw new BadRequestException(
          'Cannot demote the last editor of a restricted page. ' +
            'Promote another editor first, or remove the restriction.',
        );
      }
    });
  }

  async listPermissions(
    pageId: string,
    user: User,
    pagination: PaginationOptions,
  ) {
    const page = await this.resolvePage(pageId);
    await this.requireCanManage(page, user);

    const access = await this.pagePermissionRepo.findPageAccessByPageId(
      page.id,
    );
    if (!access) {
      return { items: [], meta: { limit: pagination.limit, hasNextPage: false } };
    }

    return this.pagePermissionRepo.getPagePermissionsPaginated(
      access.id,
      pagination,
    );
  }

  async getRestrictionInfo(
    pageId: string,
    user: User,
  ): Promise<PageRestrictionInfo> {
    const page = await this.resolvePage(pageId);

    const ability = await this.spaceAbility.createForUser(user, page.spaceId);
    if (ability.cannot(SpaceCaslAction.Read, SpaceCaslSubject.Page)) {
      throw new ForbiddenException();
    }

    const level = await this.pagePermissionRepo.getUserPageAccessLevel(
      user.id,
      page.id,
    );
    const directAccess = await this.pagePermissionRepo.findPageAccessByPageId(
      page.id,
    );

    let inheritedFrom: PageRestrictionInfo['inheritedFrom'];
    if (level.hasInheritedRestriction && page.parentPageId) {
      const ancestor = await this.pagePermissionRepo.findRestrictedAncestor(
        page.parentPageId,
      );
      if (ancestor) {
        const ancestorPage = await this.pageRepo.findById(ancestor.pageId);
        if (ancestorPage) {
          inheritedFrom = {
            id: ancestorPage.id,
            slugId: ancestorPage.slugId,
            title: ancestorPage.title,
          };
        }
      }
    }

    const spaceAdmin = ability.can(
      SpaceCaslAction.Manage,
      SpaceCaslSubject.Member,
    );
    const spaceCanEdit = ability.can(
      SpaceCaslAction.Edit,
      SpaceCaslSubject.Page,
    );

    const canView = level.hasAnyRestriction ? level.canAccess : true;
    const canEdit = level.hasAnyRestriction ? level.canEdit : spaceCanEdit;
    const canManage = spaceAdmin || canEdit;

    return {
      restrictionId: directAccess?.id,
      hasDirectRestriction: level.hasDirectRestriction,
      hasInheritedRestriction: level.hasInheritedRestriction,
      inheritedFrom,
      userAccess: { canView, canEdit, canManage },
    };
  }
}
