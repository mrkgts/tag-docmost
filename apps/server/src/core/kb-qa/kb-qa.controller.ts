import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { AuthWorkspace } from '../../common/decorators/auth-workspace.decorator';
import { User, Workspace } from '@docmost/db/types/entity.types';
import { KbQaService } from './services/kb-qa.service';
import { EmbeddingService } from './services/embedding.service';
import { PageEmbeddingRepo } from './repos/page-embedding.repo';
import { AskDto, ReindexDto } from './dto/kb-qa.dto';

@UseGuards(JwtAuthGuard)
@Controller('kb-qa')
export class KbQaController {
  constructor(
    private readonly qaService: KbQaService,
    private readonly embeddingService: EmbeddingService,
    private readonly embeddingRepo: PageEmbeddingRepo,
  ) {}

  @HttpCode(HttpStatus.OK)
  @Post('ask')
  async ask(
    @Body() dto: AskDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const result = await this.qaService.ask({
      workspaceId: workspace.id,
      userId: user.id,
      question: dto.question,
      chatId: dto.chatId,
    });
    return result;
  }

  @HttpCode(HttpStatus.OK)
  @Post('status')
  async status(
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const embeddedChunks = await this.embeddingRepo.countForWorkspace(
      workspace.id,
    );
    return { embeddedChunks };
  }

  /**
   * Rebuild embeddings for the workspace (or one space). Restricted to
   * workspace owners/admins. Runs in the background so the request returns
   * immediately — MVP; a durable queue job is the intended follow-up.
   */
  @HttpCode(HttpStatus.OK)
  @Post('reindex')
  async reindex(
    @Body() dto: ReindexDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const role = (user.role ?? '').toLowerCase();
    if (role !== 'owner' && role !== 'admin') {
      throw new ForbiddenException('Only workspace admins can reindex.');
    }

    // Fire-and-forget; failures are logged inside the service.
    void this.embeddingService.backfillWorkspace(workspace.id, dto.spaceId);
    return { started: true };
  }
}
