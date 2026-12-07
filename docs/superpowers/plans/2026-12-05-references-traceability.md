# References Traceability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Readable References pages, a "current revision + collapsed history" policy with outdated marking, and a binding-derived link from every bound story to its reference capture.

**Architecture:** A pure, node-free `tools/reference-history.ts` groups revisions per reference id. `reference-library.ts` enriches every entry with `latest` and `subjects`. `/__designbook/story/<id>` exposes the bound entry, so the Visual Compare menu can derive the link through a pure `referenceLink()`. The JSX pages only render these fields.

**Tech Stack:** TypeScript, React (JSX pages), Storybook 9 manager API, Vitest. Package `packages/storybook-addon-designbook` (load `designbook-addon-skills` before editing it).

**Spec:** `docs/superpowers/specs/2026-12-05-references-traceability-design.md`

## Global Constraints

- No migration or backward-compatibility code for on-disk references or `meta.yml` (CLAUDE.md).
- The story link is derived at runtime from `meta.yml` `reference:`; nothing is written into story files.
- Current revision = highest `number` among a reference id's published revisions; unpublished revisions (no `number`) are never current.
- The sidebar keeps indexing every healthy published revision (no indexer change).
- Copy: link label `Open reference — Revision {n}`; outdated `Open reference — Revision {n} of {m} (newer revision exists)`; history block title `History ({count})`.
- `pnpm check` passes before every commit.

## Review Focus

1. A reference id whose only revisions are unpublished or invalid → the overview still shows one row (status badge), no crash on a missing `number`. Test in Task 1.
2. A story bound to a revision whose `latest` has no healthy capture → the link still opens the bound revision; outdated marking uses numbers only. Test in Task 2.
3. Active Visual Compare selection with a region (subject) not present in the bound revision → the link falls back to the first capture of the selected view/state, then to the revision's first capture. Test in Task 2.
4. Bound revision that is not published (409 from the endpoint) → no link, the existing error text stays. Test in Task 2.
5. A story id with characters that need encoding in bound stories → links use `DeboLink storyId` unchanged (no hand-built URLs). Covered by reuse of `DeboLink`; checked in the functional scenario.

---

### Task 1: Revision grouping and enriched library entries (AC-3, AC-1/AC-2 data)

**Files:**
- Create: `packages/storybook-addon-designbook/src/tools/reference-history.ts`
- Modify: `packages/storybook-addon-designbook/src/tools/reference-library.ts` (`ReferenceLibraryEntry`, `entry`, `listReferences`, `loadReferenceEntry`)
- Test: `packages/storybook-addon-designbook/src/__tests__/reference-history.test.ts` (new), `packages/storybook-addon-designbook/src/__tests__/reference-library.test.ts`

**Interfaces:**
- Produces:
  - `export interface ReferenceGroup<E> { id: string; current: E; history: E[] }`
  - `export function groupByReference<E extends { id: string; number?: number }>(entries: E[]): ReferenceGroup<E>[]`. One group per `id`, in first-seen order. `current` is the entry with the highest `number`, or the first entry when none has a number. `history` holds the rest, ordered by `number` descending, with unnumbered entries last. No `node:` imports.
  - `ReferenceLibraryEntry.latest?: { revision: string; number: number; storyId?: string }`: the current revision of the same id. `storyId` is its first capture's story id when that revision is healthy. It is set on every entry of an id that has at least one numbered revision, including on the current entry itself.
  - `ReferenceLibraryEntry.subjects: Array<{ id: string; locator: { kind: string; value: string } }>`: from `json.elements`; `[]` when not ok.

- [ ] **Step 1: Write failing tests**

`reference-history.test.ts`:
```ts
it('picks the highest-numbered revision as current and orders history newest first', () => {
  const g = groupByReference([{ id: 'a', number: 1 }, { id: 'a', number: 3 }, { id: 'a' }, { id: 'a', number: 2 }, { id: 'b', number: 1 }]);
  expect(g.map((x) => x.id)).toEqual(['a', 'b']);
  expect(g[0]!.current.number).toBe(3);
  expect(g[0]!.history.map((e) => e.number)).toEqual([2, 1, undefined]);
  expect(g[1]!.history).toEqual([]);
});
it('keeps a reference with only unpublished revisions as one group', () => {
  const g = groupByReference([{ id: 'a' }, { id: 'a' }]);
  expect(g).toHaveLength(1);
  expect(g[0]!.history).toHaveLength(1);
});
```
`reference-library.test.ts`, inside `describe('revision numbering')`, test `'points every revision at the current one'`: reuse the two-revision setup of the numbering test. Then
`expect(byBinding.get(older.binding)!.latest).toEqual({ revision: newer.location.revision, number: 2, storyId: byBinding.get(newer.binding)!.captures[0]!.storyId })`,
the same `latest` on `newer`, and `expect(loadReferenceEntry(data, older.location.id, older.location.revision)!.latest!.number).toBe(2)`.
Plus, in the existing listing test: `expect(one.subjects).toEqual([{ id: 'header', locator: expect.objectContaining({ kind: expect.any(String), value: expect.any(String) }) }])` (adjust ids to what `captureFixture` writes).

