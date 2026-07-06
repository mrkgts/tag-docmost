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
import { KbGapService } from './services/kb-gap.service';
import { CreateGapDto, DecideGapDto, ListGapsDto } from './dto/kb-gap.dto';

@UseGuards(JwtAuthGuard)
@Controller('kb-gaps')
export class KbGapsController {
  constructor(private readonly gapService: KbGapService) {}

  @HttpCode(HttpStatus.OK)
  @Post('list')
  async list(
    @Body() dto: ListGapsDto,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const gaps = await this.gapService.list(workspace.id, dto.status);
    return { gaps };
  }

  @HttpCode(HttpStatus.OK)
  @Post('create')
  async create(
    @Body() dto: CreateGapDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const gap = await this.gapService.createManual({
      workspaceId: workspace.id,
      userId: user.id,
      question: dto.question,
      spaceId: dto.spaceId,
    });
    return { gap };
  }

  @HttpCode(HttpStatus.OK)
  @Post('decide')
  async decide(
    @Body() dto: DecideGapDto,
    @AuthWorkspace() workspace: Workspace,
  ) {
    await this.gapService.decide({
      gapId: dto.gapId,
      workspaceId: workspace.id,
      status: dto.status,
      note: dto.note,
      sessionId: dto.sessionId,
    });
    return { success: true };
  }
}
