import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

@Injectable()
export class TokenEncryptionService implements OnModuleInit {
  private key!: Buffer;

  constructor(private config: ConfigService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'production') {
      const secret = this.config.get<string>('TOKEN_ENCRYPTION_KEY')?.trim();
      if (!secret || secret.length < 32) {
        throw new Error(
          'TOKEN_ENCRYPTION_KEY must be at least 32 characters in production.',
        );
      }
      this.key = scryptSync(secret, 'bulk-ads-token-salt', 32);
      return;
    }

    const secret = this.config.get<string>('TOKEN_ENCRYPTION_KEY')?.trim();
    if (!secret || secret.length < 32) {
      const fallback = this.config.get<string>('JWT_SECRET', 'dev-only-change-me-in-production');
      this.key = scryptSync(fallback, 'bulk-ads-token-salt', 32);
      return;
    }
    this.key = scryptSync(secret, 'bulk-ads-token-salt', 32);
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv(ALGORITHM, this.key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, encrypted]).toString('base64');
  }

  decrypt(ciphertext: string): string {
    const buf = Buffer.from(ciphertext, 'base64');
    const iv = buf.subarray(0, IV_LENGTH);
    const tag = buf.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
    const data = buf.subarray(IV_LENGTH + TAG_LENGTH);
    const decipher = createDecipheriv(ALGORITHM, this.key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  }
}