- [ ] **Step 2: Run, expect FAIL** — `pnpm --filter storybook-addon-designbook exec vitest run src/__tests__/reference-history.test.ts src/__tests__/reference-library.test.ts` (module/fields missing).

- [ ] **Step 3: Implement** `groupByReference`, then in `reference-library.ts`: add `subjects` in `entry()`. In `listReferences`, after building the entries, use `groupByReference` to set `latest` on every entry of each group. In `loadReferenceEntry`, take the highest number from `revisionNumbers()`; when it is another revision, load that entry with `entry()` to get its first capture's `storyId`.

- [ ] **Step 4: Run, expect PASS** (same command).

- [ ] **Step 5: Commit** — `pnpm check`, then `git commit -m "feat(references): current revision and history grouping"`.

### Task 2: Story → reference link (AC-4, outdated marking)

**Files:**
- Modify: `packages/storybook-addon-designbook/src/addon/vite-plugin.ts` (`/__designbook/story` payload)
- Modify: `packages/storybook-addon-designbook/src/addon/visual-compare-menu.ts`
- Modify: `packages/storybook-addon-designbook/src/addon/components/VisualCompareTool.tsx`
- Test: `packages/storybook-addon-designbook/src/__tests__/visual-compare-menu.test.ts`

**Interfaces:**
- Consumes: `ReferenceLibraryEntry` with `number`, `latest`, `captures[].storyId` (Task 1); `loadReferenceEntry(data, id, revision)`.
- Produces:
  - Story payload field `referenceEntry: ReferenceLibraryEntry | null`. It is set when the binding loads; the 409/500 paths are unchanged.
  - `VisualCompareStory.referenceEntry?: { number?: number; latest?: { number: number }; captures: Array<{ subject: string; view: string; state: string; storyId: string }> } | null`
  - `export function referenceLink(story: VisualCompareStory, selection: { view?: string | null; state?: string | null; region?: string | null }): { storyId: string; label: string; outdated: boolean } | null`.
    It returns `null` when there is no `reference`, no `referenceEntry`, or no captures. Capture choice: an exact view+state+region match, else the first capture of view+state, else `captures[0]`. `outdated` is true when `latest.number > number`.

- [ ] **Step 1: Write failing tests** (`describe('referenceLink')`, extend the fixture `story` with `referenceEntry: { number: 3, latest: { number: 3 }, captures: [ {subject:'header',view:'desktop',state:'rest',storyId:'ref--header-desktop-rest'}, {subject:'header',view:'desktop',state:'open',storyId:'ref--header-desktop-open'}, {subject:'header',view:'mobile',state:'open',storyId:'ref--header-mobile-open'} ] }`):
  - `'opens the capture of the active selection'`: `referenceLink(story, { view: 'desktop', state: 'open', region: 'header' })` → `{ storyId: 'ref--header-desktop-open', label: 'Open reference — Revision 3', outdated: false }`.
  - `'falls back to the view/state, then to the first capture'`: region `'footer'` with desktop/open → `'ref--header-desktop-open'`; `{}` → `'ref--header-desktop-rest'`.
  - `'marks a binding to an older revision'`: with `number: 2` → label `'Open reference — Revision 2 of 3 (newer revision exists)'`, `outdated: true`.
  - `'shows no link without a binding or entry'`: `referenceLink({ reference: null }, {})` and `referenceLink({ ...story, referenceEntry: null }, {})` → `null`.

- [ ] **Step 2: Run, expect FAIL** — `pnpm --filter storybook-addon-designbook exec vitest run src/__tests__/visual-compare-menu.test.ts`.

- [ ] **Step 3: Implement** `referenceLink`. In `vite-plugin.ts`, add `referenceEntry` to the payload: split `storyJson.reference` into id/revision and call `loadReferenceEntry(designbookDir, …)`. In `VisualCompareTool.tsx`, keep the fetched body next to the model. When `model.kind === 'ok'` and `referenceLink(body, state)` is non-null, render a first row button with that label; outdated gets `theme.color.warning` text. On click it calls `api.selectStory(link.storyId)`.

- [ ] **Step 4: Run, expect PASS** (same command).

- [ ] **Step 5: Commit** — `pnpm check`, `git commit -m "feat(references): link bound stories to their reference capture"`.

