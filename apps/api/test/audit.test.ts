import type { AuditData } from '@wegweiser/shared';
import { asc, sql } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { AUDIT_AMOUNT_FIELDS, redactAmounts } from '#/audit/audit-actions';
import { type NewAuditEntry, appendAudit } from '#/db/audit';
import { DB, type Db } from '#/db/client';
import { auditEntries } from '#/db/schema';
import { asOwner, failureOf } from '#test/db-roles';
import { createTestApp, type TestApp } from '#test/test-app';

const SUBJECT = { id: '00000000-0000-4000-8000-000000000001', type: 'user' } as const;
const INVITED: NewAuditEntry<'user.invited'> = {
	action: 'user.invited',
	actorId: null,
	data: { roles: ['board'] },
	subject: SUBJECT,
};

describe('audit history', () => {
	let app: TestApp | undefined;

	async function start(): Promise<Db> {
		app = await createTestApp();
		return app.get<Db>(DB);
	}

	afterEach(async () => {
		await app?.close();
		app = undefined;
	});

	it('appends with database time and rising ids', async () => {
		const db = await start();
		const first = await appendAudit(db, INVITED);
		const second = await appendAudit(db, INVITED);
		const rows = await db.select().from(auditEntries).orderBy(asc(auditEntries.id));

		expect(rows.map((row: Readonly<{ id: bigint }>) => String(row.id))).toStrictEqual([
			first,
			second,
		]);
		expect(BigInt(second)).toBeGreaterThan(BigInt(first));
		expect(Math.abs(rows[0].occurredAt.getTime() - Date.now())).toBeLessThan(60_000);
	});

	it('refuses data that does not match the action', async () => {
		const db = await start();
		// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- wrong on purpose
		const data = { roles: ['mayor'] } as unknown as AuditData<'user.invited'>;

		await expect(appendAudit(db, { ...INVITED, data })).rejects.toThrow(/roles/u);
		await expect(db.$count(auditEntries)).resolves.toBe(0);
	});

	it('a correction needs a reason', async () => {
		const db = await start();
		const correctsId = await appendAudit(db, INVITED);
		const correction = { ...INVITED, correctsId };

		await expect(appendAudit(db, correction)).rejects.toThrow('A correction needs a reason');

		await appendAudit(db, { ...correction, reason: 'Falsche Rolle eingetragen' });
		const rows = await db.select().from(auditEntries).orderBy(asc(auditEntries.id));

		expect(rows).toHaveLength(2);
		expect(rows[1]).toMatchObject({
			correctsId: BigInt(correctsId),
			reason: 'Falsche Rolle eingetragen',
		});
	});

	it('the app role cannot change entries', async () => {
		const db = await start();
		await appendAudit(db, INVITED);

		await expect(
			failureOf(async () => db.execute(sql`update audit_entries set reason = 'x'`)),
		).resolves.toContain('permission denied');
		await expect(
			failureOf(async () => db.execute(sql`delete from audit_entries`)),
		).resolves.toContain('permission denied');
	});

	it('the owner cannot change entries either', async () => {
		const db = await start();
		await appendAudit(db, INVITED);
		const change = async (): Promise<unknown> =>
			db.execute(sql`update audit_entries set reason = 'x'`);

		await expect(asOwner(db, async () => failureOf(change))).resolves.toContain('append-only');
	});
});

describe(redactAmounts, () => {
	it('drops amount fields without amounts.read', () => {
		const data = { amount: 1200, note: 'Angebot' };

		expect(redactAmounts(data, ['amount'], false)).toStrictEqual({ note: 'Angebot' });
		expect(redactAmounts(data, ['amount'], true)).toStrictEqual(data);
	});

	it('drops both sides of a changed amount', () => {
		const data = { after: 123_456, before: null, field: SUBJECT.id };

		expect(redactAmounts(data, AUDIT_AMOUNT_FIELDS['task.amount_changed'], false)).toStrictEqual({
			field: SUBJECT.id,
		});
	});
});
