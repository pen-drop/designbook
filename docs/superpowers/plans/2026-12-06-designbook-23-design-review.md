# Verify once, `design-review` in review — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Designbook recipe verifies once in working; review checks that evidence and runs a new core skill `design-review` that reports plan conformance, sync additions and rule violations.

**Architecture:** `design-review` is a procedure skill: a thin `SKILL.md` that follows one resource, like `repair` follows `resources/repair-intake.md`. It reads the executed sealed plan through existing CLI commands and writes one report. The recipe only names it. No workflow, task, schema or addon code.

**Tech Stack:** Markdown skills, vitest (`packages/storybook-addon-designbook`), Promptfoo fixtures (`debo-test`).

**Spec:** `docs/superpowers/specs/2026-12-06-designbook-23-design-review-design.md`

## Global Constraints

- Load `designbook-skill-creator` (and through it `writing-for-agents`, `ponytail`) before writing under `.agents/skills/designbook/`.
- `.claude/skills/` is a symlink; edit `.agents/skills/` only.
- `design-verify`, `sync-verify`, the plan CLI and every rule file stay unchanged.
- The core skill contains none of: `bakers`, `bb-`, `ticket`, `recipe`.
- `.agents/skills/bb-recipe-designbook/SKILL.md` is at 494 words; the test limit is 500, and the directory holds `SKILL.md` only.
- No migration or compatibility code (`CLAUDE.md`).
- `pnpm check` passes before every commit.

## Review Focus

- A plan with pending tasks or a `problems.md`: the report lists them under check 1, it does not stop.
- A rule embedded for a step whose tasks wrote no file: reported as "not applicable", not as passed.
- A direct edit (no plan): check 1 and 2 are skipped by name, check 3 runs from `instructions --file`.
- A digest mismatch from `plan tree`: the report stops with the CLI's exact message.
- Verify evidence recorded for an older commit: review says "stale" and re-runs once, never silently.

Each line is pinned by a wording assertion in Task 1 (first four) or Task 2 (last).

---

### Task 1: The `design-review` skill

**Files:**
- Create: `.agents/skills/designbook/skills/design-review/SKILL.md`
- Create: `.agents/skills/designbook/resources/design-review.md`
- Modify: `.agents/skills/designbook/SKILL.md` (sub-skill table row after `sync-verify`; resources list)
- Modify: `plugins/designbook-entry/SKILL.md:31` (row after `sync-verify`)
- Modify: `.agents/skills/designbook-skill-creator/resources/skill-map.md:13` (name it beside `repair`-style workflow-less skills, not in the workflow list)
- Test: `packages/storybook-addon-designbook/src/shared/__tests__/design-review-skill.test.ts`

**Interfaces:**
- Produces: skill name `design-review`; report file `review.md` beside the plan; report headings `## Built as planned`, `## What sync added`, `## Existing rules`, `## Gaps`; finding columns `ID | File | Source | Proposal`.

- [ ] **Step 1: Write the failing test**, reading files as `bakers-recipe.test.ts` does (`REPO`, `read`):

```ts
const skill = read('.agents/skills/designbook/skills/design-review/SKILL.md');
const procedure = read('.agents/skills/designbook/resources/design-review.md');
it('is a thin index following the procedure', () => {
  expect(skill).toMatch(/^name: design-review$/m);
  expect(skill).toContain('../../resources/design-review.md');
});
it.each(['## Built as planned', '## What sync added', '## Existing rules', '## Gaps'])('reports under %s', (h) =>
  expect(procedure).toContain(h));
it.each(['plan tree', 'plan summary', 'plan instructions', 'instructions --file', 'ExportSummary', 'uncovered_units'])(
  'reads %s', (term) => expect(procedure).toContain(term));
it('names rule file and ID per violation', () => expect(procedure).toMatch(/rule file[^\n]*ID/));
it('proposes the wrong side and leaves the decision to a person', () => {
  expect(procedure).toMatch(/repair the result/);
  expect(procedure).toMatch(/change the scene or plan/);
  expect(procedure).toMatch(/person confirms/);
});
it('writes review.md only and repairs nothing', () => {
  expect(procedure).toContain('review.md');
  expect(procedure).toMatch(/no existing file/i);
});
it('adds no criterion of its own', () => expect(procedure).toMatch(/no rule[^\n]*not checked/i));
it('covers pending tasks, problems.md, inapplicable rules, direct edit and digest mismatch', () => {
  for (const t of ['problems.md', 'pending', 'not applicable', 'direct edit', 'digest']) expect(procedure).toContain(t);
});
it.each([skill, procedure])('stays free of the ticket system', (text) =>
  expect(text).not.toMatch(/bakers|bb-|ticket|recipe/i));
it.each(['.agents/skills/designbook/SKILL.md', 'plugins/designbook-entry/SKILL.md'])('is indexed in %s', (p) =>
  expect(read(p)).toContain('design-review'));
```

