# Security Summary

**Reviewed Files**: 64
**Issues Resolved**: 1 (security header) + 2 reliability/accessibility P1 refinements

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Browser Referrer Privacy | `server.ts` | 25 | Express responses omitted an explicit `Referrer-Policy` header. | Low | Fixed | Added `res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')` alongside `X-Content-Type-Options: nosniff`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts`, `server/utils/keyCrypto.ts`, `client/services/errorLog.ts`, `dist/` | `GEMINI_API_KEY` stays strictly in server `process.env`. Personal keys remain in browser `localStorage`, travel per request in `X-Gemini-Keys`, and are redacted before logging or returning errors. Frontend bundle audit confirmed zero Gemini keys in `dist/`. |
| Route Authentication & Allowlist | `server/middleware/auth.ts`, `server/utils/allowlist.ts`, `server/routes/*.ts` | Every `/api/*` endpoint enforces `requireAuth` (Firebase ID token verification + verified email + fail-closed `ALLOWED_EMAILS` check). Empty `ALLOWED_EMAILS` denies all requests. |
| Outbound URL Fetching | `server/services/feedService.ts` | Feed fetcher restricts requests to `https:`, checks hosts against hardcoded allowlists (`hdvn.info`, `scout.org`), blocks loopback/private/link-local addresses, caps redirects at 3, and caps payload size at 2 MB. |
| Database Access Control | `firestore.rules` | Default deny on unmatched paths; `/system/*` locked to `false`; user workspaces (`contents`, `glossary`, `ideas`, `audio`, `settings`) require verified email in allowlist, matching `uid === request.auth.uid`, and strict schema/size bounds (`<= 700 KB` per audio part, `<= 600 MB` total cloud usage). |
| Safe Rendering | `client/components/DraftReview.tsx`, React JSX | Markdown preview uses `react-markdown` (no raw HTML injection); all UI copy renders through safe React bindings. |

---

## PoC Verification

### Missing Referrer-Policy Header on API & App Responses

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Security Response Header |
| Impact | Low |
| Affected File | `server.ts:23-27` |
| Test Scenario | Unauthenticated `GET /api/health` and `GET /api/meta/genres` sent to live Express server (`http://localhost:3000`) and all 15 `/api/*` endpoints in `tests/p9-security-routes.test.ts` |

#### How It Was Fixed
Added `res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')` inside the top-level Express middleware in `server.ts` so every API and page response includes strict referrer protection alongside `X-Content-Type-Options: nosniff` and disabled `X-Powered-By`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Incoming HTTP request reaches Express app (`server.ts:20`) | `app.disable('x-powered-by')` suppresses framework banner |
| 2 | Global middleware executes (`server.ts:23-27`) | Sets `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin` |
| 3 | Request hits protected router middleware (`server/middleware/auth.ts:35-51`) | Missing/invalid Bearer token returns HTTP `401` with Vietnamese JSON error |

#### Conclusion
**Fix Verified** — Confirmed via live `curl -i http://localhost:3000/api/health` (`HTTP/1.1 401 Unauthorized`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`) and `npx --yes tsx --test tests/*.ts client/**/*.test.ts server/**/*.test.ts` (**95/95 tests passed**).
