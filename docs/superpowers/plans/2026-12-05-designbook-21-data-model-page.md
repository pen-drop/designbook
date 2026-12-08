# Data Model Page — References, Filters, Config View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every content reference on the Storybook data model page is either drawn or listed with a reason; the page filters by type, bundle and text with one reset; config entries get their own view.

**Architecture:** `data-model-graph.js` stays the pure core (graph, config entries, filter). `DeboDataModel.jsx` owns session state (scope, per-scope filters, layout, focus), the filter bar, the unresolved list and the Content|Config switch. `DeboDataModelGraph.jsx` lays out the full content graph once and hides filtered nodes in place, drawing ghosts for hidden link ends. `DeboDataModelDetail.jsx` gains a reduced config variant.

**Tech Stack:** React 18 JSX, `storybook/theming` styled, d3-force, vitest (+ jsdom, `react-dom/client`, `act`).

**Spec:** `docs/superpowers/specs/2026-12-05-designbook-21-data-model-page-design.md`

## Global Constraints

- Package: `packages/storybook-addon-designbook`; load `designbook-addon-skills` before coding.
- Unresolved reasons, verbatim: `no target type`, `undeclared target type`, `undeclared target bundle`, `config target`.
- Precedence: no target type → content type (no bundle: link to every declared bundle; else per bundle link / `undeclared target bundle`) → config type: `config target` → `undeclared target type`. A type in both sections resolves as content.
- Config entry: top-level `config` key with a dot = one entry (type = before last dot, key = after); other keys = type whose children are entries. Title `label || title || key`; description `purpose || description`.
- Search: case-insensitive substring over type, bundle/key and title; query trimmed; no regex.
- Session resets on model change (as today); `resetDataModelLayout` keeps filters.
- No schema/workflow changes; no migration code (CLAUDE.md).
- `pnpm check` must pass before every commit.

## Review Focus

- Search text with regex characters (`node.(`, `[`) or surrounding spaces → plain trimmed substring match, no throw. Test in Task 1.
- `config` with `null`, scalar or array values (`image_style: null`, `foo: 3`) → skipped, no crash. Test in Task 1.
- A focused node hidden by search or bundle filter → focus dropped, like a hidden type today. Test in Task 3.
- A filter that matches nothing → "No bundles match the filters" in cards and graph; Reset still visible and restores everything. Test in Task 2.
- A bundle hidden, then its type toggled off and on → the bundle stays hidden until its chip or Reset. Test in Task 2.

---

### Task 1: Graph core — reasons, config entries, filter with ghosts

**Files:**
- Modify: `packages/storybook-addon-designbook/src/addon/components/display/data-model-graph.js`
- Test: `packages/storybook-addon-designbook/src/__tests__/data-model-graph.test.ts`

**Interfaces:**
- Produces:
  - `buildDataModelGraph(data) → { nodes: {id, type, bundle, title}[], links: {id, source, target, field}[], unresolved: {source, field, target, reason, config?: {type: string, key: string | null}}[] }` — `target` is `type.bundle`, the bare type, or `''`; `config` only for `config target`.
  - `buildConfigEntries(data) → {id, type, key, title, description, def}[]`, `id = "config:" + type + ":" + key`, declaration order.
  - `matchesQuery(item: {type, bundle?, key?, title}, query: string) → boolean` (empty query → true).
  - `filterDataModelGraph(graph, filter: {types: string[], hiddenBundles: string[], query: string}) → { nodes, links, ghosts }` — `nodes` visible (type selected, id not in `hiddenBundles`, `matchesQuery`); `ghosts` = hidden nodes that are the other end of a link with exactly one visible end; `links` = links whose ends are each visible or ghost and at least one visible.
  - `directNeighborIds` unchanged.

- [ ] **Step 1: Write failing tests, one per case, real-shaped models (petshop / stitch shapes)**

