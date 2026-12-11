---
name: sync-to-intake
description: Domain decisions required before planning sync-to artifacts.
trigger:
  steps: [sync-to:intake]
---

# sync-to intake

Read the model and effective backend configuration. Resolve the filter (or the named Scene) into `SyncUnit`s: expand each matching slice into the units the active backend's sync-unit rule defines, in dependency-before-user order. Then classify the units: write them as a JSON array to a file and run `debosh sync status --units <file>`. Plan transforms for the units whose `status` is `new` or `changed`, in their order, passing each kept unit object unchanged as that transform's `unit` param (the next sync status compares against it), and drop the rest — a re-run against an unchanged, already-synced target yields an empty unit list. Pass every `edited` unit as `{ unit: <name>, path: <path> }` to the outtake task's `conflicts` param: its file was edited by hand after generation, stays untouched, and is reported. Select applicable routing blueprints now. Freeze unit names and output paths before planning transforms.

Follow the [shared builder](../../../resources/workflow-building.md) for sealing and execution modes.
