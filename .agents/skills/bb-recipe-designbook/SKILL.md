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
