/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, assert, describe, expect, it } from 'vite-plus/test';

import { DragTaskDirective, DropTasksDirective, type TaskDrop } from '#/tasks/drag-move';
import { drag, FakeTransfer, place } from '#/tasks/testing/drag';

const TYPE = 'application/x-wegweiser-task';

/** Cards instead of table rows: the directives do not depend on the markup of the list. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [DragTaskDirective, DropTasksDirective],
	selector: 'app-drag-host',
	template: `
		@for (zone of zones; track zone.id) {
			<div
				[id]="zone.id"
				[appDropTasks]="enabled()"
				[dropByPosition]="byPosition()"
				(taskDrop)="drops.push($event)"
			>
				@for (id of zone.tasks; track id) {
					<article [id]="id" [appDragTask]="writable() ? { id, name: 'Task ' + id } : null">
						<span data-drag-grip draggable="true"></span>
						<a href="/somewhere">{{ id }}</a>
					</article>
				}
			</div>
		}
	`,
})
class DragHostComponent {
	public readonly zones = [
		{ id: 'first', tasks: ['a', 'b', 'c'] },
		{ id: 'second', tasks: ['d'] },
		{ id: 'empty', tasks: [] as string[] },
	];
	public readonly enabled = signal(true);
	public readonly byPosition = signal(true);
	public readonly writable = signal(true);
	public readonly drops: TaskDrop[] = [];
}

interface Page {
	readonly fixture: ComponentFixture<DragHostComponent>;
	readonly page: DragHostComponent;
	readonly get: (selector: string) => HTMLElement;
}

async function render(): Promise<Page> {
	const fixture = TestBed.createComponent(DragHostComponent);
	const host: unknown = fixture.nativeElement;
	assert(host instanceof HTMLElement);
	document.body.append(host);
	await fixture.whenStable();
	const get = (selector: string): HTMLElement => {
		const element = host.querySelector<HTMLElement>(selector);
		assert(element, `no element ${selector}`);
		return element;
	};
	for (const [index, id] of ['a', 'b', 'c', 'd'].entries()) place(get(`#${id}`), index * 100, 100);
	place(get('#first'), 0, 300);
	place(get('#second'), 300, 100);
	return { fixture, get, page: fixture.componentInstance };
}

async function start(page: Page, id: string): Promise<FakeTransfer> {
	const transfer = new FakeTransfer();
	drag(page.get(`#${id} [data-drag-grip]`), 'dragstart', { transfer });
	await page.fixture.whenStable();
	return transfer;
}

async function over(
	page: Page,
	selector: string,
	{ clientY, transfer }: { readonly clientY: number; readonly transfer: FakeTransfer },
): Promise<boolean> {
	const event = drag(page.get(selector), 'dragover', { clientY, transfer });
	await page.fixture.whenStable();
	return event.defaultPrevented;
}

const line = (page: Page, zone: string): HTMLElement | null =>
	page.get(`#${zone}`).querySelector<HTMLElement>('.drop-line:not([hidden])');

describe('dragging tasks', () => {
	afterEach(() => {
		document.body.replaceChildren();
	});

	it('carries the task in its own type and nothing else', async () => {
		const page = await render();
		const transfer = new FakeTransfer();
		transfer.setData('text/uri-list', 'https://example.org');
		drag(page.get('#a [data-drag-grip]'), 'dragstart', { transfer });

		expect(transfer.types).toStrictEqual([TYPE]);
		expect(JSON.parse(transfer.getData(TYPE))).toStrictEqual({ id: 'a', name: 'Task a' });
		expect(transfer.effectAllowed).toBe('move');
	});

	it('does not drag a link of a task, but leaves selected text alone', async () => {
		const page = await render();
		const link = page.get('#a a');

		expect(drag(link, 'dragstart', { transfer: new FakeTransfer() }).defaultPrevented).toBe(true);

		assert(link.firstChild);
		page.page.writable.set(false);
		await page.fixture.whenStable();

		const transfer = new FakeTransfer();

		expect(drag(link.firstChild, 'dragstart', { transfer }).defaultPrevented).toBe(false);
		expect(transfer.types).toStrictEqual([]);
	});

	it('shows a line where the task would go and reports the drop', async () => {
		const page = await render();
		const transfer = await start(page, 'c');

		await expect(over(page, '#b', { clientY: 120, transfer })).resolves.toBe(true);
		expect(page.get('#first').dataset['dropOver']).toBe('');
		expect(line(page, 'first')?.style.top).toBe('100px');
	});

	it('reports the drop and takes its marks away', async () => {
		const page = await render();
		const transfer = await start(page, 'c');
		await over(page, '#b', { clientY: 120, transfer });
		drag(page.get('#b'), 'drop', { clientY: 120, transfer });
		await page.fixture.whenStable();

		expect(page.page.drops).toStrictEqual([{ before: 'b', task: { id: 'c', name: 'Task c' } }]);
		expect(page.get('#first').dataset['dropOver']).toBeUndefined();
		expect(line(page, 'first')).toBeNull();
	});

	it('reports the end below the last task and in an empty zone', async () => {
		const page = await render();
		const transfer = await start(page, 'a');
		await over(page, '#second', { clientY: 390, transfer });

		expect(line(page, 'second')?.style.top).toBe('100px');

		drag(page.get('#second'), 'drop', { clientY: 390, transfer });
		await over(page, '#empty', { clientY: 10, transfer });

		expect(page.get('#empty').dataset['dropOver']).toBe('');
		expect(line(page, 'empty')).toBeNull();

		drag(page.get('#empty'), 'drop', { clientY: 10, transfer });

		expect(page.page.drops.map(({ before }) => before)).toStrictEqual([null, null]);
	});

	it.each([
		{ clientY: 110, place: 'before itself' },
		{ clientY: 210, place: 'before the next one' },
	])('reports nothing for a drop $place', async ({ clientY }) => {
		const page = await render();
		const transfer = await start(page, 'b');
		drag(page.get('#first'), 'drop', { clientY, transfer });

		expect(page.page.drops).toStrictEqual([]);
	});

	it('takes only other zones when the position does not count', async () => {
		const page = await render();
		page.page.byPosition.set(false);
		await page.fixture.whenStable();
		const transfer = await start(page, 'a');

		await expect(over(page, '#first', { clientY: 250, transfer })).resolves.toBe(false);
		await expect(over(page, '#second', { clientY: 310, transfer })).resolves.toBe(true);
		expect(line(page, 'second')).toBeNull();

		drag(page.get('#second'), 'drop', { clientY: 310, transfer });

		expect(page.page.drops.map(({ before }) => before)).toStrictEqual([null]);
	});

	it('ignores foreign content', async () => {
		const page = await render();
		const transfer = new FakeTransfer();
		transfer.setData('text/plain', 'a');

		await expect(over(page, '#second', { clientY: 310, transfer })).resolves.toBe(false);
		expect(page.get('#second').dataset['dropOver']).toBeUndefined();

		expect(drag(page.get('#second'), 'drop', { transfer }).defaultPrevented).toBe(false);

		transfer.clearData();
		transfer.setData(TYPE, '{"id":1}');
		drag(page.get('#second'), 'drop', { transfer });
		transfer.setData(TYPE, 'no json');
		drag(page.get('#second'), 'drop', { transfer });

		expect(page.page.drops).toStrictEqual([]);
	});

	it('takes nothing while it is off', async () => {
		const page = await render();
		page.page.enabled.set(false);
		await page.fixture.whenStable();
		const transfer = await start(page, 'a');

		await expect(over(page, '#second', { clientY: 310, transfer })).resolves.toBe(false);

		drag(page.get('#second'), 'drop', { clientY: 310, transfer });

		expect(page.page.drops).toStrictEqual([]);
	});

	it('clears the mark when the drag leaves the zone, not when it moves within', async () => {
		const page = await render();
		const transfer = await start(page, 'a');
		await over(page, '#second', { clientY: 310, transfer });
		drag(page.get('#d'), 'dragleave', { relatedTarget: page.get('#d a'), transfer });
		await page.fixture.whenStable();

		expect(page.get('#second').dataset['dropOver']).toBe('');

		drag(page.get('#d'), 'dragleave', { relatedTarget: page.get('#first'), transfer });
		await page.fixture.whenStable();

		expect(page.get('#second').dataset['dropOver']).toBeUndefined();
		expect(line(page, 'second')).toBeNull();
	});
});
