# Endpoint coverage

Inventory source: `app.js` and `routes/`. Count: 51.

| Status | Count |
|---|---:|
| Tested, assertions passed | 22 |
| Tested, one or more assertions failed | 29 |
| Not implemented | 0 |
| Endpoint coverage | 100% (51/51) |

An endpoint is tested when this suite sends a request to it and asserts the response. "Failed" means at least one assertion on that route stayed red because of a confirmed defect. The application code was not changed to make it pass.

Latest execution: 9 Dec 2026.

| Command | Result |
|---|---|
| `npm test` | Exit 1. 40 failed, 137 passed, 177 total, 0 skipped. 33.08s. 10 files failed, 4 passed. |
| `npm run test:integration` | Exit 1. 39 failed, 134 passed, 173 total. 28.20s. |
| `npm run test:e2e` | Exit 1. 1 failed, 3 passed, 4 total. 5.36s. |
| `npm run test:coverage` | Exit 1. Same 40 failed and 137 passed as `npm test`. 32.22s. |

Before this slice, `npm test` had 7 passed and 0 failed, and 3 of 51 endpoints were tested.

| Method | Endpoint | Test file | Execution result |
|---|---|---|---|
| POST | /api/v1/auth/signup | tests/integration/auth.test.js | Failed |
| POST | /api/v1/auth/verify_email | tests/integration/auth.test.js | Failed |
| POST | /api/v1/auth/login | tests/integration/auth.test.js | Failed |
| DELETE | /api/v1/auth/logout | tests/integration/auth.test.js | Failed |
| GET | /api/v1/auth/refresh-token | tests/integration/auth.test.js | Failed |
| POST | /api/v1/auth/set-password | tests/integration/auth.test.js | Failed |
| GET | /api/v1/Oauth2/google | tests/integration/oauth.test.js | Passed |
| GET | /api/v1/Oauth2/google/callback | tests/integration/oauth.test.js | Failed |
| GET | /api/v1/user/all | tests/integration/user.test.js | Passed |
| GET | /api/v1/user/me | tests/integration/user.test.js | Failed |
| PATCH | /api/v1/user/:id | tests/integration/user.test.js | Failed |
| DELETE | /api/v1/user/:id | tests/integration/user.test.js | Passed |
| POST | /api/v1/team/create | tests/integration/team.test.js | Failed |
| DELETE | /api/v1/team/ | tests/integration/team.test.js | Passed |
| PATCH | /api/v1/team/changeLeader | tests/integration/team.test.js | Passed |
| GET | /api/v1/team/myTeams | tests/integration/team.test.js | Passed |
| POST | /api/v1/team/name_available | tests/integration/team.test.js | Failed |
| POST | /api/v1/member/join | tests/integration/members.test.js | Passed |
| GET | /api/v1/member/getMembers/:teamId | tests/integration/members.test.js | Failed |
| DELETE | /api/v1/member/ | tests/integration/members.test.js | Failed |
| POST | /api/v1/event/ | tests/integration/events.test.js | Failed |
| GET | /api/v1/event/:eventId | tests/integration/events.test.js | Passed |
| GET | /api/v1/event/is_member/:eventId | tests/integration/events.test.js | Failed |
| GET | /api/v1/event/teams/:eventId | tests/integration/events.test.js | Failed |
| POST | /api/v1/ca/ | tests/integration/ca.test.js | Failed |
| GET | /api/v1/ca/my | tests/integration/ca.test.js | Passed |
| PATCH | /api/v1/ca/:id | tests/integration/ca.test.js | Failed |
| GET | /api/v1/ca/all | tests/integration/ca.test.js | Passed |
| GET | /api/v1/ca/leaderboard | tests/integration/ca.test.js | Passed |
| POST | /api/v1/winzo/referrals | tests/integration/winzo.test.js | Passed |
| GET | /api/v1/winzo/referrals | tests/integration/winzo.test.js | Failed |
| PATCH | /api/v1/winzo/referral/:id | tests/integration/winzo.test.js | Failed |
| PATCH | /api/v1/winzo/points | tests/integration/winzo.test.js | Failed |
| GET | /api/v1/winzo/leaderboard | tests/integration/winzo.test.js | Passed |
| POST | /api/v1/stockGame/config | tests/integration/stockGame.test.js | Failed |
| POST | /api/v1/stockGame/start/:gameId | tests/integration/stockGame.test.js | Passed |
| POST | /api/v1/stockGame/end-round/:gameId | tests/integration/stockGame.test.js | Passed |
| POST | /api/v1/stockGame/start-next-round/:gameId | tests/integration/stockGame.test.js | Passed |
| POST | /api/v1/stockGame/advance/:gameId | tests/integration/stockGame.test.js | Passed |
| GET | /api/v1/stockGame/all | tests/integration/stockGame.test.js | Passed |
| GET | /api/v1/stockGame/active | tests/integration/stockGame.test.js | Passed |
| GET | /api/v1/stockGame/my-games | tests/integration/stockGame.test.js | Passed |
| GET | /api/v1/stockGame/details/:gameId | tests/integration/stockGame.test.js | Failed |
| POST | /api/v1/stockGame/join/:gameId | tests/integration/stockGame.test.js | Passed |
| GET | /api/v1/stockGame/state/:gameId | tests/integration/stockGame.test.js | Passed |
| POST | /api/v1/stockGame/buy/:gameId | tests/integration/stockGame.test.js | Failed |
| POST | /api/v1/stockGame/sell/:gameId | tests/integration/stockGame.test.js | Passed |
| GET | /api/v1/stockGame/leaderboard/:gameId | tests/integration/stockGame.test.js | Failed |
| GET | / | tests/integration/app.test.js | Passed |
| GET | /failure | tests/integration/app.test.js | Passed |
| GET | /api-docs/ | tests/integration/app.test.js | Passed |

`GET /api-docs` is the same Swagger mount. It returns 301 to `/api-docs/`. That redirect is asserted with the `/api-docs/` row.

`GET /not-a-real-route` and malformed JSON are not inventory endpoints. Both passed in `tests/integration/app.test.js`.

End-to-end files also call these routes:

| File | Result |
|---|---|
| tests/e2e/registration.test.js | Failed. Signup, verify, login, and profile succeeded. Refresh returned an access token whose `_id` is undefined. |
| tests/e2e/teamLifecycle.test.js | Passed |
| tests/e2e/caLifecycle.test.js | Passed |
| tests/e2e/stockGameLifecycle.test.js | Passed |

## V8 coverage

`npm run test:coverage` on 9 Dec 2026. Included files: `app.js`, `controllers/**`, `routes/**`, `middlewares/**`, `models/**`, `utils/**`. `server.js` is excluded.

| | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| This run | 93.26% (2508/2689) | 79.31% (322/406) | 100% (65/65) | 93.26% (2508/2689) |
| Previous slice | 28.67% (771/2689) | 57.14% (4/7) | 3.07% (2/65) | 28.67% (771/2689) |

The earlier branch percentage used only the branches that had run. This run executes the controllers, so the branch total is 406.

`app.js`, every file in `routes/`, and every file in `models/` are at 100% statements. Controllers are 91.12% statements and 79.13% branches. The uncovered controller lines are mostly `catch` paths that this run did not hit. `utils/sendVerification.js` lines 107–120 are the Brevo failure response. The mock resolves, so that branch did not run.

`coverage/` is generated. Do not commit it.
