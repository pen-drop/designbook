# CLI Reference

Run every CLI command as `debosh <command> …` from any directory in the project.
`debosh` is a command on PATH, called as written; `npx` and `pnpm exec` bypass its transport.
The global `debosh` launcher (`npm i -g debosh`) finds `designbook.config.yml`
and runs the project's CLI through the [`cli.exec` transport](cli-config.md).

- **Paths** the CLI prints, writes into plans, or reads as input are relative to the
  config dir. `debosh --where` prints that dir on the host. `<data dir>` in these docs is
  `designbook.data` from `debosh config`; `<home>` is `designbook.home`.
- **`@<file>`** — `--steps`, `--scope`, `--need` and `--behavior` take inline JSON or
  `@<file>` (JSON read from that file).
- **`--out <file>`** — global option: writes stdout to `<file>` and prints only its path.
- **`$DESIGNBOOK_*`** in task and rule bodies arrive expanded through `debosh plan instructions`.

## Skill content discovery

`debosh` loads skill content (workflows, tasks, rules, blueprints, schemas) by
skill name, first source wins:

1. project-local `.agents/skills/<name>/`
2. `skills` entries in `designbook.config.yml`, in listed order — npm package
   names (resolved from the config dir's `node_modules`) or paths, each a
   directory with `skills/<name>/`
3. the core and integration skills bundled in `storybook-addon-designbook`

```yaml
# designbook.config.yml
skills: ['@acme/designbook-skills', ./tools/local-skills]
```

Set `DESIGNBOOK_DEBUG=1` to print each package root on stderr.

## Command Groups

- [cli-config.md](cli-config.md) — `config` — Resolved config as JSON; the `cli.exec` transport
- [cli-storybook.md](cli-storybook.md) — `storybook` — Storybook daemon lifecycle (start, stop, status, logs, restart)
- [cli-workflow.md](cli-workflow.md) — `intake` + `plan` — Resolve the planning context; `plan build` (durable, `--ephemeral`, or `--output`; `--format text|json`); `plan tree` (sealed plan or task-list preview); execution against the sealed MD plan; `reference approval-write` / `approval-check`
- [cli-validate.md](cli-validate.md) — `validate` — Schema validation for data, tokens, components, data-model, entity-mapping
- [cli-playwright.md](cli-playwright.md) — `playwright-cli` — Browser automation for screenshots, DOM extraction, and element interaction
