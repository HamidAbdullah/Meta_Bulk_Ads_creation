import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class MetaImageCacheService {
  private readonly logger = new Logger(MetaImageCacheService.name);

  constructor(private prisma: PrismaService) {}

  contentHash(buffer: Buffer): string {
    return createHash('sha256').update(buffer).digest('hex');
  }

  async lookup(
    organizationId: string,
    metaAccountId: string,
    buffer: Buffer,
  ): Promise<string | null> {
    const normalizedAccount = metaAccountId.replace(/^act_/, '');
    const contentHash = this.contentHash(buffer);
    const hit = await this.prisma.metaImageCache.findUnique({
      where: {
        organizationId_metaAccountId_contentHash: {
          organizationId,
          metaAccountId: normalizedAccount,
          contentHash,
        },
      },
    });
    if (hit) {
      this.logger.debug(
        { organizationId, metaAccountId: normalizedAccount, contentHash: contentHash.slice(0, 12) },
        'Meta image cache hit — skipping upload',
      );
      return hit.metaImageHash;
    }
    return null;
  }

  async store(
    organizationId: string,
    metaAccountId: string,
    buffer: Buffer,
    metaImageHash: string,
    filename?: string,
  ): Promise<void> {
    const normalizedAccount = metaAccountId.replace(/^act_/, '');
    const contentHash = this.contentHash(buffer);
    await this.prisma.metaImageCache.upsert({
      where: {
        organizationId_metaAccountId_contentHash: {
          organizationId,
          metaAccountId: normalizedAccount,
          contentHash,
        },
      },
      update: { metaImageHash, filename, uploadedAt: new Date() },
      create: {
        organizationId,
        metaAccountId: normalizedAccount,
        contentHash,
        metaImageHash,
        filename,
      },
    });
  }

  async stats(organizationId?: string): Promise<{ entries: number }> {
    const count = await this.prisma.metaImageCache.count({
      where: organizationId ? { organizationId } : undefined,
    });
    return { entries: count };
  }
}
