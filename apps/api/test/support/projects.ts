import { API_PATHS, createdResponseSchema } from '@wegweiser/shared';

import type { TestApp } from '#test/test-app';
import { write } from '#test/users';

const CREATED = 201;

/**
 * Creates a project through the api.
 *
 * @param app - The app under test.
 * @param cookie - The session of an admin.
 * @param name - The project's name.
 * @returns The project's id.
 * @throws {Error} When the api refuses.
 */
export async function createProject(app: TestApp, cookie: string, name: string): Promise<string> {
	const res = await write(app, cookie, ['post', API_PATHS.projects]).send({ name });
	if (res.status !== CREATED) throw new Error(`Creating a project answered ${String(res.status)}`);
	return createdResponseSchema.parse(res.body).id;
}
