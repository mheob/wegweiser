/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { ApiErrorCode, Attachment } from '@wegweiser/shared';
import { assert, beforeEach, describe, expect, it, onTestFinished, vi } from 'vite-plus/test';

import { SessionStore } from '#/auth/session-store';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { FakeSession, provideFakeSession } from '#/auth/testing/fake-session-store';
import { FileList } from '#/files/file-list';
import type { FileOwner } from '#/files/file-owner';
import { FileReloads } from '#/files/file-reloads';
import {
	type AttachmentAnswers,
	exampleFile,
	type FakeAttachmentsApi,
	provideAttachments,
} from '#/files/testing/fake-attachments-api';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { LostSaves } from '#/tasks/lost-saves';
import { exampleAttachment } from '#/tasks/testing/example-task';
import { settled } from '#/tasks/testing/settled';

// What the tasks need of it is in `task-attachments.spec.ts`.

interface Execution {
	readonly files: readonly Attachment[];
	readonly id: string;
}

const SPRING: Execution = { files: [exampleAttachment('a1', 'Bericht.pdf')], id: 'd1' };
const AUTUMN: Execution = { files: [exampleAttachment('a2', 'Protokoll.pdf')], id: 'd2' };

/** Two executions of one entry, as its log shows them. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [FileList],
	selector: 'app-example-log',
	template: `
		@for (execution of executions(); track execution.id) {
			<app-file-list
				ownerName="Aufzug warten"
				[owner]="{ id: execution.id, kind: 'maintenance' }"
				[files]="execution.files"
				[refusal]="refusal()"
				[enabled]="true"
			/>
		}
	`,
})
class ExampleLog {
	public readonly executions = signal<readonly Execution[]>([SPRING, AUTUMN]);
	public readonly refusal = signal<ApiErrorCode | null>(null);
}

interface Rendered {
	readonly api: FakeAttachmentsApi;
	readonly fixture: ComponentFixture<ExampleLog>;
	readonly host: HTMLElement;
	readonly reload: () => void;
}

async function render(answers: AttachmentAnswers = {}): Promise<Rendered> {
	let api: FakeAttachmentsApi | undefined;
	TestBed.configureTestingModule({
		providers: [
			provideProjects(),
			provideAttachments(answers, (fake) => {
				api = fake;
			}),
			provideFakeSession(BOARD_ME),
		],
	});
	const reload = vi.fn<() => void>();
	TestBed.inject(FileReloads).watchMaintenance(reload);
	const fixture = TestBed.createComponent(ExampleLog);
	await fixture.whenStable();
	const host: unknown = fixture.nativeElement;
	assert(host instanceof HTMLElement);
	document.body.append(host);
	onTestFinished(() => {
		fixture.destroy();
		host.remove();
	});
	assert(api);
	return { api, fixture, host, reload };
}

function find(host: Element, selector: string): HTMLElement {
	const element = host.querySelector<HTMLElement>(selector);
	assert(element, selector);
	return element;
}

async function through({ fixture }: Rendered): Promise<void> {
	await settled();
	await fixture.whenStable();
}

/**
 * Chooses a file for the second execution, as the dialog of the browser does.
 *
 * @param rendered - The log.
 */
async function choose(rendered: Rendered): Promise<void> {
	const input = find(rendered.host, 'app-file-list:last-child input[type="file"]');
	Object.defineProperty(input, 'files', { configurable: true, value: [exampleFile('a.pdf')] });
	input.dispatchEvent(new Event('change'));
	await through(rendered);
}

async function remove(rendered: Rendered, id: string): Promise<void> {
	find(rendered.host, `[data-delete="${id}"]`).click();
	await rendered.fixture.whenStable();
	find(rendered.host, 'dialog .wg-btn--danger').click();
	await through(rendered);
}

/* The test DOM has no modal dialogs. */
function showModal(this: HTMLDialogElement): void {
	this.open = true;
}

function close(this: HTMLDialogElement): void {
	this.open = false;
}

