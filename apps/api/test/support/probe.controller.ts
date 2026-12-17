import { Body, Controller, Get, Post } from '@nestjs/common';
import { z } from 'zod';

const echoSchema = z.object({ name: z.string().min(1) });
type Echo = z.infer<typeof echoSchema>;

/** Test-only routes below `/api/probe` that fail on purpose or validate a body. */
@Controller('probe')
export class ProbeController {
	@Get('fail')
	public fail(): never {
		throw new Error('boom');
	}

	@Post('echo')
	public echo(@Body({ schema: echoSchema }) body: Echo): Echo {
		return body;
	}
}
