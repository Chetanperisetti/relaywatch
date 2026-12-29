# Explaining RelayWatch

## The problem

A scheduled refresh can fail while the reporting server still serves pages normally. For a demonstration, open Sales overview through its Reporting link during a simulated failure. The report renders, but the date is stale. Open the associated incident and compare its evidence with the date in the timeline.

## Decisions to discuss

**Why use Playwright twice?** The running application uses the Playwright library to validate reports. The test suite uses Playwright Test to drive the operator interface, issue API requests and verify database behaviour. The suite checks the monitoring product itself.

**What happens when the same problem repeats?** A partial unique index covers unresolved incidents by monitor. A write transaction increments the failure counter and preserves the original deadline. After closure, a new failure can create a fresh incident. A different failure type on the same monitor is grouped with the open incident. With multiple checks per service, use a stable monitor and check signature.

**What if two operators edit one incident?** Each client submits the version it observed. The store starts a write transaction and compares that version with the current record. The first accepted update increments the version. A competing update using the old version receives HTTP 409. Demonstrate this with the parallel writer test in tests/incidents.spec.ts.

**What if the screenshot cannot be written?** The storage test installs a temporary SQLite trigger that rejects a run insert. The transaction rolls back the incident and event as well. The test verifies all three collections are empty.

**How are flaky tests avoided?** Each test gets an independent server and database. The UI uses accessible names and retrying assertions. The CSV test starts listening before clicking download. SLA tests advance the injected clock. There are no hard-coded sleeps or automatic retries.

## API exercise

From a second PowerShell window, simulate a failed inventory check and read the resulting queue.

```powershell
$base = "http://127.0.0.1:4173/api"
Invoke-RestMethod -Method Post -Uri "$base/check/stock" -ContentType "application/json" -Body '{"fault":true}'
$state = Invoke-RestMethod "$base/state"
$state.incidents | Format-Table
```

| Request | Result |
| --- | --- |
| GET /api/state | Current queue, events, evidence IDs, timer and last 24 runs per monitor |
| POST /api/check/sales, /api/check/stock or /api/check/billing | JSON body `{}` runs the current mode. `{"fault":false}` restores and checks. |
| POST /api/incidents/1 | Send the current version and action. Examples are `{"version":1,"action":"ack"}`, `{"version":2,"action":"transfer","owner":"Dev"}` and `{"version":3,"action":"resolve","note":"Corrected report date"}`. |
| GET /api/evidence/1 | PNG for failed run 1 |
| GET /api/handover | Download active incidents as Markdown |
| POST /api/schedule | `{"enabled":true}` starts the 60-second timer |

## Extend it yourself

A useful next contribution is a fourth monitor that detects a report with duplicate week numbers. Write a fixture that returns two rows for the same week. Add a monitor definition and icon, update the monitor count, implement the browser assertion and extend the parameterized test. Record a short demonstration of the defect and fix.

For a hosted team service, add authenticated operator identities, role checks, an independent scheduler with distributed locking, a retention policy for evidence and bounded history queries. The local lab currently loads the event timeline into memory and stores all screenshots on disk.
