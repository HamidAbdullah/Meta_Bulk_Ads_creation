import { Injectable } from '@nestjs/common';
import { LogLevel } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class JobLogService {
  constructor(private prisma: PrismaService) {}

  async log(
    uploadJobId: string,
    message: string,
    options?: {
      level?: LogLevel;
      category?: string;
      metadata?: Record<string, unknown>;
    },
  ) {
    return this.prisma.jobLog.create({
      data: {
        uploadJobId,
        message,
        level: options?.level ?? LogLevel.INFO,
        category: options?.category,
        metadata: options?.metadata as object | undefined,
      },
    });
  }
}