describe(FileList, () => {
	beforeEach(() => {
		HTMLDialogElement.prototype.showModal = showModal;
		HTMLDialogElement.prototype.close = close;
	});

	it('downloads a file of an execution from the maintenance', async () => {
		const { host } = await render();

		expect(find(host, '#file-a1 a').getAttribute('href')).toBe('/api/maintenance/files/a1/file');
	});

	it('gives every element of two lists on one page an id of its own', async () => {
		const { fixture, host } = await render();
		for (const button of host.querySelectorAll<HTMLElement>('[data-delete]')) button.click();
		await fixture.whenStable();
		const ids = [...host.querySelectorAll('[id]')].map(({ id }) => id);
		const named = ['aria-labelledby', 'aria-describedby'].flatMap((name) =>
			[...host.querySelectorAll(`[${name}]`)].map((element) => element.getAttribute(name)),
		);

		expect(new Set(ids).size).toBe(ids.length);
		expect(ids).toStrictEqual(expect.arrayContaining(named));
	});

	it('shows an upload only at its own execution, and keeps it when the entry is loaded', async () => {
		const rendered = await render({ hold: ['send'] });
		await choose(rendered);
		rendered.fixture.componentInstance.executions.set([{ ...SPRING }, { ...AUTUMN }]);
		await through(rendered);
		const [spring, autumn] = rendered.host.querySelectorAll('app-file-list');

		expect(spring.querySelector('.upload')).toBeNull();
		expect(autumn.querySelector('.upload')?.textContent).toContain('a.pdf');

		rendered.api.of('send')[0]?.answer();
		await through(rendered);

		expect(find(autumn, '[role="status"]').textContent).toContain('„a.pdf“ ist hochgeladen');
		expect(find(spring, '[role="status"]').textContent.trim()).toBe('');
	});

	it.each([
		{ code: 'not_found' as const, text: 'Das gibt es nicht mehr.' },
		{ code: 'maintenance_date_closed' as const, text: 'inzwischen geändert' },
	])('says $code of an upload and has the entry loaded again', async ({ code, text }) => {
		const rendered = await render({ refuse: { announce: code } });

		await choose(rendered);

		expect(find(rendered.host, '.upload [role="alert"]').textContent).toContain(text);
		expect(rendered.reload).toHaveBeenCalledOnce();
	});

	it('says that a file to delete is gone and has the entry loaded again', async () => {
		const rendered = await render({ refuse: { remove: 'not_found' } });

		await remove(rendered, 'a1');

		expect(rendered.api.of('remove').map(({ args, owner }) => [owner, args])).toStrictEqual([
			[{ id: 'd1', kind: 'maintenance' } satisfies FileOwner, ['a1']],
		]);
		expect(find(rendered.host, '[role="alert"]').textContent).toContain('Das gibt es nicht mehr.');
		expect(rendered.reload).toHaveBeenCalledOnce();
	});

	it.each([
		{ lost: [['forbidden', 'Aufzug warten']], me: BOARD_ME, name: 'who deleted the file' },
		{ lost: [], me: ADMIN_ME, name: 'but nobody else' },
	])('tells of a refused deletion after the page was left, $name', async ({ lost, me }) => {
		const rendered = await render({ hold: ['remove'] });
		await remove(rendered, 'a1');
		const session: unknown = TestBed.inject(SessionStore);
		assert(session instanceof FakeSession);

		rendered.fixture.destroy();
		session.set(me);
		rendered.api.of('remove')[0]?.answer('forbidden');
		await settled();
		session.set(BOARD_ME);

		expect(
			TestBed.inject(LostSaves)
				.own()
				.map(({ code, name }) => [code, name]),
		).toStrictEqual(lost);
	});

	it('says after the page was left that the execution of a deletion was changed', async () => {
		const rendered = await render({ hold: ['remove'] });
		await remove(rendered, 'a1');

		rendered.fixture.destroy();
		rendered.api.of('remove')[0]?.answer('maintenance_date_closed');
		await settled();

		expect(TestBed.inject(LostSaves).own()).toMatchObject([
			{ name: 'Aufzug warten', reason: 'maintenance.files.changed' },
		]);
	});

	it('offers only the download where the files cannot be changed', async () => {
		const { fixture, host } = await render();
		fixture.componentInstance.refusal.set('forbidden');
		await fixture.whenStable();

		expect(host.querySelectorAll('a')).toHaveLength(2);
		expect(host.querySelector('button')).toBeNull();
	});

	it('says that it is unclear without speaking of a task', async () => {
		const rendered = await render({ refuse: { confirm: 'request_failed' } });

		await choose(rendered);

		expect(find(rendered.host, '.upload [role="alert"]').textContent).toContain(
			'sieh bei der Durchführung nach',
		);
	});
});
