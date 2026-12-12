# sync-to rewrite of generated files — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** sync-to rewrites files it generated when their unit changed, skips hand-edited and foreign files, and reports hand edits as conflicts (WordPress).

**Architecture:** `plan done` records a content+source hash per fingerprinted output in `<DESIGNBOOK_DATA>/sync/generated.json`; a new `debosh sync status` classifies planned units; the sync-to intake rule and outtake use it. Opt-in via `sync_rewrite_generated: true`.

**Tech Stack:** TypeScript (addon CLI, commander, vitest), Designbook skill markdown, debo-test fixtures.

**Spec:** `docs/superpowers/specs/2026-12-11-designbook-26-sync-to-rewrite-design.md`

## Global Constraints

- No migration/back-compat code (CLAUDE.md); files without a manifest entry are `existing`.
- Drupal behaviour unchanged (AC-5): no flag in Drupal blueprints/fixtures.
- Load `designbook-addon-skills` before Tasks 1–2, `designbook-skill-creator` before Task 3.
- `pnpm check` green before every commit.

## Review Focus

- Unit object key order differs between intake and plan params → source hash must use sorted-key canonical YAML (test in Task 1).
- Output written but validator fails → no manifest entry (test in Task 1).
- Manifest missing or unreadable JSON → treat as empty, never crash intake (test in Task 1).
- `exists_cmd` absent in config → fall back to `test -e` semantics via `existsSync` (test in Task 2).
- Edited file whose unit also changed → `edited`, not `changed` (test in Task 2).

---

### Task 1: Fingerprinted outputs recorded by `plan done`

**Files:**
- Create: `packages/storybook-addon-designbook/src/workflow/generated-manifest.ts`
- Modify: `src/shared/planning-schema.ts` (`ResultDeclaration.fingerprint?: string`), `src/workflow/plan-document.ts` (`OutputContract.fingerprint?: string`), `src/workflow/intake-resolve.ts` (strip `fingerprint` in `schemaOf`, carry it into the contract near line 263), `src/cli/plan.ts` (`done`, after the validator loop)
- Test: `src/workflow/__tests__/generated-manifest.test.ts`, `src/cli/__tests__/plan.test.ts`

**Interfaces — Produces:**
- `manifestPath(dataDir: string): string` → `<dataDir>/sync/generated.json`
- `readManifest(dataDir): Record<string, { unit: string; content: string; source: string }>` (missing/invalid → `{}`)
- `hashContent(body: string | Buffer): string` (sha256 hex)
- `hashSource(value: unknown): string` (sha256 of `dumpYaml(value, { sortKeys: true, lineWidth: -1 })`)
- `recordGenerated(dataDir, absPath, unitName, body, source): void` — key = `relative(dirname(manifestPath), absPath)`
- `lookupGenerated(dataDir, absPath)` → entry | undefined

- [ ] Step 1: tests — `hashSource({a:1,b:2}) === hashSource({b:2,a:1})`; `readManifest` on missing dir and on `"{"` returns `{}`; record then lookup round-trips; `plan done` on a task whose output declares `fingerprint: unit` writes the entry with `unit = params.unit.name`; when its `cmd:` validator fails, no entry.
- [ ] Step 2: run `pnpm --filter storybook-addon-designbook test generated-manifest plan` → FAIL.
- [ ] Step 3: implement; `plan done` loads `loadConfig()` only when an output has `fingerprint`, records after all validators pass.
- [ ] Step 4: tests PASS; commit `feat(addon): record fingerprinted outputs in generated manifest`.

### Task 2: `debosh sync status`

**Files:** Create `src/cli/sync.ts`; Modify `src/cli.ts` (`registerSync(program)`); Test `src/cli/__tests__/sync.test.ts`. Confirm `packages/debosh/bin/debosh.js` forwards `sync` (add only if it whitelists commands).

