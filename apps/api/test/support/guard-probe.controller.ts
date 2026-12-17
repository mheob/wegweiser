import { Controller, Get, Post } from '@nestjs/common';

import {
	AllowDuringSetup,
	CurrentPrincipal,
	Public,
	RequireAppPermission,
} from '#/auth/decorators';
import type { Principal } from '#/auth/principal';

/** What the probe routes answer when the guards let a request through. */
interface Passed {
	readonly passed: true;
}

const PASSED: Passed = { passed: true };

/** Test-only routes below `/api/guard-probe`, one for each rule of the origin and session guards. */
@Controller('guard-probe')
export class GuardProbeController {
	// Public: stands for the routes that answer before sign-in (health, auth options).
	@Public()
	@Get('open')
	public open(): Passed {
		return PASSED;
	}

	@Get('closed')
	public closed(@CurrentPrincipal() principal: Principal): Principal {
		return principal;
	}

	// Open during setup: stands for `/api/me` and creating a password.
	@AllowDuringSetup()
	@Get('setup')
	public setup(): Passed {
		return PASSED;
	}

	@RequireAppPermission('users.manage')
	@Get('admin')
	public admin(): Passed {
		return PASSED;
	}

	@Post('closed')
	public write(): Passed {
		return PASSED;
	}

	// Public: shows that the origin check covers public routes as well.
	@Public()
	@Post('public')
	public publicWrite(): Passed {
		return PASSED;
	}
}
