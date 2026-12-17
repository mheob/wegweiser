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

/** Test-only routes below `/api/probe` that fail on purpose or validate a body. */
// Public: these routes test the body parsers and the error filter, not the sign-in.
@Public()
@Controller('probe')
export class ProbeController {
	@Get('fail')
	public fail(): never {
		throw new Error('boom');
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
