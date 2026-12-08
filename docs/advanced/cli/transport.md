# Launcher and transport

How `designbook` finds the project and reaches the CLI. See the [CLI overview](/advanced/cli/) for the command list.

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
