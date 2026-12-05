# Structure Gate and Build Overview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `bb-recipe-designbook` has a person confirm the structure of the ask and a short build overview before intake, and hands the overview off with the sealed plan.

**Architecture:** Text-only change. The recipe skill gains a third recipe gate `designbook:structure` in plan/work, asked in the same message as the reference screenshots; the docs page mirrors it. The existing vitest text-assertion suite is the test seam, one assertion group per acceptance criterion.

**Tech Stack:** Markdown skill and docs page; vitest (`packages/storybook-addon-designbook`).

**Spec:** `docs/superpowers/specs/2026-12-05-designbook-19-structure-gate-design.md`

## Global Constraints

- The recipe stays at or below 500 whitespace-separated words, frontmatter included (the copy below has 494).
- The recipe never contains `bb-workflow`, `@bakers-build/`, `bakers:` or a `### bb-phase-deliver|outtake|transition` heading.
- Gate form, exactly: `` `designbook:<gate>`: a person confirms <what> in <state>/work. ``
- No change to Designbook workflows, intakes, the plan CLI or the direct-edit path's behaviour.
- `.agents/skills/bb-recipe-designbook/` holds `SKILL.md` only. It is outside the directories guarded by `designbook-skill-creator`.
- `pnpm check` passes before the commit.

## Review Focus

- A ticket without a reference source: step 3 must still read as "the structure is asked", although there are no screenshots to confirm.
- A **sync** ticket: the part list is design-shaped; the overview must still make sense when the parts are exported entities and config.
- A phrase that wraps across two lines in the recipe: assertions use `\s+`, never `toContain` across a possible line break.
- Word budget: six words of margin; any later wording fix must trim elsewhere.
- Recipe and docs drift: the docs gate table and States row must name the same state (`plan`) and the same single message as the recipe.

Each of these is a wording property; Task 1 and Task 2 pin the ones a text assertion can hold (line wraps, cap, docs gate row). The first two are for the human reviewer.

---

### Task 1: Recipe gate, plan steps and handoff

**Files:**
- Modify: `.agents/skills/bb-recipe-designbook/SKILL.md` (whole file)
- Test: `packages/storybook-addon-designbook/src/shared/__tests__/bakers-recipe.test.ts`

- [ ] **Step 1: Write the failing assertions**

Change the two existing gate tests:

```ts
it.each(['feature', 'bug', 'chore'])('declares default plus the three recipe gates for type %s', (type) => {
  expect(section('bb-gates')).toMatch(
    new RegExp(
      `^\\| ${type} \\| default, designbook:direction, designbook:reference, designbook:structure \\|$`,
      'm',
    ),
  );
});

it.each(['direction', 'reference', 'structure'])('states recipe gate designbook:%s in the gate form', …unchanged body…);
```

Add, with `const plan = section('bb-state-plan');` inside each:

```ts
// AC-1
it.each(['scenes', 'entities and view modes', 'views/lists', 'components', 'shell', 'tokens'])(
  'names structure part %s before the intake step',
  (part) => {
    const at = plan.indexOf(part);
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(plan.indexOf('Run the matching intake'));
  },
);
it('has a person confirm or correct the structure under designbook:structure before intake', () => {
  const ask = plan.search(/confirms or\s+corrects the overview \(`designbook:structure`\)/);
  expect(ask).toBeGreaterThan(-1);
  expect(ask).toBeLessThan(plan.indexOf('Run the matching intake'));
});
// AC-2
it('requires a build overview in counts and names, marked new, reused or changed', () => {
  expect(plan).toMatch(/per part count, names and new, reused or changed/);
  expect(plan).toContain('"1 scene with 1 entity detail and 3 views"');
});
// AC-3
it('carries workflows, targets, reference source per part and what is not built', () => {
  expect(plan).toMatch(/plus workflows, targets, reference source per\s+part or none, and what is not built/);
});
// AC-4
it('starts the intake from the confirmed structure and names every difference to the plan tree', () => {
  expect(plan).toMatch(/intake, or `sync-to`, from the confirmed structure/);
  expect(plan).toMatch(/Name every difference between confirmed structure\s+and tree; never drop one\./);
});
// AC-5
it('hands the build overview off beside path, revision, digest and plan tree', () => {
  expect(plan).toMatch(/path, git revision, digest, the build overview\s+and the unmodified `plan tree <plan>` output/);
});
// AC-6
it('skips structure and overview on a direct edit', () => {
  expect(plan).toMatch(/skips reference, structure, overview and sealed plan/);
});
```

