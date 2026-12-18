import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { AuthService } from '../auth.service';
import { jwtOptions } from '../../../config';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly authService: AuthService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
      algorithms: [jwtOptions.algorithm],
      issuer: jwtOptions.issuer,
      audience: jwtOptions.audience,
      ignoreExpiration: false,
      jsonWebTokenOptions: { maxAge: jwtOptions.expiresIn },
    });
  }

  async validate(payload: { sub?: number; exp?: number }) {
    if (
      !payload.sub ||
      !Number.isSafeInteger(payload.sub) ||
      payload.sub < 1 ||
      !Number.isSafeInteger(payload.exp)
    )
      throw new UnauthorizedException();
    const user = await this.authService.validateUser(payload.sub);
    if (!user) throw new UnauthorizedException();
    return { id: user.id, role: user.role };
  }
}
