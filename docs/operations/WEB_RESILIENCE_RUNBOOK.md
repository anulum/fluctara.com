<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
-->

# Fluctara web resilience and recovery runbook

Status: local readiness procedure. This document does not authorize a push,
deployment, provider change, DNS change, payment operation, or publication.

## Release invariants

- Build with the locked package manager and frozen lockfile.
- The export targets Next.js 16's supported modern browsers (Chrome/Edge
  111+, Firefox 111+, Safari 16.4+). Its post-build step removes only Next's
  `noModule` fallback script and its hashed polyfill bundle, which those
  browsers never execute. The pruner checks every reference before writing;
  changed Next output or another consumer fails the build. It runs before
  service-worker finalization so the precache manifest describes the shipped
  files. Do not treat this as support for older browsers.
- Combine cancellation and timeout signals through `src/lib/abort-signals.ts`.
  Older browsers in the supported range use its event-based fallback. ESLint
  restricts direct access to the native combiner to that module.
- Require `pnpm audit --prod --audit-level moderate`, lint, tests, production
  build, `pnpm web:gate`, its negative self-test, and Chromium acceptance.
- Deploy the complete `out/` directory as one immutable release. Never copy
  individual HTML or `_next/static` files over the active release.
- Keep `sw.js` and HTML on `no-cache, must-revalidate`; keep content-hashed
  `_next/static` files immutable for one year. The build finalizer gives each
  complete export a content-derived `fluctara-shell-<build-id>` cache and an
  exact precache manifest that includes its routes, route data, and Next build
  assets, with the start of the SHA-256 digest of each file. `pnpm web:gate`
  refuses an export whose files differ from these digests or whose list does
  not end with the start page. The mutable runtime manifest, WASM and worklet URLs revalidate
  against the origin. The cache can contain their content-hashed copies,
  including WASM. Use the current `/runtime-module-integrity.json` route so a
  worker from before the migration cannot satisfy the request from its old
  cache. The old `/module-integrity.json` remains available for existing
  bundles. The export contains each runtime module once: one WASM binary, and
  every AudioWorklet only at its content-hashed URL, because the app registers
  worklets only through the verified immutable URL. Caddy resolves its legacy
  URL through the release's alias marker without caching that URL as immutable.
  API, cross-origin, and unlisted first-party requests bypass the worker's cache.
  Apply the updated Caddy route before activating the first export that uses
  the hashed WASM layout.
- Apply the headers in `config/web-baseline.json` at the TLS origin. The static
  export needs Next's inline bootstrap scripts, so the deployment CSP names the
  hash of each one and refuses every other inline script. Inline styles are
  permitted. Eval, inline script attributes, framing, plugins, foreign form
  targets and unlisted API/WebSocket origins are refused.
- Authentication remains in secure HTTP-only backend cookies. Browser code may
  read only the CSRF double-submit value and sends it only on mutating calls.
  A 401 may cause one cookie refresh and one retry; requests stop after the
  bounded 15-second client deadline.
- The sleep journal reads its own clock preferences. Opening it defers
  account time-zone initialization to a later application route. The sleep
  budget test uses an account without a stored zone in each viewport.
- Treat `operations/caddy/fluctara.caddy` as the reviewed production proxy
  policy; it is installed unchanged as `/etc/caddy/sites/fluctara.caddy`. When
  several Caddy `header` directives set one field, the last one wins, so the
  generic static-asset matcher excludes `/_next/*` and `/sw.js`, which carry
  their own Cache-Control. Error routes do not keep the primary route's
  headers, so `handle_errors` applies the security headers and the HTML cache
  policy again. API and WebSocket paths are proxied without compression.
  An address with a final slash redirects to the page without it when the
  release holds that page; other addresses keep the 404 answer.
  Before and after every change, compare the installed file's SHA-256 with
  the repository file, then run `pnpm web:headers:verify`.

## Pre-release gate

1. Resolve the exact candidate commit and record its tree and lockfile hash.
2. Build in a clean checkout using `pnpm install --frozen-lockfile` and
   `pnpm build`.
3. Run the complete release invariants above. Archive the gate JSON, Playwright
   report, browser version, and dependency audit without credentials.
4. Verify the candidate contains every HTML-referenced asset and every
   service-worker shell URL. The negative gate deletes a copied hashed asset and
   must reject that partial-deploy fixture.
5. Verify response headers against `config/web-baseline.json` through the
   intended proxy configuration before switching live traffic. After the TLS
   origin is reachable, run `pnpm web:headers:verify`; it checks HTML, the
   worker and its scope, the manifest MIME type, one live hashed asset, a 404,
   and the API boundary.
