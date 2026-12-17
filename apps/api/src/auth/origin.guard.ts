import {
	type CanActivate,
	type ExecutionContext,
	HttpStatus,
	Inject,
	Injectable,
} from '@nestjs/common';
import type { Request } from 'express';

import { ApiCodeException } from '#/common/api-error';
import { APP_CONFIG, type AppConfig } from '#/config';

/** Methods that change nothing; every other method is a write. */
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** `Sec-Fetch-Site` values of a request the app itself, or the person directly, started. */
const OWN_FETCH_SITES = new Set(['same-origin', 'none']);

/**
 * Refuses writes from other sites on every Nest route, `@Public()` ones included, with 403
 * `forbidden`. A write passes when its `Origin` is the app's origin, or, without `Origin`, when
 * `Sec-Fetch-Site` says the app or the person started it. A write with neither header is refused:
 * session cookies only come from a browser, and a browser sends one of them.
 *
 * Better Auth's routes below `/api/auth` never reach Nest's guards; Better Auth checks their origin
 * itself.
 */
@Injectable()
export class OriginGuard implements CanActivate {
	public constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

	public canActivate(context: ExecutionContext): boolean {
		const request = context.switchToHttp().getRequest<Request>();
		if (READ_METHODS.has(request.method)) return true;
		const { origin } = request.headers;
		const fetchSite = request.headers['sec-fetch-site'];
		const allowed =
			origin === undefined
				? typeof fetchSite === 'string' && OWN_FETCH_SITES.has(fetchSite)
				: origin === this.config.appOrigin;
		if (!allowed) throw new ApiCodeException(HttpStatus.FORBIDDEN, 'forbidden');
		return true;
	}
}
