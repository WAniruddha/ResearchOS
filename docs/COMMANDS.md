# Command contract (R01 must implement and verify)
These are target npm scripts, not existing runnable commands in this documentation starter.

| Script | Expected behaviour |
|---|---|
| npm ci | reproducible locked install after R01 lockfile |
| npm run dev | Electron dev with isolated synthetic profile |
| npm run lint | static lint, no warnings policy documented |
| npm run typecheck | TypeScript strict no emit |
| npm run test:unit | domain and UI behaviour |
| npm run test:integration | temp SQLite/blob/IPC services |
| npm run test:e2e | packaged/dev Electron UI using test profile |
| npm run test:security | negative tests + synthetic canaries |
| npm run check | lint/typecheck/unit/integration/security; explicit E2E separately |
| npm run build | production bundle |
| npm run make | Windows installer/package (verify platform) |

R01 records exact Node/npm/Electron/SQLite versions, Windows build commands, test profile guard and how to run tests offline after install. Never set production data path in dev or tests. If a command is unsupported, report and update this doc rather than pretending it ran. No external API tests by default.

## Additional R01 command contracts for owner review
| Script | Expected behaviour |
|---|---|
| npm run test:smoke | actual Electron cold launch, ready, basic navigation, clean exit |
| npm run test:sanity | changed workflow and adjacent regression |
| npm run test:stress | bounded seeded stage workload, counts, p50/p95, peak RSS/disk and correctness |
| npm run test:visual | deterministic synthetic screenshots/diffs, keyboard/accessibility checks documented |
| npm run demo | actual visible desktop from current candidate, disposable isolated seeded review profile, readiness and build identity; no production paths |

Implement and exercise these in R01; no empty passing scripts. Exact command arguments/filters for stage-specific workload, profile isolation and process shutdown must be recorded. npm run check is not a substitute for the additional gates. See [quality gates](plan/quality-gates.md).
