# CLI: validate

Schema validation for Designbook artifacts. All commands output JSON and set exit code 0 (valid) or 1 (invalid).

**Common response format:**
```json
{ "valid": true, "label": "<name>" }
{ "valid": false, "label": "<name>", "errors": ["..."], "warnings": ["..."] }
```

## `validate data`

Validate a section's `data.yml` against `data-model.yml`.

```bash
designbook validate data <section-id>
```

Resolves paths: `<data dir>/data-model.yml` and `<data dir>/sections/<section-id>/data.yml`.

## `validate tokens`

Validate design tokens against the W3C schema.

```bash
designbook validate tokens
```

Resolves path: `<data dir>/design-system/design-tokens.yml`.

## `validate component`

Validate a component YAML against the SDC component schema.

```bash
designbook validate component <name>
```

Resolves path: `<home>/components/<name>/<name>.component.yml`.

Requires `designbook.home` in config.

## `validate data-model`

Validate `data-model.yml` against its schema.

```bash
designbook validate data-model
```

Resolves path: `<data dir>/data-model.yml`.

## `validate entity-mapping`

Validate a `.jsonata` entity mapping file against sample data.

```bash
designbook validate entity-mapping <name>
```

Resolves path: `<data dir>/entity-mapping/<name>.jsonata`.
