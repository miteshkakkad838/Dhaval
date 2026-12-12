# POS Admin Panel — E2E Tests

Playwright end-to-end tests for the Artisans POS admin panel
(`https://posqa.artisanscloud.com.my`).

## Setup

```bash
npm install
npx playwright install        # one-time: download browser binaries
cp .env.example .env          # then fill in POS_USERNAME / POS_PASSWORD
```

The tests read credentials and the target URL from `.env` (git-ignored).
See `.env.example` for the required variables:

| Variable       | Purpose                                  |
| -------------- | ---------------------------------------- |
| `POS_USERNAME` | Admin-panel login username               |
| `POS_PASSWORD` | Admin-panel login password               |
| `BASE_URL`     | Target environment (optional; QA default)|

## Running tests

```bash
npm test                 # run the full suite (headless, Chromium)
npm run test:headed      # run with a visible browser
npm run test:ui          # interactive Playwright UI mode
npm run test:admin       # only the admin-panel tests
npm run report           # open the last HTML report
npm run codegen          # record a new test against the QA site
```

## How auth works

`tests/auth.setup.js` logs in once and saves the session to
`playwright/.auth/user.json`. The `chromium` project depends on this `setup`
project and reuses the saved state, so individual specs don't log in again.
Credentials come from `POS_USERNAME` / `POS_PASSWORD` in `.env`.

## Project structure

```
.
├─ pages/                       # Page Objects (selectors + actions)
│  └─ admin/
│     └─ LocationPage.js
├─ tests/
│  ├─ auth.setup.js             # one-time login, saves storage state
│  └─ admin/
│     ├─ login.spec.js          # login smoke test
│     └─ add-location.spec.js   # Locations → Add New (TC-LOC-001…019)
├─ playwright.config.js
└─ package.json
```

Conventions:
- Test files end in `.spec.js`.
- Page Objects live under `pages/` mirroring the area under test, and are
  imported by tests with a relative path (lowercase `pages/` — required for
  Linux/CI which is case-sensitive).

## Notes / TODO

- Credentials and base URL are loaded from `.env` via `dotenv` (wired in
  `playwright.config.js`). `.env` is git-ignored; commit changes to
  `.env.example` instead.
- Generated folders (`playwright-report/`, `test-results/`, `playwright/.auth/`)
  are git-ignored.
