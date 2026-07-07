import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { TemplateService } from './template.service';

jest.mock('../../collaboration/collaboration.util', () => ({
  jsonToText: () => 'text',
}));
// Stub PageService's module so its heavy transitive imports don't load in jest.
jest.mock('../page/services/page.service', () => ({ PageService: class {} }));

describe('TemplateService', () => {
  const user = { id: 'user-1' } as any;
  const ws = 'ws-1';

  function setup(over: {
    template?: any;
    spaceIds?: string[];
    canEditSpace?: boolean;
    isSpaceAdmin?: boolean;
  }) {
    const {
      template = { id: 't1', spaceId: 'space-1', creatorId: 'other' },
      spaceIds = ['space-1'],
      canEditSpace = true,
      isSpaceAdmin = false,
    } = over;

    const templateRepo = {
      findById: jest.fn().mockResolvedValue(template),
      findTemplates: jest.fn().mockResolvedValue({ items: [], meta: {} }),
      insertTemplate: jest.fn().mockResolvedValue({ id: 'new-t' }),
      updateTemplate: jest.fn().mockResolvedValue(undefined),
      deleteTemplate: jest.fn().mockResolvedValue(undefined),
    };
    const spaceMemberRepo = {
      getUserSpaceIds: jest.fn().mockResolvedValue(spaceIds),
    };
    const pageService = {
      create: jest.fn().mockResolvedValue({ id: 'page-1' }),
    };
    const ability = {
      can: (_a: string, subject: string) =>
        subject === 'settings' ? isSpaceAdmin : canEditSpace,
      cannot: (_a: string, subject: string) =>
        subject === 'settings' ? !isSpaceAdmin : !canEditSpace,
    };
    const spaceAbility = {
      createForUser: jest.fn().mockResolvedValue(ability),
    };
    const service = new TemplateService(
      templateRepo as any,
      spaceMemberRepo as any,
      pageService as any,
      spaceAbility as any,
    );
    return { service, templateRepo, pageService };
  }

  it('use() creates a page from the template content in the target space', async () => {
    const { service, pageService } = setup({
      template: {
        id: 't1',
        spaceId: 'space-1',
        title: 'Tpl',
        icon: '📄',
        content: { type: 'doc' },
      },
    });
    const page = await service.use(
      { templateId: 't1', spaceId: 'space-1' },
      user,
      ws,
    );
    expect(page).toEqual({ id: 'page-1' });
    expect(pageService.create).toHaveBeenCalledWith(
      'user-1',
      ws,
      expect.objectContaining({
        spaceId: 'space-1',
        title: 'Tpl',
        content: { type: 'doc' },
        format: 'json',
      }),
    );
  });

  it('getById denies a space template to a non-member', async () => {
    const { service } = setup({
      template: { id: 't1', spaceId: 'space-2', creatorId: 'x' },
      spaceIds: ['space-1'],
    });
    await expect(service.getById('t1', user, ws)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('update lets the creator edit even without admin rights', async () => {
    const { service, templateRepo } = setup({
      template: { id: 't1', spaceId: 'space-1', creatorId: 'user-1' },
      isSpaceAdmin: false,
    });
    await service.update({ templateId: 't1', title: 'New' }, user, ws);
    expect(templateRepo.updateTemplate).toHaveBeenCalled();
  });

  it('delete denies a non-creator, non-admin', async () => {
    const { service } = setup({
      template: { id: 't1', spaceId: 'space-1', creatorId: 'other' },
      isSpaceAdmin: false,
    });
    await expect(service.delete('t1', user, ws)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('throws NotFound when the template does not exist', async () => {
    const { service } = setup({ template: null });
    await expect(service.getById('missing', user, ws)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
