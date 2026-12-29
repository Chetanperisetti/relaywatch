# RelayWatch

**Synthetic monitoring and incident response for analytics teams**

A dashboard can return HTTP 200 while showing yesterday’s sales, an empty inventory cube or a broken export. RelayWatch uses Playwright to open each report in Chromium, inspect what an operator actually receives and turn failures into assigned incidents.

![RelayWatch with three monitored reports and two active incidents](docs/overview.png)

## Run locally

Install Node.js 24 LTS with npm. In PowerShell or a terminal, open the folder containing package.json and run these commands.

```sh
npm ci
npm run setup
npm start
```

Open [127.0.0.1:4173](http://127.0.0.1:4173) in a browser. Keep the terminal running. Stop with Ctrl+C. On a clean database, the initial sales check deliberately fails so you have a ticket to investigate. All three reports are local fixtures. No external account, API key or separate database installation is needed.

## Try a three-minute incident drill

1. Open **INC-0001**. Compare the expected UTC business date in the timeline with the date on the failure screenshot. Select **Acknowledge** and close the panel.
2. Click **Run** on Sales overview while it is failing. The same ticket gains another failure. Check that its first response deadline stays fixed.
3. Select **Simulate failure** on Billing export. Inspect who gets the ticket. Mira already owns Sales, so Noor takes Billing.
4. Download **Handover**. Check both ticket IDs, their owners and the most recent browser result.
5. Click **Restore & verify** on Sales. Reopen its incident, enter a resolution such as “Corrected the report date and verified the daily refresh” and select **Resolve incident**. Look under **Resolved** for the audit history.
6. Turn on **Auto-check** for a run every 60 seconds. Use **Check history** to inspect timings and evidence. On later launches, use **Simulate failure** to start another drill.

## How it works

```mermaid
flowchart TD
    A[React console] --> B[Node HTTP API]
    C[60 second timer] --> D[Playwright checks]
    B --> D
    D --> E[Local reporting app]
    E --> F[Date, rows and CSV validation]
    F --> G[SQLite transaction]
    B --> H[Versioned ticket updates]
    H --> G
    G --> I[Queue, evidence and handover]
    I --> A
```

| Monitor | What the browser verifies | Acknowledgement target | Eligible owners |
| --- | --- | --- | --- |
| Sales overview | Rendered date matches today in UTC | P1 · 15 minutes | Mira, Dev |
| Inventory cube | At least one inventory row is present | P2 · 60 minutes | Dev, Noor |
| Billing export | CSV downloads and matches the known fixture | P2 · 60 minutes | Mira, Noor |

Each monitor runs in an isolated browser context. Checks for different reports can run concurrently. A busy monitor rejects a duplicate manual start. A scheduled cycle skips busy monitors. A browser infrastructure error is logged separately so a failed browser launch does not create a false report incident.

SQLite enforces one unresolved incident per monitor. The incident, audit event and screenshot are committed together. Routing uses the smallest active workload among eligible engineers, with roster order breaking ties. Ticket updates include a version number. A stale update receives HTTP 409. A passing check records recovery, and an operator must acknowledge and document the fix to close the incident.

## Verification

```sh
npm run check
npm run smoke
npm run report
```

The first command type-checks TypeScript, bundles the client and runs the suite. The second runs only critical journeys. The third opens the most recent HTML report. JUnit XML is in `test-results/junit.xml`. Playwright retains traces and UI screenshots on failure. GitHub Actions is configured for Ubuntu and Windows on push, pull request and manual dispatch.

| Area | Test design |
| --- | --- |
| [Console](tests/dashboard.spec.ts) | Full recovery, handover download, concurrent monitors and scheduler controls |
| [Incident API](tests/incidents.spec.ts) | HTTP 200 failures, PNG evidence, routing, duplicate suppression, simultaneous updates, deadline boundary, invalid input and relapse |
| [Persistence](tests/storage.spec.ts) | Restart with older evidence and atomic rollback under a forced storage failure |

Tests launch independent servers on random loopback ports with fresh databases. An injected clock advances the SLA without sleeping. The suite runs against the bundled React application and local browser probes.

## Source map

- [Browser probes](server/probe.ts) and [demo reports](server/report.ts)
- [HTTP API and scheduler](server/app.ts) and [SQLite store](server/store.ts)
- [Monitor definitions and SLA rules](shared.ts)
- [React console](web/app.tsx) and [incident screenshot](docs/incident.png)
- [Playwright fixtures](tests/fixtures.ts) and [CI workflow](.github/workflows/ci.yml)
- [Design decisions and interview walkthrough](docs/design.md)

## Operating limits

This is a single-process local lab with fictional operators. It binds to 127.0.0.1. There is no login, real incident platform integration or external notification service. The scheduler runs while the server is open. Simulated faults and the timer reset on restart. Tickets, runs and screenshots persist under `data/`. Evidence is retained until you remove the database. For a fresh lab, stop the app and move the data folder to a backup location before restarting.

If port 4173 is in use, set `$env:PORT="4174"` in PowerShell before starting. If Chromium is missing, rerun `npm run setup`. A compatible preinstalled browser can be selected by setting `CHROMIUM_PATH` to its executable. On Linux, install the browser and system dependencies with `npx playwright install --with-deps chromium`. If PowerShell restricts npm scripts, use `npm.cmd` in place of `npm`.
