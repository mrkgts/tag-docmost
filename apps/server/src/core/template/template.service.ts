import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Page, Template, User } from '@docmost/db/types/entity.types';
import { TemplateRepo } from '@docmost/db/repos/template/template.repo';
import { SpaceMemberRepo } from '@docmost/db/repos/space/space-member.repo';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';
import { PageService } from '../page/services/page.service';
import SpaceAbilityFactory from '../casl/abilities/space-ability.factory';
import {
  SpaceCaslAction,
  SpaceCaslSubject,
} from '../casl/interfaces/space-ability.type';
import { jsonToText } from '../../collaboration/collaboration.util';
import {
  CreateTemplateDto,
  UpdateTemplateDto,
  UseTemplateDto,
} from './dto/template.dto';

/**
 * Templates (core-licensed). The data layer (TemplateRepo) already lived in
 * core; this service + its controller replace the management/use logic that
 * previously shipped only in the removed EE server bundle.
 *
 * Visibility: a template is either space-scoped (visible to members of that
 * space) or workspace-scoped (spaceId null, visible workspace-wide).
 */
@Injectable()
export class TemplateService {
  constructor(
    private readonly templateRepo: TemplateRepo,
    private readonly spaceMemberRepo: SpaceMemberRepo,
    private readonly pageService: PageService,
    private readonly spaceAbility: SpaceAbilityFactory,
  ) {}

  async list(
    user: User,
    workspaceId: string,
    spaceId: string | undefined,
    pagination: PaginationOptions,
  ) {
    const accessibleSpaceIds = await this.spaceMemberRepo.getUserSpaceIds(
      user.id,
    );
    return this.templateRepo.findTemplates(
      workspaceId,
      accessibleSpaceIds,
      pagination,
      { spaceId },
    );
  }

  async getById(
    templateId: string,
    user: User,
    workspaceId: string,
  ): Promise<Template> {
    const template = await this.templateRepo.findById(templateId, workspaceId, {
      includeContent: true,
    });
    if (!template) {
      throw new NotFoundException('Template not found');
    }
    await this.assertCanView(template, user);
    return template;
  }

  async create(
    dto: CreateTemplateDto,
    user: User,
    workspaceId: string,
  ): Promise<Template> {
    // Space-scoped templates require edit rights on that space; workspace-level
    // templates can be created by any workspace member.
    if (dto.spaceId) {
      await this.assertSpaceEdit(dto.spaceId, user);
    }

    const textContent = dto.content ? jsonToText(dto.content) : null;

    const { id } = await this.templateRepo.insertTemplate({
      title: dto.title ?? null,
      description: dto.description ?? null,
      content: dto.content ?? null,
      textContent,
      icon: dto.icon ?? null,
      spaceId: dto.spaceId ?? null,
      workspaceId,
      creatorId: user.id,
      lastUpdatedById: user.id,
    });

    return this.templateRepo.findById(id, workspaceId, { includeContent: true });
  }

  async update(
    dto: UpdateTemplateDto,
    user: User,
    workspaceId: string,
  ): Promise<Template> {
    const template = await this.templateRepo.findById(
      dto.templateId,
      workspaceId,
    );
    if (!template) {
      throw new NotFoundException('Template not found');
    }
    await this.assertCanManage(template, user);

    const patch: Record<string, any> = { lastUpdatedById: user.id };
    if (dto.title !== undefined) patch.title = dto.title;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.icon !== undefined) patch.icon = dto.icon;
    if (dto.content !== undefined) {
      patch.content = dto.content;
      patch.textContent = dto.content ? jsonToText(dto.content) : null;
    }

    await this.templateRepo.updateTemplate(patch, dto.templateId, workspaceId);
    return this.templateRepo.findById(dto.templateId, workspaceId, {
      includeContent: true,
    });
  }

  async delete(
    templateId: string,
    user: User,
    workspaceId: string,
  ): Promise<void> {
    const template = await this.templateRepo.findById(templateId, workspaceId);
    if (!template) {
      throw new NotFoundException('Template not found');
    }
    await this.assertCanManage(template, user);
    await this.templateRepo.deleteTemplate(templateId, workspaceId);
  }

  async use(dto: UseTemplateDto, user: User, workspaceId: string): Promise<Page> {
    const template = await this.templateRepo.findById(
      dto.templateId,
      workspaceId,
      { includeContent: true },
    );
    if (!template) {
      throw new NotFoundException('Template not found');
    }
    await this.assertCanView(template, user);

    // Must be able to create pages in the destination space.
    await this.assertSpaceEdit(dto.spaceId, user);

    return this.pageService.create(user.id, workspaceId, {
      title: template.title ?? undefined,
      icon: template.icon ?? undefined,
      spaceId: dto.spaceId,
      parentPageId: dto.parentPageId,
      ...(template.content
        ? { content: template.content as object, format: 'json' as const }
        : {}),
    });
  }

  // ---- authorization helpers ----

  private async assertSpaceEdit(spaceId: string, user: User): Promise<void> {
    const ability = await this.spaceAbility.createForUser(user, spaceId);
    if (
      ability.cannot(SpaceCaslAction.Edit, SpaceCaslSubject.Page) &&
      ability.cannot(SpaceCaslAction.Create, SpaceCaslSubject.Page)
    ) {
      throw new ForbiddenException(
        'You do not have permission to manage templates in this space',
      );
    }
  }

  private async assertCanView(template: Template, user: User): Promise<void> {
    if (!template.spaceId) return; // workspace-level: any member
    const accessibleSpaceIds = await this.spaceMemberRepo.getUserSpaceIds(
      user.id,
    );
    if (!accessibleSpaceIds.includes(template.spaceId)) {
      throw new ForbiddenException();
    }
  }

  private async assertCanManage(template: Template, user: User): Promise<void> {
    if (template.creatorId === user.id) return;
    if (template.spaceId) {
      const ability = await this.spaceAbility.createForUser(
        user,
        template.spaceId,
      );
      if (ability.can(SpaceCaslAction.Manage, SpaceCaslSubject.Settings)) {
        return;
      }
    }
    throw new ForbiddenException(
      'You do not have permission to modify this template',
    );
  }
}
