# ResearchOS: product discovery conversation
Date: 1 December 2026. Historical reference for Codex and other authorised source-code agents.

This is a chronological, project-only Markdown record of all five design exchanges before repository setup. The owner prompts are retained; assistant responses are consolidated into readable prose, tables and descriptions of interactive mockups. This is not a verbatim chat export: visual widgets, duplicate explanations, chat-specific links and personal research context have been omitted or generalised for the public repository. All examples are illustrative, not real research data or verified publications.

## How Codex should use this document
Use it to understand product intent and the reasons behind decisions. It is not a second AGENTS.md or a source of approval. Binding security constraints, product requirements, architecture decisions, ticket scope and tests take precedence. Earlier Tauri ideas were superseded by a proposed Electron/TypeScript architecture. Do not silently enlarge the 30-day scope. Do not implement the locked sensitive vault or optional AI without the required approval and validation. Frontend proposals are captured separately in [the frontend proposal](../frontend/FRONTEND_DESIGN.md).

## Exchange 1: a local personal Notion alternative

**Owner:** can u build an app exact likely like notion but locally for me only

**Assistant response (consolidated):** Yes: a single-user local-first Notion alternative for Windows, no mandatory internet, cloud hosting or subscription. Replicate the block editor, nested pages, databases and organisation experience with an original interface rather than copying brand assets. Initial desired capability inventory:

- Pages/subpages, drag-and-drop blocks, slash commands, Markdown and rich text.
- Databases with custom properties, Kanban, calendar, table/filter views, tasks and reminders.
- Mathematical LaTeX, code blocks, PDF/image attachments, global search, light/dark mode, page links and backlinks.
- Optional local AI and limited Notion import; offline core operation.
- Example personal home page: left sidebar with search, home, daily planner, research, literature, learning, career, personal projects, finance and journal; centre workspace with recently opened pages and tasks. A sample checklist demonstrated task completion (not persistence).
- Research extensions: citations, literature database, DOI/BibTeX/Zotero, research journal, numerical experiment/solver records, GitHub links, local RAG, research provenance and personal agents.

Initial technology suggestion: native desktop rather than manually running a local web server. Tauri + React/TypeScript + BlockNote or Tiptap; Rust backend; SQLite and local attachments; optional Ollama. This was an early proposal, superseded by the later Electron decision. Initial roadmap: core workspace, database engine, personal productivity, research/AI, desktop packaging and portable backups. Core can be free of hosting/subscription costs, optional API or hardware costs separate. Full Notion parity is a substantial project, not a month-one promise. Use Codex with a Git repo, AGENTS.md, specs, tests and source ownership; code is not yet implemented.

## Exchange 2: PDFs, ordered notes and connected research

**Owner:**
> can we also add feature about taking notes from pdfs or research articles - like if i highlight some part of text from a pdf or something like that and it can then retain it in order and connect the dots?
> like i am not sure hoe to use this right now but for creating a map of everything we do in the future and stuff like that.
>
> finally how to researchers and phd students use it for themselves i need to be able to work on those lines does it make sensse?

**Assistant response (consolidated):** This is a personal knowledge management (PKM) system and research knowledge graph, not merely a note-taking app. A unified PDF reader and research notebook should make it natural to capture once and reuse information. In the split-pane mockup, a synthetic paper about haemodynamics was open in the left pane with highlighted text on diameter-dependent viscosity; the right pane contained the original highlight, a personal interpretation, related concepts, a question about pressure sensitivity and a proposed Python experiment. Keep these separate.

For every highlight, retain exact text, paper title/authors/year/DOI, original immutable source version, page/location, reading sequence/date, human interpretation, related concepts and research questions or implementation ideas. Clicking an annotation should jump to the original passage. Retain deterministic document reading order and separate chronological/manual ordering. Never silently guess a broken anchor. Source evidence, human notes and AI suggestions must remain distinct.

