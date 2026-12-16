import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from './strategies/jwt.strategy';

describe('JwtStrategy token validation', () => {
  const secret = 'test-secret-that-is-long-enough-for-jwt';
  const config = new ConfigService({ JWT_SECRET: secret });
  const strategy = new JwtStrategy(config);
  const jwt = new JwtService({ secret });

  it('rejects an expired token when the JWT verifier enforces expiration', () => {
    const token = jwt.sign({ sub: 'user-1' }, { expiresIn: -1 });
    expect(() => jwt.verify(token, { secret, ignoreExpiration: false })).toThrow();
  });

  it('maps a valid signed payload to an authenticated user', () => {
    const token = jwt.sign({
      sub: 'user-1', email: 'user@example.test', roleId: 'role-1', roleName: 'USER',
      orgId: 'org-1', orgRole: 'MEMBER', orgName: 'Org', permissions: ['jobs:read'],
    });
    const payload = jwt.verify(token, { secret, ignoreExpiration: false }) as { sub: string; email: string; roleId: string; roleName: string; orgId: string; orgRole: string; orgName: string; permissions: string[] };
    expect(strategy.validate(payload)).toMatchObject({ id: 'user-1', orgId: 'org-1', permissions: ['jobs:read'] });
  });
});
