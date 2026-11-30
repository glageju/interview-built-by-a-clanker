# Glossary — Agentic Personas Storefront

Terms as the brief, the shared schemas (`packages/shared`) and the API define them. *Assumed* marks a rule the code implies but nobody has confirmed.

| Term | Meaning | Source |
|---|---|---|
| **Persona** | A purchasable AI agent product: id (`p-NNN`), name, tagline, description, avatar, one **Specialty**, capabilities, **Price**, **Rating**, review count, one **Tier**. | `schemas/persona.ts` |
| **Specialty** | One of Engineering, Design, Data, Security, DevOps, Product. | `PersonaSpecialty` |
| **Tier** | One of Starter, Pro, Enterprise. | `PersonaTier` |
| **Price** | Persona price in US dollars, a decimal number (e.g. `49.99`). | seed data |
| **Rating** | Average review score from 1 to 5 inclusive. | `personaSchema` |
| **Catalog filter** | `GET /personas` narrowed by `q` (text search), `specialty`, `tier`, `minPrice`, `maxPrice` and ordered by `sort`. Every given filter applies together (AND). *Assumed:* `q` matches name, tagline or description case-insensitively; price bounds are inclusive. | `personaFilterSchema` |
| **Sort** | `price-asc`, `price-desc`, `rating-desc`, `name-asc`. No sort keeps catalog order. | `personaFilterSchema` |
| **User** | A registered account: id, username (3–30 chars), email (unique, valid), password (min 6). Password is stored only as a hash. | `schemas/auth.ts` |
| **Token** | JWT issued on register and login; required on every **protected route** (cart, favorites, checkout, `/auth/me`). A missing, invalid or tampered token gets 401. | `middleware/auth.ts`, brief |
| **Cart** | The signed-in user's own list of **Cart items** plus **Cart total**. Users never see or change each other's carts. | `schemas/cart.ts` |
| **Cart item** | One persona in a cart with an integer **Quantity** ≥ 1. Adding a persona already in the cart increases its quantity rather than adding a second line (*assumed*). | `cartItemSchema` |
| **Cart total** | Sum over cart items of price × quantity, in dollars, rounded to cents. | `Cart` |
| **Favorite** | A persona a user has saved; a set per user, so favoriting twice is a no-op. | `db.ts` |
| **Checkout** | Turns the user's non-empty cart into an **Order** with the customer's name and email, then empties the cart. | `checkoutSchema` |
| **Order** | id, owning user, snapshot of items, total (equal to the cart total at checkout), customer name and email, creation time. | `orderSchema` |

## Unclear terms

1. **Auth enforcement**: the API skips token checks unless `ENFORCE_AUTH=true`, which the README never mentions. *Assumed:* auth is always enforced, as the brief's "JWT auth" says.
2. **Duplicate add-to-cart**: merge into one line, or add a second line? *Assumed:* merge.
3. **Price bounds**: are `minPrice`/`maxPrice` inclusive? *Assumed:* inclusive.
