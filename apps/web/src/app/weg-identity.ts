// The association the app serves: shown in the shell, the footer and the logo's alt text. These are
// invented example values, because the repository is public. Where the real values live (a committed
// constant or environment variables) is decided before the first deploy (#44).
export const WEG_IDENTITY: {
	readonly address: string;
	readonly contactEmail: string;
	readonly logoAlt: string;
} = {
	address: 'Musterstraße 1, 12345 Musterstadt',
	contactEmail: 'beirat@example.org',
	logoAlt: 'Logo der WEG Musterstraße 1',
};
