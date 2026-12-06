# Design review

Inputs: the executed sealed plan path(s) — the design plan, the `sync-to` plan, or both — and
optionally the confirmed structure as text. A direct edit has no plan: the input is the edited file.
The files the run changed come from the caller, else from version control since the plan was sealed.

Every finding has a source: a plan entry, a rule file or a sync result. The review reports; the
result, the plan and the scenes stay as they are.

1. Run `plan tree <plan>` and `plan summary <plan>` for each plan. A digest mismatch ends the
   review: report the CLI's exact message. Completion: every planned part and its state
   (done or pending) is listed, or the review has ended on the CLI message.
2. **Built as planned.** Every planned part exists and is done; a pending task and every entry of
   a `problems.md` beside the plan is a finding, and the review continues. Every component, scene,
   mapping or other artifact the run changed that no planned task declares is outside the plan.
   Compare a supplied confirmed structure the same way. Each deviation proposes the wrong side:
   *repair the result*, or *change the scene or plan*. The review proposes; a person confirms.
   Completion: every planned part and every changed artifact is matched or is a finding with a
   proposal.
3. **What sync added.** With a `sync-to` plan: list one item per unit its `transform` step recorded,
   plus the outtake `ExportSummary` (`unit_names`, `theme_templates`, `uncovered_units`). Per item
   state added or changed, from version control of the sync target, else "not determined", and its
   source: the data-model entry or scene part it follows from. An item without a source is a
   finding; so is every `uncovered_units` entry. Read the plan's results only, never the backend
   configuration. Completion: every recorded unit has a state and a source or is a finding.
4. **Existing rules.** Per executed step, `plan instructions <plan> --step <id>` returns the rule
   bodies the plan embedded when it was sealed, each with its source file. Apply each rule to the
   files that step's tasks wrote. A rule of a step whose tasks wrote no file is "not applicable",
   never passed. A violation names the rule file and, where the rule defines one, its ID (`CCI-03`).
   Blueprints are starting points and are left out. Completion: every embedded rule of every
   executed step is passed, violated or not applicable.
5. **Gaps.** A review wish that no embedded rule covers is listed with the wish and "no rule"; it is not checked.
   Completion: every wish is either a rule result or a gap.
6. Print the report and write it as `review.md` beside the plan; with two plans, beside the design
   plan. Write no existing file. Completion: the report holds the four headings below, and
   `review.md` is the only file the review changed.

A direct edit skips steps 1 to 3 by name in the report, runs step 4 from
`instructions --file <path>` on the edited file, and prints the report without writing it.

## Report

```markdown
# Review — <plan path or file>

## Built as planned
| ID | File | Source | Proposal |

## What sync added
| ID | File | Source | Proposal |

## Existing rules
| ID | File | Source | Proposal |

## Gaps
- <wish> — no rule
```

`ID` numbers the finding (`R-1`); `Source` is the plan entry, the rule file with its ID, or the
sync result. A check without findings says "no findings"; a skipped check says why.
