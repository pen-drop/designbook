# Troubleshooting

Concrete failures during first use, and what to ask or run.

## The agent cannot find Designbook

Confirm both parts of the [install](/get-started/install): `storybook-addon-designbook` in the project's `package.json`, and the `designbook` entry skill (Claude Code: `/plugin install designbook@designbook` after `/plugin marketplace add pen-drop/designbook`; other agents: `npx skills add pen-drop/designbook --skill designbook`). Restart the agent. Integrations such as Drupal, Stitch and Figma ship inside the npm package and need no separate install.

## `intake` cannot find a config

The CLI walks up from the current directory looking for `designbook.config.yml` or `designbook.config.yaml`. Run from the project (or Storybook theme) directory. Pass `--config-dir` to point at that tree, or `--config` with a draft JSON during install before the YAML exists.

## `designbook: command not found` or `cannot reach the Designbook CLI`

Install the launcher once: `npm i -g designbook`. If it prints `designbook: cannot reach the Designbook CLI; expected … (from …)` (exit 127), the addon is missing at that path or `cli.exec` points at the wrong side. Run `designbook --where` to see which config it found, install `storybook-addon-designbook` in that project, and check `cli.exec` in `designbook.config.yml`. Exit 2 means several `designbook.config.yml` were found (the message lists them), or none was found and `storybook-addon-designbook` is not installed in the current directory either. Run from the intended project. See [CLI overview](/advanced/cli/).

## CLI refuses to write data at the repo root

`loadConfig` rejects a `designbook.data` directory whose parent is both a git root and a pnpm workspace. That protects this Designbook repository. Run from a workspace theme directory (`workspaces/<name>/web/themes/custom/<theme>`) or set `designbook.data` explicitly in a project that is not this monorepo.

## Storybook does not start

```bash
designbook storybook status
designbook storybook logs
designbook storybook start --force
```

Confirm `designbook.cmd` in config (often `npx storybook dev`) and that you are in `designbook.home`.

## A contribution you expected is missing

Installing a skill file is not enough. The project config must select it: `backend`, `frameworks.*`, and `extensions` IDs. `designbook config` prints `extensions` and `frameworks.*`. Compare with [configuration](/extend/configuration).

## The agent typed a `/debo-*` shell command

Namespaced skills are agent skills, not CLI aliases. The only command surface is `designbook`. A nonzero CLI exit is the error; read that message.

## Visual check against Drupal

Current verification is `sync-verify`, not `config-verify`. Ask the agent to run the `sync-verify` workflow.
