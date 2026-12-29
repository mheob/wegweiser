import { randomUUID } from 'node:crypto';

import { HttpException } from '@nestjs/common';
import type { AccessLevel, Role } from '@wegweiser/shared';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import type { Principal } from '#/auth/principal';
import { DB, type Db } from '#/db/client';
import { projectPersonLevels, projectRoleLevels, projects } from '#/db/schema';
import { ProjectAccess } from '#/projects/project-access';
import { createProject } from '#test/projects';
import { createTestApp, type TestApp } from '#test/test-app';
import { createUser, signedIn } from '#test/users';

/**
 * @param app - The app under test.
 * @param roles - The roles of a new person.
 * @returns The person as the session guard would hand them on.
 */
async function principalWith(app: TestApp, roles: readonly Role[]): Promise<Principal> {
	const { id } = await createUser(app, { roles });
	return { roles, setupComplete: true, userId: id };
}

/**
 * @param run - Runs the check.
 * @returns The HTTP status it refused with, or the level it granted.
 */
async function outcome(
	run: () => Promise<{ readonly level: AccessLevel }>,
): Promise<AccessLevel | number> {
	try {
		const { level } = await run();
		return level;
	} catch (error) {
		const status: unknown = error instanceof HttpException ? error.getStatus() : undefined;
		if (typeof status !== 'number') throw error;
		return status;
	}
}

describe(ProjectAccess, () => {
	let app: TestApp | undefined;

	async function start(): Promise<{ access: ProjectAccess; app: TestApp; id: string }> {
		app = await createTestApp();
		const admin = await signedIn(app);
		const id = await createProject(app, admin.cookie, 'Beispielprojekt');
		return { access: app.get(ProjectAccess), app, id };
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it.each([
		[['admin'], 'manage'],
		[['board'], 'delete'],
		[['property_management'], 'write'],
		[['property_management', 'board'], 'delete'],
		[['house_staff'], 404],
		[['owner', 'resident'], 404],
	] as const)('gives %j the level %s in a new project', async (roles, expected) => {
		const { access, app: current, id } = await start();
		const principal = await principalWith(current, roles);

		await expect(outcome(async () => access.require(principal, id, 'read'))).resolves.toBe(
			expected,
		);
	});

	it('refuses a level below the needed one with 403', async () => {
		const { access, app: current, id } = await start();
		const principal = await principalWith(current, ['property_management']);

		await expect(outcome(async () => access.require(principal, id, 'write'))).resolves.toBe(
			'write',
		);
		await expect(outcome(async () => access.require(principal, id, 'delete'))).resolves.toBe(403);
	});

	it('raises the level by a person exception, and never lowers it', async () => {
		const { access, app: current, id } = await start();
		const db = current.get<Db>(DB);
		const staff = await principalWith(current, ['house_staff']);
		const board = await principalWith(current, ['board']);
		await db.insert(projectPersonLevels).values([
			{ level: 'comment', projectId: id, userId: staff.userId },
			{ level: 'read', projectId: id, userId: board.userId },
		]);

		await expect(outcome(async () => access.require(staff, id, 'read'))).resolves.toBe('comment');
		await expect(outcome(async () => access.require(board, id, 'read'))).resolves.toBe('delete');
	});

	it('gives an admin manage even without a row for the role', async () => {
		const { access, app: current, id } = await start();
		await current.get<Db>(DB).delete(projectRoleLevels).where(eq(projectRoleLevels.projectId, id));
		const admin = await principalWith(current, ['admin']);
		const board = await principalWith(current, ['board']);

		await expect(outcome(async () => access.require(admin, id, 'manage'))).resolves.toBe('manage');
		await expect(outcome(async () => access.require(board, id, 'read'))).resolves.toBe(404);
	});

	it.each([randomUUID(), 'not-a-uuid'])('answers 404 for the unknown project %s', async (other) => {
		const { access, app: current } = await start();
		const admin = await principalWith(current, ['admin']);

		await expect(outcome(async () => access.require(admin, other, 'read'))).resolves.toBe(404);
	});

	it('refuses only writes on an archived project, with 409', async () => {
		const { access, app: current, id } = await start();
		await current.get<Db>(DB).update(projects).set({ archivedAt: new Date() });
		const admin = await principalWith(current, ['admin']);
		const board = await principalWith(current, ['board']);
		const stranger = await principalWith(current, ['owner']);

		await expect(access.require(admin, id, 'manage')).resolves.toStrictEqual({
			archived: true,
			level: 'manage',
		});
		await expect(
			outcome(async () => access.require(admin, id, 'write', { write: true })),
		).resolves.toBe(409);
		// The level counts first: who may not write learns nothing about the archive from a write.
		await expect(
			outcome(async () => access.require(board, id, 'manage', { write: true })),
		).resolves.toBe(403);
		await expect(
			outcome(async () => access.require(stranger, id, 'read', { write: true })),
		).resolves.toBe(404);
	});
});
