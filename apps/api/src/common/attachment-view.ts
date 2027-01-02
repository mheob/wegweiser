import type { Attachment } from '@wegweiser/shared';

import type { ListedAttachment } from '#/db/attachments-repository';

/**
 * @param file - A confirmed file.
 * @returns It as the api answers it. Who uploaded it is shown as they are, like the actors.
 */
export function toAttachment(file: ListedAttachment): Attachment {
	const { createdAt, id, name, size, uploader } = file;
	return { createdAt: createdAt.toISOString(), id, name, size, uploader };
}
