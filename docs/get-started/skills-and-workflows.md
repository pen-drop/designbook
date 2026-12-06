# Skills and workflows

A **skill** is a loadable unit of work for the agent. A **workflow** is a named sequence the skill owns. You invoke the workflow; the agent loads the matching skill and starts with `intake <workflow>`.

The core skill is `debo` (plugin `designbook`). Its index lists workflows such as `install`, `vision`, `tokens`, `data-model`, `sections`, `shape-section`, `sample-data`, `css-generate`, `extract-reference`, `design-component`, `design-screen`, `design-entity`, `design-shell`, `design-verify`, `sync-verify`, `import`, `sync-to`, and `sb`. `design-review` is a procedure skill without a workflow: it reviews a finished result against its executed plan.

## Four-level vocabulary

Core Designbook work uses four levels:

| Level | Role |
|---|---|
| Workflow | Named plan of stages (`skills/<workflow>/workflows/`) |
| Stage | Group of tasks (the task filename) |
| Task | WHAT to produce, never HOW |
| Blueprint or rule | Blueprint = overridable starting point. Rule = hard constraint |

Integrations add tasks, blueprints, and rules that match `trigger` and `filter` frontmatter against the project config. Installing skill files is not the same as enabling their contributions. Configuration selects them. See [How extensions work](/extend/how-extensions-work).

## Two exceptions to keep straight

- **Figma** is a capture skill at `.agents/skills/designbook-figma`. It is not a marketplace plugin.

`--optimize` on the core skill asks for optimization suggestions after completion. Apply those changes only when you separately request them.

Authoring new files under `.agents/skills/designbook/` or `designbook-*` requires [designbook-skill-creator](/advanced/development/skill-creator) first.

## Review a finished result

`design-review` is a procedure, not a workflow. It reads an executed plan and reports three checks:

| Check | Reports |
|---|---|
| Built as planned | Every planned part that is missing or pending, and every changed artifact no planned task declares |
| What sync added | Each unit `sync-to` recorded, with its source in the design or data model; a unit without a source |
| Existing rules | Per changed file, planned or not: each schema error and each violation of a rule of its file type, with the rule file and its ID, such as `CCI-03` |

It adds no criterion of its own: a wish no rule covers is listed as a gap, and so is every rule that declares no file type (`trigger.outputs`). A direct edit gets the rule and schema check alone. The skill writes `review.md` beside the plan and repairs nothing. Each deviation is a proposal, *repair the result* or *change the scene or plan*, that a person confirms.
