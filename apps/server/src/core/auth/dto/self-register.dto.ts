import { IsEmail, IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';
import { Transform, TransformFnParams } from 'class-transformer';
import { CreateUserDto } from './create-user.dto';
import { PickType } from '@nestjs/mapped-types';
import { NoUrls } from '../../../common/validators/no-urls.validator';

export class SelfRegisterDto extends PickType(CreateUserDto, ['password'] as const) {
  @IsNotEmpty()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  @NoUrls()
  @Transform(({ value }: TransformFnParams) => typeof value === 'string' ? value.trim() : value)
  name: string;

  @IsEmail()
  @Transform(({ value }: TransformFnParams) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  email: string;
}
