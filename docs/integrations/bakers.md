# bakers.build

[bakers.build](https://bakers.build) runs a ticket through the states qualification, plan, working and review. A **recipe** tells each state which method to use. The `designbook-bakers` marketplace plugin ships one recipe skill, `bb-recipe-designbook` (recipe name `designbook`), that routes Designbook's own flow onto a ticket.

The recipe adds no workflow. It names the Designbook skills each state runs.

## States

| State | Designbook |
|---|---|
| qualification | A person confirms the direction; the run names the Designbook workflow, its targets and the reference source, or none |
| plan | Captures the reference, proposes the structure with a short build overview, a person confirms screenshots and structure in one message, then the intake runs from the confirmed structure to a sealed durable plan |
| working | Runs `execute-workflow` on that saved plan, then the direction's verify skill once, and records its evidence: path, score, commit and reference revision |
| review | Checks that the recorded verify evidence belongs to the submitted commit, then runs `design-review` and stops at findings |

The sealed plan is the ticket's plan. The plan state hands off its path, git revision, digest, the build overview and the unmodified [`plan tree`](/advanced/cli/plan) output, and names every difference between the confirmed structure and that tree; working executes exactly that file and never re-runs the intake.

The build overview is one compact summary in counts and names, such as "1 scene with 1 entity detail and 3 views". Per part it says new, reused or changed, and it names the workflows, the targets, the reference source per part or none, and what is not built.

A ticket that names a reference source captures it with `extract-reference`; see the [reference CLI](/advanced/cli/reference). A ticket without a source records `not_required` and continues.

## Three directions

| Direction | Plan | Verified by |
|---|---|---|
| **design** (design-to-designbook) | The matching intake: `design-component`, `design-screen`, `design-entity`, `design-shell`, `tokens`, … | `design-verify` |
| **sync** (designbook-to-config) | `sync-to` | `sync-verify` |
| **design, then sync** | The design intake; `sync-to` is sealed in working | `design-verify`, then `sync-verify` |

*Design, then sync* keeps a fixed order: design intake, execution and `design-verify` first; only then `sync-to` is planned, executed and checked with `sync-verify`, because it exports what the design leg produced.

A bug ticket first reproduces the failure with the direction's verify skill and stops at its findings.

## Review

Verify runs once, in working. Review confirms that the recorded evidence names the submitted commit and the approved reference revision; when it is missing or stale, the run says so and re-runs the direction's verify skill once.

Then `design-review` reads the executed plan and reports three checks:

| Check | Reports |
|---|---|
| Built as planned | Every planned part that is missing or pending, and every changed artifact no planned task declares |
| What sync added | Each unit `sync-to` recorded, with its source in the design or data model; a unit without a source |
| Existing rules | Per changed file, planned or not: each schema error and each violation of a rule of its file type, with the rule file and its ID, such as `CCI-03` |

The skill adds no criterion of its own: a wish no rule covers is listed as a gap, and so is every rule that declares no file type (`trigger.outputs`). A direct edit gets the rule and schema check alone. It writes `review.md` beside the plan and repairs nothing. Each deviation is a proposal, *repair the result* or *change the scene or plan*, that a person confirms.

## Direct edit

A request that changes one existing file and leaves its component's props and slots unchanged skips reference, structure, overview and sealed plan. The plan names the file; working runs `instructions --file <path>`, edits the file, then [`validate file <path>`](/advanced/cli/validate) until it exits 0.

## Who owns what

bakers.build owns the lifecycle: ticket comments, gates, merge requests and transitions. Designbook owns the method: reference, intake, plan, execution and verification. The recipe defines no comment or transition of its own, and no gate beyond the three confirmations below.

## What a person confirms

The recipe declares three gates. A run never passes them on its own unless the ticket is labelled `auto`:

| Gate | State | A person confirms |
|---|---|---|
| `designbook:direction` | qualification | The direction. The run proposes one from the ticket and offers all three, also when the ticket already states one |
| `designbook:reference` | plan | The reference screenshots, before intake. A ticket with no reference source passes without a question |
| `designbook:structure` | plan | The structure (scenes, entities and view modes, views/lists, components, shell, tokens) and the build overview, in the same message as the screenshots and before intake. On a ticket labelled `auto` the structure is reported in the overview, not asked |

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
