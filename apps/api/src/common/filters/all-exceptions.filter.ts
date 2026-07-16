import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
  PayloadTooLargeException,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { MulterError } from 'multer';
import { formatUploadLimitError, parseMetaApiError } from '@bulk-ads/shared';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let code: string | undefined;
    let details: Record<string, unknown> | undefined;

    if (exception instanceof MulterError) {
      code = exception.code;
      if (exception.code === 'LIMIT_FILE_SIZE') {
        status = HttpStatus.PAYLOAD_TOO_LARGE;
        message = 'File exceeds maximum size (images 100 MB, videos 2 GB).';
      } else if (exception.code === 'LIMIT_FILE_COUNT') {
        status = HttpStatus.PAYLOAD_TOO_LARGE;
        message = formatUploadLimitError('Too many files', { status: 413 });
      } else if (exception.code === 'LIMIT_UNEXPECTED_FILE') {
        status = HttpStatus.BAD_REQUEST;
        message = formatUploadLimitError(exception.message);
      } else {
        status = HttpStatus.BAD_REQUEST;
        message = formatUploadLimitError(exception.message);
      }
    } else if (
      exception instanceof PayloadTooLargeException ||
      (exception instanceof Error &&
        (/payload too large|entity too large|request entity too large/i.test(exception.message) ||
          (exception as NodeJS.ErrnoException).code === 'LIMIT_FILE_SIZE'))
    ) {
      status = HttpStatus.PAYLOAD_TOO_LARGE;
      code = 'PAYLOAD_TOO_LARGE';
      message = formatUploadLimitError(exception.message, { status: 413 });
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const obj = body as Record<string, unknown>;
        const raw = obj.message;
        message = Array.isArray(raw) ? raw.join('. ') : String(raw ?? exception.message);
        if (obj.code) code = String(obj.code);
        if (obj.details) details = obj.details as Record<string, unknown>;
      } else {
        message = exception.message;
      }
      if (status === HttpStatus.PAYLOAD_TOO_LARGE) {
        message = formatUploadLimitError(message, { status: 413 });
        code = code ?? 'PAYLOAD_TOO_LARGE';
      } else {
        message = formatUploadLimitError(message, { status }) || message;
      }
    } else if (exception instanceof Error) {
      const friendly = parseMetaApiError(exception);
      if (friendly.title !== 'Error' && (friendly.code || friendly.title !== 'Meta API error')) {
        status = (friendly as { status?: number }).status ?? HttpStatus.BAD_REQUEST;
        message = friendly.fix
          ? `${friendly.title}: ${friendly.message} — ${friendly.fix}`
          : `${friendly.title}: ${friendly.message}`;
        code = friendly.code != null ? String(friendly.code) : 'META_API_ERROR';
        details = friendly.details;
      } else if (exception.message.includes('Redis') || exception.message.includes('Bull')) {
        status = HttpStatus.SERVICE_UNAVAILABLE;
        message = 'Queue service unavailable. Retry in a moment or contact support.';
        code = 'QUEUE_UNAVAILABLE';
      } else {
        message = exception.message || message;
        code = 'INTERNAL_ERROR';
      }
    }

    const logPayload = {
      path: request.url,
      method: request.method,
      status,
      code,
      message,
      userId: (request as Request & { user?: { id?: string } }).user?.id,
    };

    if (status >= 500) {
      this.logger.error({ ...logPayload, stack: exception instanceof Error ? exception.stack : undefined });
    } else {
      this.logger.warn(logPayload);
    }

    response.status(status).json({
      success: false,
      statusCode: status,
      code: code ?? HttpStatus[status],
      message,
      error: code ?? HttpStatus[status],
      path: request.url,
      timestamp: new Date().toISOString(),
      ...(details ? { details } : {}),
    });
  }
}
