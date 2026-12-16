import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { AuditModule } from '../audit/audit.module';
import { MetaModule } from '../meta/meta.module';
import { FacebookAuthService } from './facebook-auth.service';
import { FirebaseIdTokenService } from './firebase-id-token.service';
import { FacebookTokenValidationService } from './facebook-token-validation.service';

import { AuthTokenService } from './auth-token.service';
import { BillingModule } from '../billing/billing.module';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET', 'change-me-in-production'),
        signOptions: { expiresIn: config.get<string>('JWT_EXPIRES_IN', '15m') },
      }),
    }),
    AuditModule,
    MetaModule,
    BillingModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthTokenService,
    JwtStrategy,
    FacebookAuthService,
    FirebaseIdTokenService,
    FacebookTokenValidationService,
  ],
  exports: [AuthService, AuthTokenService, JwtModule, FacebookAuthService],
})
export class AuthModule {}
