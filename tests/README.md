# API tests

The suite sends requests to the Express app without requiring a `.env` file,
a MongoDB URL, or credentials for Google or Amazon SES. It covers the app routes,
auth and user flows, teams, events, ambassadors, Winzo referrals, and the stock game.

## Architecture

- `tests/setup/env.js` sets test values in each worker before the app loads, including generated JWT secrets, dummy OAuth and SES SMTP credentials, and placeholder MongoDB environment URLs. The app's dotenv calls preserve those values.
- `tests/setup/globalSetup.js` starts a disposable single-node MongoDB replica set on loopback for transaction tests. Workers connect using the URI supplied by global setup. Each file runs in an isolated worker in sequence, so Mongoose model registration and collection cleanup stay isolated. The runner clears collections between cases and stops MongoDB when the run ends.
- Supertest exercises the Express app, Passport, and Mongoose without loading `server.js`. The Google callback tests stub the provider's code exchange and profile lookup. The Nodemailer mock captures SMTP settings and email payloads without opening a connection.
- V8 coverage includes the full Vitest suite and reports lines, statements, branches, and functions.

## Layout

```text
tests/
├── setup/           environment and database setup
├── mocks/           external service mocks
├── helpers/         shared fixtures
├── integration/     API endpoint and authorization checks
├── e2e/             signup and email verification workflow
├── reports/         endpoint coverage and PR reports
└── README.md
```

## Requirements

- Node.js 20.19 or later in the 20.x series, or Node.js 22.12 or later.
- npm 10 or newer.
- Network access the first time MongoDB Memory Server needs the MongoDB binary. Later runs use `node_modules/.cache/mongodb-memory-server`.

## Install and run

From a fresh clone:

```bash
npm ci
npm test
```

`npm test` runs every suite. Set `MONGOMS_SYSTEM_BINARY` to the path to an installed MongoDB binary to use it instead of downloading one. The earlier `MONGOD_BINARY` variable also works.

Useful commands:

```bash
npm test
npm run test:auth
npm run test:integration
npm run test:e2e
npm run test:coverage
npm run test:watch
npx vitest run tests/integration/app.test.js
```

`npm run test:auth` runs the auth and Google integration tests plus the signup workflow. A command fails if its filter finds zero test files.

Coverage HTML is written to `coverage/`. That directory is generated output. Do not commit it.

Run commands from the repository root so Swagger can resolve `./docs/swagger.yaml`.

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
- The test runner needs permission to bind to loopback for its temporary database and HTTP sockets.
- Open-handle hangs usually mean Mongoose was not disconnected or the memory server was not stopped. Both are handled in the setup files.
