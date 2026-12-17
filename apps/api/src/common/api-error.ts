import { HttpException, type HttpStatus } from '@nestjs/common';
import type { ApiErrorCode } from '@wegweiser/shared';

/**
 * An error a route answers with its own code: `ApiExceptionFilter` sends `{ error: code }` with the
 * status. The code is the only text that reaches the client.
 */
export class ApiCodeException extends HttpException {
	public readonly code: ApiErrorCode;

	public constructor(status: HttpStatus, code: ApiErrorCode) {
		super(code, status);
		this.code = code;
	}
}
