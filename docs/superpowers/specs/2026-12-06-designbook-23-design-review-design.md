# DESIGNBOOK-23 — verify once, `design-review` in review

## Intent

`bb-recipe-designbook` runs the direction's verify skill in working and again in review: the same
tool on the same state, one more Storybook start and capture round. Meanwhile nothing asks whether
the result fits the design system. Verify answers "does it look like the reference"; it cannot see
a duplicated component, a hard-coded colour or something built outside the plan.

## Goals

- Verify runs once, in working; its evidence is recorded with the commit and the reference revision.
- Review checks that evidence against the submitted commit and re-runs verify only when it is
  missing or stale, and says so.
- A core skill `design-review` reports plan conformance, sync additions and violations of the
  rules already loaded for the executed steps.

## Non-goals

Changes to `design-verify`, `sync-verify`, the plan CLI or any rule body. Repair in review.
Revisions 2 and 3 change rule frontmatter (`trigger.outputs`) and the addon's rule matching.

## Anti-goals

A criterion the skill invents. A second sealed plan per review. A bakers term in the core skill.
A finding without a named source (plan entry, rule file, sync result).

## Approaches

| Approach | Trade-off |
|---|---|
| **A. Procedure skill** (chosen): `SKILL.md` plus one resource, like `repair` | No workflow, task, schema or CLI code. The report is Markdown the agent writes, not a schema-validated result. |
| B. Full workflow: `intake design-review`, sealed plan, tasks, findings schema | Validated result, but a workflow, 3–4 tasks, `schemas.yml` and an intake rule, and a second plan to seal and execute per review. |
| C. A plus an addon command listing planned against existing files | Deterministic listing, but TypeScript in the addon, outside the ticket's scope. |

Chosen by the assignee in the plan session: A.

## Design

### Skill (`.agents/skills/designbook/skills/design-review/SKILL.md`, `resources/design-review.md`)

`SKILL.md` is the thin index every sub-skill has; it follows `resources/design-review.md`.

**Inputs.** The executed sealed plan path(s): the design plan, the `sync-to` plan, or both. A
direct edit has no plan: the input is the edited file. Optional: the confirmed structure as text.

**Output.** One report, printed and written as `review.md` beside the plan (the place `problems.md`
already uses); for a direct edit, printed only. No existing file is written. Each finding carries
an ID, the check, the file, its source and the proposal. An empty check says "no findings".

**Check 1 — built as planned.** `plan tree <plan>` and `plan summary <plan>` give the planned
parts and their state. Every planned part exists and is done; every component, scene, mapping or
other artifact the run changed that no planned task declares is outside the plan. Where a
confirmed structure is supplied, it is compared the same way. Each deviation proposes the wrong
side: *repair the result*, or *change the scene or plan*. The skill proposes; a person confirms.

**Check 2 — what sync added.** Only with a `sync-to` plan. Source: that plan's recorded results —
one entry per unit the `transform` step wrote, plus the outtake `ExportSummary` (`unit_names`,
`theme_templates`, `uncovered_units`). Per item: added or changed (from version control of the
sync target, where it has one; otherwise "not determined"), and its source — the data-model entry
or the scene part it follows from. An item without a source is a finding; so is every
`uncovered_units` entry. No backend config diff: that would put backend knowledge into core.

**Check 3 — existing rules, applied again.** Per executed step, `plan instructions <plan> --step
<id>` returns the rule bodies the plan embedded when it was sealed, each with its source file:
the resolver's result for that step, frozen. A direct edit uses `instructions --file <path>`.
Each rule is applied to the files that step's tasks wrote. A violation names the rule file and,
where the rule defines one, the ID (`CCI-03`). Blueprints are starting points and are not checked.

**Gaps.** A review wish no loaded rule covers goes into a *Gaps* list with the wish and "no rule";
it is not checked.

### Recipe (`.agents/skills/bb-recipe-designbook/SKILL.md`)

