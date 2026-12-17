/** Why the first-admin command refuses. Its message is a fixed text, safe to print. */
export class FirstAdminRefusedError extends Error {
	public constructor(message: 'An admin already exists' | 'Invalid name or e-mail address') {
		super(message);
		this.name = 'FirstAdminRefusedError';
	}
}
