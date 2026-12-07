# File Storage Standard (Cloudflare R2)

## 1. Buckets & access

| Bucket | Access | Contents |
|---|---|---|
| `sob-private` | private, signed URLs only | O'Level certificates, passport photos (source), assignment submissions, certificate PDFs |
| `sob-public` | public via Cloudflare CDN | published news images, facilitator portraits, site assets (processed, consented) |

- Separate R2 API tokens per environment, least privilege. `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
  `R2_SECRET_ACCESS_KEY` server-only.
- Private objects are never exposed by URL. Public only after explicit publish + consent recorded.

## 2. Upload flow (direct-to-R2)

1. Client asks server action `createUploadUrl({ kind, filename, mime, size })`.
2. Server validates kind/mime/size against allow-list, checks rate limit + auth, generates key:
   `applications/{appId}/{kind}/{uuid}.{ext}` and returns presigned PUT (5 min).
3. Client PUTs file to R2.
4. Client calls `confirmUpload(key)`; server HEADs the object, verifies size/content-type, optionally
   sniffs magic bytes / re-encodes image, marks document `verified`.
5. Invalid/unconfirmed uploads are garbage-collected by a daily job.

Limits: certificate PDF/JPG/PNG ≤ 5 MB; passport photo JPG/PNG/WebP ≤ 3 MB; assignment file
PDF/DOCX/ZIP ≤ 15 MB (configurable per assignment).

## 3. Images

- Re-encode uploaded photos with `sharp` (strip EXIF/GPS, max 2000px, JPEG/WebP variants).
- Public images: generate 320/640/1280 variants, serve via `next/image` + CDN.
- Avatars cropped 1:1 server-side.

## 4. Download

- Admins/facilitators view documents through `GET /api/files/[id]` that authorizes then returns a
  5-minute signed URL (or streams). Log access.
- Certificate PDFs are downloadable by the owning student and verifiable by number (not by file URL).
- Set `Content-Disposition: attachment` for office docs; `inline` only for PDFs/images after auth.

## 5. Lifecycle

- Soft-delete metadata; remove objects after retention window.
- Unsuccessful applications: documents purged on retention schedule (12 months).
- Backups: DB dumps to a separate R2 prefix, encrypted, 30-day retention.
- Bucket CORS restricted to the app origins. Public bucket caching immutable + versioned filenames.

## 6. Key naming

```
applications/{applicationId}/certificate/{uuid}.pdf
applications/{applicationId}/photo/{uuid}.jpg
assignments/{assignmentId}/{studentId}/{uuid}.pdf
certificates/{studentId}/{verificationNo}.pdf
news/{postId}/{uuid}.webp
```
Lowercase, no user-supplied filenames in keys.

**The prefix decides the bucket.** `bucketFor()` in `src/lib/storage/index.ts` routes `news/…`
to `R2_BUCKET_PUBLIC` and everything else to `R2_BUCKET_PRIVATE`, so a write and the cleanup job
that later reclaims the same object cannot disagree about where it lives. Anything minted under
`news/` is world-readable the moment the bucket has a public domain — never put a document there.
`publicImageMime()` is the mirror of that rule and is what the no-CDN route
(`/api/storage/public/[...key]`) refuses everything else with.
