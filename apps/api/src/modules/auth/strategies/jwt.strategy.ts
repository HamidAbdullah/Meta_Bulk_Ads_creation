import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { AuthUser } from '../../../common/decorators/current-user.decorator';

interface JwtPayload {
  sub: string;
  email: string;
  roleId: string;
  roleName: string;
  orgId?: string;
  orgRole?: string;
  orgName?: string;
  permissions?: string[];
  isPlatformSuperAdmin?: boolean;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_SECRET', 'change-me-in-production'),
    });
  }

  /**
   * Trust the signed JWT payload directly — no DB round-trip on every request.
   * Permissions, orgId, and orgRole are embedded at token issuance and are
   * cryptographically bound to the secret, so re-querying the DB is unnecessary
   * and causes race conditions (e.g. on first login before the transaction commits).
   */
  validate(payload: JwtPayload): AuthUser {
    return {
      id: payload.sub,
      email: payload.email,
      roleId: payload.roleId,
      roleName: payload.roleName,
      orgId: payload.orgId ?? '',
      orgRole: (payload.orgRole ?? 'MEMBER') as AuthUser['orgRole'],
      orgName: payload.orgName ?? '',
      permissions: payload.permissions ?? [],
      isPlatformSuperAdmin: payload.isPlatformSuperAdmin ?? false,
    };
  }
}
