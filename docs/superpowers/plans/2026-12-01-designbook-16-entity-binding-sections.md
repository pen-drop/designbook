# Entity-binding sections Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entity-binding mappings can declare several top-level nodes, literal slot content, conditional presence with fallback, and related records via `design_only` fields, compiled deterministically.

**Architecture:** Normalise every entity-binding mapping to a `nodes` list. `compilePlannedMapping` compiles each node with today's single-node text and joins them; `deriveComposition` validates each node with today's binding checks plus the new forms. `design_only` is a data-model field flag the compiler ignores and `sync-to` skips.

**Tech Stack:** TypeScript, vitest, jsonata, YAML skill files (`.agents/skills`).

**Spec:** `docs/superpowers/specs/2026-12-01-designbook-16-entity-binding-sections-design.md`

## Global Constraints

- Existing bindings compile byte-identically; all current expected strings in `plan-composition-result.test.ts` stay untouched.
- Conditions compile as `$boolean(<access>) ? <node>[ : <fallback>]`.
- Literal slot values are strings only.
- No migration/compat code (CLAUDE.md).
- Load `designbook-skill-creator` before editing any file under `.agents/skills/designbook*/`; load `designbook-addon-skills` before editing `packages/storybook-addon-designbook/`.
- `pnpm check` before every commit.

## Review Focus

- A `nodes` mapping with one node and no `when` must behave like the legacy form at `plan done` (per-record checks still run) — test in Task 3.
- A binding `fallback` on a reference slot whose record has ids must still produce the `$map` list, and the empty record the fallback — evaluation test in Task 1.
- `when` with `path` (`$fields.field_x.value`) — compile test in Task 1.
- A literal slot colliding with a wrap's own `wrap.slot` target — validator test in Task 2.
- A reused snapshot (`verifyReusedMappingSources`) carrying `nodes` — test in Task 3.

---

### Task 1: Compiler — nodes, literal slots, conditions

**Files:**
- Modify: `packages/storybook-addon-designbook/src/workflow/plan-composition.ts:72-105` (types)
- Modify: `packages/storybook-addon-designbook/src/workflow/plan-composition-result.ts:30-100,175-185`
- Modify: `packages/storybook-addon-designbook/src/__tests__/fixtures/plans/signage-meta.ts` (add `signageSections(base)` helper)
- Test: `packages/storybook-addon-designbook/src/workflow/__tests__/plan-composition-result.test.ts`

**Interfaces:**
- Produces (in `plan-composition.ts`):
  - `interface LiteralNode { component: string; props?: Record<string, unknown>; slots?: Record<string, string> }`
  - `interface MappingNode { component: string; props?: Record<string, unknown>; slots?: Record<string, string>; bindings?: Binding[]; when?: WrapFieldRef; fallback?: LiteralNode }`
  - `Binding.fallback?: LiteralNode`; `BindingWrap.slots?: Record<string, string>`
  - `export function mappingNodes(params: Record<string, unknown>): MappingNode[]` — `params.nodes` when an array, else `[{ component: params.component, bindings: params.bindings ?? [] }]`.
- `compilePlannedMapping(task, plan)` keeps its signature.

- [ ] **Step 1: Write failing tests** in a new `describe('compilePlannedMapping — sections')`, using `signageSections(withBadge(signageMeta(fixture)))` which adds a `field_latest_item` (`type: reference`, `design_only: true`, target `paragraph.signage_item`) field and record value `'2'`, and sets the signage map task to `nodes`. Assertions (exact strings):
  - (a) two nodes `[{component: signage, bindings:[{field: field_paragraph_style, prop: style}]}, {component: LIST_CELL, props:{caption:'Version'}, bindings:[{field: field_version, prop: value}]}]` →
    `'(\n  $fields := $;\n  [\n    {\n      "component": "test_integration_vue:signage",\n      "props": {\n        "style": $fields.field_paragraph_style\n      }\n    },\n    {\n      "component": "test_integration_vue:list_cell",\n      "props": {\n        "caption": "Version",\n        "value": $fields.field_version\n      }\n    }\n  ]\n)\n'`
  - (b) node `{component: LIST_CELL, props:{caption:'Origin'}, slots:{content:'Origin zone'}}` → node text contains `"slots": {\n        "content": "Origin zone"\n      }`; binding `wrap: {component: LIST_CELL, props:{caption:'Version'}, slots:{content:'v'}, prop:'value'}` → item `{ "component": "test_integration_vue:list_cell", "props": { "caption": "Version", "value": $fields.field_version }, "slots": { "content": "v" } }`.
  - (c1) node with `when: {field: field_license}` and no fallback → node text starts `$boolean($fields.field_license) ? {` and ends `}` without `:`; (c2) with `fallback: {component: LIST_CELL, props:{caption:'No license'}}` → ends `} : { "component": "test_integration_vue:list_cell", "props": { "caption": "No license" } }`; `when: {field: field_license, path: [value]}` → `$boolean($fields.field_license.value) ?`.
  - (c3) binding `{field: field_signage_item, slot: items, entity: …, fallback: {component: LIST_CELL, props:{caption:'No items'}}}` → `"items": $boolean($fields.field_signage_item) ? [$map(…)] : { "component": "test_integration_vue:list_cell", "props": { "caption": "No items" } }`.
  - (d) binding `{field: field_latest_item, slot: items, entity: {paragraph, signage_item, full}}` → same `$map`/`$lookup` template as `field_signage_item`.
  - Evaluation: compiled (c1)+(c2)+(c3) evaluated on a record with `field_license: undefined, field_signage_item: []` yields the fallbacks and drops the conditional node; with values yields the nodes and `[entity(0), entity(1)]`.
  - Existing `'keeps one-binding-per-slot output identical'` and all other existing expected strings pass unchanged (AC-2).
