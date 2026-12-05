# DESIGNBOOK-19 — structure gate and build overview in `bb-recipe-designbook`

## Intent

A person approving a Designbook ticket confirms references and then receives a sealed plan tree,
which is too detailed to judge quickly. A wrong structure (wrong number of views, a missing entity
detail) is noticed only after execution. Before the plan is sealed, the recipe asks about the
structure and shows a build overview a person can judge in a few seconds.

## Goals

- The run proposes the structure of the ask; a person confirms or corrects it before intake.
- One compact build overview in counts and names, with the few facts needed for a quick decision.
- The confirmed structure is the intake's input; a difference to `plan tree` is named.
- The overview is part of the plan handoff, so the approval is traceable on the ticket.

## Non-goals

Changes to Designbook workflows, intakes or the plan CLI. A structure question on the direct-edit
path. A publication slot, comment or transition owned by the recipe.

## Anti-goals

A second separate question for the person. An overview as detailed as the plan tree. Blocking
logic for a mismatch beyond naming it.

## Approaches

| Approach | Trade-off |
|---|---|
| **A. Own gate `designbook:structure` in plan/work, asked with the reference** (chosen) | One answer for screenshots and structure; the run has seen the reference when it proposes. Capture runs before the structure is confirmed. |
| B. Own gate in qualification/work, with the direction | Capture covers confirmed parts, but the structure is proposed before any reference is seen and the overview is repeated in plan. |
| C. Fold into `designbook:reference` | No new gate, but that gate passes without a question when a ticket has no reference source; its meaning would have to change. |

Chosen by the assignee in the plan session: A.

## Design

### Recipe (`.agents/skills/bb-recipe-designbook/SKILL.md`)

**`## bb-gates`**: each of the three rows becomes
`default, designbook:direction, designbook:reference, designbook:structure`. New gate line:

> `designbook:structure`: a person confirms the structure and build overview in plan/work.

**`## bb-state-plan` › `### bb-phase-work`** becomes five steps:

1. Reference source named: run `extract-reference` as a separate capture. None: record
   `not_required` with the reason; `designbook:reference` passes without a question.
2. Propose the structure: the scenes, entities and view modes, views/lists, components, shell and
   tokens the ask touches. Write the build overview: per part its count, its names and a mark
   new, reused or changed (form: "1 scene with 1 entity detail and 3 views"), then the Designbook
   workflow(s) that will run, the targets, the reference source per part or none, and what is not
   built.
3. In one message a person confirms the screenshots (`designbook:reference`) and confirms or
   corrects structure and overview (`designbook:structure`).
4. Run the matching intake, or `sync-to`, from the confirmed structure in explicit `persist` mode
   until `plan build` returns `ok`. Do not start execution.
5. Commit the sealed plan and the reference artifacts.

**Handoff sentence**: path, git revision, digest, the build overview and the unmodified
`plan tree <plan>` output; every difference between the confirmed structure and the tree is named
in the handoff, never dropped.

**Direct edit**: skips reference, structure, overview and sealed plan.

Exact wording is the builder's, within these constraints.

### Decisions made by the run (assignee may correct)

- **Overview source**: written by the run from the ticket, the qualification and the captured
  reference. `intake <workflow> --palette` lists task names per execution step, not scenes,
  entities or views, so it cannot supply the structure.
- **Label `auto`**: the frame lets only `auto` pass a recipe gate on its own. Steps 2 and the
  handoff are unconditional, so the structure is then reported in the overview, not asked. The
  docs page says so; the recipe needs no extra sentence.
- **Mismatch**: named in the plan handoff; the person decides at the plan approval. No further
  blocking.
- **Word cap** (decided by the assignee at design approval): the recipe test keeps its 500-word
  cap; the skill has 481 words today. The builder trims existing recipe text to make room, without
  dropping a term another assertion requires. The other "stays a method" assertions (no frame
  reference, no deliver/outtake/transition slot) stay.

### Docs (`docs/integrations/bakers.md`)

- *States* › plan row: capture, structure proposal with build overview, one confirmation, intake.
- Handoff sentence: adds the build overview and the named differences.
- *Direct edit*: skips structure and overview too.
- *Who owns what*: "the two confirmations" → three.
- *What a person confirms*: "three gates"; new row `designbook:structure` | plan | structure and
  build overview, asked with the screenshots; a ticket labelled `auto` gets the structure reported
  in the overview, not asked.

### Test (`packages/storybook-addon-designbook/src/shared/__tests__/bakers-recipe.test.ts`)

Text assertions per acceptance criterion AC-1 to AC-7, plus the updated gate row, gate form for
`structure`; the 500-word cap is unchanged. No runtime behaviour changes, so no `debo-test` fixture applies.

## Left to the builder

Exact wording within the word cap; the regular expressions of the new assertions.