```ts
it('R1 lists a reference without settings as "no target type"', () => {
  const g = buildDataModelGraph({ content: { node: { doc: { fields: { field_topic: { type: 'reference' } } } } } });
  expect(g.unresolved).toEqual([{ source: 'node.doc', field: 'field_topic', target: '', reason: 'no target type' }]);
});
it('R2 lists an undeclared target bundle', () => {
  // node.pet.field_media → media.image, media declares only video
  expect(g.unresolved).toEqual([{ source: 'node.pet', field: 'field_media', target: 'media.image', reason: 'undeclared target bundle' }]);
});
it('R3 links a bundle-less reference to every declared bundle of its type', () => {
  // field_tags: target_type taxonomy_term, no bundle; taxonomy_term declares tags, topic
  expect(g.links.map((l) => l.id)).toEqual(['node.article:field_tags:tags', 'node.article:field_tags:topic']);
});
it('R3 lists a bundle-less reference to an unknown type as "undeclared target type"', () => {
  expect(g.unresolved[0]).toMatchObject({ target: 'commerce_product', reason: 'undeclared target type' });
});
it('R4 lists a content→config reference as "config target", per bundle, never a node', () => {
  // field_list: target_type view, target_bundles [landing_teasers, recent]; config.view declares both
  expect(g.unresolved).toEqual([
    { source: 'node.page', field: 'field_list', target: 'view.landing_teasers', reason: 'config target', config: { type: 'view', key: 'landing_teasers' } },
    { source: 'node.page', field: 'field_list', target: 'view.recent', reason: 'config target', config: { type: 'view', key: 'recent' } },
  ]);
  expect(g.nodes.map((n) => n.id)).not.toContain('view.landing_teasers');
});
it('resolves a type declared in content and config as content', () => { /* link, no unresolved */ });
it('R5 keeps a link to a filtered-out end and returns that end as a ghost', () => {
  const f = filterDataModelGraph(g, { types: ['node'], hiddenBundles: [], query: '' });
  expect(f.links.map((l) => l.id)).toContain('node.article:field_image');
  expect(f.ghosts.map((n) => n.id)).toEqual(['media.image']);
});
it('drops a link whose both ends are hidden', () => { /* ghosts empty, link absent */ });
it('filters by hidden bundle id and case-insensitive trimmed query over type, bundle and title', () => {
  expect(filterDataModelGraph(g, { types: ALL, hiddenBundles: ['node.page'], query: '' }).nodes.map((n) => n.id)).not.toContain('node.page');
  expect(filterDataModelGraph(g, { types: ALL, hiddenBundles: [], query: '  ARTic ' }).nodes.map((n) => n.id)).toEqual(['node.article']);
  expect(() => filterDataModelGraph(g, { types: ALL, hiddenBundles: [], query: 'node.(' })).not.toThrow();
});
it('buildConfigEntries reads nested and flat dotted keys, label/purpose first, skips non-objects', () => {
  const entries = buildConfigEntries({ content: {}, config: {
    view: { landing_teasers: { label: 'Landing teasers', purpose: 'Lists pages' } },
    'views.view.landing_teasers': { label: 'Landing teasers' },
    image_style: { ratio_16_9: { aspect_ratio: '16:9' } },
    broken: null, scalar: 3,
  } });
  expect(entries.map((e) => e.id)).toEqual(['config:view:landing_teasers', 'config:views.view:landing_teasers', 'config:image_style:ratio_16_9']);
  expect(entries[0]).toMatchObject({ type: 'view', key: 'landing_teasers', title: 'Landing teasers', description: 'Lists pages' });
  expect(entries[2].title).toBe('ratio_16_9');
});
```

Also update existing tests that assert old reasons (`incomplete target`, `undeclared target`), the "ignores config" wording and the old `filterDataModelGraph(graph, selectedTypes)` signature to the new shapes.

- [ ] **Step 2: Run** `pnpm --filter storybook-addon-designbook exec vitest run src/__tests__/data-model-graph.test.ts` — expected FAIL (new reasons, `buildConfigEntries`/`matchesQuery` missing, `ghosts` undefined).
- [ ] **Step 3: Implement the four exports in `data-model-graph.js`** per Interfaces and Global Constraints; config types for R4 come from `buildConfigEntries`. `filterDataModelGraph` no longer returns `unresolved` (the page lists all of them unfiltered). Update the JSDoc.
- [ ] **Step 4: Run the test file** — expected PASS.
- [ ] **Step 5: Commit** `feat(addon): data model graph names every unresolved reference, config entries, ghost filter`