AC-5's "no publication slot" stays covered by the existing *stays a method* test, unchanged, cap 500 included.

- [ ] **Step 2: Run to verify RED**

Run: `pnpm --filter storybook-addon-designbook exec vitest run src/shared/__tests__/bakers-recipe.test.ts`
Expected: FAIL — the three gate-row cases, `designbook:structure` gate form, and every new AC-1 to AC-6 case; all pre-existing cases still pass.

- [ ] **Step 3: Replace `.agents/skills/bb-recipe-designbook/SKILL.md` with this exact copy**

The copy is fixed because of the word cap. Trims against today's text, none of which drops a rule: shorter frontmatter description; intro sentence and the two parenthesised direction aliases removed (the docs page keeps them); shorter intake example list; "Anything wider goes through the sealed plan" and "before its repair handoff" removed; the working *design, then sync* paragraph refers to "the same way" instead of repeating the seal steps.

````markdown
---
name: bb-recipe-designbook
description: Recipe for tickets of type feature, bug or chore — the Designbook method; reference and structure approval, intake to a sealed plan, execute-workflow, design-verify or sync-verify evidence.
metadata:
  requires: "extract-reference sync-to execute-workflow design-verify sync-verify"
---

# Designbook method

A ticket has one of three directions:

- **design**: the matching Designbook intake (`design-component`, `design-screen`, `tokens`, …),
  verified by `design-verify`.
- **sync**: `sync-to`, verified by `sync-verify`.
- **design, then sync**: both, in that order.

## bb-gates

| Type | Gates |
|---|---|
| feature | default, designbook:direction, designbook:reference, designbook:structure |
| bug | default, designbook:direction, designbook:reference, designbook:structure |
| chore | default, designbook:direction, designbook:reference, designbook:structure |

`designbook:direction`: a person confirms the direction in qualification/work.
`designbook:reference`: a person confirms the reference screenshots in plan/work.
`designbook:structure`: a person confirms the structure and build overview in plan/work.

## bb-state-qualification

### bb-phase-work

Propose the direction from the ticket and offer **design**, **sync** and **design, then sync**; a
person confirms it (`designbook:direction`), also when the ticket states one. Then name the
Designbook workflow, its targets and the reference source from the ticket or `vision.md`, or none.

## bb-state-plan

### bb-phase-work

1. Reference source named: run `extract-reference` as a separate capture. None: record
   `not_required` with the reason; `designbook:reference` passes without a question.
2. Propose the structure: the scenes, entities and view modes, views/lists, components, shell and
   tokens touched. Write the build overview: per part count, names and new, reused or changed
   ("1 scene with 1 entity detail and 3 views"), plus workflows, targets, reference source per
   part or none, and what is not built.
3. In one message a person confirms the screenshots (`designbook:reference`) and confirms or
   corrects the overview (`designbook:structure`).
4. Run the matching intake, or `sync-to`, from the confirmed structure in `persist` mode until
   `plan build` returns `ok`. Do not start execution.
5. Commit sealed plan and reference artifacts.

Hand off the sealed plan as the ticket's plan: path, git revision, digest, the build overview
and the unmodified `plan tree <plan>` output. Name every difference between confirmed structure
and tree; never drop one.

*Design, then sync* seals the design plan only; `sync-to` follows in working.

**Direct edit.** A request that changes one existing file and leaves its component's props and
slots unchanged skips reference, structure, overview and sealed plan: the plan names the file.

## bug:bb-state-plan

### bb-phase-work

Reproduce with the direction's verify skill and stop at its findings. Then plan as above.

## bb-state-working

### bb-phase-work

Run `execute-workflow` with the exact saved plan path. A missing plan or an unapproved reference
blocks; never re-run intake. Then run the direction's verify skill until every criterion is met.

