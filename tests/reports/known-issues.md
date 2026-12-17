# Known issues

Confirmed defects are implementation behaviors that contradict an established contract. A proposed improvement is not listed as a defect.

## Confirmed application defects

None. PR 1 did not produce a failing assertion.

## Investigations

### Malformed JSON uses HTTP 400

`middlewares/error.js` `errorMiddleware` reads `err.statusCode`, not `err.status`. That would return 500 for an error that only set `status`.

`body-parser` does not do that for invalid JSON. `node_modules/body-parser/lib/read.js` calls `createError(400, error)` from `http-errors`, which sets `statusCode` to 400. `POST /api/v1/auth/signup` with the body `{"name":` and `Content-Type: application/json` returned 400 and a JSON body whose `success` field is `false`.

The test `rejects malformed JSON with HTTP 400` in `tests/integration/app.test.js` passed. This is not a confirmed defect on the installed body-parser version.

### Unknown paths return Express HTML

`GET /not-a-real-route` returns 404, `text/html`, and a body containing `Cannot GET /not-a-real-route`. The application has no JSON 404 handler, and no route or document defines one. The test `returns the Express HTML 404 page for an unknown path` asserts this current behavior.

A JSON 404 body would be a proposed API improvement, not a confirmed defect.
