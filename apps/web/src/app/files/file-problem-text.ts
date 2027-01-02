import type { ApiErrorCode, MessageKey, Translator } from '@wegweiser/shared';

import { projectsProblemText } from '#/projects/projects-problem-text';

/**
 * @param code - The code of a refused request for a file.
 * @returns The text that only files have for it; `undefined` where the general one fits.
 */
function fileProblemReason(code: ApiErrorCode): MessageKey | undefined {
	return code === 'maintenance_date_closed' ? 'maintenance.files.changed' : undefined;
}

/**
 * @param code - The code of a refused request for a file.
 * @param t - The translator of the language shown.
 * @returns The text.
 */
function fileProblemText(code: ApiErrorCode, t: Translator): string {
	const reason = fileProblemReason(code);
	return reason === undefined ? projectsProblemText(code, t) : t(reason);
}

export { fileProblemReason, fileProblemText };
