import {
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export const PAGE_PERMISSION_ROLES = ['reader', 'writer'] as const;
export type PagePermissionRoleValue = (typeof PAGE_PERMISSION_ROLES)[number];

export class RestrictPageDto {
  @IsString()
  @IsNotEmpty()
  pageId: string;
}

export class AddPagePermissionDto {
  @IsString()
  @IsNotEmpty()
  pageId: string;

  @IsIn(PAGE_PERMISSION_ROLES)
  role: PagePermissionRoleValue;

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  userIds?: string[];

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  groupIds?: string[];
}

export class RemovePagePermissionDto {
  @IsString()
  @IsNotEmpty()
  pageId: string;

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  userIds?: string[];

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  groupIds?: string[];
}

export class UpdatePagePermissionRoleDto {
  @IsString()
  @IsNotEmpty()
  pageId: string;

  @IsIn(PAGE_PERMISSION_ROLES)
  role: PagePermissionRoleValue;

  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @IsUUID()
  groupId?: string;
}

export class PagePermissionsListDto {
  @IsString()
  @IsNotEmpty()
  pageId: string;
}

export class PageRestrictionInfoDto {
  @IsString()
  @IsNotEmpty()
  pageId: string;
}