**Interfaces:**
- Consumes: Task 1 `readManifest/lookupGenerated/hashContent/hashSource`; `syncTargetDirResolver` for the root.
- Produces: `classifyUnits(units: SyncUnit[], config: DesignbookConfig, exists: (abs: string) => boolean): { name: string; path: string; status: 'new' | 'existing' | 'edited' | 'changed' | 'unchanged' }[]`; CLI `sync status --units <file>` prints `{ units: [...] }` JSON. Default `exists` runs `backend_cmd.exists_cmd` (read as the `backend_cmd` resolver does) with the abs path via shell; without `exists_cmd`, `existsSync`.

- [ ] Step 1: tests with a temp data dir + target dir, one case per status in the spec order: absent → `new`; flag off → `existing`; no entry → `existing`; edited body → `edited`; edited body + changed unit → `edited`; changed unit → `changed`; untouched → `unchanged`; output order = input order.
- [ ] Step 2: run → FAIL. Step 3: implement. Step 4: PASS; commit `feat(addon): sync status classifies sync units`.

### Task 3: Skill + config wiring

Load `designbook-skill-creator` (task-files, rule-files, blueprint-files, schema-files, common-rules) first.

**Files:**
- `.agents/skills/designbook/skills/sync-to/tasks/transform.md` — `output-file: fingerprint: unit`; `exists_cmd` description points to sync status.
- `.agents/skills/designbook/skills/sync-to/rules/sync-to-intake.md` — replace the existence filter with: write the units to a file, run `debosh sync status --units <file>`, keep `new`/`changed` in order, pass `edited` as `conflicts` to the outtake task.
- `.agents/skills/designbook/skills/sync-to/tasks/outtake.md` — param `conflicts` (array of `SyncConflict`, default `[]`); `## Result: summary` copies it.
- `.agents/skills/designbook/skills/sync-to/schemas.yml` — `SyncConflict {unit (unit-name pattern), path}`; `ExportSummary.conflicts`.
- `.agents/skills/designbook-wordpress/install/blueprints/designbook-config.md` — `sync_rewrite_generated: true`; rewrite lines 43/59 (generated+changed rewritten, edited reported, foreign skipped).
- `.agents/skills/designbook-drupal/install/blueprints/designbook-config.md` — one line: Drupal leaves `sync_rewrite_generated` unset (live config is the source).
- `fixtures/wordpress-recipe/designbook.config.yml` — `sync_rewrite_generated: true`.

- [ ] Step 1: edit; Step 2: `pnpm check` (skill frontmatter validation must accept `fingerprint`; if the skill-creator schema rejects it, add the key there in this task). Step 3: commit `feat(sync-to): rewrite generated units, report hand edits`.

### Task 4: Fixture case and functional run

**Files:** Create `fixtures/wordpress-recipe/cases/sync-rewrite.yaml` (same fixtures as `sync.yaml`).

Prompt: run sync-to (empty filter); add `start_date` (date) to `content.post.recipe.fields` and add one field to a taxonomy bundle while hand-editing that taxonomy's generated file (append a PHP comment); run sync-to again; report the `ExportSummary`, `ddev wp eval` output listing the recipe ACF fields, mtimes of `post-types/recipe.php` before/after; run sync-to a third time and report its unit list.

Asserts: `fields/post-recipe.php` contains `start_date`; reported field list contains `start_date` (AC-1); second run's `unit_names` excludes unchanged units and `post-types/recipe.php` mtime unchanged (AC-2); `conflicts` contains the taxonomy unit and its hand edit is still in the file (AC-3); theme `index.php` unchanged (AC-4); third run writes no units (AC-2).

- [ ] Step 1: `provision_up` profile `wordpress-fixture`; `./scripts/setup-workspace.sh`; `debo-test run wordpress-recipe sync-rewrite` → PASS; also `debo-test run wordpress-recipe sync` stays PASS.
- [ ] Step 2: record command, result, commit SHA; commit `test(fixtures): wordpress sync-rewrite case`.
