import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { PrismaService } from '../../prisma/prisma.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private prisma: PrismaService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Health check' })
  async check() {
    try {
      const [{ version }] = await this.prisma.$queryRaw<{ version: string }[]>`SELECT version()`;
      return {
        status: 'ok',
        database: version.toLowerCase().includes('postgresql') ? 'postgresql' : 'unknown',
        timestamp: new Date().toISOString(),
      };
    } catch {
      return { status: 'degraded', timestamp: new Date().toISOString() };
    }
  }
}
