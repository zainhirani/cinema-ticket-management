import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import type { ApiErrorBody } from '../../contracts';

/**
 * Translates every thrown error into the shared {@link ApiErrorBody} envelope so
 * clients get a consistent, typed shape. Also maps known Prisma errors — most
 * importantly the P2002 unique-constraint violation from our partial unique
 * index, which is the last-line defense against double booking — to 409.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    const body = this.toErrorBody(exception);

    if (body.statusCode >= 500) {
      this.logger.error(
        `${req.method} ${req.url} -> ${body.statusCode}: ${body.message}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    } else {
      this.logger.warn(`${req.method} ${req.url} -> ${body.statusCode}: ${body.message}`);
    }

    res.status(body.statusCode).json(body);
  }

  private toErrorBody(exception: unknown): ApiErrorBody {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      if (typeof response === 'string') {
        return { statusCode: status, error: exception.name, message: response };
      }
      const r = response as Record<string, unknown>;
      return {
        statusCode: status,
        error: (r.error as string) ?? exception.name,
        message: this.normalizeMessage(r.message),
        details: r.details as ApiErrorBody['details'],
      };
    }

    // Prisma: unique constraint (double-book backstop) -> 409
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        return {
          statusCode: HttpStatus.CONFLICT,
          error: 'SeatConflict',
          message: 'One or more requested seats are already reserved.',
        };
      }
      if (exception.code === 'P2025') {
        return {
          statusCode: HttpStatus.NOT_FOUND,
          error: 'NotFound',
          message: 'The requested record was not found.',
        };
      }
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'InternalServerError',
      message: 'An unexpected error occurred.',
    };
  }

  private normalizeMessage(message: unknown): string {
    if (Array.isArray(message)) return message.join('; ');
    if (typeof message === 'string') return message;
    return 'Error';
  }
}