Knowledge graph: nodes for papers, evidence, concepts, equations, hypotheses, experiments and findings. An illustrative map connected haemodynamics to blood rheology, vascular anatomy, Poiseuille flow, thrombosis, digital twins, viscosity models, vascular networks and a Python solver. Selecting a node reveals its direct links and sources. Typed relationships should convey meaning: supports, contradicts, explains, depends on, implements, validates, extends, raises question. Similar words do not establish a scientific relationship; AI-suggested edges need review.

Research practices and design references:
- Zotero for reference libraries, annotated PDFs and traceable citations.
- Obsidian for linked notes, backlinks and graph-based thinking.
- Notion for project planning, timelines, literature databases and organisation.
- ResearchRabbit for citation networks and literature discovery.
- Electronic laboratory notebooks for experiment assumptions, results, failures, decisions and reproducibility.
- Zettelkasten: one reusable concept per note, with stable IDs and sources. Examples include Poiseuille assumptions, diameter-dependent viscosity, mass conservation, steady-state limitations and network computational cost.
- Literature synthesis matrix: compare papers by theme, method, assumptions, findings, limitations and relevance, backed by annotations rather than duplicated notes.
- Maps of Content: curated concept pages collecting related sources, equations, questions and implementation records.

Proposed workspace groups: Research (objectives, questions, hypotheses, work packages, gaps); Literature (PDFs, reading queue, highlights, synthesis, references); Knowledge (concepts, graph, maps, equations, learning); Computational Lab (experiments, solvers, verification/validation, results, repositories); Academic Writing (thesis, publications, conferences, figures, citations); PhD Management (meetings, actions, milestones, secondments, training); Personal Workspace (planner, learning, career, projects, journal).

Research provenance chain: source material → exact evidence → concept note → research question → hypothesis → numerical experiment (parameters, code commit, results) → verified finding → publication. The app should let a researcher explain why a particular methodology was chosen and trace a claim to literature and experiment records.

Optional AI: semantic search, suggested connections, explanations, literature comparison, contradiction/gap flags, Socratic questions, citation checks and AI activity logs. Suggestions are not verified findings. Separate original author statements, human contribution and AI-assisted contribution. Sensitive/project/patient data requires approved institutional handling.

Future feature inventory: web clipping, figure extraction, equation library, spaced repetition, research timeline, decision and failure journals, supervisor meeting history, BibTeX/RIS/Zotero, version history, universal search, backup/restore and open-format export.

Revised ordering: local workspace → PDF reader/annotation provenance → knowledge graph and synthesis → research lab → personal productivity → optional research intelligence. Keep Zotero compatibility rather than rebuilding its entire citation ecosystem at once.

Long-term vision: one searchable connected record of papers, equations, simulations, decisions and questions across a multi-year research career. Tentative name ResearchOS. Notion + Zotero + Obsidian + electronic research notebook + private optional AI. Ordinary daily reading should remain simple: open PDF, highlight, add a thought, carry on.

## Exchange 3: thesaurus and authentic publication citations

**Owner:** yes it should also be able to keep a thesaurous, and citations list for authentic publication orders

**Assistant response (consolidated):** Academic Writing and Citation Management should be first-class features linked to the library, annotations and knowledge graph.

Personal academic thesaurus: a searchable vocabulary library, not blind synonym replacement. Store term, alternatives, context, usage caveat, meaning, source, acronym/notation, UK English preference and scientific nomenclature. Add a selected phrase directly from the reader. Examples: demonstrates/indicates/establishes (strength of evidence differs); investigate/examine/evaluate/analyse; significant/substantial (statistical vs practical significance); however/nevertheless/in contrast; accurate/precise/reliable (distinct technical concepts). Record attributed examples, not uncredited copied prose.

Citation engine: a master reference library, separate bibliography for each manuscript/chapter/conference submission, stable source IDs and citation instances, dynamic numbering by first appearance for relevant numeric styles, author-date sorting and disambiguation, journal-specific CSL styles, DOI metadata retrieval, duplicate detection, metadata verification, optional retraction checks, BibTeX/RIS export, future Word integration and citation backlinks. Never invent references. Citation style demo showed fictional sources in IEEE, Vancouver and Harvard, clearly marked not real references; use Citeproc/CSL for actual formatting.

