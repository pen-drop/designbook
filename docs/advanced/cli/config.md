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

Walk-up discovery and path resolution are implemented in `packages/storybook-addon-designbook/src/shared/config.ts`. Keys in the JSON include `DESIGNBOOK_BACKEND`, `DESIGNBOOK_EXTENSIONS`, `DESIGNBOOK_EXTENSION_SKILLS`, `DESIGNBOOK_FRAMEWORK_COMPONENT`, `DESIGNBOOK_FRAMEWORK_CSS`, `DESIGNBOOK_HOME`, `DESIGNBOOK_DATA`, `DESIGNBOOK_DIRS_*`, `DESIGNBOOK_CSS_APP`, `DESIGNBOOK_CSS_DIR`, `DESIGNBOOK_COMPONENT_NAMESPACE`, `DESIGNBOOK_COMPONENT_SRC`, `DESIGNBOOK_TECHNOLOGY` and `DESIGNBOOK_CMD`. `plan instructions` expands `$DESIGNBOOK_*` in task and rule bodies itself.

There are no extra flags. Working directory selects the config file. `DESIGNBOOK_EXTENSION_SKILLS` is empty unless extension objects declare `skill`. `frameworks` becomes `DESIGNBOOK_FRAMEWORK_*` (singular FRAMEWORK) in `buildEnvMap`.

Use this command to confirm an extension or framework is selected before debugging intake. See [project configuration](/extend/configuration).
