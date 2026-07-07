import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../../common/decorators/auth-user.decorator';
import { User } from '@docmost/db/types/entity.types';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';
import { PagePermissionService } from './page-permission.service';
import {
  AddPagePermissionDto,
  PagePermissionsListDto,
  PageRestrictionInfoDto,
  RemovePagePermissionDto,
  RestrictPageDto,
  UpdatePagePermissionRoleDto,
} from './dto/page-permission.dto';

@UseGuards(JwtAuthGuard)
@Controller('pages')
export class PagePermissionController {
  constructor(
    private readonly pagePermissionService: PagePermissionService,
  ) {}

  @HttpCode(HttpStatus.OK)
  @Post('restrict')
  async restrict(@Body() dto: RestrictPageDto, @AuthUser() user: User) {
    await this.pagePermissionService.restrict(dto.pageId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('remove-restriction')
  async removeRestriction(
    @Body() dto: RestrictPageDto,
    @AuthUser() user: User,
  ) {
    await this.pagePermissionService.unrestrict(dto.pageId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('add-permission')
  async addPermission(
    @Body() dto: AddPagePermissionDto,
    @AuthUser() user: User,
  ) {
    await this.pagePermissionService.addPermissions(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('remove-permission')
  async removePermission(
    @Body() dto: RemovePagePermissionDto,
    @AuthUser() user: User,
  ) {
    await this.pagePermissionService.removePermissions(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('update-permission')
  async updatePermission(
    @Body() dto: UpdatePagePermissionRoleDto,
    @AuthUser() user: User,
  ) {
    await this.pagePermissionService.updateRole(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('permissions')
  async listPermissions(
    @Body() dto: PagePermissionsListDto,
    @Body() pagination: PaginationOptions,
    @AuthUser() user: User,
  ) {
    return this.pagePermissionService.listPermissions(
      dto.pageId,
      user,
      pagination,
    );
  }

  @HttpCode(HttpStatus.OK)
  @Post('permission-info')
  async permissionInfo(
    @Body() dto: PageRestrictionInfoDto,
    @AuthUser() user: User,
  ) {
    return this.pagePermissionService.getRestrictionInfo(dto.pageId, user);
  }
}