- [ ] **Step 2: Run** `pnpm --filter storybook-addon-designbook exec vitest run src/shared/__tests__/design-review-skill.test.ts` — Expected: FAIL, files missing.
- [ ] **Step 3: Write `SKILL.md`** — frontmatter `name: design-review`, `user-invocable: true`, description: "Review a finished Designbook result against its executed plan and the rules that plan loaded. Reports findings; repairs nothing. Do not use to compare against a design reference." Body: one line following the procedure with the supplied plan path(s) or file.
- [ ] **Step 4: Write `resources/design-review.md`** from the spec's *Design › Skill* section: inputs, the three checks in order with their exact commands, the gaps list, the report format above, and the five Review Focus behaviours. Numbered steps with a completion criterion each, as `repair-intake.md`.
- [ ] **Step 5: Add the three index rows.**
- [ ] **Step 6: Run the test and `pnpm check`** — Expected: PASS.
- [ ] **Step 7: Commit** `feat(designbook): design-review skill`.

### Task 2: Recipe and docs

**Files:**
- Modify: `.agents/skills/bb-recipe-designbook/SKILL.md` (frontmatter `description`, `requires`; `bb-state-working`; `bb-state-review`)
- Modify: `docs/integrations/bakers.md` (states table rows working and review; new `## Review` part after `## Three directions`)
- Modify: `docs/get-started/skills-and-workflows.md:5`, `docs/get-started/pipeline.md:30` (name `design-review`)
- Test: `packages/storybook-addon-designbook/src/shared/__tests__/bakers-recipe.test.ts`

**Interfaces:**
- Consumes: skill name `design-review` from Task 1.

- [ ] **Step 1: Change the tests.** Replace `gathers %s evidence in the review slot` and extend the others:

```ts
it('reviews with design-review after checking the recorded verify evidence', () => {
  const review = section('bb-state-review');
  expect(review).toContain('`design-review`');
  expect(review).toMatch(/evidence[^.]*submitted commit/);
  expect(review).toMatch(/missing or stale/);
  expect(review).toMatch(/repair nothing/);
  expect(review).not.toMatch(/design-verify|sync-verify/);
});
it('records verify evidence with commit and reference revision in working', () => {
  expect(section('bb-state-working')).toMatch(/record[^.]*commit[^.]*reference revision/);
});
// requires list: add 'design-review'
// docs describe:
it('describes verify once and the review skill', () => {
  expect(docs).toMatch(/^\| working \|[^\n]*commit and reference revision/m);
  expect(docs).toMatch(/^\| review \|[^\n]*`design-review`/m);
  expect(docs).not.toMatch(/^\| review \|[^\n]*Gathers/m);
});
```

- [ ] **Step 2: Run** `pnpm --filter storybook-addon-designbook exec vitest run src/shared/__tests__/bakers-recipe.test.ts` — Expected: the new and changed tests FAIL.
- [ ] **Step 3: Edit the recipe.** `requires` gains `design-review`. Working: after "until every criterion is met" add that the run records the evidence path, score, commit and reference revision. Review becomes: "Confirm the recorded verify evidence names the submitted commit and the approved reference revision; missing or stale: say so and re-run the direction's verify skill once. Then run `design-review` on the executed plan(s). Stop at findings; repair nothing." Pay for the words by shortening other sentences; keep every phrase another test matches. `wc -w` ≤ 500.
- [ ] **Step 4: Edit the docs** to the same content; the `## Review` part names the three checks and that findings are proposals a person confirms.
- [ ] **Step 5: Run the test and `pnpm check`** — Expected: PASS.
- [ ] **Step 6: Commit** `feat(bakers): verify once in working, design-review in review`.

### Task 3: Fixture case

**Files:**
- Create: `fixtures/drupal-petshop/design-review/` (layer: an executed sealed `design-component` plan under `designbook/plans/<date>-<slug>/plan.md`, its component files, one component the plan does not declare, one planted violation of a rule that plan embeds — e.g. a `variant` prop beside top-level `variants:`, CCI-01)
- Create: `fixtures/drupal-petshop/cases/design-review.yaml`

**Interfaces:**
- Consumes: skill `design-review`, report `review.md` beside the plan.

- [ ] **Step 1: Call `provision_up` with profile `drupal-fixture`** (WORKFLOW.md; the suite's backend is Drupal), then build a workspace with `./scripts/setup-workspace.sh`.
- [ ] **Step 2: Produce the layer for real**: in that workspace run `design-component` in `persist` mode for one small component, execute the plan, then plant the violation and the extra component and copy the resulting files into the layer. The plan must be one `plan build` sealed; never hand-write it.
- [ ] **Step 3: Write the case**: `workflow: design-review`, `validate: none`, fixtures = the layers `design-component-update.yaml` uses plus `design-review`; prompt: read and use the installed `design-review` SKILL.md on the named plan path, modify nothing. Assertions (`output.fileContents` keyed by path): the `review.md` text contains `variant-transport.md`, `CCI-01`, the extra component's name and `change the scene or plan` or `repair the result`; no component file of the layer appears in `fileContents` as changed.
- [ ] **Step 4: Run** `debo-test run drupal-petshop design-review` — Expected: all assertions pass. If the harness cannot select a workflow-less case, the smallest harness change that lets `workflow:` name a skill belongs to this task; report it.
- [ ] **Step 5: Record** command, observed result and tested commit; commit `promptfoo/results.csv` with the fixture: `test(designbook): design-review fixture case`.

Not exercised by any fixture: check 2 (sync additions), which needs a live backend; it is covered by Task 1's wording test only.