- `requires` gains `design-review`; the description ends "…verify evidence, design-review".
- `bb-state-working`: after the verify run meets every criterion, record its evidence: score file
  or result path, score, the commit and the reference revision it was run against. `verify score`
  writes neither, so the recipe records them; `design-verify` stays unchanged.
- `bb-state-review` becomes: confirm the recorded verify evidence names the submitted commit and
  the approved reference revision. Missing or stale: say so and re-run the direction's verify
  skill once. Then run `design-review` on the executed plan(s). Stop at findings; repair nothing.
- The file is at 494 of its 500 tested words: the additions are paid for by shortening existing
  sentences without dropping a tested phrase.

### Docs

- `docs/integrations/bakers.md`: states table rows *working* and *review*, a short "Review" part.
- `docs/get-started/skills-and-workflows.md` and `pipeline.md`: name `design-review`.
- Indexes: `.agents/skills/designbook/SKILL.md`, `plugins/designbook-entry/SKILL.md`,
  `designbook-skill-creator/resources/skill-map.md`.

### Tests

- `bakers-recipe.test.ts`: the review slot names `design-review` and the evidence check, and no
  longer asserts the verify skills as its work; `requires` holds `design-review`; working records
  commit and reference revision; the docs rows.
- New small test: the skill exists, names its three checks, contains no bakers reference and
  writes only `review.md`.
- Fixture case `design-review` in `drupal-petshop`: a layer with an executed sealed
  `design-component` plan, one planted rule violation (CCI) and one component outside the plan.
  Asserts: `review.md` names the rule file and ID and the unplanned component; no other file changed.

## Calls made here, not by the assignee

- The report file `review.md` beside the plan. "Changes no file" is read as "changes no existing
  file"; a written report is what the fixture can assert and what review can cite.
- Check 2 has no fixture: a sync case needs a live backend. It is covered by the skill text test
  only and reported as not exercised.
- The name stays `design-review`.

## Left to the builder

Exact wording within the skill-creator and `writing-for-agents` rules; the fixture's concrete
component and violation; how the test harness selects a case whose skill has no workflow.

## Revision 1 — rules per file type (2026-12-06)

Requested in the working session by the ticket's developer; supersedes *Check 3* and the direct-edit
sentence above.

- **Check 3** runs per file the run changed, planned or not: `instructions --file <path>` returns
  the rules of its file type and its output schema, `validate file <path>` checks the schema. A
  schema error is a finding. `plan instructions --step` is no longer read.
- **Gaps** also lists each returned rule that declares no file type as "no file type".
- **Direct edit** is this rule and schema check alone.
- Cost: rules are read as they are now, not as the plan embedded them when it was sealed.

## Revision 2 — file type by output name (2026-12-06)

Requested in the working session by the ticket's developer; supersedes `trigger.paths` in Revision 1.

- A rule or blueprint names its file type with `trigger.outputs`: the names tasks give their
  outputs. `trigger.paths` no longer exists; the engine matches names, not path globs.
- File outputs are named for what they are, hyphenated: `component-template` (was
  `component-twig`, `component-vue`), `component-definition` (was `component-yml`,
  `component-schema`), `component-script` (was `component-js`), `design-tokens` (was
  `design_tokens`).
- 34 rules and 1 blueprint declare `outputs`. A test requires every declared name to be a task
  output.
- Cost: a scene rule typed `scene-file` now also loads at `create-scene-file`, whose output path
  is a placeholder that no glob matched.

## Revision 3 — the file lookup filters by output (2026-12-06)

Decided by the run after the review found that `instructions --file` returned every rule of the
step that writes the file, so a rule typed `component-template` came back for a `.component.yml`.

- `instructions --file <path>` returns the step's rules and blueprints less those whose
  `trigger.outputs` names only other outputs. A rule without `outputs` is returned for every file
  its step writes and stays listed as "no file type".
- The plan is unchanged: a step still embeds every rule its tasks' outputs trigger.
- `screenshot_file` keeps its name: no rule is typed by it, and `screenshot` is already a param
  of the same tasks.
