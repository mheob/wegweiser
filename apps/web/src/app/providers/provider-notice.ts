/**
 * What happened to a provider right before a page opens. It travels as the `info` of the navigation,
 * so it is in no address and no history, and is gone after a reload.
 */
export class ProviderNotice {
	public constructor(
		public readonly done: 'created' | 'deleted',
		public readonly company: string,
	) {}
}
