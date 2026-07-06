import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  HttpStatus,
  Logger,
  NotFoundException,
  Post,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import * as path from 'path';
import * as bytes from 'bytes';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { FileInterceptor } from '../../common/interceptors/file.interceptor';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { AuthWorkspace } from '../../common/decorators/auth-workspace.decorator';
import { User, Workspace } from '@docmost/db/types/entity.types';
import SpaceAbilityFactory from '../casl/abilities/space-ability.factory';
import {
  SpaceCaslAction,
  SpaceCaslSubject,
} from '../casl/interfaces/space-ability.type';
import { markdownToHtml } from '@docmost/editor-ext';
import { htmlToJson } from '../../collaboration/collaboration.util';
import { KnowledgeAgentService } from './services/knowledge-agent.service';
import { KnowledgeAgentRepo } from './repos/knowledge-agent.repo';
import {
  IntakeFile,
  KA_ALLOWED_EXTENSIONS,
  KnowledgeAgentIntakeService,
} from './services/knowledge-agent-intake.service';
import {
  AnswerQuestionsDto,
  DecideChangeDto,
  EditChangeDto,
  ListSessionsDto,
  PreviewChangeDto,
  ReviewSessionDto,
  SessionIdDto,
} from './dto/knowledge-agent.dto';

@UseGuards(JwtAuthGuard)
@Controller('knowledge-agent')
export class KnowledgeAgentController {
  private readonly logger = new Logger(KnowledgeAgentController.name);

  constructor(
    private readonly knowledgeAgentService: KnowledgeAgentService,
    private readonly intakeService: KnowledgeAgentIntakeService,
    private readonly repo: KnowledgeAgentRepo,
    private readonly spaceAbility: SpaceAbilityFactory,
  ) {}

  @UseInterceptors(FileInterceptor)
  @HttpCode(HttpStatus.OK)
  @Post('intake')
  async intake(
    @Req() req: any,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const maxFileSize = bytes('30mb');

    let spaceId: string | undefined;
    let pasteText: string | null = null;
    let title: string | undefined;
    const files: IntakeFile[] = [];

    try {
      const parts = req.parts({
        limits: { fileSize: maxFileSize, files: 10, fields: 6 },
      });
      for await (const part of parts) {
        if (part.type === 'file') {
          const ext = path.extname(part.filename).toLowerCase();
          if (!KA_ALLOWED_EXTENSIONS.includes(ext)) {
            // drain and skip unsupported files
            await part.toBuffer();
            continue;
          }
          const buffer = await part.toBuffer();
          files.push({ fileName: part.filename, buffer });
        } else {
          if (part.fieldname === 'spaceId') spaceId = part.value;
          else if (part.fieldname === 'text') pasteText = part.value;
          else if (part.fieldname === 'title') title = part.value;
        }
      }
    } catch (err: any) {
      this.logger.error(err?.message);
      throw new BadRequestException('Failed to read upload');
    }

    if (!spaceId) {
      throw new BadRequestException('spaceId is required');
    }

    if ((!pasteText || pasteText.trim().length === 0) && files.length === 0) {
      throw new BadRequestException('Provide pasted text or at least one file');
    }

    await this.assertCanEdit(user, spaceId);

    const extracted = await this.intakeService.extractFiles(files);

    const session = await this.knowledgeAgentService.createSession({
      workspaceId: workspace.id,
      spaceId,
      creatorId: user.id,
      pasteText,
      files: extracted,
      title,
    });

    return { session };
  }

  @HttpCode(HttpStatus.OK)
  @Post('sessions')
  async listSessions(
    @Body() dto: ListSessionsDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const sessions = await this.knowledgeAgentService.listSessions(
      workspace.id,
      user.id,
      dto.limit,
    );
    return { sessions };
  }

  @HttpCode(HttpStatus.OK)
  @Post('sessions/info')
  async sessionInfo(
    @Body() dto: SessionIdDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const { session, changes } =
      await this.knowledgeAgentService.getSessionInfo(
        dto.sessionId,
        workspace.id,
      );
    await this.assertCanRead(user, session.spaceId);
    return { session, changes };
  }

  @HttpCode(HttpStatus.OK)
  @Post('sessions/delete')
  async deleteSession(
    @Body() dto: SessionIdDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const { session } = await this.knowledgeAgentService.getSessionInfo(
      dto.sessionId,
      workspace.id,
    );
    if (session.creatorId !== user.id) {
      await this.assertCanEdit(user, session.spaceId);
    }
    await this.knowledgeAgentService.deleteSession(dto.sessionId, workspace.id);
    return { success: true };
  }

