import { assert, describe, expect, it } from 'vite-plus/test';

import { type Draft, FieldDraft } from '#/tasks/field-draft';

const same = (first: string, second: string): boolean => first === second;

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a field is mutable
function take(field: FieldDraft<string>, server: string): Draft<string> {
	const sent = field.take(server);
	assert(sent);
	return sent;
}

describe(FieldDraft, () => {
	it('shows the server value until the person types, and sends only a change', () => {
		const field = new FieldDraft(same);

		expect(field.shown('a')).toBe('a');
		expect(field.take('a')).toBeNull();

		field.edit('a');

		expect(field.take('a')).toBeNull();
	});

	it('sends a changed value once', () => {
		const field = new FieldDraft(same);
		field.edit('b');

		expect(field.take('a')?.value).toBe('b');
		expect(field.shown('a')).toBe('b');
		// Already on its way: leaving the field again sends nothing.
		expect(field.take('a')).toBeNull();
	});

	it('keeps the sent value over a load asked before the change', () => {
		const field = new FieldDraft(same);
		field.edit('b');
		field.succeeded(take(field, 'a'));
		field.loaded('a');

		expect(field.shown('a')).toBe('b');

		field.loaded('b');

		expect(field.shown('c')).toBe('c');
	});

	it('believes the server after two loads that do not show the change', () => {
		const field = new FieldDraft(same);
		field.edit('b');
		field.succeeded(take(field, 'a'));
		field.loaded('x');
		field.loaded('x');

		expect(field.shown('x')).toBe('x');
	});

	it('keeps what was typed after a refusal and sends it again', () => {
		const field = new FieldDraft(same);
		field.edit('b');
		field.refused(take(field, 'a'), 'request_failed');

		expect(field.shown('a')).toBe('b');
		expect(field.problem()).toBe('request_failed');
		expect(field.unsent()).toBeNull();
	});

	it('sends a refused value again when the field is left once more', () => {
		const field = new FieldDraft(same);
		field.edit('b');
		field.refused(take(field, 'a'), 'request_failed');

		expect(field.take('a')?.value).toBe('b');
		expect(field.problem()).toBeNull();
	});

	it('goes back to the server value after a refused choice', () => {
		const field = new FieldDraft(same, { keepsRefused: false });
		field.edit('b');
		field.refused(take(field, 'a'), 'forbidden');

		expect(field.shown('a')).toBe('a');
	});

	it('does not let an earlier answer replace a later change', () => {
		const field = new FieldDraft(same);
		field.edit('b');
		const first = take(field, 'a');
		field.edit('c');
		const second = take(field, 'a');
		field.succeeded(first);
		field.loaded('b');

		expect(field.shown('b')).toBe('c');

		field.succeeded(second);
		field.loaded('c');

		expect(field.shown('d')).toBe('d');
	});

	it('forgets a value that turned out not to be sendable', () => {
		const field = new FieldDraft(same);
		field.edit('b');
		field.take('a');
		field.invalid();
		field.edit('a');

		expect(field.take('a')).toBeNull();
		expect(field.problem()).toBeNull();
	});

	it('keeps what is typed or refused, not what is on its way or saved', () => {
		const field = new FieldDraft(same);

		expect(field.kept()).toBeNull();

		field.edit('b');

		expect(field.kept()?.value).toBe('b');

		const sent = take(field, 'a');

		expect(field.kept()).toBeNull();

		field.refused(sent, 'forbidden');

		expect(field.kept()?.value).toBe('b');

		field.succeeded(take(field, 'a'));

		expect(field.kept()).toBeNull();
	});

	it('sends the old value again when it differs from what is on its way', () => {
		const field = new FieldDraft(same);
		field.edit('b');
		field.take('a');
		field.edit('a');

		expect(field.take('a')?.value).toBe('a');
	});

	it('forgets what was typed, and shows what is on its way or saved', () => {
		const field = new FieldDraft(same);
		field.edit('b');
		field.take('a');
		field.invalid();
		field.drop();

		expect(field.problem()).toBeNull();
		expect(field.shown('a')).toBe('a');

		field.edit('b');
		const sent = take(field, 'a');
		field.edit('c');
		field.drop();

		expect(field.shown('a')).toBe('b');

		field.succeeded(sent);
		field.edit('c');
		field.drop();

		expect(field.shown('a')).toBe('b');
	});
});
