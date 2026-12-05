import { IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class OpenShiftDto {
  @IsOptional() @IsInt() @Min(0) openingCents?: number;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export class ShiftMovementDto {
  @IsIn(['IN', 'OUT']) kind!: 'IN' | 'OUT';
  @IsInt() @Min(1) amountCents!: number;
  @IsOptional() @IsString() @MaxLength(200) reason?: string;
  /** Thu & Chi: what the money was for. A reason or a category is required. */
  @IsOptional() @IsString() @MaxLength(64) categoryId?: string;
}

/** rt300: every field optional — only what is sent changes. categoryId null clears it. */
export class UpdateShiftMovementDto {
  @IsOptional() @IsIn(['IN', 'OUT']) kind?: 'IN' | 'OUT';
  @IsOptional() @IsInt() @Min(1) amountCents?: number;
  @IsOptional() @IsString() @MaxLength(200) reason?: string;
  @IsOptional() @IsString() @MaxLength(64) categoryId?: string | null;
}

/** rt303: fix the opening float (reason + owner/manager PIN). */
export class UpdateOpeningDto {
  @IsInt() @Min(0) openingCents!: number;
  @IsString() @MaxLength(200) reason!: string;
  @IsOptional() @IsString() @MaxLength(12) approvalPin?: string;
}

export class CloseShiftDto {
  @IsInt() @Min(0) countedCents!: number;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  // A second person's approval PIN, when the owner asks for one (restaurant alerts).
  @IsOptional() @IsString() @MaxLength(6) witnessPin?: string;
}