6. Obtain the required eligible security review for the exact candidate when
   authentication, payment, or service-worker code changes. Any path, tree, or
   hash mismatch invalidates that review.

## Reproduce and verify the same-origin archive

Use two clean checkouts of the same commit on Linux x86-64 with Node
26.15.1 and pnpm 12.31.0. In each checkout run
`pnpm install --frozen-lockfile`, then
`bash scripts/package-static-export.sh "$RUNNER_TEMP/static-release"`.
Choose a separate temporary directory outside each checkout. A local review
can use an identical staged tree in both checkouts. The tag workflow requires
the unmodified commit. The archive contains the full export including both
hidden CSP files. This command builds for a same-origin API.

The build uses the Git tree as its Next.js build ID. Browser modules receive
IDs in graph order so the checkout path cannot change their names. Archive
timestamps follow the commit clock. Compare both `fluctara-app-static.tar.gz`
files with `cmp`. Keep the two results and the commit ID with the release
record. Check the archived files before extracting anything into a deployment
directory.

The public tag workflow compares both archives, verifies the tag against the
version in `package.json` and retains `fluctara-signed-static` for 14 days.
A manual build stops after comparison. Deployment remains a separate step.

The comparison job records the SHA-256 digest of each source inventory
in `SBOM.sha256` and appends the digest of that file to `SHA256SUMS`.
Retain both manifests. Set `SOURCE` to the absolute path of the clean checkout at the verified commit.
Verify the files from a signed run in a clean directory. Obtain `TAG` and
`COMMIT` independently from the approved release record. Use the complete
tag name including `v` and the full commit SHA. Retain the matching
`.sigstore.json` files beside their subjects.

```bash
set -euo pipefail
repo=anulum/fluctara.com
builder="$repo/.github/workflows/static-release.yml"
signer="$repo/.github/workflows/static-signatures.yml"
ref="refs/tags/${TAG:?}"
for file in SHA256SUMS SBOM.sha256 fluctara-app-static.tar.gz; do
  gh attestation verify "$file" --bundle provenance.jsonl --repo "$repo" \
    --signer-workflow "$builder" --source-ref "$ref" \
    --source-digest "${COMMIT:?}" --deny-self-hosted-runners
  python -m sigstore verify identity "$file" \
    --cert-identity "https://github.com/$signer@$ref" \
    --cert-oidc-issuer https://token.actions.githubusercontent.com
done
sha256sum --strict --check SHA256SUMS
manifest="$PWD/SBOM.sha256"
(cd "${SOURCE:?}" && sha256sum --strict --check "$manifest")
```

Version 0.5.0 and the versions before it were signed in the builder workflow.
Set `signer` to the value of `builder` for them.

Retain the verified directory and checkout. Follow the backend repository's
`docs/trust/release-evidence.md` with `PRODUCT=web` and this checkout as `SOURCE`.
Use the web publication time and the web deployment record. Keep each reviewed
CSAF advisory and its VEX together with the runtime inventory.

Reject a missing subject, a mismatched digest or a signature from another
workflow or ref. A local rebuild establishes byte equality only. Assess
SLSA Build Level 3 against the hosted run, the builder isolation and the
verified provenance for that release.

## Atomic deployment

The operator selects deployment paths appropriate to the host; do not paste
credentials into commands or evidence.

1. `deploy.sh` creates a new timestamped directory under
   `<active-path>-releases`, beside rather than inside the active release, and
   copies the complete `out/` tree into it.
2. Produce and verify a SHA-256 manifest after transfer. Compare file count,
   total bytes, and the web-gate result with the candidate evidence.
3. Start a loopback/static-origin preview of that directory. Check `/login`,
   `/session`, `/membership`, `/offline.html`, `/sw.js`, one hashed JS asset,
   and an intentionally unknown URL.
4. Confirm HTML and worker revalidate, hashed assets are immutable, the unknown
   URL is 404, security headers match policy, and the CSP emits no violations.
5. The activation helper copies non-conflicting `_next/static` assets from the
   previous release into the candidate, removes inherited assets older than the
   configured retention window (30 days by default), and atomically switches
   the active symlink. It never edits the active tree in place.
6. Run the same smoke checks through the public TLS origin. Observe error rate,
   latency, 401/403/429/5xx counts, CSP reports if configured, and service-worker
   installation for at least one normal monitoring window.
7. Only after public route, worker, and hashed-asset checks pass, prune governed
   timestamped release directories beyond the configured count. Keep the prior
   release as the explicit rollback pointer; legacy migration anchors are not
   pruned automatically.

