import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MaxLength, IsByteLength } from 'class-validator';

export class LoginDto {
  @ApiProperty()
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ writeOnly: true })
  @IsString()
  @IsByteLength(1, 72)
  password: string;
}
