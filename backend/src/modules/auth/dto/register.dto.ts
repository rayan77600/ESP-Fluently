import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  IsByteLength,
} from 'class-validator';

export class RegisterDto {
  @ApiProperty()
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ minLength: 8, writeOnly: true })
  @IsString()
  @MinLength(8)
  @IsByteLength(1, 72)
  @Matches(/[A-Za-z]/)
  @Matches(/\d/)
  password: string;

  @ApiProperty()
  @IsString()
  @MaxLength(100)
  @Matches(/\S/)
  firstName: string;

  @ApiProperty()
  @IsString()
  @MaxLength(100)
  @Matches(/\S/)
  lastName: string;
}
