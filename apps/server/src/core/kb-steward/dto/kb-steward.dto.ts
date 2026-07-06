import { IsIn, IsOptional, IsUUID } from 'class-validator';

export class RunAuditDto {
  @IsUUID()
  spaceId: string;
}

export class ListRunsDto {
  @IsOptional()
  @IsUUID()
  spaceId?: string;
}

export class RunIdDto {
  @IsUUID()
  runId: string;
}

export class DecideFindingDto {
  @IsUUID()
  findingId: string;

  @IsIn(['dismissed', 'resolved', 'open'])
  status: 'dismissed' | 'resolved' | 'open';
}
