import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { AuthWorkspace } from '../../common/decorators/auth-workspace.decorator';
import { User, Workspace } from '@docmost/db/types/entity.types';
import { KbAuditService } from './services/kb-audit.service';
import {
  DecideFindingDto,
  ListRunsDto,
  RunAuditDto,
  RunIdDto,
} from './dto/kb-steward.dto';

@UseGuards(JwtAuthGuard)
@Controller('kb-steward')
export class KbStewardController {
  constructor(private readonly auditService: KbAuditService) {}

  @HttpCode(HttpStatus.OK)
  @Post('run')
  async run(
    @Body() dto: RunAuditDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const run = await this.auditService.startRun({
      workspaceId: workspace.id,
      spaceId: dto.spaceId,
      user,
    });
    return { run };
  }

  @HttpCode(HttpStatus.OK)
  @Post('runs')
  async runs(
    @Body() dto: ListRunsDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const runs = await this.auditService.listRuns(
      workspace.id,
      user,
      dto.spaceId,
    );
    return { runs };
  }

  @HttpCode(HttpStatus.OK)
  @Post('runs/info')
  async runInfo(
    @Body() dto: RunIdDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    return this.auditService.getRun(dto.runId, workspace.id, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('findings/decide')
  async decideFinding(
    @Body() dto: DecideFindingDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    await this.auditService.decideFinding({
      findingId: dto.findingId,
      workspaceId: workspace.id,
      user,
      status: dto.status,
    });
    return { success: true };
  }
}
