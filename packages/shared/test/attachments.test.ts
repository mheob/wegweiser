import { describe, expect, it } from 'vite-plus/test';

import {
	API_PATHS,
	attachmentSchema,
	attachmentType,
	cleanFileName,
	createAttachmentSchema,
	MAX_ATTACHMENT_BYTES,
	MAX_ATTACHMENT_NAME,
	uploadTicketSchema,
} from '#/index';

const ID = '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11';

const ALLOWED = [
	['pdf', 'application/pdf'],
	['jpg', 'image/jpeg'],
	['jpeg', 'image/jpeg'],
	['png', 'image/png'],
	['webp', 'image/webp'],
	['heic', 'image/heic'],
	['doc', 'application/msword'],
	['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
	['xls', 'application/vnd.ms-excel'],
	['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
	['ppt', 'application/vnd.ms-powerpoint'],
	['pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
	['odt', 'application/vnd.oasis.opendocument.text'],
	['ods', 'application/vnd.oasis.opendocument.spreadsheet'],
	['odp', 'application/vnd.oasis.opendocument.presentation'],
	['txt', 'text/plain'],
	['csv', 'text/csv'],
] as const;

describe(attachmentType, () => {
	it.each(ALLOWED)('allows .%s, in any case, as %s', (extension, contentType) => {
		const expected = { contentType, extension };

		expect(attachmentType(`Angebot.${extension}`, contentType)).toStrictEqual(expected);
		expect(attachmentType(`ANGEBOT.${extension.toUpperCase()}`, '')).toStrictEqual(expected);
	});

	it.each(['setup.exe', 'a.svg', 'a.html', 'a.pdf.exe', 'pdf', 'a.', 'a.constructor'])(
		'refuses %j',
		(name) => {
			expect(attachmentType(name, '')).toBeNull();
		},
	);

	it('refuses a declared type that does not belong to the extension', () => {
		expect(attachmentType('a.pdf', 'text/html')).toBeNull();
		expect(attachmentType('a.pdf', 'image/png')).toBeNull();
	});

	it.each([
		['a.csv', 'application/vnd.ms-excel', 'text/csv'],
		['a.heic', 'image/heif', 'image/heic'],
		['a.pdf', 'Application/PDF', 'application/pdf'],
	])('takes %s declared as %s and answers %s', (name, declared, contentType) => {
		expect(attachmentType(name, declared)?.contentType).toBe(contentType);
	});
});

describe(cleanFileName, () => {
	it.each([
		['../a.pdf', '..a.pdf'],
		[String.raw`..\a.pdf`, '..a.pdf'],
		['a\r\nb.pdf', 'ab.pdf'],
		['a\u0000b\u007F\u009F.pdf', 'ab.pdf'],
		['a\uD800.pdf', 'a.pdf'],
		['  Gebühren "2026".pdf  ', 'Gebühren "2026".pdf'],
		['   ', ''],
		// Bidi controls would show `gpj.exe` as `exe.jpg`.
		['a\u061C\u200E\u200F\u202A\u202B\u202C\u202D\u202E\u2066\u2067\u2068\u2069b.pdf', 'ab.pdf'],
		['\u202E a.pdf \u2069', 'a.pdf'],
	])('cleans %j to %j', (name, cleaned) => {
		expect(cleanFileName(name)).toBe(cleaned);
	});

	it('shortens a long name and keeps its extension', () => {
		const cleaned = cleanFileName(`${'a'.repeat(296)}.pdf`);

		expect(cleaned).toBe(`${'a'.repeat(MAX_ATTACHMENT_NAME - 4)}.pdf`);
	});

	it('shortens a long name without an extension', () => {
		expect(cleanFileName('a'.repeat(300))).toBe('a'.repeat(MAX_ATTACHMENT_NAME));
		expect(cleanFileName(`a.${'b'.repeat(300)}`)).toHaveLength(MAX_ATTACHMENT_NAME);
	});

	it('leaves no space where it cuts a long name', () => {
		const head = 'a'.repeat(MAX_ATTACHMENT_NAME - 5);

		expect(cleanFileName(`${head} ${'b'.repeat(20)}.pdf`)).toBe(`${head}.pdf`);
		expect(cleanFileName(`${'a'.repeat(MAX_ATTACHMENT_NAME - 1)} b`)).toBe(
			'a'.repeat(MAX_ATTACHMENT_NAME - 1),
		);
	});

	it('does not cut a character in half', () => {
		const cleaned = cleanFileName(`a${'😀'.repeat(150)}.pdf`);

		expect(cleaned).toBe(`a${'😀'.repeat(97)}.pdf`);
	});
});

describe('create attachment schema', () => {
	const file = { name: 'Angebot.pdf', size: 1, type: 'application/pdf' };

	it('takes a file up to the limit', () => {
		expect(MAX_ATTACHMENT_BYTES).toBe(26_214_400);
		expect(createAttachmentSchema.parse(file)).toStrictEqual(file);
		expect(createAttachmentSchema.safeParse({ ...file, size: MAX_ATTACHMENT_BYTES }).success).toBe(
			true,
		);
	});

	it('cleans the name', () => {
		expect(createAttachmentSchema.parse({ ...file, name: ' ../a.pdf ' }).name).toBe('..a.pdf');
	});

	it.each([
		{ ...file, name: '   ' },
		{ ...file, name: '/\\\n' },
		{ ...file, size: 0 },
		{ ...file, size: 1.5 },
		{ ...file, size: MAX_ATTACHMENT_BYTES + 1 },
		{ name: 'a.pdf', size: 1 },
		{ ...file, key: 'attachments/x.pdf' },
	])('refuses %j', (body) => {
		expect(createAttachmentSchema.safeParse(body).success).toBe(false);
	});
});

describe('upload ticket schema', () => {
	it('takes a relative upload address', () => {
		const ticket = {
			id: ID,
			upload: { headers: { 'content-type': 'application/pdf' }, url: '/api/uploads/token' },
		};

		expect(uploadTicketSchema.parse(ticket)).toStrictEqual(ticket);
		expect(
			uploadTicketSchema.safeParse({ ...ticket, upload: { headers: {}, url: '' } }).success,
		).toBe(false);
	});
});

describe('attachment schema', () => {
	it('names the file, its size, its time and who uploaded it', () => {
		const attachment = {
			createdAt: '2027-02-03T10:00:00.000Z',
			id: ID,
			name: 'Angebot.pdf',
			size: 1024,
			uploader: { active: false, id: ID, name: null },
		};

		expect(attachmentSchema.parse(attachment)).toStrictEqual(attachment);
		expect(API_PATHS.attachments).toBe('/api/attachments');
	});
});
