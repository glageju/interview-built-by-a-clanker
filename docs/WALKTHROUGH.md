# Walkthrough — Agentic Personas Storefront debugging session

Session: 2026-11-30, 10:17–11:25 PST (60 min planned, about 68 used). All work is on `bugfix`; `main` is unchanged. Review every change at once in [PR #1](https://github.com/glageju/interview-built-by-a-clanker/pull/1) (`bugfix` → `main`, review only). The inventory, repros and root-cause notes are in [`BUGS.md`](BUGS.md), and the terms are in [`GLOSSARY.md`](GLOSSARY.md).

## Result against the baseline

The final check ran on `bugfix` at `6cc8926` with no env vars, using the documented `pnpm dev` stack (:3001 API, :5173 web).

| Check | Baseline | Final | What changed and why |
|---|---|---|---|
| `pnpm build` | 3/3 | 3/3 | No change |
| `pnpm typecheck` | **fail** (F1, TS4023) → 4/4 after setup | 4/4 | F1: `SearchParams` exported so `routeTree.gen.ts` declarations can name it |
| `pnpm lint` | no linter (F2) → 2 errors after setup | **0** | ESLint added; `db.ts` unused import (A) and `checkout.tsx` unused `navigate` (W2) removed |
| API tests (`pnpm test`) | none (F3) → 1 smoke | **28/28** | Vitest with `buildApp()` + `inject`: `security` 11, `api-bugs` 10 (incl. #27), `shared` 6, `smoke` 1 |
| Playwright (real API, no body mocks) | none → 1 smoke | **17/17** | `s`, `w1`, `w2` specs cover J1–J7 |
| `GET /cart`, no token | 500 | **401** | #1 |
| `GET /cart`, token forged for a missing user | 500 (200 with `ENFORCE_AUTH=true`) | **401** | #1, #4 |
| B `DELETE`s A's cart item | 500 (200 with `ENFORCE_AUTH=true`) | **404**, A's item survives | #2 |
| J1 browse (filters, sort, price) | grid never changed; `minPrice` inverted; cards ×100 | pass | #10, #12, #19, #20, #24 |
| J2 detail | white-screen after visiting favorites | pass | #22, #23 |
| J3 auth (register, reload, logout, login) | every reload signed out (500); logout kept token | pass | #1, #5, #8, #9 |
| J4 cart | every call 500; badge stuck; remove blocked | pass | #1, #7, #14, #15, #16, #27 |
| J5 favorites | heart inverted; DELETE blocked | pass | #7, #14, #21, #22 |
| J6 checkout | cart kept after order; double orders | pass | #11, #15 |
| J7 isolation | IDOR on DELETE | pass | #2 |

## Tally

28 findings: **26 fixed and merged**, **1 proposal** (#6), and **1 open** (#28). Nothing was cleared as a side effect of another fix; one finding (#27) came out of a review.

| Kind | Count | Fixed | Classes |
|---|---|---|---|
| Security | 6 | 5 + 1 proposal | auth disabled, IDOR, weak hash, token identity/secret/expiry, logout, token storage |
| Bug | 22 | 21 | wrong operator (#10, #21), schema unused (#12, #13), missing state transition (#11), contract mismatch (#8, #14, #17), cache keys (#15, #19, #22), display (#20, #23), bounds (#16, #24, #26, #27), CORS (#7, #28), session restore (#9), retry (#18), normalisation (#25) |
| Performance / Architecture | 0 | — | none critical (see BUGS.md "Dropped") |

## Every finding, before and after

"Before" and "after" are the repro or test output under the default run. Mutation means a reviewer reverted the fix's non-test lines and the test went red again.

| # | What the user saw | Root cause | Fix | Before → after | PR |
|---|---|---|---|---|---|
| 1 | Cart, favorites, checkout, `/auth/me` all **500**: looks like a crash | `middleware/auth.ts` skipped `jwtVerify()` unless an undocumented `ENFORCE_AUTH=true`, leaving `request.user` null | flag removed; always verify; `return` the 401 | `500 "Cannot destructure property 'id' of 'request.user' as it is null"` → 200 / 401; mutation: `expected 500 to be 401` | #5 |
| 2 | B can empty A's cart | `DELETE /cart/:itemId` never checked the owner (`PUT` did) | owner check → 404 | `B DELETE A's item: 200` → 404; mutation: `expected 200 to be 404` | #5 |
| 3 | `BBBBBB` logs into an `AaAaAa` account | unsalted 32-bit string hash, `!==` compare | scrypt + salt + `timingSafeEqual`; strict format guard; dummy hash for unknown email | `login BBBBBB: 200` → 401; malformed hash `scrypt$ab$zz` matched any password → rejected | #5 |
| 4 | Forged tokens work, tokens never expire, an old token becomes the next `user-1` after restart | literal secret; no `expiresIn`; counter ids; user never loaded | `JWT_SECRET` or per-boot random; 1h expiry; user loaded → 401; UUID ids | forged `user-999 → 200` → 401; `exp undefined` → number; `user-898` → UUID | #5 |
| 5 | Sign out, reload → signed back in; next user sees previous badge | `logout` kept `auth_token` and the query cache | `removeItem` + `queryClient.clear()` | `token after logout: "t"` → null; real-API test: B no longer sees A's badge | #5 |
| 7 | Remove / unfavorite blocked in the browser; preflight **204** | CORS `methods` lacked DELETE | add DELETE | `allow-methods: GET, POST, PUT, OPTIONS` → includes DELETE | #5 |
| 8 | Nav username blank after login | login response untyped, no `username` | typed `AuthResponse` | `{id,email}` → `{id,username,email}` | #5 |
| 9 | Restore failure leaves an ignored token | cleared only on 401 | clear on any 4xx | stubbed 403 → token removed (only a stub reaches it: the real API answers 200/401) | #5 |
| 10 | `minPrice=80` shows personas **under** $80 | `db.ts:365` `<=` | `>=` | 13 prices ≤ 79.99 → only 89.99, 99.99 | #3 |
| 11 | Order placed, cart still full; second checkout creates `order-2` | `checkout.ts` never called `db.cart.clearForUser` | call it | cart after checkout: 1 item → empty; 2nd checkout → 400 | #3 |
| 12 | `minPrice=abc` / `specialty=Bogus` → `200 []` | `personaFilterSchema` never applied | `safeParse` → 400; empty params absent | `200` → `400` | #3 |
| 13 | `POST /favorites` without body → 500 | raw `request.body` destructure | shared `addFavoriteSchema` → 400 | `500` → `400` | #3 |
| 14 | Remove / unfavorite → **400** `FST_ERR_CTP_EMPTY_JSON_BODY` | client sent `Content-Type: application/json` with no body | header only when a body exists | `Received: "application/json"` → none; DELETE 2xx | #6 |
| 15 | Cart badge stuck | badge key `["cart-count"]`, mutations invalidate `["cart"]` | badge uses `["cart"]` | badge `[]` after add → 1; clears after checkout | #6 |
| 16 | `−` at 1 sends 0 → silent 400 | no `disabled` prop; errors never rendered | disabled at 1; `role="alert"` error | `PUT qty 0: 400`, nothing shown → button disabled, errors visible | #6 |
| 17 | Errors read `[object Object]` | zod `flatten()` object used as the message | `errorMessage()` | `"[object Object]"` → `username: String must contain at least 3 character(s)` | #6 |
| 18 | 404s fetched twice | `retry: 1` for every error | no retry on 4xx | `2` GETs of `/personas/p-999` → 1 | #6 |
| 19 | Filters change the URL, grid never changes | `queryKey: ["personas"]` | `["personas", search]` | 15 cards after `q=security` → 1 | #4 |
| 20 | Card shows `$4999.00/mo` | `price * 100` | `price.toFixed(2)` | `$4999.00/mo` → `$49.99/mo` | #4 |
| 21 | Empty heart sends DELETE | inverted ternary | swapped | first click `DELETE` → `POST` | #4 |
| 22 | Favorites ↔ detail: empty list or white screen | two shapes under one `["favorites"]` key | one `favoritesQueryOptions`, `select` for ids, `enabled: !!user` | `favorites.includes is not a function` → renders | #4 |
| 23 | Every partial star shows the first card's fill | `id="half"` ×15 | `useId()` | 1 distinct id → 15 | #4 |
| 24 | `minPrice=0` dropped | truthiness checks | `!== undefined`; `""` absent | param missing → `minPrice=0` sent | #4 |
| 25 | `A@X.com` registers beside `a@x.com`; blank names accepted | no `trim()`/`toLowerCase()` | normalised in register/login schemas | `201` → `409`; blank username `201` → 400 | #2 |
| 26 | Quantity 1e9 accepted | no `.max()` | `.max(99)` (*assumed* cap) | accepted → rejected | #2 |
| 27 | Two adds of 99 make a 198 line (found in review of #26) | `db.cart.add` merged with `+=` | overflowing merge → 400 | `200` → `400`, line stays 99 | #3 |

### Left

- **#28: catalog silently empty on a second dev server** (reported by the user mid-session, *open*). A second `pnpm dev` falls back to :5174 because `vite.config.ts` has no `strictPort`, and the API's CORS allows only `http://localhost:5173`. Repro: `PORT 5173: price tags=15` against `PORT 5174: price tags=0; errors=["Access to fetch … blocked by CORS policy …"]`. Best hypothesis, confirmed: a hard-coded origin plus a silent port fallback, with no rendered error state. Fix plan: dev CORS accepts any `http://localhost:<port>`, `strictPort: true`, and the catalog renders `isError`.

## Architecture proposals

- **#6: token storage.** Flaw: the JWT sits in `localStorage`, readable by any XSS. Today there is no sink and the token expires in 1h (#4). Change: an httpOnly `SameSite` session cookie with CSRF protection, `credentials: "include"` on the client, and CORS `credentials: true` with an origin allowlist (which also removes #28's hard-coded origin).
- **Request identity and query keys** (from reviews, not critical). The JWT payload type is cast at each call site, and query keys (`["cart"]` ×6, `["favorites"]`) are string literals. One `FastifyJWT` type augmentation and a query-key module would have prevented #15 and #22.

## Setup

| Row | Error | Setup fix |
|---|---|---|
| F1 | `routeTree.gen.ts(45,7): TS4023 Exported variable 'IndexRoute' has or is using name 'SearchParams' … cannot be named` | export `SearchParams` (47fe895) |
| F2 | `pnpm lint` checked nothing | ESLint flat config + `lint` scripts (ccd74af) |
| F3 | no test runner | Vitest (API, `buildApp()` split out of `index.ts`) + Playwright (web) (ccd74af) |
| F4 | lint: unused `CartItem` (`db.ts:1`), unused `navigate` (`checkout.tsx:15`) | cleared in batches A and W2 |

## Assumed terms

These were not confirmed by the interviewer:
- auth is always enforced;
- adding a persona already in the cart merges it into one line;
- price bounds are inclusive;
- quantity is capped at 99.

`ENFORCE_AUTH` is removed. `JWT_SECRET` is optional and documented in the README.

## Judgement calls left open

These were raised in review and deliberately not changed.

**API**
- Login builds `AuthResponse` in two places, so a helper would help.
- The scrypt parameters are not recorded in the stored hash string.
- The `/auth/me` 404 branch can no longer be reached.
- `checkout.ts` still reads the raw Maps.
- Stripping empty-string query params could live in `personaFilterSchema`.

**Shared**
- Email is defined three ways (`userSchema` and `checkoutSchema` stay plain).
- `99` is repeated in the schemas and in `MAX_CART_QUANTITY`.

**Web**
- The `"auth_token"` literal appears five times.
- `post` and `put` drop falsy bodies.
- A remove error stays visible after a later successful update.

**Tests**
- Spec and test files are named after batches and bug numbers.
- The base-URL and CORS passthrough helpers sit in each spec instead of the Playwright config.
- `PW_API_UPSTREAM` is a stopgap that was only needed before #1 merged.
- The W1 spec relies on an SVG-path selector and `waitForTimeout`.

**Repo hygiene**
- There is no `.gitattributes`. Mixed CRLF and LF files caused three whole-file rewrites, all caught in review and reverted.
