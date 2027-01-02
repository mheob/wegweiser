// zod/mini with named imports, as in `#/api`.
import {
	gte,
	int,
	iso,
	lte,
	minLength,
	number,
	object,
	overwrite,
	record,
	strictObject,
	string,
	uuid,
	type infer as Infer,
} from 'zod/mini';

import { personRefSchema } from '#/person-ref';

/** 25 MB. */
const MAX_ATTACHMENT_BYTES = 26_214_400;
const MAX_ATTACHMENT_NAME = 200;

const OPEN_XML = 'application/vnd.openxmlformats-officedocument';
const OPEN_DOCUMENT = 'application/vnd.oasis.opendocument';

/**
 * The allowed extensions with the types a browser may declare for them. The first one is the type
 * the file is stored and downloaded with.
 */
const ATTACHMENT_TYPES: ReadonlyMap<string, readonly [string, ...string[]]> = new Map([
	['pdf', ['application/pdf']],
	['jpg', ['image/jpeg']],
	['jpeg', ['image/jpeg']],
	['png', ['image/png']],
	['webp', ['image/webp']],
	['heic', ['image/heic', 'image/heif']],
	['doc', ['application/msword']],
	['docx', [`${OPEN_XML}.wordprocessingml.document`]],
	['xls', ['application/vnd.ms-excel']],
	['xlsx', [`${OPEN_XML}.spreadsheetml.sheet`]],
	['ppt', ['application/vnd.ms-powerpoint']],
	['pptx', [`${OPEN_XML}.presentationml.presentation`]],
	['odt', [`${OPEN_DOCUMENT}.text`]],
	['ods', [`${OPEN_DOCUMENT}.spreadsheet`]],
	['odp', [`${OPEN_DOCUMENT}.presentation`]],
	['txt', ['text/plain']],
	// Windows with Excel declares CSV files as Excel's.
	['csv', ['text/csv', 'application/csv', 'application/vnd.ms-excel']],
]);

/**
 * @param name - The name of a file.
 * @param declared - The type the browser gives it, may be empty.
 * @returns The extension and the type of the file, or null when it is not allowed.
 */
function attachmentType(
	name: string,
	declared: string,
): { extension: string; contentType: string } | null {
	if (!name.includes('.')) return null;
	const extension = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
	const types = ATTACHMENT_TYPES.get(extension);
	if (types === undefined) return null;
	if (declared !== '' && !types.includes(declared.toLowerCase())) return null;
	return { contentType: types[0], extension };
}

/**
 * @param text - A text.
 * @param length - The most UTF-16 code units to keep.
 * @returns The start of the text, without half a character at its end.
 */
function startOf(text: string, length: number): string {
	// A cut between the halves of a surrogate pair leaves a lone one.
	return text.slice(0, length).replace(/\p{Cs}$/u, '');
}

/**
 * @param name - A file name as it was sent.
 * @returns The name without control characters, bidi controls (they reorder what is shown), lone
 *   surrogates and path separators, trimmed, and shortened to `MAX_ATTACHMENT_NAME` with its
 *   extension kept. May be empty.
 */
function cleanFileName(name: string): string {
	const cleaned = name.replaceAll(/[\p{Bidi_Control}\p{Cc}\p{Cs}/\\]/gu, '').trim();
	if (cleaned.length <= MAX_ATTACHMENT_NAME) return cleaned;
	const extension = cleaned.includes('.') ? cleaned.slice(cleaned.lastIndexOf('.')) : '';
	// An "extension" as long as a whole name is none.
	if (extension.length >= MAX_ATTACHMENT_NAME) {
		return startOf(cleaned, MAX_ATTACHMENT_NAME).trimEnd();
	}
	return startOf(cleaned, MAX_ATTACHMENT_NAME - extension.length).trimEnd() + extension;
}

const sizeSchema = number().check(int(), gte(1), lte(MAX_ATTACHMENT_BYTES));

/** What is announced before a file is uploaded. `attachmentType` decides about name and type. */
const createAttachmentSchema = strictObject({
	name: string().check(overwrite(cleanFileName), minLength(1)),
	size: sizeSchema,
	type: string(),
});
type CreateAttachmentRequest = Infer<typeof createAttachmentSchema>;

const headersSchema = record(string(), string());
// Not `url()`: the disk storage answers a relative address.
const addressSchema = string().check(minLength(1));
/** Where and how to send the file of an announced attachment. */
const uploadTicketSchema = object({
	id: uuid(),
	upload: object({ headers: headersSchema, url: addressSchema }),
});
type UploadTicket = Infer<typeof uploadTicketSchema>;

/** A file of a task or sub-task, or of an execution in the maintenance. */
const attachmentSchema = object({
	createdAt: iso.datetime(),
	id: uuid(),
	name: string(),
	/** In bytes. Without the write limit: what is stored is always readable. */
	size: number().check(int(), gte(0)),
	uploader: personRefSchema,
});
type Attachment = Infer<typeof attachmentSchema>;

export type { Attachment, CreateAttachmentRequest, UploadTicket };
export {
	attachmentSchema,
	attachmentType,
	cleanFileName,
	createAttachmentSchema,
	MAX_ATTACHMENT_BYTES,
	MAX_ATTACHMENT_NAME,
	uploadTicketSchema,
};
