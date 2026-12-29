/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { TestBed } from '@angular/core/testing';
import type { Section } from '@wegweiser/shared';
import { afterEach, assert, beforeEach, describe, expect, it } from 'vite-plus/test';

import { EXAMPLE_PROJECT, SECTIONS } from '#/projects/testing/example-project';
import { DuplicateDialogComponent } from '#/tasks/duplicate-dialog';

/* The test DOM has no modal dialogs. */
function showModal(this: HTMLDialogElement): void {
	this.open = true;
}

interface Page {
	readonly host: HTMLElement;
	readonly sent: string[];
}

async function render(sections: readonly Section[] | null, busy = false): Promise<Page> {
	const fixture = TestBed.createComponent(DuplicateDialogComponent);
	fixture.componentRef.setInput('name', 'Dachrinne reinigen');
	fixture.componentRef.setInput('sections', sections);
	fixture.componentRef.setInput('selected', SECTIONS.progress);
	fixture.componentRef.setInput('busy', busy);
	const sent: string[] = [];
	fixture.componentInstance.submitted.subscribe((id) => {
		sent.push(id);
	});
	const host: unknown = fixture.nativeElement;
	assert(host instanceof HTMLElement);
	document.body.append(host);
	await fixture.whenStable();
	return { host, sent };
}

const submit = (host: HTMLElement): void => {
	host.querySelector<HTMLButtonElement>('#task-duplicate-confirm')?.click();
};

describe(DuplicateDialogComponent, () => {
	beforeEach(() => {
		HTMLDialogElement.prototype.showModal = showModal;
	});

	afterEach(() => {
		document.body.replaceChildren();
	});

	it('opens with the given section preselected and sends the chosen one', async () => {
		const { host, sent } = await render(EXAMPLE_PROJECT.sections);
		const select = host.querySelector('select');
		assert(select);

		expect(host.querySelector('dialog')?.open).toBe(true);
		expect(select.value).toBe(SECTIONS.progress);

		submit(host);
		select.value = SECTIONS.done;
		submit(host);

		expect(sent).toStrictEqual([SECTIONS.progress, SECTIONS.done]);
	});

	it.each([
		{ busy: false, sections: null, state: 'while the sections load' },
		{ busy: true, sections: EXAMPLE_PROJECT.sections, state: 'while the copy is made' },
	])('sends nothing $state', async ({ busy, sections }) => {
		const { host, sent } = await render(sections, busy);
		submit(host);

		expect(sent).toStrictEqual([]);
	});
});
