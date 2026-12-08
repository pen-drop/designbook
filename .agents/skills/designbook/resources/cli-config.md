# CLI: config

Print the resolved `designbook.config.yml` as JSON.

```bash
designbook config
```

No options. Every path value is relative to the config dir (`designbook --where`
prints that dir on the host).

## `cli.exec` — the transport

`cli.exec` in `designbook.config.yml` is the one place that says where the CLI
runs. The `designbook` launcher reads it:

| `cli.exec` | `designbook <command> …` runs |
|---|---|
| unset | the project's `storybook-addon-designbook` CLI with host Node, cwd = config dir |
| `"<prefix>"` | `<prefix> npx --no-install storybook-addon-designbook <command> …`, cwd = config dir |

A ddev project whose Node runs in the web container sets
`cli.exec: "ddev exec --raw -d /var/www/html/<theme path>"` (`--raw` keeps ddev from
re-parsing arguments through bash). A project served through a
bakers `provision_exec` key `designbook` routes `designbook <args>` to
`provision_exec('designbook', [args])`.

Install runs on the host from the project dir until `write-config` has written
the config; `cli.exec` applies afterwards.

When the CLI cannot be reached, the launcher prints
`designbook: cannot reach the Designbook CLI; expected …` and exits 127.

`cmd:` validators (e.g. `backend_cmd.validate_cmd`) run inside the CLI's runtime, where no
launcher is guaranteed, so they call `npx storybook-addon-designbook` directly.

`designbook.cmd` starts the Storybook dev server; it is not the CLI.
