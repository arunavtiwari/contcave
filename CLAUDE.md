# CLAUDE.md

This file provides guidance to Claude Code when working with code in this repository.

## What this project is

Contcave is a studio booking marketplace. The platform enables hosts to list and manage creative studios (photography, video, podcast, events) with availability and pricing controls, while allowing guests to discover and book these spaces.

## Commands

```bash
npm run type-check    # tsc --noEmit (run this before committing)
npm run check         # type-check + lint together
npm run test:unit     # Vitest unit tests (pure logic, no DB or browser)
npm run eval:search   # Score the AI search parser on labelled queries
npm run test:integration  # Vitest against a throwaway local MongoDB (services that move money or bookings)
npm run test:sandbox  # Real payments and refunds against Cashfree's sandbox (test money, no database)
npm run test:e2e      # Playwright smoke: paid booking, listing create/edit, admin staff access
npx prisma generate   # Regenerate client after schema changes
```

## Bash commands

Prefer these over defaults when available. Fall back silently if missing.

- **Search content:** `rg` over `grep`
- **Find files:** `fd` over `find`
- **Structural/AST search:** `ast-grep` (`sg`) for refactors and pattern-based code search in TS/TSX
- **JSON:** `jq` for parsing, filtering, or transformation in pipelines
- **GitHub operations:** `gh` for PRs, issues, reviews, CI status, releases
- **Circular deps:** `madge --circular`
- **Dead code:** `knip`

## Editing files

- Targeted changes: the Edit tool (exact, unique matches; fails instead of guessing). Whole small files: Write.
- Bulk mechanical changes across many files: `ast-grep` (`sg`) for code, or a script saved as a file, then review the whole `git diff` before keeping it.
- Never edit source through inline heredoc scripts (Python, sed or otherwise): they mangle backslashes and regexes and can leave half-applied edits.

## Route protection

Route protection is server-side and reads the user from the database on every request: `app/(main)/dashboard/layout.tsx` requires a signed-in user, the admin dashboard layout requires a staff role (`ADMIN` or `FINANCE`) and each admin page checks its permission. `proxy.ts` handles headers, rate limits and the admin host, not sessions. Admin permissions and admin page layout rules are in `.claude/rules/admin.md`, which loads when working on admin files; never compare roles directly for admin features.

## Server Action pattern

All mutations use the `createAction` wrapper from `lib/actions-utils.ts`:

```ts
export const myAction = createAction(
  zodSchema,
  { requireAuth: true, allowedRoles: ["OWNER"] },
  async (data, { user }) => { /* handler */ }
);
```

Returns `ActionResponse<T> = { success, data?, error?, details? }`. Throw `UserFacingError` for messages intended to reach the client. Other errors are logged and returned as generic 500s in production.

## API route pattern

All routes use helpers from `lib/api-utils.ts`:

```ts
return createSuccessResponse(data);          // { success: true, data, timestamp }
return createErrorResponse("message", 400);  // { success: false, error, timestamp }
return handleRouteError(error, "context");   // logs + returns 500
```

## Data types

Prisma models are never passed to client components directly. Use the "safe" variants which serialize `Date → string`:

- `SafeUser` — from `types/user.ts`; includes `role: UserRole`
- `safeListing` — from `types/listing.ts`; omits `addons`, `packages`, `operationalDays/Hours`, `actualLocation`
- `SafeReservation` — from `types/reservation.ts`

Four roles: `CUSTOMER` | `OWNER` | `ADMIN` | `FINANCE` (defined in both Prisma enum and `types/user.ts`).

## Encryption

Sensitive fields (bank account number, IFSC, GSTIN, Cashfree vendor ID) are stored AES-256-CBC encrypted. Each encrypted value has a companion `*IV` field storing the initialization vector. Always use `encryptionService` from `lib/security/encryption.ts` (server-only) and `decryptPaymentDetailsInternal` from `lib/payment-details.ts` to read them — never access the raw DB fields directly.

## Payments (Cashfree)

All Cashfree API functions live in `lib/cashfree/cashfree.ts`:
- `cfCreateOrder` — payment orders (PG API)
- `cfEnsureVendor` / `cfUpdateVendor` — Easy Split vendor management
- `cfCreateRefund` / `cfFetchOrder` — order management

`CASHFREE_ENV=SANDBOX|PRODUCTION` controls which base URL is used. All Cashfree HTTP calls must go through the Fixie proxy (`getFixieProxyAgent()` from `lib/fixie-proxy.ts`) because Cashfree enforces IP whitelisting. Do not call Cashfree directly without the proxy agent.

`CASHFREE_VENDOR_SCHEDULE_OPTION` (default `2` = T+1) sets the settlement schedule for new vendors — check which schedule IDs are enabled in the merchant dashboard before changing this.

## Storage

Images/files are stored in Cloudflare R2, accessed via the AWS S3 SDK (`lib/storage/r2.ts`). Presigned URLs are generated server-side for uploads. Public CDN is at `assets.contcave.com`.

Every uploaded photo also gets the fixed sizes in `lib/storage/photoSizes.ts` (`<original>.w640.webp`), created by `/api/upload/photo-sizes` right after the upload and deleted with the original. Show uploaded photos with `StoredImage` from `components/ui`, which falls back to the original when a size is missing; use `next/image` only for site assets. Changing a width means creating that size for every stored photo first.

