/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	ElementRef,
	inject,
	Injector,
	input,
	model,
} from '@angular/core';
import { MAX_CONTACTS, type MessageKey } from '@wegweiser/shared';

import { TPipe } from '#/i18n/t-pipe';
import {
	blankContact,
	CONTACT_FIELDS,
	type ContactDraft,
	type ContactField,
} from '#/providers/provider-draft';
import { IconComponent } from '#/ui/icon';

const LABELS: Readonly<Record<ContactField, MessageKey>> = {
	email: 'providers.form.email',
	name: 'providers.form.contactName',
	phone: 'providers.form.phone',
	role: 'providers.form.contactRole',
};
const TYPES: Readonly<Record<ContactField, string>> = {
	email: 'email',
	name: 'text',
	phone: 'tel',
	role: 'text',
};

/**
 * @param contact - A contact.
 * @param field - One of its details.
 * @param value - The new text.
 * @returns The contact with it.
 */
function withText(contact: ContactDraft, field: ContactField, value: string): ContactDraft {
	return { ...contact, [field]: value };
}

/** The people of a provider: each a group of fields that can be removed, and a button for another. */
@Component({
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [IconComponent, TPipe],
	selector: 'app-contact-fields',
	styleUrl: './contact-fields.css',
	templateUrl: './contact-fields.html',
})
export class ContactFieldsComponent {
	/** The form is being sent: nothing can be changed. */
	public readonly busy = input(false);
	public readonly contacts = model.required<readonly ContactDraft[]>();
	/** The texts of the errors by field, as `checkDraft` names them. */
	public readonly problems = input<ReadonlyMap<string, string>>(new Map());

	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly injector = inject(Injector);

	protected readonly max = MAX_CONTACTS;
	protected readonly full = computed(() => this.contacts().length >= MAX_CONTACTS);
	protected readonly rows = computed(() =>
		this.contacts().map((contact) => ({
			fields: CONTACT_FIELDS.map((name) => ({
				id: `provider-contact-${contact.key}-${name}`,
				labelKey: LABELS[name],
				name,
				problem: this.problems().get(`contact-${contact.key}-${name}`) ?? null,
				required: name === 'name',
				type: TYPES[name],
				value: contact[name],
			})),
			key: contact.key,
			name: contact.name.trim(),
		})),
	);

	protected edit(key: number, field: ContactField, target: EventTarget | null): void {
		if (!(target instanceof HTMLInputElement)) return;
		const { value } = target;
		this.contacts.set(
			this.contacts().map((contact) =>
				contact.key === key ? withText(contact, field, value) : contact,
			),
		);
	}

	protected add(): void {
		if (this.busy()) return;
		const contact = blankContact();
		this.contacts.set([...this.contacts(), contact]);
		this.focusNameOf(contact);
	}

	protected remove(at: number): void {
		if (this.busy()) return;
		const left = this.contacts().filter((_, index) => index !== at);
		this.contacts.set(left);
		this.focusNameOf(left[at]);
	}

	/** @param contact - The contact whose name gets the focus; without one, the add button does. */
	private focusNameOf(contact: ContactDraft | undefined): void {
		const id =
			contact === undefined ? 'provider-contact-add' : `provider-contact-${contact.key}-name`;
		afterNextRender(
			() => {
				this.host.nativeElement.querySelector<HTMLElement>(`#${id}`)?.focus();
			},
			{ injector: this.injector },
		);
	}
}