  @HttpCode(HttpStatus.OK)
  @Post('answer')
  async answer(
    @Body() dto: AnswerQuestionsDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const { session } = await this.knowledgeAgentService.getSessionInfo(
      dto.sessionId,
      workspace.id,
    );
    // re-check edit authz on the confirmed (possibly switched) space
    const targetSpaceId = dto.confirmedSpaceId ?? session.spaceId;
    await this.assertCanEdit(user, targetSpaceId);

    const updated = await this.knowledgeAgentService.submitAnswers({
      sessionId: dto.sessionId,
      workspaceId: workspace.id,
      answers: dto.answers ?? [],
      confirmedSpaceId: dto.confirmedSpaceId,
    });
    return { session: updated };
  }

  @HttpCode(HttpStatus.OK)
  @Post('changes/edit')
  async editChange(
    @Body() dto: EditChangeDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const { session } = await this.knowledgeAgentService.getSessionInfo(
      dto.sessionId,
      workspace.id,
    );
    await this.assertCanEdit(user, session.spaceId);

    const change = await this.knowledgeAgentService.editChange({
      sessionId: dto.sessionId,
      workspaceId: workspace.id,
      changeId: dto.changeId,
      title: dto.title,
      proposedContentMd: dto.proposedContentMd,
      targetParentPageId: dto.targetParentPageId,
    });
    return { change };
  }

  @HttpCode(HttpStatus.OK)
  @Post('changes/decide')
  async decideChange(
    @Body() dto: DecideChangeDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const { session } = await this.knowledgeAgentService.getSessionInfo(
      dto.sessionId,
      workspace.id,
    );
    await this.assertCanEdit(user, session.spaceId);

    await this.knowledgeAgentService.decideChanges({
      sessionId: dto.sessionId,
      workspaceId: workspace.id,
      changeId: dto.changeId,
      changeIds: dto.changeIds,
      decision: dto.decision,
    });
    return { success: true };
  }

  @HttpCode(HttpStatus.OK)
  @Post('changes/preview')
  async previewChange(
    @Body() dto: PreviewChangeDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const { session } = await this.knowledgeAgentService.getSessionInfo(
      dto.sessionId,
      workspace.id,
    );
    await this.assertCanRead(user, session.spaceId);

    const change = await this.repo.findChangeById(dto.changeId, dto.sessionId);
    if (!change) throw new NotFoundException('Change not found');

    const proposedJson = change.proposedContentMd
      ? htmlToJson(await markdownToHtml(change.proposedContentMd))
      : { type: 'doc', content: [{ type: 'paragraph' }] };

    const previousJson = change.originalContentMd
      ? htmlToJson(await markdownToHtml(change.originalContentMd))
      : null;

    // For removals, show the existing content as fully "previous" with an empty
    // proposed doc so the diff renders it as deleted.
    if (change.changeType === 'remove_page') {
      return {
        title: change.title,
        contentJson: { type: 'doc', content: [{ type: 'paragraph' }] },
        previousContentJson: previousJson,
      };
    }

    return {
      title: change.title,
      contentJson: proposedJson,
      previousContentJson: previousJson,
    };
  }

  @HttpCode(HttpStatus.OK)
  @Post('submit-for-approval')
  async submitForApproval(
    @Body() dto: SessionIdDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const { session } = await this.knowledgeAgentService.getSessionInfo(
      dto.sessionId,
      workspace.id,
    );
    await this.assertCanEdit(user, session.spaceId);
    const updated = await this.knowledgeAgentService.submitForApproval(
      dto.sessionId,
      workspace.id,
    );
    return { session: updated };
  }

  @HttpCode(HttpStatus.OK)
  @Post('approvals')
  async listApprovals(
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const sessions = await this.knowledgeAgentService.listPendingApprovals(
      workspace.id,
      user,
    );
    return { sessions };
  }

  @HttpCode(HttpStatus.OK)
  @Post('review')
  async review(
    @Body() dto: ReviewSessionDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const updated = await this.knowledgeAgentService.reviewSession({
      sessionId: dto.sessionId,
      workspaceId: workspace.id,
      reviewer: user,
      decision: dto.decision,
      note: dto.note,
    });
    return { session: updated };
  }

  @HttpCode(HttpStatus.OK)
  @Post('apply')
  async apply(
    @Body() dto: SessionIdDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const { session } = await this.knowledgeAgentService.getSessionInfo(
      dto.sessionId,
      workspace.id,
    );
    await this.assertCanEdit(user, session.spaceId);
    const updated = await this.knowledgeAgentService.applySession(
      dto.sessionId,
      workspace.id,
    );
    return { session: updated };
  }

  private async assertCanEdit(user: User, spaceId: string) {
    const ability = await this.spaceAbility.createForUser(user, spaceId);
    if (ability.cannot(SpaceCaslAction.Edit, SpaceCaslSubject.Page)) {
      throw new ForbiddenException();
    }
  }

  private async assertCanRead(user: User, spaceId: string) {
    const ability = await this.spaceAbility.createForUser(user, spaceId);
    if (ability.cannot(SpaceCaslAction.Read, SpaceCaslSubject.Page)) {
      throw new ForbiddenException();
    }
  }
}
