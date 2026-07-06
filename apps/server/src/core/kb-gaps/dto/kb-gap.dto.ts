import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateGapDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  question: string;

  @IsOptional()
  @IsUUID()
  spaceId?: string;
}

export class ListGapsDto {
  @IsOptional()
  @IsIn(['open', 'triaged', 'resolved', 'dismissed'])
  status?: string;
}

export class DecideGapDto {
  @IsUUID()
  gapId: string;

  @IsIn(['open', 'triaged', 'resolved', 'dismissed'])
  status: 'open' | 'triaged' | 'resolved' | 'dismissed';

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @IsOptional()
  @IsUUID()
  sessionId?: string;
}
