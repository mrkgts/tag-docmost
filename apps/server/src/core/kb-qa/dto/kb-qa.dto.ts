import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class AskDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  question: string;

  @IsOptional()
  @IsUUID()
  chatId?: string;
}

export class ReindexDto {
  @IsOptional()
  @IsUUID()
  spaceId?: string;
}
