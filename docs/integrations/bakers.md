# bakers.build

[bakers.build](https://bakers.build) runs a ticket through the states qualification, plan, working and review. A **recipe** tells each state which method to use. The `designbook-bakers` marketplace plugin ships one recipe skill, `bb-recipe-designbook` (recipe name `designbook`), that routes Designbook's own flow onto a ticket.

The recipe adds no workflow. It names the Designbook skills each state runs.

## States

| State | Designbook |
|---|---|
| qualification | A person confirms the direction; the run names the Designbook workflow, its targets and the reference source, or none |
| plan | Captures the reference, a person confirms its screenshots, then the intake runs to a sealed durable plan |
| working | Runs `execute-workflow` on that saved plan, then the direction's verify skill |
| review | Gathers `design-verify` or `sync-verify` evidence and stops at findings |

The sealed plan is the ticket's plan. The plan state hands off its path, git revision, digest and the unmodified [`plan tree`](/advanced/cli/plan) output; working executes exactly that file and never re-runs the intake.

A ticket that names a reference source captures it with `extract-reference`; see the [reference CLI](/advanced/cli/reference). A ticket without a source records `not_required` and continues.

## Three directions

| Direction | Plan | Verified by |
|---|---|---|
| **design** (design-to-designbook) | The matching intake: `design-component`, `design-screen`, `design-entity`, `design-shell`, `tokens`, … | `design-verify` |
| **sync** (designbook-to-config) | `sync-to` | `sync-verify` |
| **design, then sync** | The design intake; `sync-to` is sealed in working | `design-verify`, then `sync-verify` |

All three live in the one recipe. *Design, then sync* keeps a fixed order: design intake, execution and `design-verify` first; only then `sync-to` is planned, executed and checked with `sync-verify`, because it exports what the design leg produced. Review gathers the evidence of both verify skills.

A bug ticket first reproduces the failure with the direction's verify skill and stops at its findings.

## Direct edit

A request that changes one existing file and leaves its component's props and slots unchanged skips reference and sealed plan. The plan names the file; working runs `instructions --file <path>`, edits the file, then [`validate file <path>`](/advanced/cli/validate) until it exits 0. Anything wider goes through the sealed plan.

## Who owns what

bakers.build owns the lifecycle: ticket comments, gates, merge requests and transitions. Designbook owns the method: reference, intake, plan, execution and verification. The recipe defines no comment or transition of its own, and no gate beyond the two confirmations below.

## What a person confirms

The recipe declares two gates. A run never passes them on its own unless the ticket is labelled `auto`:

| Gate | State | A person confirms |
|---|---|---|
| `designbook:direction` | qualification | The direction. The run proposes one from the ticket and offers all three, also when the ticket already states one |
| `designbook:reference` | plan | The reference screenshots, before intake. A ticket with no reference source passes without a question |

## Project setup

The plugin ships the recipe alone: the project needs the Designbook plugin and the Storybook addon installed first. Then install `designbook-bakers` from the Designbook marketplace and name the recipe in the project's `WORKFLOW.md`, beside the recipe for code tickets:

```markdown
## bb-phase-work

| When | Skill |
|---|---|
| Code ticket of type feature, bug or chore | `bakers:bb-recipe-superpowers` |
| Ticket whose deliverable is Designbook design-system work | `bb-recipe-designbook` |
```

The recipe serves tickets of type feature, bug and chore. Runtime hints, such as which fixture to provision or which check to run, stay in `WORKFLOW.md`.
