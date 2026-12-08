---
id: RSA-007
title: Find my past rescues
status: implemented
owner: "@gprothia"
issue: "#17"
---

# RSA-007: Find my past rescues

## Why
Members and dispatchers currently have to scroll through the entire list of roadside requests to locate a specific rescue for repair shops, warranty claims, insurance, or customer follow-up. Adding search, service-type filtering, sorting, and a downloadable receipt lets them find and export any rescue in seconds.

## Scope
- In:
  - Case-insensitive multi-word **OR** search (`q`) on `GET /v1/requests` across all requests (active and completed), matching `id`, `type`, `location`, `notes`, `driver`, and `driver_name`.
  - Optional `type` filter (`tow`, `battery`, `flat_tyre`, `lockout`, `fuel`) and `sort` (`newest` default, `oldest`) on `GET /v1/requests`.
  - Optional `notes` field on requests (up to `500` characters) so search can match rescue notes.
  - Downloadable receipt endpoint `GET /v1/requests/{id}/receipt` returning a plain-text receipt attachment.
  - Search box, service-type filter pills, sort selector, highlighted matches, empty state with reset, detail view, **Copy summary**, and **Download receipt** on the website requests page for both `member` (own requests) and `dispatcher` (all requests).
- Out:
  - Searching by member `phone` number (personal data; excluded unless explicitly decided).
  - Prototype-only synthetic fields not in the current domain model (`vehicle`, `resolution`, `costCovered`) unless added via open questions.
  - PDF receipt generation (no PDF library is in the approved library list per `CODE-2`).

## Acceptance criteria

### RSA-007-AC1 [api]
- **Given** member Alice owns two requests (one active with location `"Oak Street Parking Garage"` and one completed with notes `"Replaced battery, tested alternator"`) and Bob owns `RSA-1001` (`"I-80 eastbound, mile 42"`, driver `"Sam (Truck 12)"`)
- **When** Alice calls `GET /v1/requests?q=alternator+I-80`
- **Then** the response is `200`, includes Alice's request matching `"alternator"`, does not include Alice's non-matching request, and does not include Bob's `RSA-1001`

### RSA-007-AC2 [api]
- **Given** Dana is signed in as a `dispatcher`, Alice owns a request with notes `"alternator healthy"`, and Bob owns `RSA-1001` (`"I-80 eastbound, mile 42"`)
- **When** Dana calls `GET /v1/requests?q=alternator+I-80`
- **Then** the response is `200` and includes both Alice's request and Bob's `RSA-1001`

### RSA-007-AC3 [api]
- **Given** Alice owns a `tow` request created first and a `battery` request created second, both mentioning `"I-80"`
- **When** Alice calls `GET /v1/requests?q=I-80&type=battery&sort=oldest`
- **Then** the response is `200` and returns only the `battery` request; calling `GET /v1/requests?q=I-80&sort=oldest` returns the older request before the newer request

### RSA-007-AC4 [api]
- **Given** a signed-in `member` or `dispatcher`
- **When** they call `GET /v1/requests` with an unknown `type` (e.g. `type=spaceship`), an invalid `sort` (e.g. `sort=random`), or a `q` longer than `100` characters
- **Then** the response is `422` with code `VALIDATION_ERROR` and `errors` naming the invalid field (`type`, `sort`, or `q`)

### RSA-007-AC5 [api]
- **Given** Alice owns a request `id` (or Dana is signed in as a `dispatcher`)
- **When** they call `GET /v1/requests/{id}/receipt`
- **Then** the response is `200` with `Content-Type` starting with `text/plain`, `Content-Disposition` containing `attachment; filename="{id}-receipt.txt"`, and body containing the request `id`, `type`, `status`, `location`, `created_at`, `notes` (if present), and assigned `driver` (if present), with `phone` omitted

