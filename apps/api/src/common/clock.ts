import { Global, Module } from '@nestjs/common';

/** Where code that decides by time (digest hour, retention periods, leases) reads the time. */
export interface Clock {
	readonly now: () => Date;
}

/** The time of the machine. */
export const systemClock: Clock = { now: () => new Date() };

/** Injection token for the app's `Clock`; tests replace it. */
export const CLOCK = Symbol('CLOCK');

@Global()
@Module({ exports: [CLOCK], providers: [{ provide: CLOCK, useValue: systemClock }] })
export class ClockModule {}
