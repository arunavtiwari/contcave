# Production release

Production data changes are run by hand by the owner, with the production `DATABASE_URL` set only in
the shell for that command. Never run `prisma db push` against production: indexes come only from
`scripts/ensure-indexes.mjs`, and data fixes from the one-off scripts below. Every script defaults to a
dry run that prints the target database first; check that it names production before adding
`--execute`.

## Checklist for the `sam` release

Run in this order. Steps 1 to 5 go before the deploy, 7 to 11 after it.

1. **Tax setup.** The release starts the GST billing, so these must exist first (`docs/gst-invoicing-plan.md`
   section 13): a TCS registration in every state where ContCave has GST-registered studios, Uttar Pradesh
   included, and a TAN for the income-tax TDS.
2. **Vercel keys.** `ANTHROPIC_API_KEY` and `GOOGLE_MAPS_SERVER_API_KEY` set for production.
3. **Indexes, dry run.** `npm run ensure:indexes` lists every index in `scripts/lib/indexes.mjs` that
   the database lacks. New in this release: the `ConciergeConversation`, `ConciergeShortlist` and
   `ConciergeToolCall` indexes, `Package_listingId_idx` and the two `Transaction` payment-reference indexes. Anything else listed was already missing
   from production; read the list before going on.
4. **Indexes.** `npm run ensure:indexes -- --execute`, then `npm run ensure:indexes -- --verify`
   (exits non-zero while any index is missing). A unique index fails to build if the collection
   already holds duplicates; the error names the index, so fix the data and run it again.
5. **ContCave's own account.** Managing curated studios now needs the Admin role instead of a fixed email
   address. The live code already honours the role, so give it before the deploy:
   `node scripts/grant-admin-role.mjs <email>`, then with `--execute`. Don't deploy until the same command
   with `--verify` succeeds; it fails while the account isn't an admin.
6. **Merge and deploy.** Merge `sam` into `main`; Vercel deploys production from it. The "Sync QStash Schedules" workflow then applies `lib/cron/qstash-schedules.json` by itself; check
   that the run is green.
7. **TCS GSTINs.** Enter the TCS registration of each state on the admin Finance page.
8. **GSTIN state codes.** Owners who saved a GSTIN before the state code was stored get it filled in:
   `node scripts/backfill-gstin-state-codes.mjs`, then with `--execute`. It decrypts each GSTIN, so set
   the production `ENCRYPTION_MASTER_KEY` in the shell as well as `DATABASE_URL`. Run it only after the
   deploy: the old code can change a GSTIN without its state code.
9. **Review counts.** Listings now store `reviewCount`, which the studios page and AI search rank on;
   new reviews keep it current, so backfill older listings once:
   `node scripts/backfill-review-counts.mjs`, then the same with `--execute`. The script is
   local-only (listed in `.git/info/exclude`, so it is not in the repository); ask the owner for it.
   Delete it once production is backfilled.
10. **Extra-hour rates.** Bookable listings created before `extraHourPrice` existed get their hourly
   price as a starting rate: `node scripts/backfill-extra-hour-price.mjs`, then with `--execute`.
    Not yet run on production; delete the script once it has been.
11. **Old refunds and credit notes.** Manual refunds and credit notes typed with paise may have been
    recorded 100 times too large by earlier versions. Compare the ones with decimals against Cashfree and
    report any that differ to the owner before correcting them. Payments that arrived for an already closed
    extension or charge are refunded by the hourly invoice-retry job after the deploy; refunds Cashfree
    refuses show on the admin Failures tab.

The listing geo index (`locationPoint_2dsphere`) is deliberately not in `ensure-indexes`: production
already has it. If a new database logs "unable to find index" for `$geoNear`, create it once with
`db.Listing.createIndex({ locationPoint: "2dsphere" }, { name: "locationPoint_2dsphere" })`.

## Keeping indexes in step

Every `@@index`, `@@unique` and `@unique` in `prisma/schema.prisma` must be in
`scripts/lib/indexes.mjs`; `tests/unit/infra/indexes.test.ts` fails when one is missing or extra.
