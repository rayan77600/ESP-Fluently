import { ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import type { User } from '../../entities/user.entity';

export type AuthenticatedRequest = { user: Pick<User, 'id' | 'role'> };

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}

@Injectable()
export class OptionalJwtGuard extends JwtAuthGuard {
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Request>();
    return (
      req.headers.authorization === undefined || super.canActivate(context)
    );
  }
}
