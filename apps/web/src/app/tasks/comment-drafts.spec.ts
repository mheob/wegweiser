import { TestBed } from '@angular/core/testing';
import { plainTextToRichText, type RichText } from '@wegweiser/shared';
import { assert, describe, expect, it } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { CommentDrafts } from '#/tasks/comment-drafts';

function text(value: string): RichText {
	const doc = plainTextToRichText(value);
	assert(doc);
	return doc;
}

function create(): CommentDrafts {
	TestBed.configureTestingModule({ providers: [provideFakeSession(BOARD_ME)] });
	return TestBed.inject(CommentDrafts);
}

function asksBeforeLeaving(): boolean {
	const event = new Event('beforeunload', { cancelable: true });
	globalThis.dispatchEvent(event);
	return event.defaultPrevented;
}

describe(CommentDrafts, () => {
	it('keeps a draft per account and task', () => {
		const drafts = create();
		const key = drafts.key('one');
		drafts.set(key, text('Hallo'));

		expect(drafts.get(key)?.body).toStrictEqual(text('Hallo'));
		expect(drafts.get(drafts.key('two'))).toBeUndefined();
		expect(key).toContain(TestBed.inject(SessionStore).me()?.id);
	});

	it('asks before the page is left only while something is written', () => {
		const drafts = create();

		expect(asksBeforeLeaving()).toBe(false);

		const key = drafts.key('one');
		drafts.set(key, text('Hallo'));

		expect(drafts.any()).toBe(true);
		expect(asksBeforeLeaving()).toBe(true);

		drafts.set(key, null);

		expect(asksBeforeLeaving()).toBe(false);
	});

	it('counts an open edit only once it differs', () => {
		const drafts = create();
		const key = drafts.key('one', 'c1');
		drafts.open(key, text('Alt'));

		expect(drafts.any()).toBe(false);

		drafts.set(key, text('Neu'));

		expect(drafts.any()).toBe(true);

		drafts.clear(key);

		expect(drafts.get(key)).toBeUndefined();
		expect(drafts.any()).toBe(false);
	});

	it('empties the new comment while it is sent and gives a refused text back', () => {
		const drafts = create();
		const key = drafts.key('one');
		drafts.set(key, text('Erstens'));
		drafts.send(key, text('Erstens'));

		expect(drafts.get(key)?.body).toBeNull();
		expect(drafts.any()).toBe(true);

		drafts.refused(key, 'forbidden');

		expect(drafts.get(key)?.body).toStrictEqual(text('Erstens'));
		expect(drafts.get(key)?.problem).toBe('forbidden');
	});

	it('keeps what was typed while a refused comment was on its way', () => {
		const drafts = create();
		const key = drafts.key('one');
		drafts.set(key, text('Erstens'));
		drafts.send(key, text('Erstens'));
		drafts.set(key, text('Zweitens'));

		drafts.refused(key, 'request_failed');

		expect(drafts.get(key)?.body).toStrictEqual(text('Erstens\nZweitens'));
	});

	it('is done with a comment that arrived', () => {
		const drafts = create();
		const key = drafts.key('one');
		drafts.set(key, text('Erstens'));
		drafts.send(key, text('Erstens'));

		drafts.succeeded(key);

		expect(drafts.get(key)?.body).toBeNull();
		expect(drafts.any()).toBe(false);
	});

	it('closes a saved edit, unless it was typed on meanwhile', () => {
		const drafts = create();
		const key = drafts.key('one', 'c1');
		drafts.open(key, text('Alt'));
		drafts.set(key, text('Neu'));
		drafts.send(key, text('Neu'));
		drafts.set(key, text('Neuer'));

		drafts.succeeded(key);

		expect(drafts.get(key)?.body).toStrictEqual(text('Neuer'));

		drafts.send(key, text('Neuer'));
		drafts.succeeded(key);

		expect(drafts.get(key)).toBeUndefined();
	});

	it('forgets the drafts of a deleted task', () => {
		const drafts = create();
		drafts.set(drafts.key('one'), text('Hallo'));
		drafts.open(drafts.key('one', 'c1'), text('Alt'));

		expect(drafts.editsOf('one')).toStrictEqual(['c1']);

		drafts.discard('one');

		expect(drafts.any()).toBe(false);
		expect(drafts.editsOf('one')).toStrictEqual([]);
	});

	it('forgets the problem once the text changes', () => {
		const drafts = create();
		const key = drafts.key('one');
		drafts.set(key, text('Lang'));
		drafts.invalid(key);

		drafts.set(key, text('Lang'));

		expect(drafts.get(key)?.problem).toBe('invalid');

		drafts.set(key, text('Kurz'));

		expect(drafts.get(key)?.problem).toBeNull();
	});

	it('does not ask for a locked draft, until it can be written on again', () => {
		const drafts = create();
		const key = drafts.key('one');
		drafts.set(key, text('Halb'));

		drafts.lock(key, true);

		expect(drafts.any()).toBe(false);
		expect(drafts.get(key)?.body).toStrictEqual(text('Halb'));

		drafts.lock(key, false);

		expect(drafts.any()).toBe(true);
	});
});
