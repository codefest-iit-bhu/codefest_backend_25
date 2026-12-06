# Endpoint coverage

Inventory source: `app.js` and `routes/`. Count: 51.

| Status | Count |
|---|---:|
| Tested | 3 |
| Not implemented | 48 |
| Endpoint coverage | 5.88% (3/51) |

An endpoint is tested when this suite sends a request to it and asserts the response. That is separate from whether the application behavior is correct, and separate from V8 line coverage.

Latest execution: PR 1, `npm test` on 6 Dec 2026. 7 passed, 0 failed, 0 skipped. Exit code 0.

| Method | Endpoint | PR | Test file | Coverage status | Execution result |
|---|---|---|---|---|---|
| POST | /api/v1/auth/signup | | | Not implemented | Not executed |
| POST | /api/v1/auth/verify_email | | | Not implemented | Not executed |
| POST | /api/v1/auth/login | | | Not implemented | Not executed |
| DELETE | /api/v1/auth/logout | | | Not implemented | Not executed |
| GET | /api/v1/auth/refresh-token | | | Not implemented | Not executed |
| POST | /api/v1/auth/set-password | | | Not implemented | Not executed |
| GET | /api/v1/Oauth2/google | | | Not implemented | Not executed |
| GET | /api/v1/Oauth2/google/callback | | | Not implemented | Not executed |
| GET | /api/v1/user/all | | | Not implemented | Not executed |
| GET | /api/v1/user/me | | | Not implemented | Not executed |
| PATCH | /api/v1/user/:id | | | Not implemented | Not executed |
| DELETE | /api/v1/user/:id | | | Not implemented | Not executed |
| POST | /api/v1/team/create | | | Not implemented | Not executed |
| DELETE | /api/v1/team/ | | | Not implemented | Not executed |
| PATCH | /api/v1/team/changeLeader | | | Not implemented | Not executed |
| GET | /api/v1/team/myTeams | | | Not implemented | Not executed |
| POST | /api/v1/team/name_available | | | Not implemented | Not executed |
| POST | /api/v1/member/join | | | Not implemented | Not executed |
| GET | /api/v1/member/getMembers/:teamId | | | Not implemented | Not executed |
| DELETE | /api/v1/member/ | | | Not implemented | Not executed |
| POST | /api/v1/event/ | | | Not implemented | Not executed |
| GET | /api/v1/event/:eventId | | | Not implemented | Not executed |
| GET | /api/v1/event/is_member/:eventId | | | Not implemented | Not executed |
| GET | /api/v1/event/teams/:eventId | | | Not implemented | Not executed |
| POST | /api/v1/ca/ | | | Not implemented | Not executed |
| GET | /api/v1/ca/my | | | Not implemented | Not executed |
| PATCH | /api/v1/ca/:id | | | Not implemented | Not executed |
| GET | /api/v1/ca/all | | | Not implemented | Not executed |
| GET | /api/v1/ca/leaderboard | | | Not implemented | Not executed |
| POST | /api/v1/winzo/referrals | | | Not implemented | Not executed |
| GET | /api/v1/winzo/referrals | | | Not implemented | Not executed |
| PATCH | /api/v1/winzo/referral/:id | | | Not implemented | Not executed |
| PATCH | /api/v1/winzo/points | | | Not implemented | Not executed |
| GET | /api/v1/winzo/leaderboard | | | Not implemented | Not executed |
| POST | /api/v1/stockGame/config | | | Not implemented | Not executed |
| POST | /api/v1/stockGame/start/:gameId | | | Not implemented | Not executed |
| POST | /api/v1/stockGame/end-round/:gameId | | | Not implemented | Not executed |
| POST | /api/v1/stockGame/start-next-round/:gameId | | | Not implemented | Not executed |
| POST | /api/v1/stockGame/advance/:gameId | | | Not implemented | Not executed |
| GET | /api/v1/stockGame/all | | | Not implemented | Not executed |
| GET | /api/v1/stockGame/active | | | Not implemented | Not executed |
| GET | /api/v1/stockGame/my-games | | | Not implemented | Not executed |
| GET | /api/v1/stockGame/details/:gameId | | | Not implemented | Not executed |
| POST | /api/v1/stockGame/join/:gameId | | | Not implemented | Not executed |
| GET | /api/v1/stockGame/state/:gameId | | | Not implemented | Not executed |
| POST | /api/v1/stockGame/buy/:gameId | | | Not implemented | Not executed |
| POST | /api/v1/stockGame/sell/:gameId | | | Not implemented | Not executed |
| GET | /api/v1/stockGame/leaderboard/:gameId | | | Not implemented | Not executed |
| GET | / | 1 | tests/integration/app.test.js | Tested | Passed |
| GET | /failure | 1 | tests/integration/app.test.js | Tested | Passed |
| GET | /api-docs/ | 1 | tests/integration/app.test.js | Tested | Passed |

`GET /api-docs` is the same Swagger mount. `serve-static` returns 301 with `Location: /api-docs/`. That redirect is asserted in the `/api-docs/` row; it is not a separate inventory entry.

`GET /not-a-real-route` and malformed JSON are not inventory endpoints. Both were executed in `tests/integration/app.test.js` and passed. See `tests/reports/known-issues.md`.

V8 coverage for this run is not endpoint coverage. Statements 28.67%, branches 57.14% (7 branches seen), functions 3.07%, lines 28.67%. Controller functions were not called.
