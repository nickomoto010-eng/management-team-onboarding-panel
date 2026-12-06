# Random Supermarket Management Panel

## Project layout

- `index.html` — responsive dashboard shell, page renderers, and client-side navigation.
- `api/auth/roblox/` — Roblox OAuth start, callback, session, and logout endpoints.
- `api/_lib/roblox.js` — shared session encryption, Roblox API helpers, and the central group-role access policy.
- `api/roblox/` — authenticated data endpoints for quotas, shifts, requests, recruitment, team directory, and Presidential tools.
- `tests/` — syntax checks and automated role-access tests.

## Local checks

Run:

```sh
npm test
```

The test command checks every serverless JavaScript file, parses both inline frontend scripts, and tests the central group access policy against the current Random Supermarket role names and rank ordering.

## Adding a feature safely

1. Add the server-side endpoint under `api/roblox/` if the feature reads or changes shared data.
2. Authenticate the encrypted Roblox session and verify the required role inside that endpoint. Hiding a button in the browser is not an access-control check.
3. Add the page renderer and navigation entry in `index.html`, then load its data without blocking the initial dashboard on optional or slow features.
4. Validate inputs on the server, use bounded Roblox/Supabase requests, and return clear errors.
5. Add or update tests under `tests/`; run `npm test` before merging.

## Access policy

The central access policy is in `api/_lib/roblox.js`. MR membership is determined from the Store Assistant–Store Director rank interval, regardless of which endpoint has the higher numeric rank. HR and Presidential access are matched against the approved group-role names. Keep the same policy enforced by every protected API.
