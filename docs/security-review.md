# Security review – OWASP Top 10 (S3.7)

State: 2026-12-11. Scope: the whole application (storefront, admin, API routes, worker, Docker/Caddy configuration).
Automated guards that keep the findings from regressing: `src/security-guards.test.ts`, `e2e/security.spec.ts`,
`e2e/a11y.spec.ts`, `pnpm audit`.

| # | Risk | What protects the application | Check |
| --- | --- | --- | --- |
| A01 | Broken access control | Admin: every page calls `requireAdmin({ area })`, every API route `getAdminOrNull(area)`, every exported admin server action calls the guard first (roles OWNER / OPERATOR, `canAccess`). Customer data: `requireCustomer`, every query is scoped by `customerId`. Order, return and withdrawal pages use unguessable public ids. | `security-guards.test.ts` (static scan of all admin pages, routes and actions), e2e: operator is refused on reports, integrations, settings; anonymous API calls are refused |
| A02 | Cryptographic failures | Secrets (integration keys, 2FA seeds) AES-256-GCM with `APP_ENCRYPTION_KEY`; admin passwords bcrypt (cost 12); session cookies `HttpOnly`, `SameSite=Lax`, `Secure` over HTTPS (`__Secure-`/`__Host-` prefixes); HSTS in Caddy; no secret in logs, client code or the repository (`pnpm check:env` refuses defaults). | unit (`crypto.test.ts`), e2e cookie flags |
| A03 | Injection | Prisma with bound parameters everywhere; the only raw SQL in application code is a tagged-template query (`$queryRaw`) with bound values; no `$queryRawUnsafe`/`$executeRawUnsafe` outside the seed script; no `eval`/`new Function`; CSV export neutralises formula injection; page bodies are sanitised before they are stored/rendered, JSON-LD escapes `<`. | `security-guards.test.ts`, CSV unit tests, sanitiser unit tests |
| A04 | Insecure design | Prices, totals, VAT and stock are recomputed on the server at checkout and snapshotted; the client never supplies a price; B2B/company checkout does not exist; points and coupons are validated server-side; order state machine rejects illegal transitions. | domain unit tests, checkout DB tests |
| A05 | Security misconfiguration | Baseline security headers from the app itself and from Caddy (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, partial CSP `frame-ancestors/base-uri/form-action/object-src`); `X-Powered-By` removed; app port bound to `127.0.0.1`; Caddy overwrites `X-Forwarded-For`. **Open:** a full script CSP needs nonces (consent-gated trackers, Stripe) – `TODO(owner-decision)`. | `e2e/security.spec.ts` |
| A06 | Vulnerable and outdated components | `pnpm audit` (production and development): no known vulnerabilities; the transitive `effect` package (ReDoS, via Prisma's config tooling) is pinned to a patched release with a `pnpm.overrides` entry; patch updates applied. Major upgrades (TypeScript 7, ESLint 10, Prisma 8 RC, `@types/node` 26) deliberately not taken. | `pnpm audit` in the quality gate list |
| A07 | Identification and authentication failures | Admin: password + TOTP 2FA (forced enrolment, recovery codes), uniform error for unknown e-mail / wrong password with a dummy bcrypt compare, rate limit per IP and account. Customers: rate-limited sign-in and registration, password reset tokens are single-use and expire. | e2e `admin-auth`, `account`, unit `rate-limit.test.ts` |
| A08 | Software and data integrity failures | Stripe webhook verifies the signature before handling an event; the supplier webhook compares its secret in constant time; migrations are checked in and applied by `prisma migrate deploy`; uploads are checked by magic bytes, size-limited and stored outside the web root. | unit/DB tests, `security-guards.test.ts` |
| A09 | Security logging and monitoring failures | Audit log for every admin write and export (who, what, before/after); login failures are logged without secrets; integration runs are recorded with errors; backups are listed in the admin. | `audit.test.ts`, e2e for audited actions |
| A10 | Server-side request forgery | The server fetches only: the configured supplier endpoints and feed (including image URLs inside that feed), the BNR rates URL and the invoice-provider APIs (set by the owner in the admin, saved only by an OWNER). There is no feature that fetches a URL supplied by a visitor. | code review |

## Findings and fixes in this round

- **Fixed:** transitive `effect` ReDoS advisory (high) → override to a patched version.
- **Fixed:** security headers existed only in the Caddy configuration; they are now sent by the app as well.
- **Fixed:** accessible names of the language switch and the admin user menu did not contain their visible text (WCAG 2.5.3).
- **Fixed:** an English-language admin session opened in a new browser (no language cookie) showed a Hungarian shell with English pages.
- **Added:** static guards so that a new admin page, route or action without an authorisation check, an unsafe raw query or an unreviewed `dangerouslySetInnerHTML` fails the test suite.

## Not done / needs the owner

- Full script-level Content-Security-Policy with nonces (see A05).
- Rate limits are in-memory and per process (fine for the single-VPS deployment; a shared store is needed if the app is ever scaled out).
- Penetration test by a third party and the legal/data-protection review are outside this project's scope.
