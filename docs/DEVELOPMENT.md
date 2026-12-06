# Random Supermarket Management Panel — Developer Guide

## Project layout

- `index.html` — responsive dashboard shell, page renderers, and browser-side event handlers.
- `api/auth/roblox/` — Roblox OAuth start, callback, session lookup, and logout.
- `api/_lib/roblox.js` — shared session-cookie, encryption, environment, and group-access helpers.
- `api/roblox/` — server-side endpoints for quotas, management operations, recruitment, team directory, and presidential logs.
- `database/` — SQL setup files for the management tables.
- `tests/syntax-check.js` — checks every API JavaScript file and each inline dashboard script.
- `.github/workflows/validate.yml` — runs the syntax checks on pushes and pull requests.

## Local validation

Use Node.js 22 or newer:

```sh
npm test
```

The check is intentionally dependency-free. It catches broken API files and broken inline dashboard scripts before they reach production.

## Adding a dashboard feature

1. Add the server endpoint under `api/roblox/` when the feature needs persistent or protected data.
2. On the server, read the encrypted `mtp_session` cookie with the helpers in `api/_lib/roblox.js`.
3. Re-check group membership and the exact role permission on every request. Never rely on a hidden navigation item as access control.
4. Validate request methods, identifiers, dates, and text lengths before writing data.
5. Use `required("SUPABASE_URL")` and `required("SUPABASE_SERVICE_ROLE_KEY")` on the server only. Never expose the service-role key in browser code.
6. Add the page renderer and event handlers in `index.html`, then add the navigation item only for the roles that should see it.
7. Add the endpoint and UI checks to the test workflow. Run `npm test` before merging.

## Access boundaries

Keep these areas separate:

- MR: Store Assistant through Store Director.
- HR: Staffing Department and the approved staffing leadership roles.
- Presidential: Vice President, President, Vice Chairman, Chairman, and the approved executive leadership roles.

Presidential users may access the MR and HR areas. Do not broaden these permissions just to make a page visible. Enforce authorization inside every API endpoint as well as in the interface.

## Authentication notes

- Roblox OAuth is initiated by `POST /api/auth/roblox/start`.
- Roblox returns to `/api/auth/roblox/callback`.
- The callback creates the encrypted, HttpOnly `mtp_session` cookie.
- The browser calls `GET /api/auth/roblox/me` on page load to restore the session and re-check group membership.
- Logout clears the session cookie. Account switching starts a new OAuth flow.

A successful OAuth start response is not proof that the full Roblox callback and group verification have succeeded. Test the complete flow in a real browser before declaring an authentication change finished.
