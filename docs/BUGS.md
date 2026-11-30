# BUGS — Agentic Personas Storefront

- **START**: 1796062657 (10:17 PST, 2026-11-30). Session: 60 min. Batch window: 10:35–11:08. Walkthrough from 11:08.
- **How to run**: `pnpm install --frozen-lockfile && pnpm build && pnpm dev` (API :3001, no `/api` prefix; web :5173). Checks: `pnpm typecheck`, `pnpm lint`, `pnpm test` (Vitest in `apps/api/test`, `buildApp()` + `inject`), `pnpm --filter @acme/web e2e` (Playwright in `apps/web/e2e`, against the real dev servers).
- **Default run**: no env vars (the README documents none). Every repro below runs that way unless it says otherwise.
- **Batch ports**: API inject tests need no port; a batch that serves the app uses API `3100+B` / web `5200+B`.

## Workspace

| Package | Role | Internal deps |
|---|---|---|
| `packages/shared` | Zod schemas and types | — |
| `apps/api` | Fastify REST API, in-memory DB (`db.ts`) | shared |
| `apps/web` | React SPA (TanStack Router + Query) | shared |

## Failure inventory

| # | Command | Error | Meaning | Status |
|---|---|---|---|---|
| F1 | `pnpm typecheck` | `routeTree.gen.ts(45,7): TS4023 ... 'SearchParams' ... cannot be named` | `declaration: true` needs the route's search type exported; blocked web typecheck. | setup (47fe895) |
| F2 | `pnpm lint` | (none: no package had a lint script) | Lint checked nothing. | setup: ESLint added (ccd74af) |
| F3 | test | (none: no runner, no tests) | Nothing could pin a fix. | setup: Vitest + Playwright (ccd74af) |
| F4 | `pnpm lint` | `api/src/db.ts:1 'CartItem' is defined but never used`; `web/src/routes/checkout.tsx:15 'navigate' is assigned a value but never used` | Dead code; `navigate` checked: confirmation renders without it. | open (batches A, W2) |

