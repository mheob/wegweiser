/* oxlint-disable eslint/max-classes-per-file -- the middleware only guards this controller */
import {
	Controller,
	HttpCode,
	HttpStatus,
	Inject,
	Injectable,
	type NestMiddleware,
	Param,
	Put,
	Req,
} from '@nestjs/common';
import type { ApiError, ApiErrorCode } from '@wegweiser/shared';
import type { NextFunction, Request, Response } from 'express';

import { CurrentPrincipal } from '#/auth/decorators';
import type { Principal } from '#/auth/principal';
import { ApiCodeException } from '#/common/api-error';
import { DiskStorage, type SaveResult } from '#/storage/disk-storage';
import { FILE_STORAGE, type FileStorage } from '#/storage/file-storage';

const NOT_FOUND: ApiError = { error: 'not_found' };

const REFUSALS: Readonly<Record<Exclude<SaveResult, 'stored'>, [HttpStatus, ApiErrorCode]>> = {
	exists: [HttpStatus.CONFLICT, 'request_failed'],
	too_large: [HttpStatus.PAYLOAD_TOO_LARGE, 'request_failed'],
	too_small: [HttpStatus.BAD_REQUEST, 'invalid_request'],
};

/**
 * Only the disk storage takes uploads through the app. With any other storage, or none, the route
 * answers like one that does not exist, before the guards.
 */
@Injectable()
export class DiskStorageOnly implements NestMiddleware {
	public constructor(@Inject(FILE_STORAGE) private readonly storage: FileStorage | null) {}

	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Express's request and response
	public use(_request: Request, response: Response, next: NextFunction): void {
		if (this.storage instanceof DiskStorage) {
			next();
			return;
		}
		response.status(HttpStatus.NOT_FOUND).json(NOT_FOUND);
	}
}

@Controller('uploads')
export class UploadsController {
	public constructor(@Inject(FILE_STORAGE) private readonly storage: FileStorage | null) {}

	/**
	 * Takes the raw bytes of one file. No body parser reads this path (`body-limit.ts`): the size the
	 * token was signed for is the limit.
	 *
	 * @param token - What may be uploaded, signed by `uploadTarget`.
	 * @param request - The request, whose body is the file.
	 * @param principal - The signed-in person.
	 * @throws {ApiCodeException} 403 for a token that is altered, expired or another person's, 413 or
	 *   400 for more or fewer bytes than signed, 409 when the file is there already.
	 */
	@Put(':token')
	@HttpCode(HttpStatus.NO_CONTENT)
	public async upload(
		@Param('token') token: string,
		@Req() request: Request,
		@CurrentPrincipal() principal: Principal,
	): Promise<void> {
		// `DiskStorageOnly` has answered already otherwise.
		if (!(this.storage instanceof DiskStorage))
			throw new TypeError('Upload without a disk storage');
		const claim = this.storage.claimOf(token);
		if (claim === null || claim.userId !== principal.userId) {
			request.resume();
			throw new ApiCodeException(HttpStatus.FORBIDDEN, 'forbidden');
		}
		const result = await this.save(this.storage, claim.key, claim.size, request);
		if (result === 'stored') return;
		// The rest of the body is read and dropped, so the client gets the answer.
		request.resume();
		throw new ApiCodeException(...REFUSALS[result]);
	}

	// oxlint-disable-next-line max-params -- where, what, how much and the bytes
	private async save(
		storage: DiskStorage,
		key: string,
		size: number,
		request: Request,
	): Promise<SaveResult> {
		try {
			return await storage.save(key, size, request);
		} catch (error) {
			// A dropped connection is no error of the app: fewer bytes arrived than announced.
			if (request.destroyed && !request.complete) return 'too_small';
			// The disk failed: the rest is read and dropped here too.
			request.resume();
			throw error;
		}
	}
}
