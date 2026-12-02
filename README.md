# ResearchOS
ResearchOS is a single-user, offline research workspace for Windows. The R01 candidate provides an Electron desktop shell with empty Home, Pages and Library views, a locked Sensitive view, and a disposable synthetic SQLite compatibility probe.

## Try the desktop foundation

Use a dedicated source-only development account or VM, Git, Node 24.23.0 and the native build tools listed in [desktop commands](docs/COMMANDS.md). From the candidate checkout run:

```sh
npm ci --no-audit --no-fund
npm run bootstrap
npm run demo
```

The footer identifies the synthetic profile and the exact build. The current platform results and remaining owner checks are in [STATUS.md](STATUS.md).

## Reading order
AGENTS.md (binding repo policy) → PRODUCT.md → ARCHITECTURE.md → SECURITY.md → PLANS.md → BACKLOG.md. Then load the relevant module spec and skill. The prompts are copy/paste entrypoints, not automatically executed agents. `.agents/skills/` is the canonical local skill directory. `MASTER.md` is an index, not a second conflicting system prompt.

## Planned release
Offline notes, searchable paper library, ordered anchored PDF annotations, manual knowledge graph, thesaurus, verifiable metadata and citation ordering, research log, portable backup, a locked/disabled Sensitive tab and Windows package. Optional local AI only after all core gates. No patient data until independent institutional approval and security validation.

## Planning references

The [project discovery record](docs/reference/PROJECT_DISCUSSION.md) and [frontend proposal](docs/frontend/FRONTEND_DESIGN.md) provide design context. The [execution playbook](docs/plan/README.md) maps the approved features to individual branches and owner reviews.
