import type { APIRequestContext } from '@playwright/test';
import { API_PATHS, type MeResponse, hasAppPermission, meResponseSchema } from '@wegweiser/shared';

import { exampleEmail, expect, newPersonRequest, test } from '#support/fixtures';
import { invitePerson, listPeople, setUpByApi, writeHeaders } from '#support/people';

// Runs in the project `last-admin`, after `desktop` and `phone`: for a moment the first admin gives up
// the admin role and the other admins of the run are deactivated, which no other test could stand.

const PASSWORD = 'Beispiel-Passwort-für-Tests';

/**
 * @param request - An API client with a session.
 * @returns The signed-in person.
 */
async function me(request: APIRequestContext): Promise<MeResponse> {
	const response = await request.get(API_PATHS.me);
	return meResponseSchema.parse(await response.json());
}

/** An admin of this test with their API client. */
interface Admin {
	readonly client: APIRequestContext;
	readonly email: string;
}

test('two admins who deactivate each other at once leave one admin', async ({
	baseURL,
	playwright,
	request,
}, testInfo) => {
	const headers = writeHeaders(baseURL);
	const firstAdmin = await me(request);
	const admins: Admin[] = [];
	for (const name of ['Max Muster', 'Paula Probe']) {
		const email = exampleEmail(testInfo, name.toLowerCase().replace(' ', '.'), 'last-admin');
		const link = await invitePerson(request, baseURL, { email, name, roles: ['admin'] });
		const client = await newPersonRequest(playwright);
		await setUpByApi(client, { baseURL, link, password: PASSWORD });
		admins.push({ client, email });
	}
	const people = await listPeople(request);
	const [a, b] = admins.map((admin) => {
		const person = people.find((entry) => entry.email === admin.email);
		if (person === undefined) throw new Error('An admin of this test is missing in the list');
		return { client: admin.client, email: admin.email, id: person.id };
	});
	if (a === undefined || b === undefined) throw new Error('This test needs two admins');

	// Exactly two active admins: the other tests' admins are deactivated, and the first admin keeps
	// only the role Beirat until the end of the test.
	for (const person of people) {
		const own = [firstAdmin.id, a.id, b.id].includes(person.id);
		if (!own && person.state === 'active' && hasAppPermission(person.roles, 'users.manage')) {
			const response = await request.post(`${API_PATHS.users}/${person.id}/deactivate`, {
				headers,
			});

			expect(response.status(), 'deactivating another admin').toBe(204);
		}
	}
	const demoted = await request.put(`${API_PATHS.users}/${firstAdmin.id}/roles`, {
		data: { roles: ['board'] },
		headers,
	});

	expect(demoted.status()).toBe(204);

	try {
		// Several requests at once first, so that the HTTP connections and the API's database
		// connections are open and both deactivations start together: without this, they overlapped
		// less often. The race stays a race: a test run without the lock fails about every second time.
		await Promise.all([a, b, a, b, a, b].map(async ({ client }) => client.get(API_PATHS.me)));
		const responses = await Promise.all([
			a.client.post(`${API_PATHS.users}/${b.id}/deactivate`, { headers }),
			b.client.post(`${API_PATHS.users}/${a.id}/deactivate`, { headers }),
		]);
		const statuses = responses
			.map((response) => response.status())
			.toSorted((left, right) => left - right);

		// Without the lock both could count two admins before their change, and both would pass.
		expect(statuses, 'one deactivation passes, the other keeps the last admin').toStrictEqual([
			204, 409,
		]);

		const refused = responses.find((response) => response.status() === 409);

		expect(await refused?.json()).toStrictEqual({ error: 'last_admin' });
	} finally {
		// The admin who is left gives the first admin the role back.
		let restored = false;
		for (const { client } of [a, b]) {
			if (restored) break;
			const response = await client.put(`${API_PATHS.users}/${firstAdmin.id}/roles`, {
				data: { roles: firstAdmin.roles },
				headers,
			});
			restored = response.ok();
		}
		await Promise.all([a.client.dispose(), b.client.dispose()]);
	}

	const restoredAdmin = await me(request);

	expect(restoredAdmin.permissions).toContain('users.manage');

	const after = await listPeople(request);
	const states = after
		.filter((person) => [a.id, b.id].includes(person.id))
		.map((person) => person.state)
		.toSorted();

	expect(states).toStrictEqual(['active', 'deactivated']);
});
