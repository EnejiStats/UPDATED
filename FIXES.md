# Fix notes (27 Dec 2026)

Same architecture, same files. Changes made:

## Server (backend/app)
- main.py
  - Scout API and Content Manager API are now mounted (they were never switched on, so the
    scout dashboard and content-manager dashboard had no data source).
  - New page routes: /forgot-password(.html) and /content-manager-dashboard(.html).
  - Page addresses whose template no longer exists (/terms, /privacy, /player, /search,
    /auth, /player-stats, /club-dashboard-stats, ...) now serve the page that replaced them
    instead of "Template not found" (see _TEMPLATE_FALLBACKS).
  - Home redirect now covers content_manager and sub_admin.
  - Agent dashboard CSS/JS routes used an undefined FileResponse; duplicate tab route removed.
  - PasswordHashScrubMiddleware: removes bcrypt hashes from every JSON response.
  - Optional settings: SEED_DEMO_DATA=false skips demo data at startup (default: on, as before).
- auth.py
  - New POST /api/auth/change-password (used by the supervisor settings tab; works for any role).
  - Public club directory no longer returns password / liveness token fields.
  - Password reset clears every legacy password field.
- player_dashboard_routes.py, club_dashboard_routes.py, communications_officer.py
  - Change-password read/wrote a different field than login uses, so it failed for
    registered accounts or silently had no effect. Now aligned with login and reset.
- supervisor_dashboard_routes.py
  - GET /api/supervisor/{id}/profile crashed (await inside sum(...)). Fixed.
- scout_dashboard_routes.py
  - has_agent=true filter ignored null agent ids; projections now exclude all hash fields.
- seed/runner.py
  - Admin demo password can be set with SEED_ADMIN_PASSWORD (default unchanged).

## Pages (backend/templates)
- login.html: "Forgot password" called three addresses that do not exist; now uses
  /api/auth/forgot-password, /verify-reset-code, /reset-password-otp and shows server messages.
- cookies.html, terms-privacy.html: footer links pointed to pages that do not exist.

## Added
- backend/.python-version (3.11.9): the pinned packages do not install on Python 3.13.

## Not changed / still open
- customer_care.py is not in the project, so the customer-care dashboard has no API.
- Match report / livescore: head-to-head, standings and line-up endpoints do not exist
  on the server; those sections stay empty.
- .env holds live keys and is included as supplied. Set these as host environment
  variables; the app does not read the .env file itself.

# Player Dashboard rebuild

The Player Dashboard was rebuilt as a self-contained Preact + TypeScript app
(`backend/frontend-src/dashboards/player/`, see `backend/frontend-src/README.md`).
Same FastAPI backend, same database, same addresses.

## Removed (no longer used by the deployed dashboard)
- templates/stats-tab.html and templates/match-centre.html – they were loaded in iframes; both are
  now tabs inside the dashboard. /stats-tab and /match-centre redirect to those tabs.
- static/enejistats-report.js and static/css/a.css – empty or unreferenced leftovers.
- The 249 KB inline script/style in templates/player-dashboard.html – replaced by a thin shell.
- static/js/payment-wizard.js, static/css/payment-wizard.css and static/js/abu-canonical-directory.js
  are still used by other dashboards and were left in place; the player dashboard has its own copies.

## Server (backend/app)
- vite_assets.py (new) + main.py: hashed asset tags from the Vite manifest, /static/dist served with
  long-lived caching, clear message if the build is missing.
- player_dashboard_routes.py
  - New PATCH /player/{uid}/settings (privacy and notification preferences were never saved).
  - New GET /player/{uid}/competitions/applications ("Applied" now survives a reload).
  - Tokens, notifications, contracts, stats requests and transactions now check that the signed-in
    player owns the record (another player's data returned 200 before).
  - Stats-request price uses the level the player registered at (player_level) instead of "local".
  - Profile now returns the player's saved YouTube videos (they vanished after a reload); the same
    video cannot be added twice.
  - Photo upload validates type and size.

## Dashboard fixes
- Stat cards read `summary` (they read `summary_stats`, which the server never sends, so they showed 0).
- Midfielder profile no longer crashes (missing helper); category badge shows the registered level.
- Match Centre: the home ground fills in automatically and club search now filters (the club
  directory reads `q`, the page sent `search`).
- Competition announcements are marked as seen once closed instead of reappearing on every visit.
- Names are no longer sent to ui-avatars.com; initials are drawn locally.
- Logo path fixed (eneji-stats-branding.png); keyboard and screen-reader support for tabs, menus,
  dialogs, switches and the payment window; phone layout without sideways scrolling.
