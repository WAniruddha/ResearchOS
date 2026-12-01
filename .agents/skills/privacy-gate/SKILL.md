---
name: privacy-gate
description: Review security boundaries, threat model, denied operations and synthetic leak tests.
---
# Privacy Gate

Follow root AGENTS.md and SECURITY.md. Resolve paths from repository root.

## Procedure
Read SECURITY.md, docs/THREAT_MODEL.md, IPC.md and ACCEPTANCE.md. Verify no real data/dev access; test restricted synthetic canary in every sink, wrong sender, path/junction, network and prompt injection. Verify Sensitive disabled. Inspect logs/exports/backup using synthetic profile. Stop on leak; report exact evidence and residual risk. No self-authorisation.

## Completion
Record exact checks, exit codes, evidence, limitations and next action in STATUS.md or the ticket. Do not report unrun tests as passed. Use synthetic data only.
