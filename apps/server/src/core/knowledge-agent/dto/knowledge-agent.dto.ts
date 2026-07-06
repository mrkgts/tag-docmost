import {
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class SessionIdDto {
  @IsUUID()
  sessionId: string;
}

export class ListSessionsDto {
  @IsOptional()
  @IsString()
  cursor?: string;

  @IsOptional()
  limit?: number;
}

class AnswerItemDto {
  @IsString()
  questionId: string;

  @IsString()
  answer: string;
}

export class AnswerQuestionsDto {
  @IsUUID()
  sessionId: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AnswerItemDto)
  answers?: AnswerItemDto[];

  @IsOptional()
  @IsUUID()
  confirmedSpaceId?: string;
}

export class EditChangeDto {
  @IsUUID()
  sessionId: string;

  @IsUUID()
  changeId: string;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  proposedContentMd?: string;

  @IsOptional()
  @IsUUID()
  targetParentPageId?: string;
}

export class DecideChangeDto {
  @IsUUID()
  sessionId: string;

  @IsOptional()
  @IsUUID()
  changeId?: string;

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  changeIds?: string[];

  @IsIn(['accepted', 'declined', 'pending'])
  decision: 'accepted' | 'declined' | 'pending';
}

export class PreviewChangeDto {
  @IsUUID()
  sessionId: string;

  @IsUUID()
  changeId: string;
}

export class ReviewSessionDto {
  @IsUUID()
  sessionId: string;

  @IsIn(['approved', 'rejected'])
  decision: 'approved' | 'rejected';

  @IsOptional()
  @IsString()
  note?: string;
}
