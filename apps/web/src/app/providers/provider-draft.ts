/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import {
	MAX_TRADE,
	type MessageKey,
	type MessageParams,
	type Provider,
	type ProviderInput,
	providerInputSchema,
	sameName,
} from '@wegweiser/shared';

/** The details of a contact, in the order of the form. */
const CONTACT_FIELDS = ['name', 'role', 'phone', 'email'] as const;
type ContactField = (typeof CONTACT_FIELDS)[number];

/** A contact as typed. The key tells the rows apart, whatever is typed or removed. */
interface ContactDraft extends Readonly<Record<ContactField, string>> {
	readonly key: number;
}

/** A provider as typed. */
interface ProviderDraft {
	readonly address: string;
	readonly company: string;
	readonly contacts: readonly ContactDraft[];
	readonly email: string;
	readonly note: string;
	readonly phone: string;
	/** What stands in the trade field and is no trade yet. */
	readonly trade: string;
	readonly trades: readonly string[];
}

/** The text for a field that cannot be saved. */
interface FieldProblem {
	readonly key: MessageKey;
	readonly params?: MessageParams;
}

interface CheckedDraft {
	/** The provider to send; null with a problem. */
	readonly input: ProviderInput | null;
	/** The fields with a problem, by the name `fieldOf` gives them. */
	readonly problems: ReadonlyMap<string, FieldProblem>;
}

/** The part of a schema issue that picks the text. */
interface Issue {
	readonly code?: string | undefined;
	readonly maximum?: unknown;
	readonly path: readonly PropertyKey[];
}

/** What a field needs, for every problem that is no question of length or characters. */
const NEEDS: ReadonlyMap<PropertyKey, MessageKey> = new Map<PropertyKey, MessageKey>([
	['company', 'providers.form.companyError'],
	['email', 'providers.form.emailError'],
	['name', 'providers.form.contactNameError'],
]);

/** The key given last. */
const keys = { last: 0 };

/** @returns A contact with nothing typed yet. */
function blankContact(): ContactDraft {
	keys.last += 1;
	return { email: '', key: keys.last, name: '', phone: '', role: '' };
}

/**
 * @param provider - A provider, or null for a new one.
 * @returns The form for it.
 */
function draftOf(provider: Provider | null): ProviderDraft {
	return {
		address: provider?.address ?? '',
		company: provider?.company ?? '',
		contacts: (provider?.contacts ?? []).map(({ email, name, phone, role }) =>
			Object.assign(blankContact(), {
				email: email ?? '',
				name,
				phone: phone ?? '',
				role: role ?? '',
			}),
		),
		email: provider?.email ?? '',
		note: provider?.note ?? '',
		phone: provider?.phone ?? '',
		trade: '',
		trades: [...(provider?.trades ?? [])],
	};
}

/**
 * Adds typed trades, separated by commas.
 *
 * @param trades - The trades so far.
 * @param typed - What was typed.
 * @param inUse - The trades of the other providers: a trade takes the spelling in use.
 * @returns All trades, each once, and what is too long for one.
 */
function addTrades(
	trades: readonly string[],
	typed: string,
	inUse: readonly string[],
): { readonly rest: readonly string[]; readonly trades: readonly string[] } {
	const all = [...trades];
	const rest: string[] = [];
	for (const part of typed.split(',').map((text) => text.trim())) {
		if (part.length > MAX_TRADE) rest.push(part);
		else if (part !== '' && !all.some((trade) => sameName(trade, part))) {
			all.push(inUse.find((trade) => sameName(trade, part)) ?? part);
		}
	}
	return { rest, trades: all };
}

/**
 * @param draft - The form.
 * @returns Its content as one text; contacts without any text do not count.
 */
function contentOf(draft: ProviderDraft): string {
	const { contacts, trade, ...fields } = draft;
	const people = contacts
		.map((contact) => CONTACT_FIELDS.map((field) => contact[field]))
		.filter((texts) => texts.some((text) => text.trim() !== ''));
	return JSON.stringify([
		fields.address,
		fields.company,
		fields.email,
		fields.note,
		fields.phone,
		fields.trades,
		trade.trim(),
		people,
	]);
}

/**
 * @param draft - The form now.
 * @param base - The form as it was opened.
 * @returns Whether closing it would lose something.
 */
function isChanged(draft: ProviderDraft, base: ProviderDraft): boolean {
	return contentOf(draft) !== contentOf(base);
}

/**
 * @param draft - The form.
 * @param path - Where the schema found a problem.
 * @returns The name of the field: `phone`, `trades` or `contact-7-email`.
 */
function fieldOf(draft: ProviderDraft, path: readonly PropertyKey[]): string {
	const [first, at, detail] = path;
	const contact = first === 'contacts' && typeof at === 'number' ? draft.contacts[at] : undefined;
	return contact === undefined ? String(first) : `contact-${contact.key}-${String(detail)}`;
}

/**
 * @param issue - A problem the schema found.
 * @returns The text for it.
 */
function problemOf(issue: Issue): FieldProblem {
	const { code, maximum, path } = issue;
	if (code === 'too_big') {
		const params = { max: String(maximum) };
		const isList = path.length === 1 && path[0] === 'trades';
		return { key: isList ? 'providers.form.tradesMany' : 'providers.form.tooLong', params };
	}
	const field = [...path].pop() ?? '';
	// Every other rule of a phone number is the one of its notation.
	if (field === 'phone') return { key: 'providers.form.phoneError' };
	const needed = NEEDS.get(field);
	return {
		key: code === 'custom' || needed === undefined ? 'providers.form.characterError' : needed,
	};
}

/**
 * Checks the form against the schema of the API.
 *
 * @param draft - The form, with nothing left in the trade field.
 * @returns The provider to send, or the first problem of each field.
 */
function checkDraft(draft: ProviderDraft): CheckedDraft {
	const { address, company, contacts, email, note, phone, trades } = draft;
	const parsed = providerInputSchema.safeParse({
		address,
		company,
		contacts: contacts.map((contact) => ({
			email: contact.email,
			name: contact.name,
			phone: contact.phone,
			role: contact.role,
		})),
		email,
		note,
		phone,
		trades,
	});
	const problems = new Map<string, FieldProblem>();
	if (parsed.success) return { input: parsed.data, problems };
	for (const issue of parsed.error.issues) {
		const field = fieldOf(draft, issue.path);
		if (!problems.has(field)) problems.set(field, problemOf(issue));
	}
	return { input: null, problems };
}

export type { ContactDraft, ContactField, ProviderDraft };
export { addTrades, blankContact, checkDraft, CONTACT_FIELDS, draftOf, isChanged };
