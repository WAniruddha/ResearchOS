# Toolchain and integration decisions
As of 2026-12-01; verify exact versions/entitlements on your machine, see SOURCES.md. Codex subscription covers eligible Codex use, not arbitrary application inference API usage. Never put API keys in the project.

## Day 1: Codex only
Install official Codex CLI and authenticate through supported method. Start in source-only workspace; workspace-write, network denied by default, approval on request. Check `codex --help` for installed version; do not blindly copy flags from older guides. `AGENTS.md` is automatically scoped; project skills live `.agents/skills/<name>/SKILL.md`. Select skills explicitly when needed (Codex `$skill-name` or skill picker if available). No MCP, public agent or production library. Keep project configs reviewed; no full access. Use existing root instructions, not duplicate global policies.

## First Mate (optional after G2)
Assumption: pandanax/firstmate, a separate orchestration repository, not a model. Upstream README lists Codex as supported primary with bounded foreground checkpoints and Pi as co-primary with watcher support; actual installed version must be tested. First Mate expects a terminal backend (tmux reference), Git and gh; Windows/WSL setup not verified. Keep separate repo and state in isolated dev environment, no research-data mounts. Review and pin upstream revision, review scripts/extensions before trust. Test on throwaway synthetic Git repo first. Configure local-only and manual merge using current docs, no yolo, no public X mode or Slack. Dispatch max 2 independent tickets; one writer per area; Codex as worker only if supported by chosen dispatch profile. If Windows packaging cannot be tested from WSL, use native Windows Codex for packaging; report actual host. If First Mate adds friction, drop it entirely. No changes to its own AGENTS.md from this project.

## Matt Pocock skills
Use selectively: grill-with-docs for design questions; to-spec/to-tickets for splitting unclear work; tdd; diagnosing-bugs; code-review; handoff/retro. Local skills shipped here are original project-specific procedures, not copies of upstream. Upstream installation instructions may change; review source at pinned commit and install selected skills project-scoped only. Avoid auto-update/plugin fleet until reviewed; avoid duplicate or conflicting skills. Root security policy wins. See upstream skills/engineering/README.md. Never let a downloaded skill execute unreviewed scripts.

## Pi and GLM
Pi is optional harness, not RAG engine. It supports Agent Skills locations including .agents/skills; test discovery/version and authentication, no claim of equivalent Codex entitlements. Use only if First Mate's primary supervision is materially better or for independent review on synthetic code. Z.ai Coding Plan is a hosted coding service, not automatically a general app inference subscription; verify API terms and separate billing before use. GLM open weights vary by release and hardware; do not assume frontier GLM fits laptop. No hosted GLM in month one, no private or restricted prompts. Add a provider adapter later only with approval and eval parity.

## Whisper
Not a prerequisite: PDF extraction is not audio transcription. Later local Whisper/faster-whisper for permitted audio, with consent/retention rules, offline model and independent testing; no upload or supervisor recording by default.

## Dependency policy
Pin lockfile and model digests, approved package install, no global automatic skills update. Record version, source, license and reasons; use official docs. Keep a single package manager. No Docker/microservices unless owner-approved evidence shows need.