- [ ] **Step 2: Run** `pnpm --filter storybook-addon-designbook exec vitest run src/workflow/__tests__/plan-composition-result.test.ts` — Expected: new tests FAIL.
- [ ] **Step 3: Implement.** Extract today's node body into `compileNode(node: MappingNode, ctx): string` (returns the `{\n      "component": …\n    }` text); `compilePlannedMapping` maps `mappingNodes(task.params)` through it, wraps conditioned nodes, joins with `',\n    '`. Extend `wrapperNode` to emit `wrap.slots` literals before `wrap.slot`, and reuse it for `LiteralNode` (`wrapperNode(lit, '')` with no prop/slot target). Binding fallback wraps `single` and `item` after the wrap step.
- [ ] **Step 4: Run** the same command — Expected: PASS, including all pre-existing tests.
- [ ] **Step 5: Commit** `feat(workflow): entity-binding nodes, literal slots and conditions compile`

### Task 2: Validator — `plan build` checks for the new forms

**Files:**
- Modify: `packages/storybook-addon-designbook/src/workflow/plan-composition.ts:292-302,400-620` (MappingRec, validation loop), `:785-870` and `:985-1000` (tree)
- Test: `packages/storybook-addon-designbook/src/__tests__/plan-composition.test.ts` (new `describe('deriveComposition — sections')`)

**Interfaces:**
- Consumes: `mappingNodes`, `MappingNode`, `LiteralNode` from Task 1.
- `MappingRec` gains `nodes: MappingNode[]`; `rec.component` = `nodes[0].component`; `rec.bindings` = all nodes' bindings flattened.

- [ ] **Step 1: Write failing tests**, one `deriveComposition` error per invalid case (AC-4), asserting `errors` contains the substring:
  - `nodes` together with `component` → `nodes excludes component and bindings`; `nodes: []` → `nodes must not be empty`
  - node component without contract → `nodes[1].component: no contract for`
  - literal slot unknown → `nodes[0].slots.nope: unknown slot nope`; non-string → `literal slot content must be a string`; node literal slot also bound → `slot content is both literal and bound`; `wrap.slots` key equal to `wrap.slot` → same message
  - `when.field` undeclared → `nodes[0].when: unknown field`; node `fallback` without `when` → `fallback requires when`
  - binding `fallback` on a prop binding → `fallback requires a slot binding`; fallback prop unknown → `unknown prop`
  - `design_only` reference bound with an `entity` not matching its target → existing `is not the declared target` error
  - Valid sections fixture from Task 1 → `errors` is `[]`; tree renders the entity with one `component` child per node (`renderCompositionTree` contains both `signage` and `list_cell` under the entity).
  - Existing `deriveComposition` tests unchanged.
