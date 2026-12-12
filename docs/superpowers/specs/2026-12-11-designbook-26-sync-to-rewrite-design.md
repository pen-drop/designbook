# sync-to: rewrite generated files, skip hand-edited ones — design

Ticket DESIGNBOOK-26, qualification handoff v1 (AC-1…AC-7).

## Intent

After a `data-model.yml` change, sync-to must rewrite the files it generated itself and re-import
them, instead of dropping every unit whose target file exists. Hand edits and foreign files stay
safe. WordPress only; Drupal keeps today's existence filter (AC-5).

## Today

- `sync-to-intake` rule: the planner runs `{{ backend_cmd.exists_cmd }} <abs path>` per unit and
  drops every unit that exits 0.
- `transform`'s `output-file` is a `data` result with a `path`; `debosh plan done` writes it
  (`cli/plan.ts`). That is the single place Designbook writes a sync unit file.
- `outtake` builds `ExportSummary` from transform results only.

## Approaches

1. **Manifest written by `plan done` + `debosh sync status` (chosen).** `plan done` records
   `{content hash, source hash}` per written file in a manifest under the data dir; a CLI
   classifies each planned unit. Deterministic, unit-testable, keeps generated files clean
   (JSON/YAML outputs have no comments).
2. **Marker comment in the file.** Does not fit JSON/YAML outputs; the hash would have to be
   embedded by the agent or the engine per format.
3. **Planner hashes by shell at intake.** Agent-run hashing is fragile and untestable.

## Design

- **Fingerprinted outputs.** A task result may declare `fingerprint: <param name>`. `transform`'s
  `output-file` declares `fingerprint: unit`. On `plan done`, for each written output with a
  fingerprint, the manifest `<DESIGNBOOK_DATA>/sync/generated.json` gets
  `{ "<path relative to the manifest dir>": { "unit": <unit.name>, "content": sha256(written body),
  "source": sha256(canonical YAML of params[fingerprint], sortKeys) } }`. Written only after the
  validators pass, so a rejected file is not recorded.
- **`debosh sync status --units <units.json>`** (JSON array of `SyncUnit`) prints
  `{ "units": [{ "name", "path", "status" }] }`, input order kept. Per unit, path =
  `<resolved sync_target_dir>/<unit.path>`:
  1. `exists_cmd <abs path>` exits non-zero → `new`
  2. config `sync_rewrite_generated` not `true`, or no manifest entry → `existing`
  3. sha256(file) ≠ `content` → `edited`
  4. sha256(unit) ≠ `source` → `changed`
  5. else `unchanged`
- **Intake rule.** Run `debosh sync status` on the resolved units; keep `new` and `changed` (order
  kept), drop the rest; pass every `edited` unit as `{ unit, path }` to the outtake task param
  `conflicts`.
- **Outtake.** `ExportSummary.conflicts` (array of `SyncConflict {unit, path}`) copied from the
  param; empty when none.
- **Opt-in.** Top-level `sync_rewrite_generated: true` in `designbook.config.yml`; set by the
  WordPress install blueprint and the `wordpress-recipe` fixture. Drupal leaves it unset — its
  `exists_cmd` checks live config, so stock config is never rewritten and live-UI edits are not
  visible in files.

## Decisions (made by the run under `human-review`)

- Manifest over marker: generated files stay byte-identical to the transform output.
- `edited` wins over `changed`: a hand edit is never overwritten (AC-3).
- Edited units are reported even when their definition is unchanged — the user should know.
- To accept regeneration of an edited file the user deletes it once (status `new`); no force flag.
- Theme templates written beside a `builder: theme` unit (scene branch) are not tracked — the
  unit's own file is; out of scope.
- No migration: files written before this change have no manifest entry → `existing` → skipped.

## Non-goals

Drupal rewrite, merging hand edits, a force option, migrating existing generated files.
