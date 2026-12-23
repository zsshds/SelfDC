import { IsNotEmpty, IsString } from 'class-validator';

export class UserAccessDto {
  @IsString()
  @IsNotEmpty()
  userId: string;
}

export class GroupAccessDto {
  @IsString()
  @IsNotEmpty()
  groupId: string;
}
