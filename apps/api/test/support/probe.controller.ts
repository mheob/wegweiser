import {
	Body,
	Controller,
	ForbiddenException,
	Get,
	Post,
	UnauthorizedException,
} from '@nestjs/common';
import { z } from 'zod';

import { Public } from '#/auth/decorators';

const echoSchema = z.object({ name: z.string().min(1) });
type Echo = z.infer<typeof echoSchema>;

/** A secret in the message of an error, as Drizzle puts the parameters of a query there. */
export const PROBE_SECRET = 'beispiel-geheimnis-0815';

/** Test-only routes below `/api/probe` that fail on purpose or validate a body. */
// Public: these routes test the body parsers and the error filter, not the sign-in.
@Public()
@Controller('probe')
export class ProbeController {
	@Get('fail')
	public fail(): never {
		throw new Error('boom');
	}

	@Get('fail-with-secret')
	public failWithSecret(): never {
		// The last line of the message looks like a frame of the stack.
		const message = `Failed query: select 1\nparams: ${PROBE_SECRET}\n    at ${PROBE_SECRET} (/b.js:1:1)`;
		throw new Error(message, { cause: Object.assign(new Error(PROBE_SECRET), { code: '23505' }) });
	}

	@Get('unauthorized')
	public unauthorized(): never {
		throw new UnauthorizedException();
	}

	@Get('forbidden')
	public forbidden(): never {
		throw new ForbiddenException();
	}

	@Post('echo')
	public echo(@Body({ schema: echoSchema }) body: Echo): Echo {
		return body;
	}
}
