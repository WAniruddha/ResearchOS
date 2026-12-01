# ResearchOS frontend design proposal
Status: proposed supplement to docs/specs/UX.md and module specs. Date: 2026-12-01.
Do not install additional libraries or expand release scope without ticket/owner review. Existing security and 30-day gates take precedence.

## Product design
A compact, restrained, keyboard-friendly desktop application. Notion's editing and nested navigation, Zotero's source-linked PDF workflow, Obsidian's graph/backlinks, VS Code's split panels/tabs and Linear's UI polish. Heptabase is a future visual-thinking reference. Original brand/assets; no external UI assets or network fonts.

## Stack and boundaries
Electron renderer with React, strict TypeScript and Vite. Existing Tiptap, PDF.js, Cytoscape.js, KaTeX and Citeproc/CSL are feature-specific tools. Proposed Tailwind CSS, shadcn/ui (selected accessible components, not entire library), Lucide and Zustand only if shared UI state genuinely warrants it. Verify licences/versions/compatibility before installation. Domain/storage logic in main services, renderer via typed preload IPC; never expose generic filesystem/network or Node. Keep UI state separate from persisted domain data. No production data in screenshots, tests, agent sessions or Git.

## Desktop shell
```text
+------------------------------------------------------------+
| ResearchOS | breadcrumb / tabs | Local | Theme | Context   |
+----------------+---------------------------+---------------+
| Search Ctrl+K  | Active screen             | Context       |
| Home           |                           | Backlinks     |
| Pages          | Workspace/editor or       | Properties    |
| Library        | library/PDF/graph/lab/    | Evidence      |
| Knowledge      | writing/citations         |               |
| Thesaurus      |                           |               |
| Research Lab   |                           |               |
| Writing        |                           |               |
| Citations      |                           |               |
| Calendar*      |                           |               |
| Sensitive 🔒   |                           |               |
| Settings       |                           |               |
| Nested pages   |                           |               |
+----------------+---------------------------+---------------+
| Offline-first | Saving / Saved / Error | version           |
+------------------------------------------------------------+
* Calendar extension; keep out of P0 if not required.
```
Resizable/collapsible panels; hide context for focus mode. Command palette search normal data only. Clear active route and keyboard focus. Sensitive is a status-only disabled screen; no preview, search, data import or AI. No real vault implementation.

## Screens
| Screen | Main content | Context / key action |
|---|---|---|
| Home | Recent pages, reading queue, current tasks, compact counts | Open last item |
| Pages | Nested page tree, document editor, breadcrumbs | Properties/backlinks, slash insert |
| Library | Table/list of PDFs, reading and verification status | Import via dialog, open item |
| PDF studio | Reader and ordered annotation pane | Highlight, note, concept, source jump |
| Knowledge | Graph and accessible list, filters, concept editor | Typed edges, backlinks, evidence |
| Thesaurus | Searchable terms, synonyms, caveats, symbols | Add from annotation |
| Lab | Experiment table and detail record | Hypothesis, parameters, code ID, evidence |
| Writing | Manuscript editor, references, claim status | Insert citation, verify claim, export |
| Citations | Reference list with DOI/metadata status and duplicates | Inspect/edit verified records |
| Calendar | Optional milestones and reminders later | Not a P0 implementation expansion |
| Sensitive | Locked placeholder and explanatory text | No data actions |
| Settings | Theme, storage status, backup/export, AI off | Explicit safe setting changes |

Every screen requires empty/loading/error states, keyboard focus and clear next action. No fake production numbers or data, use synthetic fixtures in prototypes.

## Visual tokens (proposed)
| Token | Light value | Purpose |
|---|---|---|
| canvas | #FFFFFF | main writing surface |
| sidebar | #F7F7F5 | navigation |
| text | #252525 | primary foreground |
| accent | #2563EB | links/actions/focus |
| research | #0D9488 | research semantic accents |
| restricted | #B91C1C | locked/security warnings |

Use semantic CSS variables, not hardcoded colours throughout components. Dark theme equivalents must be chosen against accessibility contrast and visually reviewed. Local Inter or system font; compact metadata, comfortable document reading, mono for code. Use subtle borders, no decorative gradients, excessive cards or huge empty gaps. UI density and pane sizes should be tunable, not arbitrary per screen.

Annotation colours: important finding #EAB308; method/equation #3B82F6; support #22C55E; limitation/contradiction #EF4444; question/idea #A855F7. Pair colour with visible label and accessible name; support custom colours later. Colour is not verification status.

## Component and state rules
Reusable AppShell, SidebarTree, Breadcrumb, CommandPalette, SplitPane, ContextPanel, StatusBar, EditorToolbar, EmptyState, ErrorState, ConfirmationDialog, MetadataTable, SourceLink, AnnotationCard, CitationToken and VerificationIndicator. Use validated IPC service contracts; do not mock persistence in integration or E2E tests. Ephemeral renderer state (selected tab, pane size, menu) separate from persisted records; retain only safe preferences. Do not place document bodies or restricted data in localStorage. Autosave must be revision-aware and visibly recoverable; flush on close, show error, retry, avoid silent overwrite.

## Interaction and accessibility
P0 Ctrl+K search/command palette, slash insertion, visible save status, collapse navigation, resizable PDF/context panes, light/dark and predictable keyboard navigation. High priority if within scope: context menus, drag/drop, multiple document tabs, focus mode. Later: configurable shortcuts, infinite canvas, custom dashboards, multiple windows. Escape dismisses menus/dialogs; focus restores to trigger; keyboard alternatives for drag and graph; meaningful aria labels, visible focus, contrast and no colour-only meaning. Test Windows display scaling 100/125/150%, narrow supported widths, both themes, keyboard-only PDF highlight alternatives where supported and screen reader basics. No sensitive screen data or AI affordance.

## Implementation and visual review
Fit foundation into initial 2–3 days alongside R01; do not delay real persistence and tests for a month-long prototype. First shared tokens and shell, then synthetic screens to review, then real vertical slices R03 onward, then visual QA. Test screenshot regression in Playwright on deterministic synthetic fixtures, both themes and chosen screen sizes; no image-only acceptance, run behaviour/integration/security checks. Review screenshot and keyboard flow before merging each ticket. Keep visual design proposals in ADR/ticket; no silent dependency additions.

Future documentation can split this into DESIGN_SYSTEM, UI_ARCHITECTURE, COMPONENT_LIBRARY, SCREEN_INVENTORY, LAYOUTS, DESIGN_TOKENS, INTERACTIONS, KEYBOARD_SHORTCUTS, ACCESSIBILITY, STATE_MANAGEMENT, VISUAL_TESTING and DESIGN_REFERENCES. Proposed skills frontend-design, component-development, visual-review; use existing implement-slice/review-release until dedicated skills are approved. This is a design reference, not an implemented UI, not additional approved P0 scope.
