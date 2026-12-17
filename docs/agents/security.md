# Security rules

Read this before you touch headers, cookies, sign-in, sessions, roles, rights, uploads or a new route. All rules here are binding. The reasoning is in section 13 of the design.

## Headers and requests

- `SECURITY_HEADERS` in `apps/api/src/security-headers.ts` is the one source of every header that does not depend on the request. The app sends it (Docker image and Vercel Function), and the routes of `apps/api/scripts/build-vercel-output.ts` send it with the static files. A new header goes into the constant and into its pin test (`apps/api/test/security-headers.test.ts`, and the literals in `e2e/tests/security-headers.spec.ts`), never into `configure-app.ts` or the build script alone. Every value has a pin test.
- `Strict-Transport-Security` has no `includeSubDomains` and no `preload`: the public site `weg-ths.de` comes later.
- API answers are never cacheable: `API_RESPONSE_HEADERS` (`Cache-Control: no-store`) covers every response below `/api`, errors included, in the app and in the CDN routes.
- The Content Security Policy (`apps/api/src/security/content-security-policy.ts`, part of `SECURITY_HEADERS`) allows only the app's own origin and Trusted Types. No inline scripts (`index.html` loads `boot-theme.js`), no `innerHTML` or other string sinks for scripts, and no new third-party host without Alex's decision. The dev server (`apps/web/angular.json`) repeats the policy as a report-only header; `security-headers.test.ts` compares the two.
- No CORS and no wildcard origins: the app never calls `enableCors`.
- Every route validates its input with a schema from `packages/shared`.
- Rate limits (stored in the database, from the sign-in on) key on the client address in the `X-Forwarded-For` header. Vercel overwrites that header; the Docker image must run behind a reverse proxy that overwrites it too, because a directly exposed container would let a client choose its own address.

## Secrets

- Secrets and tokens never appear in logs, error messages, URLs or the repository.

## Later stages

- Files (stage 2): no public Blob URLs, download only through the API after the rights check, `Content-Disposition: attachment`, a list of allowed types and a maximum size.
- The iCal feed (stage 3) is a secret URL: a long random value, renewable.
- A route that changes data needs a test for "no session", "wrong role" and "wrong origin" (from the sign-in on).