Claim-to-evidence chain: manuscript claim → supporting paper → exact PDF page/highlight → human verification. A real citation does not guarantee its evidence supports the claim. Flag unsupported claims, missing citations, unused references, excessive dependence and attributed quotations; distinguish human verification from AI suggestion and invalidate evidence review when claim text changes.

Scientific nomenclature: store symbols, definitions, units, derivations, assumptions, limitations, sources, implementations and experiments. Example Q volumetric flow, mu dynamic viscosity, rho density, delta P pressure difference, R hydraulic resistance and Re Reynolds number. Future nomenclature export from selected verified definitions.

Updated modules: personal workspace, research library, knowledge graph, academic thesaurus, citation engine, equation/nomenclature library, computational lab, publication studio, local research intelligence, and research integrity (provenance/disclosure/versioning/evidence audit). Offline core, optional online metadata and retraction checking only. Capture once, connect continuously, reuse indefinitely. Consolidate specifications before implementation.

## Exchange 4: architecture, agents, RAG, security and 30-day plan

**Owner:**
> ok you are a master at building programs and rag pipelines. how would you define the architecture of this system, keeping in mind the capabilities, the scope and
> for this project to succeed we need to first define the workflow in codex starting with the skeletopn, what to write in the master md file what needs to go in skills how to test it and so on a complete software generation agent. I will also be using first mate to make it easier so help me define everything here and this is going to be a vibe coding project keep that in mind
> also do we need the rag pipeline immediately if so which api or model do u suggest for this. note that i want to keep a tab as sensitive info ths should be seperate as this will include sensitive data and might conflict with gdpr if it is misuseded and opened to any public agent or AI model.
>
> finally i want yout to build all the .md files that we will need for ths starting with agents, product, skills etc all of them not restricting to any thing and covering all the scope of the project. the prod dev cucle should be 1 month max operatio
>
> i also plan to integrate pi coding agent(for the coding stuff if it is at all required or can codex be a better option - assume i have codex pro subscription), GLM code(Z.ai - future scope or stuff for rag if required and posibility of hiosting in local machine) matt pacook skills and open whisper (can the workflow do without open whisper?)
>
> i know i ma complicating stuff but this is why i need yout to cut the clutter and guide me before i start it

**Assistant response (consolidated):** Make this a 30-day AI-assisted engineering project. Vibe coding at the interaction level; disciplined architecture, security and testing underneath. Product owner supplies goals/approval, agents turn them into tickets, tests, implementation and verified evidence. Avoid spending the month building orchestration rather than software.

Tool decisions: Codex primary (assume Pro access but verify entitlements); Git essential; First Mate optional after first working vertical slice, at most two nonoverlapping tasks, manual merge; selected Matt Pocock upstream skills (grill-with-docs, to-spec, to-tickets, tdd, diagnosing-bugs, code-review, handoff, retro) after reviewing/pinning; Pi alternative harness, optional; GLM alternative coding/inference provider later; Whisper unnecessary for PDFs and only later for consented local audio. GitHub source only, ideally private. No runtime dependency on coding agents. Codex subscription not interchangeable with application API usage.

Architecture revision: Electron + React/TS modular desktop monolith, Vite, Tiptap, PDF.js, SQLite/FTS5, managed file store, Cytoscape.js, KaTeX, citeproc-js/CSL, Zod, Vitest/Testing Library/Playwright, Electron Forge. Narrow validated typed IPC, renderer sandbox/context isolation, main services own DB and file access, no arbitrary filesystem/SQL/shell. Avoid microservices, Docker, Kubernetes, Redis/Postgres, Python backend, LangChain, separate vector DB and custom agent framework. Initial Tauri proposal superseded subject to ADR approval and bootstrap spike.

