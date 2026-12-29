# Storage Architecture and Folder Convention (Cloudflare R2)

ContCave stores uploaded and generated assets in Cloudflare R2 using the S3 API. The canonical structure is owner-isolated and listing-scoped so assets can be audited, exported, and deleted without ambiguous ownership.

## Canonical Hierarchy

Every application-owned object must live under `users/{userId}/`.

```text
users/
  {userId}/
    profiles/
      {assetId}.{jpg|jpeg|png|webp}

    listings/
      {listingId}/
        media/
          main/
            {assetId}.{jpg|jpeg|png|webp}
          videos/
            {assetId}.{mp4|webm|mov}
          sets/
            {setId}/
              {assetId}.{jpg|jpeg|png|webp}

        addons/
          {addonId}/
            {assetId}.{jpg|jpeg|png|webp}

        compliance/
          verification/
            {documentType}/
              {assetId}.{pdf|jpg|jpeg|png|webp}
          agreements/
            {agreementId}/
              signed.pdf

    billing/
      invoices/
        {financialYear}/
          {documentType}/
            {invoiceId}/
              {invoiceNumber}.pdf
      vouchers/
        {financialYear}/
          {voucherType}/
            {voucherId}/
              {voucherNumber}.pdf

static/
  {assetName}
```

## Current Implemented Paths

| Asset | Canonical R2 key |
| --- | --- |
| Profile image | `users/{userId}/profiles/{assetId}.{ext}` |
| Listing gallery image | `users/{ownerId}/listings/{listingId}/media/main/{assetId}.{ext}` |
| Listing video | `users/{ownerId}/listings/{listingId}/media/videos/{assetId}.{ext}` |
| Listing set image | `users/{ownerId}/listings/{listingId}/media/sets/{setId}/{assetId}.{ext}` |
| Add-on thumbnail | `users/{ownerId}/listings/{listingId}/addons/{addonId}/{assetId}.{ext}` |
| Verification document | `users/{ownerId}/listings/{listingId}/compliance/verification/{documentType}/{assetId}.{ext}` |
| Signed agreement PDF | `users/{ownerId}/listings/{listingId}/compliance/agreements/{agreementId}/signed.pdf` |
| Invoice PDF | `users/{userId}/billing/invoices/{financialYear}/{documentType}/{invoiceId}/{invoiceNumber}.pdf` |
| Receipt/refund PDF | `users/{userId}/billing/vouchers/{financialYear}/{voucherType}/{voucherId}/{voucherNumber}.pdf` |
| Static public asset | `static/{assetName}` |

## Ownership Rules

1. User-level assets, such as profile images, are stored directly under `users/{userId}`.
2. Listing media, add-ons, verification documents, and signed terms PDFs are owned by the listing owner and stored under `users/{ownerId}/listings/{listingId}`.
3. Customer billing documents are owned by the billed user and stored under `users/{userId}/billing`.
4. New object keys must never use root-level `verifications/`, root-level `agreements/`, `migrated/cloudinary/`, `listing_main`, `listing_sets`, `listing_videos`, or `users/{userId}/invoices`.

## Upload Strategy

### Client-selected files

Images, videos, add-on thumbnails, and verification documents use presigned URLs from `app/api/upload/presign/route.ts`.

The API always prefixes the requested folder with the authenticated user namespace:

```text
users/{currentUser.id}/{folder}/{randomAssetId}.{ext}
```

Callers must pass canonical folders without a leading `users/{userId}` segment, for example:

```text
listings/{listingId}/media/main
listings/{listingId}/media/videos
listings/{listingId}/media/sets/{setId}
listings/{listingId}/addons/{addonId}
listings/{listingId}/compliance/verification/general
profiles
```

### Photo sizes

After a public photo is stored, the browser calls `app/api/upload/photo-sizes/route.ts`, which saves WebP copies next to the original (`lib/storage/photoSizes.ts` holds the widths):

```text
{assetId}.jpg
{assetId}.jpg.w320.webp
{assetId}.jpg.w640.webp
{assetId}.jpg.w1080.webp
{assetId}.jpg.w1920.webp
```

Records keep only the original's URL; the sizes are derived from it and are deleted with it. If the sizes can't be created, the upload still succeeds, the site shows the original, and the `create-photo-sizes` QStash job tries again. The daily `missing-photo-sizes` job makes any that are still missing for studios and profiles changed in the last 2 days, at most 25 photos a run. A file that can't be read as a photo is refused and removed. A server works on one photo at a time, so photos uploaded together stay inside a function's 2 GB of memory. The image loader links to these files directly, so page photos don't use Cloudflare image transformations. Share previews still use one transformation per studio, because some apps can't preview WebP.

### Server-generated PDFs

Generated PDFs are written directly to R2 from the server:

```text
users/{ownerId}/listings/{listingId}/compliance/agreements/{agreementId}/signed.pdf
users/{userId}/billing/invoices/{financialYear}/{documentType}/{invoiceId}/{invoiceNumber}.pdf
users/{userId}/billing/vouchers/{financialYear}/{voucherType}/{voucherId}/{voucherNumber}.pdf
```

## Security Properties

1. Tenant isolation: presigned uploads are scoped to `users/{currentUser.id}`.
2. Listing isolation: listing-owned assets are grouped under `users/{ownerId}/listings/{listingId}`.
3. Erasure support: a deleted user's files are found from the references their records hold, never by listing the bucket.
4. Listing cleanup: only files a listing no longer references are removed, each by name, after checking no other record uses them.

## Deleting files

Deletes in R2 are permanent, so every one goes through `executeMediaDeletion` (`lib/storage/mediaDeletion.ts`). Just before deleting, `findRefsInUse` reads the raw records of the owner, the listing and the booking a file belongs to, and keeps the file if it's mentioned anywhere in them. It doesn't rely on field names or shapes, because MongoDB doesn't enforce the schema. If any read fails, nothing is deleted.

The weekly `listing-draft-cleanup` job (`cleanUpAbandonedDrafts` in `lib/listing/drafts.ts`) works in steps:

1. A draft untouched for 90 days is marked. Opening or saving it cancels the mark.
2. A run at least 30 days later deletes the draft if nothing changed.
3. Its files are deleted a day after that, with the check above.

A draft with a missing or odd date, file list or revision is left alone. If more than 20 drafts or 500 files are due in one run, the run deletes nothing and shows as failed in the admin job logs.

## Bucket CORS Configuration (Mandatory)

Direct browser-to-R2 uploads (PUT requests with presigned URLs) require CORS configuration on **BOTH** buckets:
1. Public bucket (`CLOUDFLARE_R2_BUCKET_NAME`, e.g., `contcave-prod`)
2. Private bucket (`CLOUDFLARE_R2_PRIVATE_BUCKET_NAME`, e.g., `contcave-private`)

If CORS is missing on either bucket, the browser preflight `OPTIONS` request fails with `CORS policy: No 'Access-Control-Allow-Origin' header is present on the requested resource` and `Failed to fetch`.

### Required CORS Policy (Cloudflare Dashboard > R2 > Bucket > Settings > CORS Policy)

```json
[
  {
    "AllowedOrigins": [
      "https://contcave.com",
      "https://staging.contcave.com",
      "http://localhost:3000"
    ],
    "AllowedMethods": [
      "GET",
      "PUT",
      "HEAD"
    ],
    "AllowedHeaders": [
      "*"
    ],
    "ExposeHeaders": [
      "ETag"
    ],
    "MaxAgeSeconds": 3600
  }
]
```