### Task 3: Readable overview and detail pages (AC-1, AC-2, AC-3 rendering)

**Files:**
- Modify: `packages/storybook-addon-designbook/src/addon/components/pages/DeboReferencesOverview.jsx`
- Modify: `packages/storybook-addon-designbook/src/addon/components/pages/DeboReferencePage.jsx`

**Interfaces:**
- Consumes: `groupByReference` (import from `../../../tools/reference-history`), entry fields `latest`, `subjects`, `captures`, `boundStories`, `number`, `publishedAt`, `approval`, `binding`.

- [ ] **Step 1: Overview.** Render one table row per `groupByReference(references)` group from `group.current`, with these columns:
  - **Reference**: source `kind: identity`; below it the binding in `DeboTable.Mono`, small.
  - **Captured**: `Subjects: …`, `Views: …`, `States: …` (unique values from `captures`); `Revision {n}` links to `captures[0].storyId`.
  - **Published**: `formatPublished`.
  - **Approval**: badge.
  - **Used by**: `DeboLink` per bound story, or `—`.
  Unpublished or invalid entries keep today's status badge and error. When `history.length > 0`, add a full-width row holding `DeboCollapsible` (`variant="action-summary"`, `title="History ({count})"`, `id="ref-history-{id}"`). It lists each older revision: `Revision {n}` link · date · approval badge · `Used by` links. A line with bound stories gets the badge `still used`.
- [ ] **Step 2: Detail page.** Header: capture name, the approval badge, and a `Revision {n} of {latest.number}` badge. When `latest && latest.number > number`, show `DeboAlert` (warning): "A newer revision exists: Revision {m}" with `DeboLink storyId={latest.storyId}` (text only when `storyId` is missing). The facts table holds Subject, Covers (`{locator.kind}: {locator.value}` from `subjects`), View, State, Source, Published, Approval. Then a "Used by" table with `DeboLink` per bound story. Last comes an "Identifiers" table with Reference (`id/revision`), Capture (`path — w×h px`) and Capture plan (`label`). Keep the image, the copy-link button and the capture matrix.
- [ ] **Step 3: Verify render** — `pnpm --filter storybook-addon-designbook build`, then the functional scenario's Storybook pass (Validation, F1–F2).
- [ ] **Step 4: Commit** — `pnpm check`, `git commit -m "feat(references): readable overview and detail pages with revision history"`.

### Task 4: Docs (AC-5)

**Files:**
- Create: `docs/get-started/references.md`
- Modify: `website/.vitepress/manual.mjs` (add `['References in Storybook', '/get-started/references']` after `Preview in Storybook`)

- [ ] **Step 1:** Write the page with these sections:
  - Overview: what one row shows.
  - Detail page: facts, Covers, Used by, Identifiers.
  - Revisions: the current/history policy and why every revision stays in the sidebar.
  - From a story to its reference: the Visual Compare menu entry, how the capture is chosen, the outdated label, and that the link comes from `meta.yml` `reference:`.
- [ ] **Step 2:** `pnpm check`, `git commit -m "docs: references in Storybook"`.

---

## Validation

**Project checks**
| Check | Type | Command | Expected |
|---|---|---|---|
| P1 grouping policy | unit | `vitest run src/__tests__/reference-history.test.ts` | RED before Task 1, GREEN after |
| P2 latest/subjects | unit | `vitest run src/__tests__/reference-library.test.ts` | RED before Task 1, GREEN after |
| P3 link derivation | unit | `vitest run src/__tests__/visual-compare-menu.test.ts` | RED before Task 2, GREEN after |
| P4 full gate | typecheck+lint+test | `pnpm check` | GREEN on delivered commit (AC-6) |

**Functional validation** (browser, no login): Storybook from a workspace seeded with `fixtures/drupal-web/design-shell` (`debo-test` fixture setup, or `./scripts/setup-workspace.sh`). Add one disposable `stories/<storyId>/meta.yml` with `reference: 2d68a6b29fe38980/a24d1d35adf78406` to an existing story. Inspect with `playwright-cli`.
- F1 (AC-1): `Designbook/References` overview row shows `website: …leando.de`, subjects header and footer, views sm and xl, state rest, the date, approval, and the bound story as a link. Evidence: screenshot.
- F2 (AC-2): a capture page shows Covers `css: app-site-header`, the Used-by link, and the Identifiers block. Clicking Used-by opens the story. Evidence: screenshot and URL.
- F3 (AC-4): on the bound story, the Visual Compare menu shows `Open reference — Revision 1`, which opens the capture. An unbound story shows no link. Evidence: screenshots.
- Outdated marking and history collapse are covered by P1–P3; the fixtures have no second revision, so they are not checked in the browser.