RAG: no immediate RAG. P0 lexical FTS5 with reliable data/provenance; optional semantic retrieval and later cited generation. Import → parse page/section/offset → eligibility gate → chunk with source coordinates → lexical and local dense retrieval → hybrid ranking/dedupe → privacy recheck → local model without tools → citation/source validation → human review. Keep model version and invalidation, abstain if insufficient, no remote fallback. Local Ollama, EmbeddingGemma or Nomic Embed Text, small quantised Qwen3 4B candidate or 8B if measured hardware permits. Approximate RAM guidance: 8GB lexical/small embeddings, 16GB small quantised model candidate, 32GB+ more room, 64GB+ larger experiments; actual CPU/GPU/VRAM benchmarks and licences required. No mandatory inference API; Crossref for optional metadata, CSL formatting deterministic. GLM local hosting only after measuring suitable model and hardware; hosted APIs optional future approval.

Sensitive information: a tab is not isolation. Three classifications public/private/restricted; public rights-cleared/approved eligible only, private off by default, restricted prohibited. Initial Sensitive tab locked, no real sensitive ingestion. Future approved separate OS identity, process, encrypted storage, separate backups, no agent/AI/embeddings/search/export/log sinks shared. Development account/VM can access source and synthetic fixtures only; real research library outside repo and inaccessible. Never put actual patient/project/personal records, secrets, logs or backups into GitHub. Institutional data policies, lawful basis and independent security validation needed; local storage does not guarantee GDPR compliance. Treat imported text as inert, not executable instructions.

Development roles: owner → optional First Mate → Codex implementation plus separate review → test evidence/Git checkpoint → owner acceptance. One primary agent can take different roles in separate sessions. AGENTS.md is root behaviour policy, MASTER.md context index, PRODUCT.md scope, ARCHITECTURE.md modules, SECURITY.md hard constraints, PLANS.md gates, BACKLOG.md tickets, STATUS.md handover, GLOSSARY.md shared terms. More detailed docs and ADRs, prompts and templates in repo. Do not paste every doc in every prompt. Original starter package had 57 files, 56 Markdown documents and 12 custom skills; no app code or tests run.

Custom skills: bootstrap; feature-ticket; implement-slice; pdf-annotations; citation-integrity; knowledge-model; privacy-gate; local-rag; debug-regression; backup-migration; review-release; handoff-retro. Use project .agents/skills convention. Matt Pocock skills are not bundled. Vibe coding loop: understand request → scoped ticket → failing behavioural test → smallest implementation → refactor and checks → independent review → demonstrate → Git checkpoint and STATUS. Example PDF selection test must retain original passage/page and linked concept across restart and duplicate/rotation cases.

Tests: unit domain invariants, React UI behaviour, integration real temporary SQLite/FTS/IPC, Playwright Electron E2E, security checks throughout; synthetic only. Cover autosave/restart, duplicate imports, exact anchors, citation reorder, delete/index consistency, restricted canary, untrusted PDF, offline operation, corrupt backup rejection and successful restore. RAG evaluation separate retrieval precision/recall, correct abstention, cited claims, adversarial inputs and zero leaks. Record exact commands/exit counts; no pretending tests passed.

30-day proposed schedule: days 1–2 skeleton/security; 3–7 editor/storage; 8–12 PDF and annotations; 13–17 graph/research tools; 18–22 writing/citations; 23–26 hardening; 27–30 Windows package/recovery. Day-30 targets: workspace, nested blocks, library/highlights/source links, manual graph, synthesis, thesaurus, bibliography, experiment journal, lexical search, backup/restore/export and Windows package. Stretch local semantic retrieval/RAG; defer advanced Notion databases, validated vault, Whisper, external AI/Slack. If late, cut optional features not data integrity or testing.