### RSA-007-AC6 [api]
- **Given** member Alice is signed in
- **When** she calls `GET /v1/requests/RSA-1001/receipt` (Bob's request) or `GET /v1/requests/RSA-DOESNOTEXIST/receipt`
- **Then** the response is `404` with code `REQUEST_NOT_FOUND`

### RSA-007-AC7 [api]
- **Given** a caller without a valid `Authorization: Bearer <token>` header
- **When** they call `GET /v1/requests?q=I-80` or `GET /v1/requests/RSA-1001/receipt`
- **Then** the response is `401` with code `UNAUTHENTICATED`

### RSA-007-AC8 [api]
- **Given** member Alice is signed in and Bob owns `RSA-1001`
- **When** Alice calls `GET /v1/requests?q=%27+OR+1%3D1+--` or `GET /v1/requests?q=%25`
- **Then** the response is `200` and returns only requests literally containing those tokens (never Bob's `RSA-1001` and never all rows via SQL or wildcard injection)

### RSA-007-AC9 [ui]
- **Given** Alice is signed in and owns a request with notes `"tested alternator"` and another with location `"Oak Street Parking Garage"`, while Bob owns `RSA-1001`
- **When** she opens her requests page and searches `"alternator garage"`
- **Then** both of her matching rescues are shown with highlighted matches, `RSA-1001` is not shown, and she can filter by service type and sort `Newest first` / `Oldest first`

### RSA-007-AC10 [ui]
- **Given** Dana (dispatcher) is signed in
- **When** she opens the requests page, searches `"I-80"`, and clicks `RSA-1001`
- **Then** she sees `RSA-1001` in the matching results, opens its detail view showing location and driver `"Sam (Truck 12)"`, and sees **Download receipt** and **Copy summary** controls

### RSA-007-AC11 [ui]
- **Given** Alice is signed in on the requests page
- **When** she searches `"<script>alert(1)</script>"`
- **Then** she sees `"No matching rescues"`, the query text is HTML-escaped (no script executes), and clicking **Reset search & filters** clears the search and restores her rescues

## Security & access (AAA)

### Authentication
Every `/v1` endpoint requires `Authorization: Bearer <token>` (AAA-1, AAA-2). Missing or expired tokens receive `401` with code `UNAUTHENTICATED`. Signed-out visitors opening the website requests page are redirected to `/signin`.

### Authorization
| Action | Roles allowed |
|---|---|
| Search, filter, and sort own requests (`GET /v1/requests`) | member (scoped to own requests; others never returned per AAA-7) |
| Search, filter, and sort all requests (`GET /v1/requests`) | dispatcher |
| Download receipt for own request (`GET /v1/requests/{id}/receipt`) | member (owner only; `404 REQUEST_NOT_FOUND` for others per AAA-7) |
| Download receipt for any request (`GET /v1/requests/{id}/receipt`) | dispatcher |

### Accounting
None: searching requests and downloading a receipt are read-only and do not change data (AAA-9), consistent with `RSA-002`.

## Logging
Standard `http.request` JSON line on stdout (LOG-1, LOG-2, LOG-3). The `q` query parameter is never logged in clear (LOG-4) because callers may type personal data (addresses, names, or phone numbers) into the search box. `http.request` logs `path` only, never the query string.

## API contract
| Method | Path | Success | Errors |
|---|---|---|---|
| GET | /v1/requests?q=&type=&sort= | 200 | 401 UNAUTHENTICATED, 422 VALIDATION_ERROR |
| GET | /v1/requests/{id}/receipt | 200 | 401 UNAUTHENTICATED, 404 REQUEST_NOT_FOUND |

## SLO
```slo
p95_latency_ms: 300
error_rate_pct: 1.0
```

## Prototype reference
Link: `prototypes/find-my-rescues/` (from branch `proto/find-my-rescues`; screenshots in `prototypes/find-my-rescues/screens/01-search-home.png`, `02-search-matches.png`, `03-empty-state.png`).

| Screen / element | What the user sees or does | Data behind it | Became |
|---|---|---|---|
| Search box + Clear button | Types one or more words to filter rescues live across location, notes, driver, type, and ID; clicks Clear | `GET /v1/requests?q=...` (OR matching across `id`, `type`, `location`, `notes`, `driver`, `driver_name`) | RSA-007-AC1, RSA-007-AC2, RSA-007-AC8, RSA-007-AC9 |
| Quick-try chips (`I-80`, `Sam`, etc.) | Clicks a sample chip to populate the search box | Static UI convenience chips (no extra API call) | Omitted (search placeholder used instead; real members have their own data) |
| Service-type filter pills (`All`, `Tow`, `Battery`, `Flat tyre`, `Lockout`, `Fuel`) | Filters results by `HelpType` | `GET /v1/requests?type=...` | RSA-007-AC3, RSA-007-AC4, RSA-007-AC9 |
| Sort dropdown (`Newest first` / `Oldest first`) | Reorders results by `created_at` | `GET /v1/requests?sort=newest\|oldest` | RSA-007-AC3, RSA-007-AC4, RSA-007-AC9 |
| Results list + match highlights + "Matched: ..." tags | Shows matching cards with `<mark>` highlights and which fields matched | Filtered request records; HTML-escaped before highlighting (`SEC-10`) | RSA-007-AC9, RSA-007-AC11 |
| Empty state + "Reset search & filters" button | Shows `"No matching rescues"` when 0 results match; resets search and type filter | Empty list from `GET /v1/requests` | RSA-007-AC11 |
| Detail panel (location, driver, notes, status, vehicle, resolution, coverage) | Clicks a rescue card to view full details | Request record (`id`, `type`, `status`, `location`, `driver`, `notes`, `created_at`); `vehicle`/`resolution`/`costCovered` out of scope | RSA-007-AC10 |
| "Download receipt" button | Downloads a receipt for the selected rescue | `GET /v1/requests/{id}/receipt` (`text/plain` attachment, `phone` omitted) | RSA-007-AC5, RSA-007-AC6 |
| "Copy summary" button | Copies a one-line text summary of the rescue to clipboard | Client-side formatting of selected request fields | RSA-007-AC10 |

## Edge cases & errors
- Blank or whitespace-only `q` is treated as no search filter (returns all requests visible to the caller).
- SQL LIKE wildcards (`%`, `_`, `\`) in `q` are escaped before parameterised `ILIKE` matching (`CODE-10`, `SEC-6`) so searching `%` does not match every record.
- `sort` is validated against an allowlist (`newest`, `oldest`) and mapped to a fixed `ORDER BY` clause, never interpolated into SQL (`CODE-10`).
- `q` longer than `100` characters or containing more than `10` whitespace-separated terms returns `422 VALIDATION_ERROR` for field `q` (protects query latency and SLO `REL-1`).
- Unescaped HTML characters in `q`, `location`, or `notes` are escaped before `<mark>` highlight tags are inserted (`SEC-10`).

## Test data
- Seeded users: `alice`, `bob` (`member`), `dana` (`dispatcher`).
- Seeded request `RSA-1001`: Bob, `battery`, `"I-80 eastbound, mile 42"`, status `assigned`, driver `"Sam (Truck 12)"`.
- API and UI tests create their own requests for `alice` via `POST /v1/requests` (TEST-5).

## Open questions
- [x] **Business:** The current request model has `id`, `type`, `location`, `phone`, `status`, `eta_minutes`, `driver`, and `created_at`, but does not yet store `notes` (or the prototype's `vehicle`, `resolution`, `costCovered`). Should we add an optional `notes` field (up to `500` chars) to `POST /v1/requests` / `PATCH /v1/requests/{id}`, and leave `vehicle`/`resolution`/`costCovered` out of scope for now? → Yes, add optional `notes` (max `500` chars) and keep `vehicle`/`resolution`/`costCovered` out of scope (#17).
- [x] **Business:** Should we keep the quick-try sample chips (`I-80`, `Sam`, etc.) in the production UI, or omit them since real members have their own rescue data? → Omit sample chips; rely on search input placeholder text (#17).
- [x] **Business:** Is a downloadable plain-text receipt (`.txt`) sufficient, since no PDF library is in the approved library list (`CODE-2`)? → Yes, `text/plain` `.txt` attachment (#17).
- [x] **IT / security (LOG-4, SEC-6):** Should the downloadable receipt mask the member's `phone` number to the last two digits (`********33`) or omit `phone` completely? → Omit `phone` completely for data minimization (#17).
- [x] **IT / security (AAA-9):** Should downloading a receipt (`GET /v1/requests/{id}/receipt`) emit an audit event (e.g. `receipt.downloaded`), or remain unaudited as a read-only operation? → Remain unaudited as a read-only call, consistent with `RSA-002` (#17).
- [x] **IT / security (CODE-10, REL-1):** Is a hard limit of `100` characters and `10` search terms on `q` acceptable to keep database `ILIKE` search within the `300 ms` p95 SLO? → Yes (`422 VALIDATION_ERROR` on `q` if exceeded) (#17).
