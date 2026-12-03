---
name: bb-recipe-designbook
description: Recipe for tickets of type feature, bug or chore — the Designbook method; reference capture and approval, intake to a sealed durable plan, execute-workflow on that plan, design-verify or sync-verify evidence.
metadata:
  requires: "extract-reference sync-to execute-workflow design-verify sync-verify"
---

# Designbook method

Each section names Designbook's skills for one state. The skills are Designbook's own, as the
environment provides them. A ticket has one of two directions:

- **design-to-designbook**: the matching Designbook intake (`design-component`, `design-screen`,
  `design-entity`, `design-shell`, `tokens`, …), verified by `design-verify`.
- **designbook-to-config**: `sync-to`, verified by `sync-verify`.

## bb-gates

| Type | Gates |
|---|---|
| feature | default |
| bug | default |
| chore | default |

## bb-state-qualification

### bb-phase-work

Name the direction, the Designbook workflow the ask needs, its targets, and the reference source
named in the ticket or `vision.md`, or none.

## bb-state-plan

### bb-phase-work

1. Reference source named: run `extract-reference` as a separate capture and get its screenshots
   approved before intake. None: record `not_required` with the reason and continue.
2. Run the matching intake, or `sync-to`, in explicit `persist` mode until `plan build` returns
   `ok`. Do not start execution.
3. Commit the sealed plan and the reference artifacts.

The sealed plan is the ticket's plan: hand off its path, git revision, digest and the unmodified
`plan tree <plan>` output.

**Direct edit.** A request that changes one existing file and leaves its component's props and
slots unchanged skips reference and sealed plan: the plan names the file, to be worked with
`instructions --file <path>` and `validate file <path>`. Anything wider goes through the sealed
plan.

## bug:bb-state-plan

### bb-phase-work

Reproduce with the direction's verify skill and stop at its findings, before its repair handoff.
Then plan as above.

## bb-state-working

### bb-phase-work

Run `execute-workflow` with the exact saved plan path. A missing plan or an unapproved reference
blocks; never re-run intake. Then run the direction's verify skill until every criterion is met.

A direct edit runs `instructions --file <path>`, edits the file, then `validate file <path>` until
it exits 0.

## bb-state-review

### bb-phase-work

Gather evidence with `design-verify` for design-to-designbook, `sync-verify` for
designbook-to-config. Stop at findings; start no automatic repair.
