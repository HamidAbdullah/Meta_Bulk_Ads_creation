import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { TokenEncryptionService } from '../../common/services/token-encryption.service';
import { UpsertMetaAppSettingsDto } from './dto/meta-app-settings.dto';

export interface MetaAppCredentials {
  appId: string;
  appSecret: string;
}

@Injectable()
export class MetaAppCredentialsService {
  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private encryption: TokenEncryptionService,
  ) {}

  resolveFromEnv(): MetaAppCredentials | undefined {
    const appId = this.config.get<string>('META_APP_ID')?.trim();
    const appSecret = this.config.get<string>('META_APP_SECRET')?.trim();
    if (appId && appSecret) {
      return { appId, appSecret };
    }
    return undefined;
  }

  async resolveForUser(userId: string): Promise<MetaAppCredentials> {
    const row = await this.prisma.userMetaAppSettings.findUnique({ where: { userId } });
    if (row?.metaAppId && row.metaAppSecretEncrypted) {
      return {
        appId: row.metaAppId,
        appSecret: this.encryption.decrypt(row.metaAppSecretEncrypted),
      };
    }

    const appId = this.config.get<string>('META_APP_ID')?.trim();
    const appSecret = this.config.get<string>('META_APP_SECRET')?.trim();
    if (appId && appSecret) {
      return { appId, appSecret };
    }

    throw new BadRequestException(
      'Meta App ID and App Secret are required. Add them under Meta connection → Meta app credentials.',
    );
  }

  async getSettings(userId: string) {
    const row = await this.prisma.userMetaAppSettings.findUnique({ where: { userId } });
    const envAppId = this.config.get<string>('META_APP_ID')?.trim() ?? null;
    const envHasSecret = Boolean(this.config.get<string>('META_APP_SECRET')?.trim());

    return {
      metaAppId: row?.metaAppId ?? envAppId,
      hasUserCredentials: Boolean(row),
      hasSecret: Boolean(row?.metaAppSecretEncrypted) || envHasSecret,
      source: row ? ('user' as const) : envAppId && envHasSecret ? ('environment' as const) : ('none' as const),
      firebaseNote:
        'Use the same App ID in Firebase Authentication → Facebook provider when using Facebook login.',
    };
  }

  async upsert(userId: string, dto: UpsertMetaAppSettingsDto) {
    const existing = await this.prisma.userMetaAppSettings.findUnique({ where: { userId } });

    let secretEncrypted: string;
    if (dto.metaAppSecret?.trim()) {
      secretEncrypted = this.encryption.encrypt(dto.metaAppSecret.trim());
    } else if (existing?.metaAppSecretEncrypted) {
      secretEncrypted = existing.metaAppSecretEncrypted;
    } else {
      throw new BadRequestException('App Secret is required for the first save.');
    }

    await this.prisma.userMetaAppSettings.upsert({
      where: { userId },
      update: {
        metaAppId: dto.metaAppId.trim(),
        metaAppSecretEncrypted: secretEncrypted,
      },
      create: {
        userId,
        metaAppId: dto.metaAppId.trim(),
        metaAppSecretEncrypted: secretEncrypted,
      },
    });

    return this.getSettings(userId);
  }
}
