---
name: bb-recipe-designbook
description: Recipe for tickets of type feature, bug or chore — the Designbook method; reference capture and approval, intake to a sealed durable plan, execute-workflow on that plan, design-verify or sync-verify evidence.
metadata:
  requires: "extract-reference sync-to execute-workflow design-verify sync-verify"
---

# Designbook method

Each section names Designbook's skills for one state. The skills are Designbook's own, as the
environment provides them. A ticket has one of three directions:

- **design** (design-to-designbook): the matching Designbook intake (`design-component`,
  `design-screen`, `design-entity`, `design-shell`, `tokens`, …), verified by `design-verify`.
- **sync** (designbook-to-config): `sync-to`, verified by `sync-verify`.
- **design, then sync**: the first, then the second, in that order.

## bb-gates

| Type | Gates |
|---|---|
| feature | default, designbook:direction, designbook:reference |
| bug | default, designbook:direction, designbook:reference |
| chore | default, designbook:direction, designbook:reference |

`designbook:direction`: a person confirms the direction in qualification/work.
`designbook:reference`: a person confirms the reference screenshots in plan/work.

## bb-state-qualification

### bb-phase-work

Propose the direction from the ticket, offer **design**, **sync** and **design, then sync**, and
have a person confirm it (`designbook:direction`), also when the ticket states one. Then name the
Designbook workflow the ask needs, its targets, and the reference source named in the ticket or
`vision.md`, or none.

## bb-state-plan

### bb-phase-work

1. Reference source named: run `extract-reference` as a separate capture; a person confirms its
   screenshots before intake (`designbook:reference`). None: record `not_required` with the reason;
   the gate passes without a question.
2. Run the matching intake, or `sync-to`, in explicit `persist` mode until `plan build` returns
   `ok`. Do not start execution.
3. Commit the sealed plan and the reference artifacts.

The sealed plan is the ticket's plan: hand off its path, git revision, digest and the unmodified
`plan tree <plan>` output.

*Design, then sync* seals the design plan only and names `sync-to` as the second leg.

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

*Design, then sync*: only after `design-verify` meets every criterion, run `sync-to` in `persist`
mode until `plan build` returns `ok`, commit that sealed plan, run `execute-workflow` on it, then
`sync-verify` until every criterion is met.

A direct edit runs `instructions --file <path>`, edits the file, then `validate file <path>` until
it exits 0.

## bb-state-review

### bb-phase-work

Gather evidence with `design-verify` for design, `sync-verify` for sync, both for *design, then
sync*. Stop at findings; start no automatic repair.
