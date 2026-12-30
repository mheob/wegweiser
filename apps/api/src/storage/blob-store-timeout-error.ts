/**
 * The Blob store did not answer in time. The log prints only the names of errors, and the one of an
 * aborted request does not say who was asked. No key, address or token in the message.
 */
export class BlobStoreTimeoutError extends Error {
	/** @param cause - What the SDK threw when its request was given up. */
	public constructor(cause: unknown) {
		super('The Blob store did not answer in time', { cause });
		this.name = 'BlobStoreTimeoutError';
	}
}