*Design, then sync*: only after `design-verify` meets every criterion, seal and commit a `sync-to`
plan the same way, run `execute-workflow` on it, then `sync-verify`.

A direct edit runs `instructions --file <path>`, edits the file, then `validate file <path>` until
it exits 0.

## bb-state-review

### bb-phase-work

Gather the direction's verify evidence: `design-verify`, `sync-verify`, or both. Stop at findings;
repair nothing.
````

- [ ] **Step 4: Run to verify GREEN**

Run: the Step 2 command. Expected: all cases pass. Then `wc -w .agents/skills/bb-recipe-designbook/SKILL.md` → 494.

- [ ] **Step 5: Commit**

```bash
git add .agents/skills/bb-recipe-designbook/SKILL.md packages/storybook-addon-designbook/src/shared/__tests__/bakers-recipe.test.ts
git commit -m "feat(bakers): designbook:structure gate and build overview in bb-recipe-designbook"
```

### Task 2: Docs page matches the recipe

**Files:**
- Modify: `docs/integrations/bakers.md`
- Test: `packages/storybook-addon-designbook/src/shared/__tests__/bakers-recipe.test.ts`

- [ ] **Step 1: Write the failing assertions**

```ts
describe('bakers integration docs', () => {
  const docs = read('docs/integrations/bakers.md');
  // AC-8
  it('declares three gates, with designbook:structure in plan', () => {
    expect(docs).toContain('The recipe declares three gates.');
    expect(docs).not.toMatch(/two (gates|confirmations)/);
    expect(docs).toMatch(/^\| `designbook:structure` \| plan \| /m);
  });
  it('lists the build overview in the plan handoff', () => {
    expect(docs).toMatch(/digest, the build overview and the unmodified \[`plan tree`\]/);
  });
  // AC-7
  it('reports the structure instead of asking on a ticket labelled auto', () => {
    expect(docs).toMatch(/labelled `auto`[^\n]*reported in the overview, not asked/);
  });
  it('skips structure and overview on a direct edit', () => {
    expect(docs).toMatch(/skips reference, structure, overview and sealed plan/);
  });
});
```

- [ ] **Step 2: Run to verify RED**

Run: the Task 1 Step 2 command. Expected: the four new docs cases fail.

- [ ] **Step 3: Edit `docs/integrations/bakers.md`** — exact copy for the changed lines:

*States* table, plan row:

```markdown
| plan | Captures the reference, proposes the structure with a short build overview, a person confirms screenshots and structure in one message, then the intake runs from the confirmed structure to a sealed durable plan |
```

Handoff paragraph under the table:

```markdown
The sealed plan is the ticket's plan. The plan state hands off its path, git revision, digest, the build overview and the unmodified [`plan tree`](/advanced/cli/plan) output, and names every difference between the confirmed structure and that tree; working executes exactly that file and never re-runs the intake.
```

New paragraph directly after it:

```markdown
The build overview is one compact summary in counts and names, for example "1 scene with 1 entity detail and 3 views". Per part it says new, reused or changed, and it carries the Designbook workflows that will run, the targets, the reference source per part or none, and what is not built.
```

*Direct edit*, first sentence: `… skips reference, structure, overview and sealed plan.`

*Who owns what*, last sentence: `… and no gate beyond the three confirmations below.`

*What a person confirms*: intro `The recipe declares three gates. A run never passes them on its own unless the ticket is labelled `auto`:` and a third table row:

```markdown
| `designbook:structure` | plan | The structure (scenes, entities and view modes, views/lists, components, shell, tokens) and the build overview, in the same message as the screenshots and before intake. On a ticket labelled `auto` the structure is reported in the overview, not asked |
```

- [ ] **Step 4: Run to verify GREEN, then the project check**

Run: the Task 1 Step 2 command → all pass. Then `pnpm check` → exit 0.

- [ ] **Step 5: Commit**

```bash
git add docs/integrations/bakers.md packages/storybook-addon-designbook/src/shared/__tests__/bakers-recipe.test.ts
git commit -m "docs(bakers): structure gate and build overview on the integration page"
```
