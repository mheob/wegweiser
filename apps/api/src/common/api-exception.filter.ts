import {
	type ArgumentsHost,
	Catch,
	type ExceptionFilter,
	HttpException,
	HttpStatus,
	Logger,
} from '@nestjs/common';
import type { ApiError, ApiErrorCode } from '@wegweiser/shared';
import type { Response } from 'express';

import { ApiCodeException } from '#/common/api-error';
import { logError } from '#/common/error-log';

// Every other HTTP status keeps its code with `request_failed`.
const ERROR_CODES = new Map<number, ApiErrorCode>([
	[HttpStatus.BAD_REQUEST, 'invalid_request'],
	[HttpStatus.UNAUTHORIZED, 'unauthenticated'],
	[HttpStatus.FORBIDDEN, 'forbidden'],
	[HttpStatus.NOT_FOUND, 'not_found'],
]);

/**
 * Turns every error into a JSON body `{ error: '<code>' }`. Messages never reach the client: they
 * may echo input (validation) or reveal internals. An `ApiCodeException` brings its own code.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
	private readonly logger = new Logger(ApiExceptionFilter.name);

	public catch(exception: unknown, host: ArgumentsHost): void {
		const response = host.switchToHttp().getResponse<Response>();
		const [status, body] = this.toResponse(exception);
		response.status(status).json(body);
	}

	private toResponse(exception: unknown): [number, ApiError] {
		if (exception instanceof ApiCodeException) {
			return [exception.getStatus(), { error: exception.code }];
		}
		if (exception instanceof HttpException) {
			const status = exception.getStatus();
			return [status, { error: ERROR_CODES.get(status) ?? 'request_failed' }];
		}
		// Never the message or the stack as it is: both can hold a query's parameters.
		logError(this.logger, 'Unexpected error', exception);
		return [HttpStatus.INTERNAL_SERVER_ERROR, { error: 'internal_error' }];
	}
}
