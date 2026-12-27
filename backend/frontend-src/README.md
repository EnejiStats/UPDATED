# EnejiStats dashboards (Preact + TypeScript + Vite)

Each dashboard lives in its own folder under `dashboards/` and is fully self-contained:
its own API client, types, state, components, styles and loader. Nothing is shared
between dashboards and there is no `shared/` folder.

```text
backend/
  frontend-src/dashboards/player/    source of the Player Dashboard
    index.tsx                        entry (mounts into #player-dashboard-root)
    PlayerApp.tsx                    shell: header, menu, tab bar, lazy-loaded tabs
    api.ts  types.ts                 typed client for the real FastAPI routes
    state/usePlayerDashboard.ts      data loading, 30s refresh while the page is visible
    components/                      EnejiLoader, Toast, ModalDrawer, ConfirmDialog, DataTable, PaymentWizard ...
    tabs/                            Profile, Stats, Match Centre, Career, Tokens, Notifications, Account
    styles/ player.css               styles scoped to this dashboard
  frontend-src/dashboards/club/      source of the Club Dashboard
    index.tsx                        entry (mounts into #club-dashboard-root)
    ClubApp.tsx                      shell: header, menu, tab bar, lazy-loaded tabs
    api.ts  types.ts  lib/format.ts  typed client for the real FastAPI routes, formatting helpers
    state/useClubDashboard.ts        data loading, 30s refresh while the page is visible
    components/                      its own copies: EnejiLoader, Toast, ModalDrawer, ConfirmDialog, DataTable, PaymentWizard, PrintFrame ...
    tabs/                            Profile, Stats, Squad, Match Centre, Tokens, Media, Notifications, Account
      squad/                         player cards, player sheet, grouping and CSV logic
      stats/                         stats engine and the PNG report card
      matchcentre/                   Stats Tracking, Match Requests, Competitions, lineup/ (Matchday Lineup)
    club.css                         styles scoped to this dashboard
  static/dist/                       build output: dashboards/<role>/ per dashboard + .vite/manifest.json
  templates/player-dashboard.html    thin Jinja2 shell; asset tags come from the manifest
  templates/club-dashboard.html      thin Jinja2 shell for the Club Dashboard
  build-dashboards.mjs               builds one dashboard at a time, then merges the manifests
  app/vite_assets.py                 reads the manifest, serves /static/dist with long-lived caching
```

## Commands (run inside `backend/`)

| Command | What it does |
| --- | --- |
| `npm install` | install the build tools (once) |
| `npm run build` | type-check, then build every dashboard into `static/dist/` |
| `npm run build -- club` | build one dashboard only (`player` or `club`) |
| `npm run dev` | rebuild on every change |
| `python -m unittest discover -s tests` | backend rule tests |

`static/dist/` is included in this project so the server works without Node.
After changing anything in `frontend-src/`, run `npm run build` and deploy the new `static/dist/`.

## URLs

- `/player-dashboard` (also `/player-dashboard.html`) – the dashboard; `?tab=stats|matchcentre|career|subscription|notifications|account` opens a tab directly.
- `/stats-tab` and `/match-centre` – kept for old links; they redirect to the matching tab.
- `/club-dashboard` (also `/club-dashboard.html`) – the club dashboard; `?tab=stats|squad|match-centre|tokens|media|notifications|account` opens a tab directly, and `?tab=match-centre&view=stats-tracking|match-requests|matchday-lineup|competitions` opens a Match Centre view (`&match_id=` selects the fixture for the lineup).
- `/club/matchday-lineup`, `/club-dashboard-stats`, `/club-dashboard-squad`, `/club-dashboard-operations` – kept for old links; they redirect to the matching tab.
