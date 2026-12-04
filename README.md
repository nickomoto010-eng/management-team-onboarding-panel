# Management Team Onboarding Panel

A responsive, browser-based onboarding and management dashboard for Random Supermarket.

## Features
- Management dashboard and navigation for quotas, team, HR, staffing, recruitment, shifts, handbooks, announcements, reports, and settings.
- Rank-based weekly quota rules for Store Assistant, Store Manager, Store Coordinator, and Store Director.
- Normal and Alternative quota tracks are displayed together automatically.
- Each track has independent progress; completing one never credits the other.
- Alternative quota submissions with an HR review queue (demo-only approval controls).
- Shift claim tracker and browser-local persistence.

## Weekly quota rules
| Rank | Normal quota | Alternative quota |
|---|---|---|
| Store Assistant | 30 minutes in-game + 25 chat messages | 30 additional chat messages |
| Store Manager | Host 1 shift + 30 minutes in-game | 30 chat messages instead of hosting + 30 instead of game time |
| Store Coordinator | Host 1 shift + 20 chat messages | 30 chat messages instead of hosting |
| Store Director | Host 1 Recruitment Shift + 5 chat messages | 30 chat messages instead of hosting |

Alternative quota rules:
- Alternative quotas are for staff who cannot join the game or host their required shift.
- Normal chat requirements still apply.
- Alternative submissions require HR approval.
- Staff do not need to request access to view the alternative quota.
- Completing the normal quota does not count toward alternative quota, and vice versa.
- Alternative submissions still require HR approval.

## Run locally
Open `index.html` in a modern browser. No build tools are required.

## Deployment
GitHub Pages is configured through the workflow in `.github/workflows/pages.yml`.

## Prototype limitations
This is a front-end prototype. User progress and demo approvals are stored in the current browser only. Real authentication, shared HR approval, database persistence, and live Roblox/Discord integrations require a backend.


## Deployment
GitHub Pages automatically deploys the site from the `main` branch using the workflow in `.github/workflows/pages.yml`.
