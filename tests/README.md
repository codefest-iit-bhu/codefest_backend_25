# API tests

This folder holds the automated API suite for the Codefest backend. It covers all 51 routes, plus four end-to-end workflows. Application source is not changed by the suite.

## Architecture

Vitest loads `vitest.config.js` before the Express app. `test.env` sets `NODE_ENV=test` and fake secrets so `config/constants.js` and Passport do not read a development or production configuration. `dotenv` does not override variables that are already set.

Tests import the Express app from `app.js`. They never import `server.js`, so `connectDB()` is never called.

`tests/setup/globalSetup.js` starts MongoDB Memory Server on `127.0.0.1` and passes that URI to the test worker. `tests/setup/database.js` connects Mongoose only when the URI is a memory-server URI, builds indexes once, and deletes every collection after each test. The connection stays open for the rest of the worker. The global teardown stops the memory server. Vitest runs test files in one fork with `isolate: false`, so Mongoose models are not compiled again for every file.

`tests/mocks/email.js` replaces `@getbrevo/brevo`, including `SendSmtpEmail`. The real `utils/sendVerification.js` function still runs. `tests/mocks/googleOAuth.js` replaces the Google token and profile methods on the Passport strategy. Those tests do not open a connection to Google.

## Why these tools

- Vitest runs the existing ES modules without a separate compile step and can set environment variables before application imports.
- Supertest sends HTTP requests to the exported Express app without binding a public port.
- MongoDB Memory Server gives each run a disposable MongoDB instance, so tests do not need a local database and cannot use `MONGO_URI`.
- `@vitest/coverage-v8` reports statement, branch, function, and line coverage for controllers, routes, middlewares, models, utilities, and `app.js`.

## Layout

```text
tests/
├── setup/           environment guard, memory database, global server lifecycle
├── helpers/         users, tokens, and domain fixtures
├── mocks/           Brevo and Google boundaries
├── integration/     one file per route group
├── e2e/             registration, team, campus ambassador, and stock workflows
├── reports/         coverage, known issues, and one file per PR
└── README.md
```

## Requirements

- Node.js 18 or newer. This suite was executed on Node.js v24.18.0.
- npm 10 or newer. The recorded run used npm 11.16.0.
- Network access the first time MongoDB Memory Server needs its Windows binary. Later runs use `node_modules/.cache/mongodb-memory-server`.

## Install and run

From a fresh clone:

```bash
npm install
npm test
```

`npm install` adds the test tools as devDependencies. It does not change production dependency versions.

Useful commands:

```bash
npm test
npm run test:integration
npm run test:e2e
npm run test:coverage
npm run test:watch
```

`npm test` exits 1 while confirmed defects remain. That is the current result, not a broken runner. See `tests/reports/known-issues.md`.

Coverage HTML is written to `coverage/`. That directory is generated output. Do not commit it.

## Environment and isolation

The test process sets fake JWT secrets, fake Google client credentials, `BACKEND_URL=http://127.0.0.1:5000`, `FRONTEND_URL=http://127.0.0.1:5173`, and a fake Brevo key. `MONGO_URI`, `LOCAL_MONGO_URI`, and `MONGO_SCRIPT_URI` point at `127.0.0.1:9`, which is not a server. `tests/setup/env.js` stops the run if those values are missing or replaced. The Mongoose connection accepts only a `mongodb://127.0.0.1:` URI from MongoDB Memory Server.

Swagger is loaded from `./docs/swagger.yaml`. Run commands from the repository root so that relative path resolves.

## Adding a test

1. Add the case to the module file under `tests/integration/`, or create that file when the module's PR starts.
2. Import `app` from `app.js` and call it with Supertest.
3. Create data through Mongoose models inside the test. Do not reuse mutable fixtures from another test.
4. Assert the status code, the response fields, and any database change.
5. Keep an assertion that describes the established contract when the implementation disagrees with it. Do not skip it or weaken it to match a defect.
6. Update `tests/reports/endpoint-coverage.md` and, when a failure is a confirmed defect, `tests/reports/known-issues.md`.

## Policy for later pull requests

- Every new endpoint needs tests.
- Every modified endpoint needs its tests updated.
- Every bug fix needs a regression test when the behavior can be asserted.
- Every PR explains why its implementation choices were made.
- Every PR includes the actual final test command output.
- Failing or skipped tests are disclosed. `it.skip`, `it.fails`, and `test.todo` are not used to hide failures.
- Coverage should not drop without a stated reason.
- A PR does not claim the suite passed unless the commands were executed.

## Troubleshooting

- The first database startup can take longer while the memory-server binary is downloaded. npm 11 may skip the package postinstall until scripts are allowed; `MongoMemoryServer.create()` downloads the binary itself in that case.
- If setup throws about a non-test MongoDB URI, a shell or `.env` value overrode `NODE_ENV` or `MONGO_URI` before Vitest applied `test.env`. Run through `npm test` from the repository root.
- The worker keeps one Mongoose connection for the whole run. `tests/setup/globalSetup.js` stops the memory server after the run. Do not import `server.js` from a test, or the suite will also try the blocked placeholder URI.
