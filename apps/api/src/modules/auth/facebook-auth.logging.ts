import { Logger } from '@nestjs/common';
import type { FacebookAuthDto } from './dto/facebook-auth.dto';

const logger = new Logger('FacebookAuth');

export interface FacebookAuthRequestLog {
  facebookUserId: string;
  firebaseUid: string | null;
  email: string | null;
  displayName: string | null;
  accessTokenPresent: boolean;
  accessTokenLength: number;
  accessTokenPrefix: string | null;
  firebaseIdTokenPresent: boolean;
  pictureUrlPresent: boolean;
  linkToUserId: string | null;
}

export function buildRequestLog(
  dto: FacebookAuthDto,
  linkToUserId?: string,
): FacebookAuthRequestLog {
  const token = dto.accessToken?.trim() ?? '';
  return {
    facebookUserId: dto.facebookUserId,
    firebaseUid: dto.firebaseUid ?? null,
    email: dto.email ?? null,
    displayName: dto.name ?? null,
    accessTokenPresent: token.length > 0,
    accessTokenLength: token.length,
    accessTokenPrefix: token.length >= 8 ? `${token.slice(0, 6)}…` : null,
    firebaseIdTokenPresent: Boolean(dto.firebaseIdToken?.trim()),
    pictureUrlPresent: Boolean(dto.pictureUrl),
    linkToUserId: linkToUserId ?? null,
  };
}

export function logFacebookAuthRequest(log: FacebookAuthRequestLog): void {
  logger.log({ phase: 'request', ...log }, 'POST /auth/facebook — incoming payload (token not logged)');
}

export function logFacebookAuthStep(
  step: string,
  detail: Record<string, unknown> = {},
): void {
  logger.log({ phase: 'step', step, ...detail }, `Facebook auth step: ${step}`);
}

export function logFacebookAuthDb(operation: string, detail: Record<string, unknown> = {}): void {
  logger.log({ phase: 'database', operation, ...detail }, `Facebook auth DB: ${operation}`);
}

export function logFacebookAuthJwt(detail: Record<string, unknown>): void {
  logger.log({ phase: 'jwt', ...detail }, 'Facebook auth JWT issued');
}

export function logFacebookAuthError(
  step: string,
  err: unknown,
  extra: Record<string, unknown> = {},
): void {
  const error = err instanceof Error ? err : new Error(String(err));
  logger.error(
    {
      phase: 'error',
      step,
      message: error.message,
      stack: error.stack,
      ...extra,
    },
    `Facebook auth failed at step: ${step}`,
  );
}
