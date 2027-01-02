/** Where a screenshot of a help guide is taken, and as whom. Data only: the spec walks it. */
interface Shot {
	/** The file name the registry names: `<guide id>-<step number>.png`. */
	readonly file: string;
	/** The page to open, `:id` for the project of `project`; the shot is the viewport, not the whole page. */
	readonly route: string;
	/**
	 * Text that changes from run to run (a creation date the server sets) or must never show (a link, a
	 * secret): a pattern for the text, drawn over in the image.
	 */
	readonly mask?: RegExp;
	/**
	 * Whether the maintenance gets its invented entries first; `:id` in the route is then the entry of
	 * the lift or the weekly one.
	 */
	readonly maintenance?: 'lift' | 'weekly';
	/**
	 * What the page shows of an invented project: its settings, scrolled to its fields, or its list with
	 * a filter. These shots come last: the other pages show no project.
	 */
	readonly project?: 'fields' | 'filter';
	/** Whether the list of service providers gets its invented companies first. */
	readonly providers?: true;
	/** Whether the page is shown to a visitor who is not signed in. */
	readonly signedOut?: true;
}

/**
 * One entry per step of a guide that carries a `screenshot` (`packages/shared/src/help/registry.ts`).
 * The spec fails on a step without an entry and on an entry without a step. Every page shows the
 * invented first admin of the throwaway stack (`#support/stack`) and nothing that signs a person in:
 * no invitation link, no authenticator secret, no recovery code. A shot of such a screen masks it.
 */
const SHOTS: readonly Shot[] = [
	{ file: 'admin-history-2.png', mask: /\b20\d\d\b/u, route: '/personen/verlauf' },
	{ file: 'admin-invite-1.png', route: '/personen' },
	{ file: 'maintenance-entries-1.png', maintenance: 'lift', route: '/wartung' },
	{ file: 'maintenance-log-1.png', maintenance: 'lift', route: '/wartung/:id' },
	{ file: 'maintenance-weeks-3.png', maintenance: 'weekly', route: '/wartung/:id' },
	{ file: 'projects-fields-1.png', project: 'fields', route: '/projekte/:id/einstellungen' },
	{ file: 'projects-filter-5.png', project: 'filter', route: '/projekte/:id' },
	{ file: 'projects-my-tasks-1.png', route: '/meine-aufgaben' },
	{ file: 'projects-providers-1.png', providers: true, route: '/dienstleister' },
	{ file: 'projects-rights-1.png', route: '/projekte' },
	{ file: 'settings-appearance-2.png', route: '/einstellungen' },
	{ file: 'settings-language-2.png', route: '/einstellungen' },
	{ file: 'settings-security-2.png', mask: /\b20\d\d\b/u, route: '/einstellungen/sicherheit' },
	{ file: 'sign-in-passkey-2.png', route: '/anmelden', signedOut: true },
];

export { SHOTS, type Shot };
