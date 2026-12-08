# CLI overview

The Designbook CLI is one notation: `designbook <command> …`. There are no `/debo-*` shell aliases, no shell function and no `eval`.

## Install

```bash
npm i -g designbook
```

`designbook` is a zero-dependency launcher. It finds `designbook.config.yml` (or `designbook.config.yaml`) by walking up from the current directory, otherwise searching down (skips `node_modules`, `.git`, `vendor` and dot-directories, depth up to 6). With several candidates it exits 2 and lists them. With none it runs the `storybook-addon-designbook` resolved from the current directory, which stays the working directory (this is how install runs before it has written the config); if that is missing too it exits 2. It then resolves `storybook-addon-designbook` from the config directory with Node resolution and runs that package's `dist/cli.js` with the config directory as working directory. `designbook --where` prints that config directory.

If the CLI cannot be reached it prints `designbook: cannot reach the Designbook CLI; expected … (from …)` and exits 127. See [troubleshooting](/get-started/troubleshooting).

## Where Node runs: `cli.exec`

`cli.exec` in `designbook.config.yml` is a prefix for the CLI's side. The launcher then runs `<prefix> npx --no-install storybook-addon-designbook <args>`; arguments never pass through a shell. The install workflow asks where Node runs and writes it.

| Setup | `cli.exec` |
| --- | --- |
| Host | unset |
| ddev web container | `ddev exec --raw -d /var/www/html/<theme path>` |
| Other (microVM, compose) | your own prefix |

`--raw` keeps ddev from re-parsing the arguments through bash in the container; this is not yet verified on a live ddev.

With ddev the CLI, Storybook and the capture browser all run inside the web container. Commands the agent runs in its host shell keep `ddev drush`; `cmd:` validators and prepare commands run inside the container and use `drush`. `cmd:` validators call `npx storybook-addon-designbook` directly. In bakers runs `designbook <args>` maps to the conductor's `provision_exec('designbook', [args])`.

## Paths and files

- The CLI changes to the config directory. Every printed and artifact path is relative to it.
- `--steps`, `--scope`, `--need` and `--behavior` accept `@<file>` for JSON read from a file.
- The global `--out <file>` writes stdout to the file and prints only its path. `capture matrix` takes `--out-dir <dir>` instead.

Verify syntax against a just-built binary:

```bash
pnpm --filter storybook-addon-designbook build
node packages/storybook-addon-designbook/dist/cli.js --help
```

Top-level help (built addon):

```text
Usage: designbook [options] [command]

Designbook CLI utilities

Options:
  -h, --help                   display help for command

Commands:
  config                       Print the resolved config as JSON
  validate                     Validate Designbook artifacts against schemas
  guard-css [options]          Verify token vars and fonts resolve in a compiled
                               stylesheet probe
  intake [options] <workflow>  Resolve the config-filtered intake planning
                               context for a workflow
  plan                         Build and execute a saved MD workflow plan
  verify                       Design-verify scoring
  storybook                    Storybook process management
  compare-images [options]     Deterministic pixel-diff (odiff) of a reference
                               vs a captured screenshot.
  reference                    Save, capture, validate and query a capture
                               revision through the CLI.
  capture                      Capture screenshots (matrix mode reads a
                               meta.yml).
  help [command]               display help for command
```

Each family has its own page with every registered child and the defaults from `--help`. Run commands from the project or theme directory so config walk-up succeeds. `--config-dir` and `--config` apply where the family documents them (`intake`, `plan build`).
