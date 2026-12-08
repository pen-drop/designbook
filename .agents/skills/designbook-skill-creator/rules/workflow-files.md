---
name: workflow-files
description: Author workflow templates and their intake/executor boundaries. Load when editing workflows/*.md.
applies-to: ["**/workflows/*.md"]
---

# Workflow templates

Load with [common rules](common-rules.md). The [shared builder](../../designbook/resources/workflow-building.md) owns the definition-building procedure; `workflow schema` owns its machine contract.

A domain skill is an intake outside the run. Its resource owns questions, reference analysis, structural inputs and handoff. First command: `designbook workflow discover <id>`. That catalogue is the palette of tasks, rules and blueprints. Resolve the entire target inventory, instantiate the definition with the [shared builder](../../designbook/resources/workflow-building.md), then follow the builder's chosen mode (`ephemeral` | `persist` | `ask`) for whether to invoke `execute-workflow` on the sealed path.

Templates contain executable building blocks, grouped by `stages: { name: { steps: [...] } }`. Task names are plain names; task discovery can qualify them with the template ID. Repetition is a prose hint to the planning agent, which writes each concrete task. Template stages never create runtime tasks.

Templates have `title`, `description`, optional input descriptions in `params`, and `stages`. They contain no intake stages, interactive stages, runtime repetition or before/after hooks. Conditional prerequisite work is decided during intake and incorporated into the fixed definition.

```yaml
---
title: Design Component
description: Produce the component artifacts selected during intake
stages:
  component:
    steps: [write-component]
---
```

Completion: the template describes only artifact work; structural decisions live in intake; the generated document embeds every task instruction, applicable constraint, blueprint, configuration instruction and validation schema. Execution reads only that definition and updates its separate state.

## Checks

| ID | Severity | What to verify | Where |
|---|---|---|---|
| WORKFLOW-01 | error | Step names are plain names | frontmatter |
| WORKFLOW-02 | error | No intake/interactive stages, each, before or after declarations | frontmatter |
| WORKFLOW-03 | error | Domain intake invokes the shared builder; execute follows the chosen mode | intake resource |
