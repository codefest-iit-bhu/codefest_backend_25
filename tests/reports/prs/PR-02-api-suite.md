# test: cover the remaining API endpoints

## Summary

This PR finishes the API suite on top of the testing infrastructure. It sends requests through the real Express app and the real Mongoose models for every remaining route: auth, Google sign-in, users, events, teams, members, campus ambassadors, Winzo, and the stock game. It also adds four end-to-end workflows.

Application code is unchanged. Controllers, routes, models, middleware, config, and `app.js` are not edited. Failing tests are defects in the current API. They are left failing on purpose.

`npm test` on 9 Dec 2026: **40 failed, 137 passed, 177 total, 0 skipped. Exit code 1.** Duration 33.08s. Node.js v24.18.0, npm 11.16.0.

## Why

The first slice proved the runner, the in-memory database, and three application routes (7 passed, 3 of 51 endpoints). Registration, login, teams, referrals, and the stock game still had no HTTP checks. This PR adds those checks without a shared database, a real Brevo account, or a real Google call.

## What was added

- `tests/helpers/auth.js` creates users, access tokens, expired tokens, refresh tokens, and a signup-plus-OTP user.
- `tests/helpers/fixtures.js` creates events, teams, campus-ambassador requests, Winzo referrals, and stock games.
- `tests/mocks/googleOAuth.js` stubs the Passport strategy's token and profile methods. No HTTP client is patched, so the MongoDB driver is left alone.
- `tests/mocks/email.js` now also exports `SendSmtpEmail`, which `utils/sendVerification.js` constructs.
- Integration files: `auth`, `oauth`, `user`, `events`, `team`, `members`, `ca`, `winzo`, `stockGame`.
- End-to-end files: registration, team lifecycle, campus-ambassador plus Winzo, and a two-player stock game.
- `vitest.config.js` sets `isolate: false` so Mongoose models are not registered twice in the single worker, and `coverage.reportOnFailure` so the coverage report is written even while defect tests are red.
- `tests/setup/database.js` connects once, syncs indexes once, and does not disconnect between files. Disconnecting between files made later files time out against the memory server.

## What was not changed

- `app.js`, `server.js`, `controllers/`, `routes/`, `models/`, `middlewares/`, `config/`, `utils/`
- Production dependency versions
- `start`, `dev`, and `lint`
- API request or response shapes

Do not stage `coverage/`. It is generated output. `npm run test:coverage` rewrites it.

## How to run

```bash
npm install
npm test
npm run test:integration
npm run test:e2e
npm run test:coverage
```

Results from this working tree:

| Command | Exit | Passed | Failed | Skipped | Duration |
|---|---:|---:|---:|---:|---:|
| `npm test` | 1 | 137 | 40 | 0 | 33.08s |
| `npm run test:integration` | 1 | 134 | 39 | 0 | 28.20s |
| `npm run test:e2e` | 1 | 3 | 1 | 0 | 5.36s |
| `npm run test:coverage` | 1 | 137 | 40 | 0 | 32.22s |

The integration command is the full suite minus the four end-to-end files. The end-to-end command is only those four files. The one end-to-end failure is registration: refresh returns an access token whose `_id` is undefined. Team, campus-ambassador, and stock workflows passed.

## Coverage

All 51 inventory endpoints are called. 22 passed every assertion. 29 have at least one red assertion. Details are in `tests/reports/endpoint-coverage.md`.

| | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| This PR | 93.26% (2508/2689) | 79.31% (322/406) | 100% (65/65) | 93.26% (2508/2689) |
| Previous slice | 28.67% (771/2689) | 57.14% (4/7) | 3.07% (2/65) | 28.67% |

Routes, models, and `app.js` are at 100% statements. Controllers are at 91.12% statements. The remaining lines are mostly `catch` paths and the Brevo error response, which the mock does not trigger.

## Defects left red

The full list is `tests/reports/known-issues.md`. The groups are:

- Signup with a missing or non-string field returns 500. An expired OTP still creates the user. Login with a null Google password returns 500.
- Logout does not delete the session, because it queries `refreshToken` and the session stores `token`.
- Refresh does not verify the token or await the session lookup. Forged, expired, and revoked refresh tokens return 200, and a valid one signs `{ _id: undefined }`.
- Set-password does not require the caller to own the account.
- Google token failure and malformed OAuth state return 500. The callback redirects to whatever frontend URL was placed in `state`.
- A deleted user's token still gets 200 from `GET /me`. A normal user can set their role to admin. Invalid phone length, a missing user, and a malformed admin id return 500.
- A bad event deadline, a missing event on membership or team listing, and an unknown event on team create or name check return 500.
- A malformed team id and a missing membership return 500. Removing a member does not deduct that member's referral points.
- A campus-ambassador request without an institute returns 500. Another user can edit a pending request.
- Winzo list crashes when the user has no ambassador request. Referral update changes the first referral for that code and does not check ownership. An empty points body returns 500.
- Stock config requires 13 final prices while the error text says 10. Negative prices and balances are accepted. Zero duration and zero rounds become the defaults. Game details include `finalPrices`. A buy of 1.5 units is accepted. The leaderboard includes `user.email`.

## Observations, not defects

- A missing event on `GET /api/v1/event/:eventId` returns 200 and null. That is what the handler sends.
- `maxMembers: 0` is stored. The schema has no minimum.
- A normal user who deletes `not-an-id` gets 403 from the ownership check.
- Unknown paths are the Express HTML 404. Malformed JSON is 400.
- Simultaneous buys and sells stayed consistent in this run. That is not recorded as a race defect.

## Suggested commit message

```text
test: cover the remaining API endpoints

Add HTTP and end-to-end tests for auth, Google sign-in, users, events, teams, members, campus ambassadors, Winzo, and the stock game. Application code is unchanged. Failing tests are known API defects.
```

## Test plan

- [x] `npm test` — 40 failed, 137 passed, exit 1
- [x] `npm run test:integration` — 39 failed, 134 passed, exit 1
- [x] `npm run test:e2e` — 1 failed, 3 passed, exit 1
- [x] `npm run test:coverage` — statements 93.26%, branches 79.31%, functions 100%, lines 93.26%
- [x] No controller, route, model, middleware, config, or `app.js` diff
- [ ] Reviewer: do not expect a green run until the defects in `tests/reports/known-issues.md` are fixed in application code