### Task 2: Filter bar, session filters and one unresolved list on the page

**Files:**
- Modify: `packages/storybook-addon-designbook/src/addon/components/display/DeboDataModel.jsx`
- Modify: `packages/storybook-addon-designbook/src/addon/components/display/DeboDataModelGraph.jsx` (remove its unresolved list; take `filter` instead of `selectedTypes`)
- Test: `packages/storybook-addon-designbook/src/__tests__/data-model-graph-ui.test.ts`

**Interfaces:**
- Consumes: Task 1 exports.
- Produces:
  - Session `{ modelKey, scope: 'content' | 'config', filters: { content: Filter, config: Filter }, layout, focusedId, resets }`, `Filter = {types, hiddenBundles, query}`; initial `types` = all types of that scope.
  - `resetDataModelLayout(session)` unchanged in name and meaning (layout + focus, keeps filters).
  - `DeboDataModelGraph({ data, filter, session, onSelect })`.
  - DOM: search `input[type="search"][aria-label="Search entities"]`; `button` "Reset filters"; groups `[aria-label="Entity types"]` and `[aria-label="Bundles"]` (chips of selected types' bundles, text = bundle, `aria-pressed`); list under heading "Unresolved references", items `source · field → target — reason` (`(no target)` for empty target).

- [ ] **Step 1: Write failing UI tests**
  - `'narrows cards and graph by search, bundle chip and type, case-insensitively'` — typing `ARTIC` leaves only `node.article` card and node; toggling bundle chip `video` hides `media.video` in both views.
  - `'Reset filters restores types, bundles and search in one click'`.
  - `'keeps search, bundles and types across detail and back and across remounts with equal data'` (extends the existing remount test).
  - `'keeps a hidden bundle hidden when its type is toggled off and on'` (Review Focus).
  - `'shows "No bundles match the filters" with Reset when nothing matches'` (Review Focus), in cards and graph.
  - `'lists every unresolved reference in cards and graph view, also when its source is filtered out'` — `node.article.field_image → media.image — undeclared target bundle` visible with `node` deselected.
  - Rewrite `'offers every content type once…'` for the new expectations (unresolved list now unfiltered; config still absent in Content scope).
- [ ] **Step 2: Run** `pnpm --filter storybook-addon-designbook exec vitest run src/__tests__/data-model-graph-ui.test.ts` — expected FAIL.
- [ ] **Step 3: Implement** session shape in `syncSession`, filter bar (search + Reset above the existing chip row, bundle row below, reuse `FilterChip`/`FilterGroup`), cards filtered via `matchesQuery`/`hiddenBundles`, unresolved list rendered by `DeboDataModel` under both views from `buildDataModelGraph(data).unresolved`. Search input updates `filters.content.query` and rerenders on every change.
- [ ] **Step 4: Run the UI test file** — expected PASS.
- [ ] **Step 5: Commit** `feat(addon): data model page filters by type, bundle and search with reset`

### Task 3: Graph — fixed full layout, hide in place, ghosts

**Files:**
- Modify: `packages/storybook-addon-designbook/src/addon/components/display/DeboDataModelGraph.jsx`
- Modify: `packages/storybook-addon-designbook/src/addon/components/display/DeboDataModel.jsx` (graph key `${modelKey}|${resets}`; drop focus when its node stops being visible)
- Test: `packages/storybook-addon-designbook/src/__tests__/data-model-graph-ui.test.ts`

**Interfaces:**
- Consumes: `filterDataModelGraph` (Task 1), `DeboDataModelGraph({ data, filter, session, onSelect })` (Task 2).
- Produces: layout from the unfiltered `buildDataModelGraph(data)`, stored in `session.layout` once per model/reset. Ghost DOM: `[data-ghost-id="<id>"]`, dashed border, not a button, `title="<id> (hidden by filter)"`. "Fit" fits visible nodes and ghosts.

- [ ] **Step 1: Write failing UI tests**
  - `'keeps node positions while filtering and searching'` — box of `node.article` identical before/after typing a query and toggling `user`.
  - `'draws a filtered-out neighbour as a ghost and keeps the link'` — deselect `media`: `[data-ghost-id="media.video"]` present, `path[data-edge-id="node.article:field_video"]` present, no `button[data-node-id="media.video"]`.
  - `'drops a focus hidden by search or bundle filter'` (Review Focus).
  - Adjust the existing `'drops a graph focus whose type is filtered out…'` and the remount/reload tests to the new key (filter changes no longer reset positions; Reload still does).
- [ ] **Step 2: Run the UI test file** — expected FAIL.
- [ ] **Step 3: Implement**: positions for all nodes from the full layout; render visible nodes as today, ghosts as dashed placeholders at their positions; edges from the filtered `links`; neighbours via `directNeighborIds` on the filtered graph; Fit viewBox computed over visible + ghost positions.
- [ ] **Step 4: Run the UI test file** — expected PASS.
- [ ] **Step 5: Commit** `feat(addon): data model graph keeps its layout under filters and shows hidden neighbours as ghosts`

### Task 4: Content | Config switch, config cards, config detail, open-config control

**Files:**
- Modify: `packages/storybook-addon-designbook/src/addon/components/display/DeboDataModel.jsx`
- Modify: `packages/storybook-addon-designbook/src/addon/components/display/DeboDataModelDetail.jsx`
- Test: `packages/storybook-addon-designbook/src/__tests__/data-model-graph-ui.test.ts`

**Interfaces:**
- Consumes: `buildConfigEntries`, `matchesQuery`, unresolved `config` field (Task 1); session `scope`/`filters.config` (Task 2).
- Produces:
  - `[aria-label="Data model scope"]` group with buttons "Content" / "Config"; in Config the Cards|Graph switch and bundle row are hidden.
  - Config cards grouped by config type (`DeboCollapsible` per type, `DeboCard` per entry, badge = type); selecting calls `onSelectEntity(entry.id)` (`config:<type>:<key>`).
  - `DeboDataModelDetail({ entityType, bundle, def, onBack, kind })` — `kind: 'content' | 'config'`; config shows title, description and remaining properties as a key/value table (objects as `JSON.stringify(value, null, 2)` in `<pre>`).
  - Unresolved `config target` row gets a button "Open config entry": scope → config, config filters reset, query = `config.key` (or types = `[config.type]` when key is null).

- [ ] **Step 1: Write failing UI tests**
  - `'switches to Config and shows nested and flat dotted entries grouped by type, never in the content graph'`.
  - `'filters config cards by type chip and search over label'`.
  - `'opens a reduced config detail with label, purpose and other properties, and back'` — `selectedEntity: 'config:view:landing_teasers'`.
  - `'opens the config entry from a "config target" row'` — after click, scope Config, search = `landing_teasers`, card visible even if `view` type was deselected before.
  - `'keeps the scope across detail and back'`.
- [ ] **Step 2: Run the UI test file** — expected FAIL.
- [ ] **Step 3: Implement** per Interfaces. `selectedEntity` starting with `config:` resolves through `buildConfigEntries`; unknown id → `onSelectEntity(null)` as content does today.
- [ ] **Step 4: Run the UI test file** — expected PASS.
- [ ] **Step 5: Commit** `feat(addon): data model page shows config entries in their own view`

### Task 5: Docs and full check

**Files:**
- Modify: `docs/get-started/preview.md` (new section "Data model page")

- [ ] **Step 1: Write the section**: Content | Config switch; Cards | Graph; search, type and bundle chips, Reset filters; ghosts for hidden neighbours; the unresolved list with the four reasons (verbatim, one line each on when it appears) and "Open config entry"; config title/description keys.
- [ ] **Step 2: Run** `pnpm check` — expected: typecheck, lint, test all pass.
- [ ] **Step 3: Commit** `docs: describe the data model page filters, config view and unresolved references`
