// The developer's own machine and the database service of `compose.yaml`, which speak no TLS.
const LOCAL_HOSTS = new Set(['', '127.0.0.1', '[::1]', 'db', 'localhost']);

/**
 * Makes a connection to a remote database check the server's certificate and host name. The `pg`
 * package reads `sslmode=require` that way today, but from version 9 on it only encrypts.
 *
 * @param databaseUrl - A Postgres connection URL.
 * @returns The URL with `sslmode=verify-full`, or unchanged when the database is local.
 */
export function withVerifiedTls(databaseUrl: string): string {
	const url = new URL(databaseUrl);
	// `pg` connects to the `host` parameter instead of the URL's host when there is one.
	const host = url.searchParams.get('host') ?? url.hostname;
	// A path is the directory of a Unix socket.
	if (LOCAL_HOSTS.has(host) || host.startsWith('/')) return databaseUrl;
	url.searchParams.set('sslmode', 'verify-full');
	// It would give `require` and `verify-ca` their weaker libpq meaning again.
	url.searchParams.delete('uselibpqcompat');
	return url.toString();
}
