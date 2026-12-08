# Known issues

Confirmed defects are behaviors the suite observed that contradict the handler's own checks, status codes, or error text. A case with no written rule is listed under observations, and its test asserts the current behavior.

The suite does not change controllers, routes, models, or middleware. Failing tests are left failing. None use `it.skip`, `it.fails`, or `test.todo`.

Latest execution: 9 Dec 2026. `npm test` — 40 failed, 137 passed, 177 total, 0 skipped. Exit code 1.

## Confirmed application defects

### Authentication

- `POST /api/v1/auth/signup` with a missing field or a non-string name returns 500. `validator` throws before the handler can return 400.
- `POST /api/v1/auth/verify_email` accepts an expired OTP and creates the user. The handler compares the code and does not reject `verification.expiry` in the past. The test received 201.
- `POST /api/v1/auth/login` for a Google account whose password is null returns 500. `bcrypt.compare` throws. The expected client response is 400.
- `DELETE /api/v1/auth/logout` returns 200 but leaves the session in place. The handler deletes `{ refreshToken }`. The Session model stores the value on `token`.
- `GET /api/v1/auth/refresh-token` uses `jwt.decode` and does not await `Session.findOne`. A valid refresh token returns 200 with an access token whose `_id` is undefined. A forged token, an expired token, and a token whose session was deleted also return 200.
- `POST /api/v1/auth/set-password` does not check the caller. A request with only the email and a new password returns 201.

### Google sign-in

- A failed token exchange returns 500. Passport takes the error path. The `failureRedirect` to `backend_redirect?error=unknown` is not used. The test expected 302.
- `cbMiddleware` parses `req.query.state` with `JSON.parse` and has no catch. The state `not-json` returns 500, not 400.
- The callback uses the frontend URL from `state` with no allowlist. A state whose frontend is `https://evil.example/` returns 302, not 400.

### Users

- `GET /api/v1/user/me` returns 200 and a null body after the user has been deleted. `isAuthenticated` sets `req.user` from `findOne` and still calls `next()`. `profile` sends that value.
- `PATCH /api/v1/user/:id` lets a normal user set `role` to `admin`. The handler rejects only a role other than `user` or `admin`. The test received 200.
- A phone number that is not 10 characters returns 500. The `ErrorHandler` for that message is constructed without a status code, and `errorMiddleware` then uses 500.
- Updating a missing user returns 500, not 404. `findById` is null and the handler reads `user.role`.
- An admin `PATCH` with the id `not-an-id` returns 500, not 400. Mongoose raises a cast error and that error has no `statusCode`.

### Events, teams, and members

- `POST /api/v1/event/` with a deadline that is not `DD-MM-YYYY` returns 500. `convertToDate` builds an invalid `Date`, and the resulting error has no `statusCode`.
- `GET /api/v1/event/is_member/:eventId` for an unknown event returns 500. The handler reads `event._id` when `findOne` returned null.
- `GET /api/v1/event/teams/:eventId` for an unknown event returns 500 for the same reason.
- `POST /api/v1/team/create` and `POST /api/v1/team/name_available` return 500 for an unknown event. The handlers use the missing event instead of returning 400.
- `GET /api/v1/member/getMembers/:teamId` with a malformed team id returns 500, not 400.
- `DELETE /api/v1/member/` for a membership that does not exist returns 500, not 404. The handler reads `member.team` before the null check.
- Removing a member does not deduct that member's referral points. The handler loads the removed user, then calls `updateCAPoints(req.user.referredBy, -10)`. In the test the ambassador's points stayed at 10.

### Campus ambassadors and Winzo

- `POST /api/v1/ca/` without `institute` returns 500. Mongoose validation fails and the error has no `statusCode`.
- `PATCH /api/v1/ca/:id` lets a user update another user's pending request. The test received 200, not 403.
- `GET /api/v1/winzo/referrals` for a user with no campus-ambassador request returns 500, not 403. The handler uses the missing request.
- `PATCH /api/v1/winzo/referral/:id` updates the first referral that shares `referredBy`, not the document named by `:id`. The response `_id` was the other referral.
- The same route has no ownership check. An ambassador can update another ambassador's referral. The test received 200, not 403.
- `PATCH /api/v1/winzo/points` with an empty body returns 500. The handler calls `text.split` when `text` is missing.

### Stock game

- `POST /api/v1/stockGame/config` rejects a stock with 10 `finalPrices`. The condition is `finalPrices.length !== 13`, and the error text says "exactly 10 final prices". Ten prices returned 400. The test expected 201 when the list matches that error text.
- A negative price and a negative starting balance are stored. The test received 201, not 400.
- `roundDuration: 0` and `totalRounds: 0` are stored as the defaults. The assignments use `roundDuration || 30` and `totalRounds || 10`, so zero is treated as missing. The test received 201.
- `GET /api/v1/stockGame/details/:gameId` includes each stock's `finalPrices`.
- `POST /api/v1/stockGame/buy/:gameId` accepts `units: 1.5`. The guard is `!units || units <= 0`. The test received 200. The non-numeric value in the same test was not reached.
- `GET /api/v1/stockGame/leaderboard/:gameId` includes `user.email`. The query is `populate("user", "name email")`.

## Observations

These are current behaviors. The tests assert them. They are not counted as defects.

- `GET /api/v1/event/:eventId` for a missing event returns 200 and `null`. The handler is `res.status(200).json(event)`.
- `maxMembers: 0` is stored. The event schema requires a number and does not set a minimum.
- `DELETE /api/v1/user/not-an-id` by a normal user returns 403. The ownership check runs before Mongoose casts the id, and the id is not the caller's id.
- `GET /not-a-real-route` returns the Express HTML 404 page. No route defines a JSON 404 body.
- Malformed JSON returns 400. `body-parser` sets `statusCode` through `http-errors`.
- Two simultaneous buys of the same player did not spend more than the balance in this run. Two simultaneous sells did not drive holdings negative. That does not prove the updates are safe under every interleaving; it means this run did not show a lost update.

## Investigations kept from the first slice

### Malformed JSON uses HTTP 400

`middlewares/error.js` reads `err.statusCode`. `body-parser` calls `createError(400, error)`, which sets `statusCode`. `POST /api/v1/auth/signup` with the body `{"name":` returned 400. This is not a defect on the installed body-parser version.

### Unknown paths return Express HTML

`GET /not-a-real-route` returns 404, `text/html`, and a body containing `Cannot GET /not-a-real-route`. A JSON 404 would be a new contract, not a contradiction of an existing one.
