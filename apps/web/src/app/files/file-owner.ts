import { API_PATHS, type MessageKey } from '@wegweiser/shared';

/**
 * What files belong to. For the maintenance it is the date that was done, or the confirmation of
 * weeks, not the entry.
 */
interface FileOwner {
	readonly id: string;
	readonly kind: 'confirmation' | 'maintenance' | 'task';
}

/** The texts that send the person back to the owner. */
const OWNER_TEXTS: Readonly<
	Record<FileOwner['kind'], { readonly notRemoved: MessageKey; readonly unclear: MessageKey }>
> = {
	confirmation: {
		notRemoved: 'maintenance.files.weeksNotRemoved',
		unclear: 'maintenance.files.weeksUnclear',
	},
	maintenance: {
		notRemoved: 'maintenance.files.notRemoved',
		unclear: 'maintenance.files.unclear',
	},
	task: { notRemoved: 'tasks.attachments.notRemoved', unclear: 'tasks.attachments.unclear' },
};

/** Where a new file is announced, before the id of its owner. */
const OWNER_PATHS: Readonly<Record<FileOwner['kind'], string>> = {
	confirmation: `${API_PATHS.maintenance}/confirmations`,
	maintenance: `${API_PATHS.maintenance}/dates`,
	task: API_PATHS.tasks,
};

/**
 * @param owner - What the files belong to.
 * @returns The address where a new file is announced.
 */
function filesPath(owner: FileOwner): string {
	const files = owner.kind === 'task' ? 'attachments' : 'files';
	return `${OWNER_PATHS[owner.kind]}/${owner.id}/${files}`;
}

/**
 * @param owner - What the file belongs to.
 * @param id - The file.
 * @returns Its address, which the address of its content and of its confirmation start with.
 */
function filePath(owner: FileOwner, id: string): string {
	return owner.kind === 'task'
		? `${API_PATHS.attachments}/${id}`
		: `${API_PATHS.maintenance}/files/${id}`;
}

/**
 * @param one - An owner.
 * @param other - Another one.
 * @returns Whether both are the same: ids are only unique within a kind.
 */
function isSameOwner(one: FileOwner, other: FileOwner): boolean {
	return one.kind === other.kind && one.id === other.id;
}

export type { FileOwner };
export { filePath, filesPath, isSameOwner, OWNER_TEXTS };
