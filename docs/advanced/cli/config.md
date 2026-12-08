# config

Print the resolved `designbook.config.yml` / `.yaml` as JSON. There are no `export` lines and no shell function. Paths are relative to the config directory.

```text
Usage: designbook config [options]

Options:
  -h, --help  display help for command
```

```bash
designbook config
designbook config --out config.json
```

Walk-up discovery and path resolution are implemented in `packages/storybook-addon-designbook/src/shared/config.ts`. The JSON is the loaded config object. Top-level keys include `data`, `technology`, `workspace`, `skills`, `features`, `sessions` and `cli.exec`, plus the flattened dotted keys from the file such as `designbook.home`, `designbook.data`, `dirs.*`, `frameworks.component`, `frameworks.css`, `backend` and `extensions`. The `DESIGNBOOK_*` names come from `buildEnvMap` and are expanded only inside task and rule bodies by `plan instructions`.

There are no extra flags. Working directory selects the config file. `extensions` entries are strings or objects; only objects may declare `skill`.

Use this command to confirm an extension or framework is selected before debugging intake. See [project configuration](/extend/configuration).
