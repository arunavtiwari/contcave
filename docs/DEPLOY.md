# Production release

Production data changes are run by hand by the owner, with the production `DATABASE_URL` set only in
the shell for that command. Never run `prisma db push` against production: indexes come only from
`scripts/ensure-indexes.mjs`, and data fixes from the one-off scripts below. Every script defaults to a
dry run that prints the target database first; check that it names production before adding
`--execute`.

## Checklist for the `sam` release

Run in this order. Steps 1 and 2 go before the deploy, 3 to 5 after it.

1. **Indexes, dry run.** `npm run ensure:indexes` lists every index in `scripts/lib/indexes.mjs` that
   the database lacks. New in this release: the `ConciergeConversation`, `ConciergeShortlist` and
   `ConciergeToolCall` indexes and `Package_listingId_idx`. Anything else listed was already missing
   from production; read the list before going on.
2. **Indexes.** `npm run ensure:indexes -- --execute`, then `npm run ensure:indexes -- --verify`
   (exits non-zero while any index is missing). A unique index fails to build if the collection
   already holds duplicates; the error names the index, so fix the data and run it again.
3. **Deploy** the release.
4. **Review counts.** Listings now store `reviewCount`, which the studios page and AI search rank on;
   new reviews keep it current, so backfill older listings once:
   `node scripts/backfill-review-counts.mjs`, then the same with `--execute`. The script is
   local-only (listed in `.git/info/exclude`, so it is not in the repository); ask the owner for it.
   Delete it once production is backfilled.
5. **Extra-hour rates.** Bookable listings created before `extraHourPrice` existed get their hourly
   price as a starting rate: `node scripts/backfill-extra-hour-price.mjs`, then with `--execute`.
   Not yet run on production; delete the script once it has been.

The listing geo index (`locationPoint_2dsphere`) is deliberately not in `ensure-indexes`: production
already has it. If a new database logs "unable to find index" for `$geoNear`, create it once with
`db.Listing.createIndex({ locationPoint: "2dsphere" }, { name: "locationPoint_2dsphere" })`.

## Keeping indexes in step

Every `@@index`, `@@unique` and `@unique` in `prisma/schema.prisma` must be in
`scripts/lib/indexes.mjs`; `tests/unit/infra/indexes.test.ts` fails when one is missing or extra.
