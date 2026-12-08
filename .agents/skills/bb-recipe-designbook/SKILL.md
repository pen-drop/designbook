---
name: bb-recipe-designbook
description: Recipe for tickets of type feature, bug or chore — the Designbook method; reference and structure approval, intake to a sealed plan, execute-workflow, design-verify or sync-verify evidence, design-review.
metadata:
  requires: "extract-reference sync-to execute-workflow design-verify sync-verify design-review"
---

# Designbook method

Three directions:

- **design**: the matching intake (`design-component`, `design-screen`, `tokens`, …),
  verified by `design-verify`.
- **sync**: `sync-to`, verified by `sync-verify`.
- **design, then sync**: both, in that order.

In a run whose project serves a `provision_exec` key `designbook`, `designbook <args>` means
`provision_exec('designbook', [args])`, never a host process.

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
person confirms it (`designbook:direction`), even when stated. Then name the
workflow, targets and reference source from the ticket or `vision.md`, or none.

## bb-state-plan

### bb-phase-work

1. Reference source named: run `extract-reference` separately. None: record
   `not_required` with reason; `designbook:reference` passes without a question.
2. Propose the structure: the scenes, entities and view modes, views/lists, components, shell and
   tokens touched. Write the build overview: per part count, names and new, reused or changed
   ("1 scene with 1 entity detail and 3 views"), plus workflows, targets, reference source per
   part or none, and what is not built.
3. In one message a person confirms the screenshots (`designbook:reference`) and confirms or
   corrects the overview (`designbook:structure`).
4. Run the matching intake, or `sync-to`, from the confirmed structure in `persist` mode until
   `plan build` returns `ok`; stop there.
5. Commit sealed plan and reference artifacts.

Hand off the sealed plan as the ticket's plan: path, git revision, digest, the build overview
and the unmodified `designbook plan tree <plan>` output. Name every difference between confirmed structure
and tree; never drop one.

**Direct edit.** A change to one existing file that keeps its component's props and slots
skips reference, structure, overview and sealed plan: the plan names the file.

## bug:bb-state-plan

### bb-phase-work

Reproduce with the direction's verify skill, stop at findings, then plan.

## bb-state-working

### bb-phase-work

Run `execute-workflow` with the exact saved plan path. A missing plan or unapproved reference
blocks; never re-run intake. Then run the direction's verify skill until every criterion is met;
record evidence path, score, commit and reference revision.

*Design, then sync*: after that `design-verify`, seal and commit a `sync-to` plan the same way,
execute it, then `sync-verify`.

A direct edit: `designbook instructions --file <path>`, edit, then `designbook validate file <path>` until exit 0.

## bb-state-review

### bb-phase-work

Confirm recorded verify evidence names the submitted commit and approved reference
revision; missing or stale: say so and re-run verify once. Then run
`design-review` on the executed plan(s). Stop at findings; repair nothing.
