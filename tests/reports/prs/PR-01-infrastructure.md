# test: set up isolated API testing infrastructure

## Summary

This PR adds the first slice of the API suite: Vitest, Supertest, and MongoDB Memory Server, plus tests for `GET /`, `GET /failure`, and `GET /api-docs/`. It also checks unknown paths, malformed JSON, and the Brevo client boundary.

No authentication, user, event, team, campus ambassador, Winzo, stock game, or end-to-end tests are included.

## Motivation

The backend had a `test` script that always exited 1. Authentication, registration, teams, referrals, and the stock game had no automated HTTP checks. This PR creates a runner that can exercise the real Express app and real Mongoose models without a shared database or a live email provider. Later PRs add those modules on this base.

## Scope

Covered:

- Test runner, environment guard, and disposable MongoDB.
- `GET /`
- `GET /failure`
- `GET /api-docs/` and the `GET /api-docs` redirect to it
- Express HTML 404 for an unknown path
- Malformed JSON sent to an existing POST route
- `@getbrevo/brevo` replaced at the package boundary

Outside this PR:

- All 48 `/api/v1` endpoints
- Google OAuth callback behavior
- Signup, login, and the rest of the verification flow
- End-to-end workflows

## Changes Made

- `vitest.config.js` sets the test environment before imports, runs one fork, and configures V8 coverage.
- `package.json` replaces the placeholder `test` script and adds `test:watch`, `test:integration`, `test:e2e`, and `test:coverage`. DevDependencies added: `vitest`, `@vitest/coverage-v8`, `supertest`, `mongodb-memory-server`. `start`, `dev`, and `lint` are unchanged.
- `package-lock.json` records those devDependencies. Direct production versions are unchanged.
- `tests/setup/env.js` refuses to start unless `NODE_ENV=test` and the configured MongoDB URIs are the blocked placeholder.
- `tests/setup/globalSetup.js` starts and stops MongoDB Memory Server.
- `tests/setup/database.js` connects Mongoose only to that server, syncs indexes, and clears collections.
- `tests/mocks/email.js` mocks `TransactionalEmailsApi.sendTransacEmail`.
- `tests/integration/app.test.js` holds the HTTP assertions.
- `tests/README.md`, `tests/reports/endpoint-coverage.md`, and `tests/reports/known-issues.md` document how to run the suite and what this PR measured.

## Technical Decisions and Rationale

Vitest was selected because `package.json` already uses `"type": "module"`. Vitest loads those files directly and applies `test.env` before `app.js` imports `config/constants.js` and constructs the Google strategy. Jest would need a separate ESM transform for the same result.

Supertest was selected because it performs a real HTTP cycle against the exported `app` object. Binding `server.js` would also call `connectDB()` and listen on `PORT`.

MongoDB Memory Server was selected so the suite does not require a MongoDB installation and cannot reach `MONGO_URI`. A shared local database would leak data between runs and could touch development data. The setup rejects any URI that is not `mongodb://127.0.0.1:` from the memory server.

The Brevo mock is installed in setup even though these tests do not call `sendVerification`. Importing the app loads the controllers, and a later test must not be able to send mail if the mock was forgotten. The mock replaces the SDK method only. It does not replace `utils/sendVerification.js`.

One Vitest fork is used because Mongoose keeps a process-wide connection. Parallel files would clear each other's collections.

`passWithNoTests` is on so `npm run test:e2e` exits 0 before the e2e files exist. That command does not mean end-to-end tests passed. This PR has no files in `tests/e2e`.

Coverage includes controllers, routes, middlewares, models, utilities, and `app.js`. Route modules are fully covered because importing `app.js` evaluates them. Controller function coverage stays near zero until those handlers are called. The 57.14% branch figure is 4 of 7 branches V8 recorded. Unexecuted controller branches are not in that denominator.

## Test Scenarios Covered

- `GET /` returns 200 and `Server is working`.
- `GET /failure` returns 200 and `Failed to Login`.
- `GET /api-docs/` returns 200 HTML containing `Swagger UI`.
- `GET /api-docs` returns 301 with `Location: /api-docs/`.
- `GET /not-a-real-route` returns the Express HTML 404.
- A malformed JSON body to `POST /api/v1/auth/signup` returns 400 and `{ success: false }`. This checks the parser and `errorMiddleware`. It does not check signup validation.
- Constructing `TransactionalEmailsApi` and calling `sendTransacEmail` resolves `{ messageId: "test-message" }` with no network call.

No authentication or database side effects apply to these routes. The database setup still connects and clears collections so later tests inherit a working hook.

## Test Execution Results

No suite existed before this PR.

| Metric | Before PR | After PR |
|---|---:|---:|
| Endpoints tested | 0 | 3 |
| Total test cases | 0 | 7 |
| Passed tests | 0 | 7 |
| Failed tests | 0 | 0 |
| Skipped tests | 0 | 0 |
| Known application failures | 0 | 0 |

`npm test` exited 0. Vitest duration 3.67s.

```text
> codefest_backend_25@1.0.0 test
> vitest run

 RUN  v3.2.7 C:/Users/uyyur/Desktop/codefest_backend_25

 ✓ tests/integration/app.test.js (7 tests) 423ms

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  18:41:20
   Duration  3.67s (transform 180ms, setup 748ms, collect 916ms, tests 423ms, environment 0ms, prepare 159ms)
```

`npm run test:integration` exited 0. Vitest duration 3.27s.

