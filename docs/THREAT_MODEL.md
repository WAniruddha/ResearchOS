# Threat model | STRIDE-oriented
Assets: unpublished notes, citations, files, keys, research integrity, backup recoverability. Trust boundaries: dev identity vs real data; renderer/main; normal store vs disabled sensitive tab; optional loopback model; optional public metadata gateway; imported file/parser. Actors: accidental user error, malicious PDF/HTML, compromised dependency, prompt injection, local malware/admin, cloud agent with broad filesystem access.

| Threat | Control | Evidence |
|---|---|---|
| Agent accesses real data | separate OS identity/VM, ACL, no mounts, source only | Windows access-denied test with synthetic canary |
| Renderer compromise | sandbox, contextIsolation, no Node, narrow IPC, sender/schema check, CSP | invalid IPC and navigation E2E |
| Malicious file/path | no PDF JS, scoped bytes, path normalization, reject junctions, limits | fixture and traversal tests |
| Data leakage through AI/search | disabled sensitive tab, hard eligibility gate, no tools, no remote fallback, deny network | restricted canary across all sinks |
| Prompt injection in article | treat evidence as inert, no tool calls, quote provenance, validate output | adversarial synthetic PDF |
| Corrupt data/migration | transaction, preflight backup, restore to fresh profile, hash check | interrupted save/restore test |
| False citation | stable IDs, verified metadata, CSL formatter, human evidence check | golden tests and claim status |
| Egress/telemetry | no remote UI/assets, firewall, approved DOI-only gateway | offline package plus network capture |
| Dependency compromise | lockfiles, audit, license review, reviewed skill code, pinned revisions | release evidence |
| Physical theft/admin/malware | OS encryption and least privilege; residual risk | owner checklist, no guarantee |

No production restricted processing approved. Tests are evidence of tested paths, not certification. Stop release for unresolved high/critical risks. Security changes require explicit review and owner approval.