## UI components

Every interactive control comes from `components/ui`. Check there before building any UI, and extend a shared component rather than copying it.

- Behaviour comes from Radix (focus, keyboard, ARIA, scroll lock); the look is ours (Tailwind tokens in `styles/globals.css`, `cva` variants, `cn`). `components.json` is set up for shadcn, using `react-icons` instead of lucide.
- Dialogs: `Dialog` is the one base. `components/modals/Modal.tsx` (title, body, actions) and `Sheet` (phone panel) are built on it, and so is every custom media dialog. Never hand-build a `fixed inset-0` overlay.
- Also shared: `Tabs` (`keepMounted` keeps hidden panels in the HTML for SEO), `NavTabs` (link tabs), `Popover`, `DropdownMenu`, `Tooltip`, `Switch`, `RadioGroup`, `Checkbox`, `Input`, `SearchInput`, `Textarea`, `Select`, `Spinner`, `LoadingOverlay`, `Button` (including `variant="link"`), `FormSection`/`FormActions` (settings forms), `DetailList` (`DetailItem`, `DetailLabel`, `DetailSection` for read-only details).
- Stored status codes reach the UI through `formatStatus` (`lib/utils.ts`), never raw (`DELIVERY_BLOCKED` → "Delivery blocked").
- ESLint enforces the system outside `components/ui` (`eslint.config.js`): no HTML `title`, raw `select`/`textarea`, `uppercase`, shadows, focus rings or hand-built `fixed inset-0` overlays, and sentence-case `title`/`label`/`subtitle`/`badge` strings.
- Focus is a border colour change only: no `ring-*` focus styles and no shadows.
- Layers: page chrome stays below `z-100000`; dialogs are `z-100001`; menus, popovers and Select menus `z-100002`; tooltips `z-100003`.

## UI patterns

Change the shared component, never one page. Before any UI change, look at the sibling pages and a real reference (Airbnb, shadcn, Stripe), and check Google's `modern-web-guidance` skill for the HTML, CSS or client-side pattern; then screenshot every page the change touches at 375px and desktop. Before any UI or UX change, use `zizi-skills:design-guide` for visual decisions and `frontend-design` for new or reshaped screens.

- **Copy**: sentence case, no all-caps labels, no explanatory footnotes or disclaimers ("Estimated", pricing notes), no taglines.
- **Links**: "Show all" and "Know more" actions use `Button variant="link" size="sm"`.
- **Tooltips**: only from `Tooltip`, never the HTML `title` attribute.
- **Menus**: `DropdownMenuItem` text is always shadcn's `text-sm`, regular weight, 16px icons; `size="lg"` only adds roomier padding and is for the user menu. `tone="destructive"` for sign-out and delete actions. Menus and popovers open `MENU_OFFSET` (4px, as shadcn) from their trigger; never pass a one-off `sideOffset`.

## Caching studio data

Studio data is read through Next's data cache, all under one tag, `STUDIOS_TAG` (`lib/listing/cacheTags.ts`): ranked feed pages (`lib/listing/feedCache.ts`), the public studio (`lib/listing/publicListing.ts`), related and featured studio cards (`lib/listing/related.ts`, `studioCards.ts`), the published-studios snapshot (`lib/listing/cities.ts`), reviews and amenities.

Invalidation is automatic: the Prisma client in `lib/prismadb.ts` drops `STUDIOS_TAG` after any write to `Listing`, `ListingSet`, `Package`, `ListingBlock`, `Review` or `Amenities` (`lib/listing/studioCacheInvalidation.ts`), so new code paths need nothing extra. Each cache also has a time ceiling for writes made outside a request (scripts, cron).

- New studio-derived caches: tag them with `STUDIOS_TAG`; if they read a model not in that list, add the model there.
- Never cache viewer-specific data: owners and admins read studios uncached (private location, archived studios), and date searches skip the feed cache because they depend on live bookings.
- Reservations, day statuses and Google Calendar events are always read live; blocked time slots come with the cached studio and are dropped on every `ListingBlock` write.

## Things to know

- Prisma's `contains` on MongoDB runs as an unescaped regex: wrap user search terms with `containsText()` from `lib/db/textSearch.ts`, or `+`, `.` and `(` break matches.
- `lib/prismadb.ts` is `server-only` and uses a global singleton to survive hot reloads in dev. Never import it from client components.
- `jsdom` and `isomorphic-dompurify` are in `serverExternalPackages` (`next.config.ts`) to avoid an ESM/CJS conflict at runtime — do not remove this.
- AI search and Spot use one shared Anthropic client and model in `lib/ai/claude.ts`; never create another client.
- Secondary data fetches on `/listings/[listingId]` (reservations, user, reviews) already run in `Promise.all` — maintain this pattern when adding more.
- The `ListingHead` desktop gallery shows 5 images above the fold, all `loading="eager"`, with the main image `fetchPriority="high"` (Next 16 deprecates `priority`).

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Analytics and tracking

GTM loads once in `app/(main)/layout.tsx`; GA4 and Google Ads are configured inside the container. All dataLayer events go through `lib/analytics/tracking.ts`, which also sends the matching Meta Pixel + Conversions API event under a shared `event_id`. Visitors are opted in until they decline in the cookie banner. `docs/tracking-events.md` is the event map — update it when adding or changing an event.