```text
> codefest_backend_25@1.0.0 test:integration
> vitest run tests/integration

 RUN  v3.2.7 C:/Users/uyyur/Desktop/codefest_backend_25

 ✓ tests/integration/app.test.js (7 tests) 379ms

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  18:41:33
   Duration  3.27s (transform 160ms, setup 651ms, collect 932ms, tests 379ms, environment 0ms, prepare 116ms)
```

`npm run test:coverage` exited 0. Vitest duration 5.29s.

```text
> codefest_backend_25@1.0.0 test:coverage
> vitest run --coverage

 RUN  v3.2.7 C:/Users/uyyur/Desktop/codefest_backend_25
      Coverage enabled with v8

 ✓ tests/integration/app.test.js (7 tests) 523ms

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  18:41:39
   Duration  5.29s (transform 228ms, setup 1.11s, collect 962ms, tests 523ms, environment 0ms, prepare 242ms)

 % Coverage report from v8
-------------------|---------|----------|---------|---------|-------------------
File               | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
-------------------|---------|----------|---------|---------|-------------------
All files          |   28.67 |    57.14 |    3.07 |   28.67 |
 ...est_backend_25 |    83.9 |      100 |     100 |    83.9 |
  app.js           |    83.9 |      100 |     100 |    83.9 | 42-43,50-59,66-67
 ...25/controllers |    7.75 |      100 |       0 |    7.75 |
  auth.js          |     9.5 |      100 |       0 |     9.5 | ...82-204,207-235
  ca.js            |    9.02 |      100 |       0 |    9.02 | ...62-121,124-144
  events.js        |     8.9 |      100 |       0 |     8.9 | ...4,57-64,67-146
  members.js       |      10 |      100 |       0 |      10 | 9-61,64-79,82-120
  stockGame.js     |    5.94 |      100 |       0 |    5.94 | ...13-825,828-841
  team.js          |     7.3 |      100 |       0 |     7.3 | ...32-207,210-219
  user.js          |   13.11 |      100 |       0 |   13.11 | 5-14,17-47,50-61
  winzo.js         |   10.07 |      100 |       0 |   10.07 | ...05-112,115-139
 ...25/middlewares |   42.85 |    33.33 |      25 |   42.85 |
  auth.js          |   23.68 |      100 |       0 |   23.68 | 8-25,28-38
  error.js         |   83.33 |    33.33 |      50 |   83.33 | 3-5
 ...kend_25/models |     100 |      100 |     100 |     100 |
 ...kend_25/routes |     100 |      100 |     100 |     100 |
 ...ckend_25/utils |   14.53 |       50 |      10 |   14.53 |
  features.js      |   20.19 |       50 |    12.5 |   20.19 | ...99,106,114-124
  ...rification.js |    5.88 |      100 |       0 |    5.88 | 5-7,10-121
-------------------|---------|----------|---------|---------|-------------------
```

The per-file model and route rows were 100% and are collapsed above. The command printed every file.

End-to-end tests are not part of this PR. `npm run test:e2e` was executed and exited 0 only because no files matched:

```text
> vitest run tests/e2e

No test files found, exiting with code 0
```

There is no current module command beyond `npm run test:integration`, which is the whole suite today.

## Coverage Report

From `coverage/coverage-summary.json`:

| Measure | Covered | Total | Percent |
|---|---:|---:|---:|
| Statements | 771 | 2689 | 28.67% |
| Branches | 4 | 7 | 57.14% |
| Functions | 2 | 65 | 3.07% |
| Lines | 771 | 2689 | 28.67% |

`app.js` line coverage is 83.9%. Uncovered lines 42-43, 50-59, and 66-67 are the Google strategy verify callback and the two OAuth route handlers. `middlewares/error.js` line coverage is 83.33%. The `ErrorHandler` constructor was not used.

Endpoints covered by this PR: `GET /`, `GET /failure`, `GET /api-docs/`.

Cumulative endpoint coverage: 3 of 51 (5.88%). Previous PR baseline: 0 of 51.

The branch percentage is not evidence that business branches were tested. V8 recorded 7 branches in the code that actually ran.

## Known Application Defects

No confirmed defect was exposed. Details of the malformed-JSON and HTML-404 checks are in `tests/reports/known-issues.md`.

Previously known application failures: none. This is the first PR.

Newly discovered application failures: none.

## Production Impact

- Application source was not modified.
- API behavior was not modified.
- Production dependency versions were not modified. New packages are devDependencies.
- Database schemas were not modified.
- The recorded test commands did not call Brevo, Google, or any non-test database.
- Installing MongoDB Memory Server can download a `mongod` binary from MongoDB's distribution host. That binary is a test runtime, not an application request.

## Reviewer Verification

Node.js 18 or newer. Commands were run with Node.js v24.18.0 from the repository root.

```bash
npm install
npm test
npm run test:integration
npm run test:coverage
```

The first run may download the MongoDB memory-server binary if `node_modules/.cache/mongodb-memory-server` is empty. npm 11 can skip that package's postinstall until scripts are allowed; `MongoMemoryServer.create()` downloads it in that case.

Do not commit the generated `coverage/` directory.

## Checklist

- [x] PR scope respected.
- [x] New tests implemented.
- [x] Current module tests executed.
- [x] Cumulative regression suite executed.
- [x] Coverage generated.
- [x] Actual test output included.
- [x] Failed tests accurately documented.
- [x] Existing application defects preserved.
- [x] No application code modified.
- [x] No production database accessed.
- [x] No real external service calls.
- [x] Final Git diff reviewed.