- [ ] **Step 2: Run** `pnpm --filter storybook-addon-designbook exec vitest run src/__tests__/plan-composition.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement**: move the per-binding `forEach` body into `checkNode(node, at)` run per node (`used` set per node); add the listed checks; literal props on nodes/fallbacks reuse `literalTypeOk`/`isWrapFieldRef` handling of `wrap.props`. Tree: a `nodes` mapping with more than one node or any `when`/literal slot renders `component` children per node via a per-node `bindingNodes`; legacy stays as is.
- [ ] **Step 4: Run** the same command — Expected: PASS.
- [ ] **Step 5: Commit** `feat(workflow): validate entity-binding nodes, literal slots, conditions`

### Task 3: `plan done`, reuse check and CLI

**Files:**
- Modify: `packages/storybook-addon-designbook/src/workflow/plan-composition-result.ts:128-173,281-327`
- Modify: `packages/storybook-addon-designbook/src/cli/plan.ts:324`
- Test: `packages/storybook-addon-designbook/src/workflow/__tests__/plan-composition-result.test.ts`, `packages/storybook-addon-designbook/src/cli/__tests__/plan.test.ts`

- [ ] **Step 1: Write failing tests** (AC-3):
  - `validateCompositionResult` on the sections map task with `'entity-mapping': compilePlannedMapping(task, plan)` → `ok: true`; with the second node's `"caption": "Version"` changed to `"Release"` → errors contain `mapping AST does not match the declared bindings`.
  - Single node without `when` in `nodes` form, submitted with a wrong prop field → still reports `evaluated prop style does not come from`.
  - `verifyReusedMappingSources` with a snapshot carrying `nodes` and a source equal to the compile → `[]`; differing → the AST error.
  - `plan instructions` emits `expected_mapping` for a map task with `nodes` and no `component`.
- [ ] **Step 2: Run** both test files — Expected: FAIL.
- [ ] **Step 3: Implement**: per-record checks only when `mappingNodes(params)` has one node without `when`; `loneSlot` excludes bindings with `fallback`; fake task in `verifyReusedMappingSources` passes `nodes: snap.nodes` when present; `plan.ts:324` condition `t.params.component || t.params.nodes`.
- [ ] **Step 4: Run** both files, then `pnpm check` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(workflow): plan done and reuse check accept entity-binding nodes`

### Task 4: Skill contract — schemas, task, blueprint, sync rules

Load `designbook-skill-creator` (and its per-file-type rules) first.

**Files:**
- Modify: `.agents/skills/designbook/design/schemas.yml` (`MappingBinding.fallback`, `MappingWrap.slots`, new `MappingNode`, `MappingLiteralNode`, `CompositionMappingSnapshot.nodes`)
- Modify: `.agents/skills/designbook/design/tasks/map-entity--design-screen.md` (param `nodes`, exclusive with `component`/`bindings`)
- Modify: `.agents/skills/designbook/skills/data-model/schemas.yml:74-83` (field `design_only: { type: boolean }`, description: sample/design data only, never synced)
- Modify: `.agents/skills/designbook-drupal/data-mapping/blueprints/entity-binding.md` (AC-5: one example per structure — two nodes, literal slots, `when`/`fallback` on node and binding, `design_only` related-record reference — each YAML with its compiled JSONata taken from the Task 1 test strings; update Rules list)
- Create: `.agents/skills/designbook-drupal/data-mapping/rules/design-only-field.md` (mirrors `formatted-companion.md`: export holds no `field.storage.*`, `field.field.*`, placement or content value for a `design_only` field)
- Modify: `.agents/skills/designbook-drupal/sync/rules/sync-units.md` (storage/instance units skip `design_only` fields); `.agents/skills/designbook-drupal/SKILL.md` index line for the new rule

- [ ] **Step 1:** Edit the files above per skill-creator rules (WHAT in tasks, examples in blueprint, constraints in rules).
- [ ] **Step 2: Run** `pnpm check` (schema/skill validation tests included) — Expected: PASS.
- [ ] **Step 3: Commit** `feat(skills): document entity-binding sections and design_only fields`

### Task 5: Fixtures and functional runs (AC-6, AC-7)

**Files:**
- Create: `fixtures/drupal-web/cases/design-entity-field-map-sections.yaml` + fixture dir (model after `design-entity-field-map-nested.yaml`): a design-entity run whose prompt asks for two top-level nodes, a literal heading slot, a conditional section with fallback, and a `design_only` related reference; assertions on the mapping file text and completed workflow.
- Create: `fixtures/drupal-web/cases/sync-node-design-only.yaml` + fixture dir (model after `sync-node-formatted.yaml`): a bundle with a `design_only` field; assert the export contains no `field.storage.node.<field>` / `field.field.node.<bundle>.<field>` and no display placement for it.

- [ ] **Step 1:** Author both cases.
- [ ] **Step 2:** `provision_up` profile `drupal-fixture` once; run `debo-test run drupal-web design-entity-field-map-sections` and `debo-test run drupal-web sync-node-design-only` — Expected: all assertions pass; record command, result and commit SHA.
- [ ] **Step 3: Run** `pnpm check`; **Commit** `test(fixtures): entity-binding sections and design_only sync cases`
