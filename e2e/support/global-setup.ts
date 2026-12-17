import { resetClientAddresses } from '#support/clients';

/** Runs once before all projects: every client address is free again. */
export default async function globalSetup(): Promise<void> {
	await resetClientAddresses();
}
