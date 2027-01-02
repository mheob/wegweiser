import { describe, expect, it } from 'vite-plus/test';

import { fileProblemReason } from '#/files/file-problem-text';
import { projectsProblemText } from '#/projects/projects-problem-text';

describe(fileProblemReason, () => {
	it('has a text of its own only for a changed execution', () => {
		expect(fileProblemReason('maintenance_date_closed')).toBe('maintenance.files.changed');
		expect(fileProblemReason('not_found')).toBeUndefined();
	});

	it('leaves the code to other callers, who mean something else by it', () => {
		expect(projectsProblemText('maintenance_date_closed', (key) => key)).toBe(
			'projects.problem.other',
		);
	});
});
