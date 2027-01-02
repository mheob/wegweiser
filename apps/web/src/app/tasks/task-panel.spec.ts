/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { plainTextToRichText } from '@wegweiser/shared';
import { assert, describe, expect, it, vi } from 'vite-plus/test';

import { BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';
import { provideFields } from '#/fields/testing/fake-fields-api';
import { AttachmentUploads } from '#/files/attachment-uploads';
import { exampleFile, provideAttachments } from '#/files/testing/fake-attachments-api';
import { provideProjects } from '#/projects/testing/fake-projects-api';
import { CommentDrafts } from '#/tasks/comment-drafts';
import { TaskPanelComponent } from '#/tasks/task-panel';
import { TaskRouteState } from '#/tasks/task-route-state';
import { CHILD_ID, exampleDetail } from '#/tasks/testing/example-task';
import { provideTasks } from '#/tasks/testing/fake-tasks-api';

/* The test DOM has no modal dialogs. */
function close(this: HTMLDialogElement): void {
	this.open = false;
}

describe(TaskPanelComponent, () => {
	it('shows the files after the description and before the sub-tasks', async () => {
		TestBed.configureTestingModule({
			providers: [
				provideProjects(),
				provideFields(),
				provideTasks(),
				provideAttachments(),
				provideFakeSession(BOARD_ME),
				provideRouter([]),
				TaskRouteState,
			],
		});
		const fixture = TestBed.createComponent(TaskPanelComponent);
		fixture.componentRef.setInput('task', exampleDetail());
		await fixture.whenStable();
		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		const blocks = '.panel-fields, app-task-attachments, app-task-subtasks, app-task-comments';

		expect([...host.querySelectorAll(blocks)].map((block) => block.localName)).toStrictEqual([
			'div',
			'app-task-attachments',
			'app-task-subtasks',
			'app-task-comments',
		]);
	});

	it('still shows the description when the editor cannot be loaded', async () => {
		TestBed.configureTestingModule({
			deferBlockBehavior: DeferBlockBehavior.Manual,
			providers: [
				provideProjects(),
				provideFields(),
				provideTasks(),
				provideAttachments(),
				provideFakeSession(BOARD_ME),
				provideRouter([]),
				TaskRouteState,
			],
		});
		const fixture = TestBed.createComponent(TaskPanelComponent);
		fixture.componentRef.setInput('task', exampleDetail());
		await fixture.whenStable();
		const [editor] = await fixture.getDeferBlocks();

		await editor.render(DeferBlockState.Error);

		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		expect(host.querySelector('[role="alert"]')?.textContent).toContain(
			'Der Editor konnte nicht geladen werden.',
		);
		expect(host.querySelector('app-rich-text-view')?.textContent).toContain('Vor dem Winter.');
	});

	it('forgets the comment drafts and uploads of the deleted task and of its sub-tasks', async () => {
		HTMLDialogElement.prototype.close = close;
		TestBed.configureTestingModule({
			providers: [
				provideProjects(),
				provideFields(),
				provideTasks(),
				provideAttachments({ hold: ['send'] }),
				provideFakeSession(BOARD_ME),
				provideRouter([]),
				TaskRouteState,
			],
		});
		const fixture = TestBed.createComponent(TaskPanelComponent);
		fixture.componentRef.setInput('task', exampleDetail());
		await fixture.whenStable();
		const drafts = TestBed.inject(CommentDrafts);
		drafts.set(drafts.key(exampleDetail().id), plainTextToRichText('Halb'));
		drafts.set(drafts.key(CHILD_ID), plainTextToRichText('Auch halb'));
		const uploads = TestBed.inject(AttachmentUploads);
		const own = { id: exampleDetail().id, kind: 'task' } as const;
		const child = { id: CHILD_ID, kind: 'task' } as const;
		uploads.add(own, [exampleFile('a.pdf')]);
		uploads.add(child, [exampleFile('b.pdf')]);
		const host: unknown = fixture.nativeElement;
		assert(host instanceof HTMLElement);

		host.querySelector<HTMLButtonElement>('#task-delete-confirm')?.click();

		await vi.waitFor(() => {
			expect(drafts.any()).toBe(false);
		});

		expect(uploads.uploads(own)()).toStrictEqual([]);
		expect(uploads.uploads(child)()).toStrictEqual([]);
	});
});