## Browser and service-worker update recovery

- A page registers the worker after it has loaded and is idle. The install
  stores only the offline page and its icon. The page then asks the worker for
  the rest in groups of six files with low priority: build files first, then
  pages and route data, the start page last. The work ends with the page; the
  next page, a new worker or a returned connection goes on with what is missing.
  With a data saver the page asks for nothing more than the offline page.
- The start page in a cache proves that this copy is whole. Until then an
  offline visit gets what has arrived, and the offline page for the rest.
- Every file is compared with its digest from the build before it is stored, so
  a deployment during the download brings no file of another build into the
  copy. A file that fails is asked for again at the next visit.
- After an update the worker keeps the last whole copy of a former build and
  answers offline visits from it until the new copy is whole. It takes files
  that did not change from there. Then it deletes the former copy. It touches
  only caches in the `fluctara-shell-` namespace.
- A failed install does not replace the active worker. Failed or cross-origin
  responses are never cached.
- Registration uses `updateViaCache: none`, so a revalidating `sw.js` cannot be
  paired with stale imported worker code. Runtime requests never append entries
  to the build manifest, keeping cache growth bounded.
- Keep the previous release available until ordinary clients have revalidated
  HTML and `sw.js`; old tabs can continue requesting the prior hashed chunks.
- If a client is stuck, first reload online. If still stuck, use the product's
  Privacy control to clear first-party offline data and registrations, then
  reload. Do not instruct users to clear unrelated browser data.
- Offline navigation to an uncached route returns `/offline.html`; account,
  payment, and live session data are never represented as fresh while offline.

## Degraded dependency matrix

| Condition | Expected user state | Operator evidence |
| --- | --- | --- |
| API is slow | Honest loading status; request ends at 15 seconds | latency and timeout count by request ID |
| Protocol API returns 5xx | Explicit alert and bounded Retry action | upstream status, request ID, retry result |
| Payment provider returns 5xx | Upgrade remains unchanged; provider error is visible | checkout endpoint status; no entitlement event |
| API session expires | One refresh and one retry; then signed-out/error flow | 401 sequence without cookie or token contents |
| Rate limit is reached | 429 is preserved as an error; no retry loop | rate-limit scope/limit headers and request ID |
| Browser loses network | Cached shell/offline page only; no stale account claim | worker version, cache name, online transition |
| Hashed asset is absent | Pre-release gate fails; release is not activated | missing path and candidate manifest |
| CSP blocks a resource | Release gate or monitoring alert; investigate, do not widen blindly | directive and blocked origin, redacted URL |

## Observability and privacy

- Correlate frontend incident time and route with backend `X-Request-ID`, access
  logs, status code, and rate-limit headers. Never record cookies, CSRF values,
  authorization data, checkout URLs, personal payloads, or audio stream tokens.
- Backend regression anchors include `tests/integration/test_middleware.py`,
  `tests/integration/test_auth_routes.py`,
  `tests/integration/test_auth_passkey_routes.py`, and
  `tests/integration/test_marketplace_vote_abuse.py`.
- Alert on sustained 5xx, request timeouts, failed checkout creation, elevated
  401/403/429, CSP violations, and static 404s under `/_next/static/`. A single
  client retry must not become an automatic retry storm.

## Backup and restore boundary

- The web release is reproducible from the exact commit and lockfile. Retain the
  previous complete release, its manifest, and its proxy/header configuration as
  the web rollback anchor.
- User, auth, billing, and mail databases are backend custody, not browser
  backup. Before any backend migration, use the separately governed online
  SQLite backup, integrity check, off-host copy, and restore drill. This web task
  neither takes nor claims a production database backup.
- Never back up HTTP-only cookies, browser storage, payment redirects, or signed
  stream URLs.

## Rollback

1. Stop release changes and preserve failing evidence.
2. Atomically point the origin back to the previous complete release and its
   matching header configuration. Keep both hashed-asset trees available.
3. Verify TLS-origin headers, `/login`, `/offline.html`, `/sw.js`, and a prior
   hashed chunk. Confirm API and payment traffic were not mutated by the web
   rollback.
4. If the worker itself is defective, publish a reviewed fix-forward worker in
   the same scope; do not delete all browser caches or unregister unrelated
   service workers.
5. Record candidate and rollback hashes, timestamps, symptoms, request IDs,
   checks performed, and the authority that approved the operator action.

## Incident closeout

Close only when the active release is identified, static 404 and 5xx rates are
normal, API/payment failure handling is truthful, Chromium gates pass against
the active origin, the recovery anchor is retained, and no credential or
personal data entered the incident record.
