# Endpoint coverage

Inventory source: `app.js` and `routes/`. Count: 51.

| Status | Count |
|---|---:|
| Tested | 51 |
| Endpoint coverage | 100% (51/51) |

An endpoint is counted when the suite sends it a request and asserts the response. This count measures route coverage. V8 reports code coverage separately.

Latest `npm test` execution on 23 Dec 2026: 20 passed across 7 files.

| Method | Endpoint | Test file | Execution result |
|---|---|---|---|
| POST | /api/v1/auth/signup | tests/e2e/signup.test.js | Passed |
| POST | /api/v1/auth/verify_email | tests/e2e/signup.test.js | Passed |
| POST | /api/v1/auth/login | tests/integration/auth.test.js | Passed |
| DELETE | /api/v1/auth/logout | tests/integration/auth.test.js | Passed |
| GET | /api/v1/auth/refresh-token | tests/integration/auth.test.js | Passed |
| POST | /api/v1/auth/set-password | tests/integration/google.test.js | Passed |
| GET | /api/v1/Oauth2/google | tests/integration/google.test.js | Passed |
| GET | /api/v1/Oauth2/google/callback | tests/integration/google.test.js | Passed |
| GET | /api/v1/user/all | tests/integration/auth.test.js | Passed |
| GET | /api/v1/user/me | tests/integration/auth.test.js | Passed |
| PATCH | /api/v1/user/:id | tests/integration/auth.test.js | Passed |
| DELETE | /api/v1/user/:id | tests/integration/auth.test.js | Passed |
| POST | /api/v1/team/create | tests/integration/teams.test.js | Passed |
| DELETE | /api/v1/team/ | tests/integration/teams.test.js | Passed |
| PATCH | /api/v1/team/changeLeader | tests/integration/teams.test.js | Passed |
| GET | /api/v1/team/myTeams | tests/integration/teams.test.js | Passed |
| POST | /api/v1/team/name_available | tests/integration/teams.test.js | Passed |
| POST | /api/v1/member/join | tests/integration/teams.test.js | Passed |
| GET | /api/v1/member/getMembers/:teamId | tests/integration/teams.test.js | Passed |
| DELETE | /api/v1/member/ | tests/integration/teams.test.js | Passed |
| POST | /api/v1/event/ | tests/integration/teams.test.js | Passed |
| GET | /api/v1/event/:eventId | tests/integration/teams.test.js | Passed |
| GET | /api/v1/event/is_member/:eventId | tests/integration/teams.test.js | Passed |
| GET | /api/v1/event/teams/:eventId | tests/integration/teams.test.js | Passed |
| POST | /api/v1/ca/ | tests/integration/referrals.test.js | Passed |
| GET | /api/v1/ca/my | tests/integration/referrals.test.js | Passed |
| PATCH | /api/v1/ca/:id | tests/integration/referrals.test.js | Passed |
| GET | /api/v1/ca/all | tests/integration/referrals.test.js | Passed |
| GET | /api/v1/ca/leaderboard | tests/integration/referrals.test.js | Passed |
| POST | /api/v1/winzo/referrals | tests/integration/referrals.test.js | Passed |
| GET | /api/v1/winzo/referrals | tests/integration/referrals.test.js | Passed |
| PATCH | /api/v1/winzo/referral/:id | tests/integration/referrals.test.js | Passed |
| PATCH | /api/v1/winzo/points | tests/integration/referrals.test.js | Passed |
| GET | /api/v1/winzo/leaderboard | tests/integration/referrals.test.js | Passed |
| POST | /api/v1/stockGame/config | tests/integration/stock-game.test.js | Passed |
| POST | /api/v1/stockGame/start/:gameId | tests/integration/stock-game.test.js | Passed |
| POST | /api/v1/stockGame/end-round/:gameId | tests/integration/stock-game.test.js | Passed |
| POST | /api/v1/stockGame/start-next-round/:gameId | tests/integration/stock-game.test.js | Passed |
| POST | /api/v1/stockGame/advance/:gameId | tests/integration/stock-game.test.js | Passed |
| GET | /api/v1/stockGame/all | tests/integration/stock-game.test.js | Passed |
| GET | /api/v1/stockGame/active | tests/integration/stock-game.test.js | Passed |
| GET | /api/v1/stockGame/my-games | tests/integration/stock-game.test.js | Passed |
| GET | /api/v1/stockGame/details/:gameId | tests/integration/stock-game.test.js | Passed |
| POST | /api/v1/stockGame/join/:gameId | tests/integration/stock-game.test.js | Passed |
| GET | /api/v1/stockGame/state/:gameId | tests/integration/stock-game.test.js | Passed |
| POST | /api/v1/stockGame/buy/:gameId | tests/integration/stock-game.test.js | Passed |
| POST | /api/v1/stockGame/sell/:gameId | tests/integration/stock-game.test.js | Passed |
| GET | /api/v1/stockGame/leaderboard/:gameId | tests/integration/stock-game.test.js | Passed |
| GET | / | tests/integration/app.test.js | Passed |
| GET | /failure | tests/integration/app.test.js | Passed |
| GET | /api-docs/ | tests/integration/app.test.js | Passed |

`GET /api-docs` is the same Swagger mount. `serve-static` returns 301 with `Location: /api-docs/`. That redirect is asserted in the `/api-docs/` row; it is not a separate inventory entry.

`GET /not-a-real-route` and malformed JSON are not inventory endpoints. Both were executed in `tests/integration/app.test.js` and passed. See `tests/reports/known-issues.md`.

V8 coverage for the full suite is 85.09% lines, 85.09% statements, 53.96% branches,
and 100% functions.
