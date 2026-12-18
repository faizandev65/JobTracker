# Backend foundation (Phase 1)

This folder contains the Express application, environment configuration, and a reusable MongoDB Atlas client. It does not implement sign-in, application CRUD, imports, or frontend API calls. The existing HTML, CSS, JavaScript, localStorage keys, and saved records remain the current application source of truth.

## Local setup

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set `MONGODB_URI` to a MongoDB Atlas connection string. Keep `.env` private.
3. Run `npm run dev` and open `http://localhost:3000`. The local runner serves only the existing `index.html`, `css/`, and `js/` paths.
4. Run `npm test` and `npm run check` to verify the backend foundation.

The liveness route is `GET /api/v1/health/live`. The readiness route is `GET /api/v1/health/ready`; it performs a MongoDB ping and returns only a sanitized result. Readiness remains unavailable until valid database environment variables and network access are configured.

## Database connection

`server/database.js` reuses one connection promise per warm Node.js process/function instance, applies TLS by default, and bounds pool and timeout settings. `MONGODB_TLS=false` is rejected in production. Do not log or return `MONGODB_URI`.

## Vercel

`api/[...path].js` exposes the Express API under `/api/*`. The project root frontend remains where it is; this phase does not move it or change its script references. Set the backend environment variables separately for Vercel Preview and Production. Vercel configuration and the eventual frontend asset build will be decided after this foundation is approved.

## Authentication boundary for Phase 2

OIDC environment variable names are reserved in `.env.example`, but no provider token is accepted yet. `server/middleware/require-auth.js` is a fail-closed guard for routes that Phase 2 will mount only after a provider token verifier sets `req.auth`. User IDs must come from the verified provider subject, never from a request body. No user-data endpoints exist in Phase 1.

## Data safety and rollback

This phase does not read, write, import, or delete either existing localStorage key. The frontend continues to run directly from `index.html` and can also be served locally by the new runner. Rolling back Phase 1 means removing the new backend files; it does not require touching frontend or browser data. No MongoDB data is created by the health checks.

## Application API pagination and updates

`GET /api/v1/applications` accepts `limit` (1–100, default 50) and an opaque `cursor` returned by the previous response. The cursor is base64url encoded JSON with exactly `updatedAt` (UTC ISO timestamp with milliseconds) and `id` (24-character MongoDB ObjectId hex). Clients should treat it as opaque and send it unchanged. Results sort by `updatedAt` descending and `_id` descending; the continuation predicate uses both values to avoid skips or duplicates when timestamps tie. A cursor is bound to the authenticated user by the database query.

PATCH updates only supplied allowlisted top-level fields. If `events`, `interviews`, or `activity` is supplied, that complete array replaces the stored array; if omitted, existing nested data remains untouched. Clients must send the complete current array when changing one nested item. The API does not implement per-item nested mutation operations yet.
