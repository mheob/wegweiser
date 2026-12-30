import type { IncomingMessage } from 'node:http';

import type { NextFunction, Request, Response } from 'express';

/** The largest request body the API accepts (100 KiB): Nest's body parsers and Better Auth alike. */
const MAX_BODY_BYTES = 102_400;

const PAYLOAD_TOO_LARGE = 413;

// Uploads are raw files with a limit of their own (`storage/uploads.controller.ts`). Without regard
// to case, as Express matches its routes.
const UPLOAD_PATH = /^\/api\/uploads\//iu;

/**
 * Which requests one of Nest's body parsers reads: those of its media type, but never an upload,
 * whatever it claims to be.
 *
 * @param mediaType - The parser's media type.
 * @returns The parser's `type` option.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Node's request
function parsedBodies(mediaType: string): (request: IncomingMessage) => boolean {
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Node's request
	return (request) => {
		if (UPLOAD_PATH.test(request.url ?? '')) return false;
		const [declared] = (request.headers['content-type'] ?? '').split(';', 1);
		return declared.trim().toLowerCase() === mediaType;
	};
}

/**
 * Answers 413 in Better Auth's error format `{ code, message }`, as every answer below `/api/auth`
 * (the Nest routes answer `{ error }`). The rest of the body is read and dropped, so the client gets
 * the answer and the connection stays usable.
 *
 * @param request - The refused request.
 * @param response - Its response.
 */
function refuse(request: Request, response: Response): void {
	request.resume();
	response
		.status(PAYLOAD_TOO_LARGE)
		.json({ code: 'PAYLOAD_TOO_LARGE', message: 'Payload Too Large' });
}

/**
 * Reads a body without `Content-Length` (`Transfer-Encoding: chunked`) up to `MAX_BODY_BYTES`.
 * Better Auth then takes the consumed request's `body` instead of reading the stream (better-call's
 * `getRequest`), the way it does behind a body parser.
 *
 * @param request - The request, not read yet.
 * @param response - Its response.
 * @param next - Continues with Better Auth.
 */
function readChunkedBody(request: Request, response: Response, next: NextFunction): void {
	const chunks: Buffer[] = [];
	let size = 0;
	const onEnd = (): void => {
		// Like better-call, which reads no body without a `Content-Type`.
		if (size > 0 && request.headers['content-type'] !== undefined) {
			request.body = Buffer.concat(chunks).toString('utf8');
		}
		next();
	};
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a chunk of the request stream
	const onData = (chunk: Buffer): void => {
		size += chunk.length;
		if (size <= MAX_BODY_BYTES) {
			chunks.push(chunk);
			return;
		}
		request.off('data', onData);
		request.off('end', onEnd);
		refuse(request, response);
	};
	request.on('data', onData);
	request.once('end', onEnd);
}

/**
 * Keeps bodies over `MAX_BODY_BYTES` away from Better Auth, which reads its request bodies itself and
 * has no limit of its own. Mount it in front of Better Auth's handler.
 *
 * @param request - A request below `/api/auth`.
 * @param response - Its response.
 * @param next - Continues with Better Auth.
 */
function limitAuthBody(request: Request, response: Response, next: NextFunction): void {
	const declared = request.headers['content-length'];
	// Node's HTTP parser ends a body at its declared length, so the declared length is the size.
	if (declared !== undefined && Number(declared) > MAX_BODY_BYTES) {
		refuse(request, response);
		return;
	}
	// A declared body is within the limit, and without either header an HTTP/1.1 request has no body.
	const chunked = request.headers['transfer-encoding'] !== undefined;
	if (declared !== undefined || !chunked || request.readableEnded) {
		next();
		return;
	}
	readChunkedBody(request, response, next);
}

export { MAX_BODY_BYTES, limitAuthBody, parsedBodies };
