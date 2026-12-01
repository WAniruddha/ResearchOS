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
