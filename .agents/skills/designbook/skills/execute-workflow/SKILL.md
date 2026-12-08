---
name: execute-workflow
user-invocable: true
description: >
  Execute or resume a saved Designbook workflow plan. Use when an intake
  supplies a complete MD plan path. Drive it with `designbook plan steps`,
  `plan instructions`, and `plan done`. Do not use to plan targets or
  discover task rules.
---

Follow the [executor](../../resources/workflow-execution.md) with the supplied
plan path. Run `designbook plan steps`, `plan instructions --step`, then `plan done --task`
from that loop. On persistent task defects, append to the `problems.md` sidecar
in the plan's per-initiative folder and continue; finish with `designbook plan summary`
plus the problems inventory.