Startup: dedicated source-only OS account/folder; Git, supported Node LTS and Codex; workspace-write and interactive approvals. Start R01 only with prompts/BOOTSTRAP.md; verify strict TS skeleton, synthetic profile, SQLite/FTS/Windows spike and build/test scripts; no real data, RAG or vault. Use prompts/RESUME.md for subsequent sessions; introduce First Mate only after core feedback loop. Baseline documents were created and archive checked, not executable application code. Architecture decisions still require owner approval. Do not claim Windows compatibility, model performance, First Mate integration or security certification before testing.

## Exchange 5: frontend

**Owner:** for the front end what have we planned?

**Assistant response (consolidated):** The starter kit already has UX and module specs but not a full visual system. Establish a coherent original interface before agent-generated features diverge. React/TS/Vite/Electron, Tiptap, PDF.js, Cytoscape.js, KaTeX and testing stack are planned; Tailwind CSS, shadcn/ui, Lucide icons and Zustand where necessary were proposed additions (not yet installed). Reference design qualities: Notion's pages/navigation and minimalism; Zotero's annotations; Obsidian's graph/backlinks; Linear's compact typography/responsiveness; VS Code's panes/tabs/command palette; Heptabase's visual thinking. Do not copy assets or pixel-for-pixel branding.

Interactive mockup: top toolbar ResearchOS, local workspace, light/dark switch and right-panel toggle; left sidebar Search Ctrl+K, Home, Pages, Library, Knowledge, Thesaurus, Research Lab, Writing, Citations, Calendar, Sensitive, Settings, private nested pages; central active module; optional right Context panel with backlinks, properties, local storage and AI off; bottom offline-first status. Home sample paper/highlight/concept/experiment counts, recently opened items and checklist. Library list shows reading state; Knowledge interactive graph; Thesaurus search and contextual meanings; Writing draft and citation list; Citations verification status; Lab experiment status; Calendar planned extension; Sensitive disabled lock screen; Settings theme/offline; Pages editor. All synthetic, no persistence or working software.

Screen layouts: document editor full width with slash menu, drag blocks, equations, tables, code and checklists; PDF studio split reader + ordered highlights/notes with source jump; knowledge studio graph/list, concept cards, backlinks and filters; publication studio focus editor with inline citation insertion, ordered bibliography, claim verification and thesaurus; lab tables/record editor with hypotheses, parameters, commit references, figures, validation.

Design tokens: light canvas #FFFFFF, sidebar #F7F7F5, text #252525, accent #2563EB, research #0D9488, restricted #B91C1C. Inter or system font locally bundled; monospaced code; compact metadata. Annotation meanings: yellow #EAB308 important finding, blue #3B82F6 method/equation, green #22C55E evidence, red #EF4444 limitation/contradiction, purple #A855F7 question/idea; text labels too, customisable. Neutral restrained palette, no generic oversized AI dashboard/gradients/cards. Dark mode, keyboard focus, contrast and desktop scaling.

Essential interactions: Ctrl+K, slash insertion, autosave status, collapsible nav, resizable panes, light/dark. High: context menus, drag/drop, tabs, focus mode. Later: custom shortcuts, infinite whiteboard, dashboard builder, multiple windows. Suggested frontend documentation inventory: design system, UI architecture, component library, screen inventory, layouts, tokens, interactions, shortcuts, accessibility, state management, visual testing, design references. Suggested skills: frontend-design, component-development and visual-review. These were proposed, not generated in original archive.

Frontend implementation: design tokens/component foundation → application shell → synthetic prototype/visual review → vertical feature integration → screenshot and keyboard/Windows QA. Fit the initial foundation into days 1–3 alongside R01 and keep remaining work within existing gates. Codex is adequate; no separate model needed. A consistent component system and Playwright screenshot feedback is more useful. Frontend target: serious daily working environment, not merely attractive dashboard.

## Repository handoff (current request)
Owner requested pushing all prior generated files to https://github.com/WAniruddha/ResearchOS.git and adding the discussion reference for Codex. The original 57-file archive is represented in the baseline Git history; this file and the frontend proposal are supplementary context. Do not confuse documentation with running code. The repository is public as of the handoff; real data never belongs here.