**Baseline** (after setup): build 3/3 green; typecheck 4/4 green; lint 2 errors (F4); API tests 1/1 green; e2e 1/1 green. Start: both servers up; every protected route answers 500 (#1).

## Journeys

- **J1 Browse**: 1 open `/`, 15 cards with prices · 2 search "security" · 3 specialty Data · 4 tier Enterprise · 5 price bounds (`minPrice=0`, `=50`, `maxPrice=50`) · 6 each sort · 7 no-match shows "No personas found".
- **J2 Detail**: 1 `/personas/p-001` price $49.99, 4.8 stars, capabilities · 2 same price on catalog card · 3 unknown id → "Persona not found" · 4 no errors while logged out.
- **J3 Auth**: 1 register → nav shows username · 2 reload → still signed in · 3 sign out clears token · 4 reload after sign out → signed out · 5 login → nav shows username · 6 `/auth/me` valid 200 / missing 401 / tampered 401.
- **J4 Cart**: 1 add → badge 1 · 2 add same → one line qty 2 · 3 second persona → total to the cent · 4 `+` · 5 `−` · 6 remove · 7 reload keeps cart · 8 qty 0 rejected.
- **J5 Favorites**: 1 heart fills · 2 shows on `/favorites` · 3 unfavorite · 4 favoriting twice is a no-op.
- **J6 Checkout**: 1 place order → confirmation with same total · 2 badge clears · 3 `/cart` empty.
- **J7 Isolation**: 1 B's cart empty · 2 B's favorites empty · 3 B can't PUT A's item · 4 B can't DELETE A's item.

On the default run J3.2 and everything from J3.6 to J7 fails at #1. The sweep ran them against a scratch API with `ENFORCE_AUTH=true` to see past it.

## Findings

| # | Title | Kind | Risk | Batch | Depends on | Status |
|---|---|---|---|---|---|---|
| 1 | Auth skipped unless `ENFORCE_AUTH=true` → every protected route 500 | Security | high | S | — | fixed (PR #5, merged) |
| 2 | `DELETE /cart/:itemId` deletes another user's item (IDOR) | Security | high | S | 1 | fixed (PR #5, merged) |
| 3 | Unsalted 32-bit password hash; colliding passwords log in | Security | high | S | — | fixed (PR #5, merged) |
| 4 | Hard-coded JWT secret, no expiry, token for missing user accepted, ids reused | Security | high | S | 1 | fixed (PR #5, merged) |
| 5 | Logout leaves token in localStorage; reload signs back in | Security | medium | S | — | fixed (PR #5, merged) |
| 6 | Token in localStorage readable by any XSS | Security | low | S | 4 | proposal (PR #5 notes) |
| 7 | CORS `methods` omits DELETE | Bug | high | S | — | fixed (PR #5, merged) |
| 8 | Login response omits `username` → blank nav name | Bug | medium | S | — | fixed (PR #5, merged) |
| 9 | Session restore keeps token on non-401 failure | Bug | medium | S | 1 | fixed (PR #5, merged) |
| 10 | `minPrice` filter uses `<=` (inverted) | Bug | high | A | — | fixed (PR #3, merged) |
| 11 | Checkout never empties the cart → double orders | Bug | high | A | 1 | fixed (PR #3, merged) |
| 12 | `personaFilterSchema` unused: `minPrice=abc`, `specialty=Bogus` → 200 [], `0` dropped | Bug | medium | A | — | fixed (PR #3, merged) |
| 13 | `POST /favorites` with no body → 500 | Bug | medium | A | 1 | fixed (PR #3, merged) |
| 14 | Client sends `Content-Type: application/json` on body-less DELETE → 400 | Bug | high | W1 | 1, 7 | fixed (PR #6, merged) |
| 15 | Cart badge key `["cart-count"]` never invalidated | Bug | medium | W1 | 1 | fixed (PR #6, merged) |
| 16 | `−` at qty 1 sends 0 → silent 400; cart mutation errors not rendered | Bug | low | W1 | 1 | fixed (PR #6, merged) |
| 17 | Zod 400 shown as `[object Object]` | Bug | low | W1 | — | fixed (PR #6, merged) |
| 18 | Query client retries 4xx | Bug | low | W1 | — | fixed (PR #6, merged) |
| 19 | Catalog `queryKey` ignores filters → list never changes | Bug | high | W2 | — | fixed (PR #4, merged) |
| 20 | Persona card shows price × 100 ($4999.00) | Bug | high | W2 | — | fixed (PR #4, merged) |
| 21 | Favorite heart toggle inverted | Bug | high | W2 | 1, 7, 14 | fixed (PR #4, merged) |
| 22 | `["favorites"]` key holds two shapes → empty list / white-screen crash; fetched while logged out | Bug | medium | W2 | 1 | fixed (PR #4, merged) |
| 23 | StarRating gradient `id="half"` duplicated across cards | Bug | low | W2 | — | fixed (PR #4, merged) |
| 24 | UI drops `minPrice=0` / `maxPrice=0` (truthiness) | Bug | low | W2 | 12 | fixed (PR #4, merged) |
| 25 | Emails unique only case-sensitively; whitespace-only username/name accepted | Bug | low | V | — | fixed (PR #2, merged) |
| 26 | Cart quantity has no upper bound (1e9 accepted) | Bug | low | V | — | fixed (PR #2, merged) |
| 28 | Web on any port but :5173 → CORS blocks every fetch; catalog silently empty (user report) | Bug | high | C | S | open |
| 27 | Cart merge `existing.quantity += quantity` exceeds the 99 cap (new, from V review) | Bug | low | A | 1, 26 | fixed (PR #3, merged) |

### #1 Auth skipped unless `ENFORCE_AUTH=true`
The user signs in fine, but the cart, favorites, checkout and `/auth/me` all fail. The API answers **500**, which looks like a server crash, not an auth problem. Expected: a valid token gets 200, and a missing or bad token gets 401 (GLOSSARY "Token"). Repro: `curl -s localhost:3001/cart -H "Authorization: Bearer <valid>"` → `500 "Cannot destructure property 'id' of 'request.user' as it is null."`. Root cause: `apps/api/src/middleware/auth.ts:3,9-11` returns before `jwtVerify()` unless an undocumented env flag is set. `request.user` stays null and every handler that destructures it throws. Hypothesis: the planted kill-switch, not a jwt bug, because `ENFORCE_AUTH=true` gives correct 200/401. Fix: always `await request.jwtVerify()`, `return reply.code(401)` on failure, and delete the flag.

### #2 `DELETE /cart/:itemId` IDOR
User B can remove user A's cart line. Expected: users never change each other's carts (GLOSSARY "Cart"). Repro (after #1): A adds p-002 and gets `cart-1`. B sends `DELETE /cart/cart-1` and gets 200, and A's cart is now empty. Root cause: `apps/api/src/routes/cart.ts:78` checks `!item` but never `item.userId !== userId`. Its sibling `PUT` at `:64` does check. Ids are sequential, so they are easy to guess. Fix: the same ownership check, answering 404.

### #3 Weak password hash
A password that isn't the user's still logs in. Expected: passwords are stored only as a real hash (GLOSSARY "User"). Repro: register with `AaAaAa`, then log in with `BBBBBB` → 200 with a token. Root cause: `apps/api/src/routes/auth.ts:8-16` `simpleHash` is a 32-bit Java-style string hash with no salt, compared with `!==`. Fix: `node:crypto` `scrypt` with a random salt and `timingSafeEqual`, so no new dependency is needed.

### #4 JWT secret, expiry, subject and id reuse
Anyone can forge a token, tokens never expire, and a token for a user that doesn't exist works. After a restart, an old token for `user-1` acts as whoever registers first. Expected: a token identifies one existing user, and a missing or invalid subject gets 401. Repro (after #1): `app.jwt.sign({id:'user-999'})` → `POST /cart` 200. `restart.mts` → old token `/auth/me` returns 200 as `mallory`. Root cause: `apps/api/src/app.ts:18` literal secret; `routes/auth.ts:39,61` sign with no `expiresIn`; `routes/auth.ts:6,31` counter ids; the middleware never loads the user. Fix: secret from `JWT_SECRET` (with a random per-boot secret when it's unset, so the default run still works and old tokens die on restart); `expiresIn: "1h"`; `authenticate` loads the user and returns 401 if missing; `crypto.randomUUID()` ids.

### #5 Logout leaves the token
After signing out and reloading, the user is signed in again. Expected: logout ends the session (J3.3–J3.4). Repro: Playwright `ui.spec`: after logout `token in LS: true`, after reload the nav shows the username. Root cause: `apps/web/src/lib/auth.tsx:55-58` never calls `localStorage.removeItem("auth_token")` or clears the query cache. Fix: remove the token and `queryClient.clear()`.

### #6 Token in localStorage
Any XSS could read the JWT. There's no XSS sink today (no `dangerouslySetInnerHTML`), so the risk is low. Fix: #4's expiry bounds the damage. Moving to an httpOnly cookie is a **proposal** for the walkthrough, too large for this session.

### #7 CORS omits DELETE
"Remove" and "unfavorite" fail in the browser, while curl shows the route working. The preflight answers **204**, which looks like success. Repro: `curl -si -X OPTIONS localhost:3001/cart/x -H 'Origin: http://localhost:5173' -H 'Access-Control-Request-Method: DELETE'` → `access-control-allow-methods: GET, POST, PUT, OPTIONS`. Root cause: `apps/api/src/app.ts:16`. Fix: add `"DELETE"`.

### #8 Login omits username
After login the nav username is blank. After register it's correct. Expected: `AuthResponse.user = {id, username, email}` (shared `schemas/auth.ts`). Repro: `POST /auth/login` → `"user":{"id":"user-1","email":"a@x.com"}`. Root cause: `apps/api/src/routes/auth.ts:62-65` builds the object by hand without the type. Fix: type it `AuthResponse` and include `username`.

### #9 Session restore on non-401
When `/auth/me` fails with anything but 401, the UI shows signed-out but keeps sending the token. Root cause: `apps/web/src/lib/auth.tsx:40-44` clears the token only on 401. Fix: clear it on any 4xx from `/auth/me`. Depends on #1 for a real-API repro (#1's 500 is what shows it today).

### #10 `minPrice` inverted
`?minPrice=80` returns the 13 personas priced ≤ $79.99 instead of the 2 priced ≥ $80. Expected: inclusive lower bound (GLOSSARY "Catalog filter"). Repro: `curl -s 'localhost:3001/personas?minPrice=80' | jq 'map(.price)'` → `[49.99, …, 79.99]`. Root cause: `apps/api/src/db.ts:365` `p.price <= filters.minPrice`. Fix: `>=`.

### #11 Checkout doesn't empty the cart
After "Order Confirmed!", the cart still holds every item, and a second checkout creates `order-2`, so the user pays twice. Expected: checkout empties the cart (GLOSSARY "Checkout"). Repro (after #1): checkout → 201 `order-1`; `GET /cart` → 2 items; checkout again → 201 `order-2`. Root cause: `apps/api/src/routes/checkout.ts` never calls `db.cart.clearForUser(userId)` (`db.ts:445`, unused). It also reads the raw Maps instead of the db layer, which is why it missed the clear. Fix: call `db.cart.clearForUser` after `orders.create`.

### #12 Filter schema unused
`?minPrice=abc` gives `200 []` (NaN), `?specialty=Bogus` gives `200 []`, and `?minPrice=0` is ignored. Expected: invalid filters get 400 (shared `personaFilterSchema`). Root cause: `apps/api/src/routes/personas.ts:6-14` casts the query and uses `Number()` and truthiness instead of `safeParse`. Fix: `personaFilterSchema.safeParse(request.query)` with a 400, and treat empty strings as absent.

### #13 `POST /favorites` with no body → 500
Expected: 400. Repro (after #1): `POST /favorites` with no body → `500 "Cannot destructure property 'personaId' of 'request.body'"`. Root cause: `apps/api/src/routes/favorites.ts:26` raw cast. Fix: a zod schema `{personaId: z.string().min(1)}` with `safeParse`.

### #14 JSON content-type on body-less DELETE
Even with CORS and auth fixed, remove and unfavorite get **400** `FST_ERR_CTP_EMPTY_JSON_BODY`, which looks like the client sent bad data. Root cause: `apps/web/src/lib/api.ts:22-25` always sets `Content-Type: application/json`, and Fastify rejects an empty JSON body. Fix: set the header only when there's a body.

### #15 Cart badge stale
The badge stays at 0 after add, and stays at 3 after checkout. Root cause: `apps/web/src/routes/__root.tsx:16` uses `["cart-count"]`, while mutations invalidate `["cart"]`. Fix: use `["cart"]` and derive the count.

### #16 `−` at quantity 1
It sends `{quantity:0}`, gets a 400, and nothing shows. Root cause: `apps/web/src/components/CartItem.tsx:40` has `disabled:` styles but no `disabled` prop, and `routes/cart.tsx` never renders mutation errors. Fix: disable at 1 and render the errors.

### #17 `[object Object]` errors
Zod 400s return `error` as a `flatten()` object, and `apps/web/src/lib/api.ts:40` uses it as the message. Fix: build a readable string when `error` isn't a string.

### #18 Retries 4xx (unconfirmed)
`apps/web/src/lib/queryClient.ts:7` sets `retry: 1` for every error. Fix: no retry on 4xx.

### #19 Catalog filters don't refetch
Search, specialty, tier and sort change the URL but the grid stays at 15 cards in default order. Repro: Playwright J1.2: `?q=security` shows 15 cards; reload shows 1. Root cause: `apps/web/src/routes/index.tsx:43` `queryKey: ["personas"]`. Fix: `["personas", search]`.

### #20 Card price × 100
The card shows `$4999.00/mo` for $49.99. Root cause: `apps/web/src/components/PersonaCard.tsx:63` `(persona.price * 100).toFixed(2)`. Fix: `persona.price.toFixed(2)`.

### #21 Favorite toggle inverted
Clicking an empty heart sends DELETE. Root cause: `apps/web/src/routes/personas/$personaId.tsx:43-45` `!isFavorited ? delete : post`. Fix: swap the branches.

### #22 Favorites cache collision
Going from detail to favorites shows "no favorites". Going from favorites to detail white-screens with `favorites.includes is not a function`. Root cause: `$personaId.tsx:22-28` caches `string[]` under `["favorites"]`, while `routes/favorites.tsx:17` caches `{favorites}` under the same key, and there's no `enabled: !!user`. Fix: one queryFn and shape, with `select` for the ids, `enabled: !!user`.

### #23 Duplicate gradient id
Every partial star on the catalog uses `id="half"`, so they all show the first card's fill. Root cause: `apps/web/src/components/StarRating.tsx:23`. Fix: `useId()`.

### #24 UI drops 0 bounds
Root cause: `apps/web/src/routes/index.tsx:23-24,38-39` truthiness checks. Fix: `!== undefined`.

### #25 Email case and blank names
`A@X.com` registers alongside `a@x.com`, and the username `"   "` is accepted. Root cause: `packages/shared/src/schemas/auth.ts:4-5,13`, `order.ts:5` have no `trim()` or `toLowerCase()`. Fix: trim and lowercase email in the register and login schemas, and trim names.

### #26 Unbounded quantity
`quantity: 1e9` gives total `49990000000`, and checkout accepts it. Root cause: `packages/shared/src/schemas/cart.ts:15,21` have no `.max()`. Fix: `.max(99)` (*assumed* cap).

### #27 Cart merge exceeds the quantity cap
Found by batch V's review. With #26 the request schemas cap quantity at 99, but `apps/api/src/db.ts:~421` merges with `existing.quantity += quantity`, so two adds of 99 make a 198 line. Expected: a line never exceeds 99 (*assumed* cap). Fix: reject the overflowing add with 400. Test: add 99, add 1 → 400, line stays 99.

### #28 Catalog empty on a second dev server
Reported by the user mid-session: "I still cannot see the cards." A second `pnpm dev` while :5173 is taken makes Vite fall back to :5174 (`apps/web/vite.config.ts` has `port: 5173`, no `strictPort`). The API allows only `http://localhost:5173` (`apps/api/src/app.ts` CORS `origin`), so every fetch is blocked, and the catalog renders nothing instead of an error. The preflight answers **204** yet fails. Repro (Playwright, `scratchpad/cards.spec.ts`): `PORT 5173: price tags=15; errors=[]`, `PORT 5174: price tags=0; errors=["Access to fetch at 'http://localhost:3001/personas' from origin 'http://localhost:5174' has been blocked by CORS policy …"]`. Hypothesis: hard-coded origin plus silent port fallback. Fix: dev CORS allows any `http://localhost:<port>`; `strictPort: true`; the catalog renders its error state. Batch C after S merges (S owns `app.ts`).

## Dropped

- In-memory state lost on restart (`db.ts`): the README says "in-memory database", so it's by design. The security part (reused ids) is #4.
- O(n) scans of cart and users: fine at seed scale.
- `checkout.ts` bypasses the db layer: folded into #11's fix, not critical on its own.

## Batches

| Batch | Kind | Files it owns | Findings | Depends on | Est. (min) | PR | Merged |
|---|---|---|---|---|---|---|---|
| S | Security (+ bugs in its files) | `api/src/middleware/auth.ts`, `api/src/app.ts`, `api/src/index.ts`, `api/src/routes/auth.ts`, `api/src/routes/cart.ts`, `web/src/lib/auth.tsx` | 1, 2, 4, 3, 7, 5, 8, 9, 6 | — | 15 | #5 | yes |
| A | Bug (API) | `api/src/db.ts`, `api/src/routes/personas.ts`, `api/src/routes/checkout.ts`, `api/src/routes/favorites.ts` | 10, 11, 12, 13, 27, F4(db) | S for #11/#13 evidence | 12 | #3 | yes |
| W2 | Bug (web pages) | `web/src/routes/index.tsx`, `web/src/components/PersonaCard.tsx`, `web/src/routes/personas/$personaId.tsx`, `web/src/routes/favorites.tsx`, `web/src/components/StarRating.tsx`, `web/src/routes/checkout.tsx` | 19, 20, 21, 22, 23, 24, F4(web) | S for #21/#22 evidence | 15 | #4 | yes |
| W1 | Bug (web shell) | `web/src/lib/api.ts`, `web/src/lib/queryClient.ts`, `web/src/routes/__root.tsx`, `web/src/components/CartItem.tsx`, `web/src/routes/cart.tsx` | 14, 15, 16, 17, 18 | S for evidence | 12 | #6 | yes |
| C | Bug (config) | `api/src/app.ts` (after S), `web/vite.config.ts`, `web/src/routes/index.tsx` (after W2) | 28 | S, W2 | 6 | | |
| V | Bug (shared) | `packages/shared/src/schemas/*` | 25, 26 | — | 6 | #2 | yes |

**Clock deviation**: every batch needs #1 fixed before its auth findings can go red to green on the default run. Waiting would serialize the whole window, so A, W1 and W2 start now. Each fixes its auth-independent findings first and writes its auth-dependent tests, then runs `git merge bugfix` when S lands and turns those green. Tests live in `apps/api/test/*.test.ts` (one file per batch: `security.test.ts`, `api-bugs.test.ts`, `shared.test.ts`) and `apps/web/e2e/*.spec.ts` (`w1.spec.ts`, `w2.spec.ts`).

## Acceptance

- **S**: `pnpm --filter @acme/api test` with `security.test.ts` red before and green after, on the default run (no env): valid token → 200, missing/tampered/forged-for-missing-user → 401; B `DELETE` A's item → 404 and A's item survives; colliding password → 401; token carries `exp`; preflight DELETE lists `DELETE`; login user has `username`. Journeys J3.1–J3.6, J7.4 pass.
- **A**: `api-bugs.test.ts`: `minPrice=80` → only ≥ 80; `minPrice=abc` / `specialty=Bogus` → 400; `minPrice=0` → all 15; checkout → cart empty, second checkout 400; `POST /favorites` no body → 400. Lint clean in `api`. J1.5, J6.3 pass.
- **W1**: `w1.spec.ts` against the real dev API: remove item works (J4.6), unfavorite sends a DELETE that succeeds (J5.3), badge tracks add and checkout (J4.1, J6.2), `−` disabled at 1.
- **W2**: `w2.spec.ts` against the real dev API: J1.2–J1.6 grid follows the filters, card shows `$49.99/mo`, heart click sends POST then DELETE (J5.1, J5.3), favorites → detail → favorites never white-screens (J5.2), unique gradient ids. Lint clean in `web`.
- **V**: `shared.test.ts`: `A@X.com` after `a@x.com` → 409; `"   "` username → 400; quantity 1000 → 400.
