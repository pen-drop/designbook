---
title: "Write Config"
trigger:
  steps: [write-config]
params:
  type: object
  required: [target_dir, css_framework, node_runtime]
  properties:
    target_dir:
      $ref: ../schemas.yml#/TargetDir
    project_root:
      $ref: ../schemas.yml#/ProjectRoot
    node_runtime:
      type: string
      description: Where Node runs for this project. Ask the user to choose; host is the default.
      enum: [host, ddev, other]
    cli_exec:
      type: string
      description: The user's command prefix that runs a command where Node runs and lands in the install target. Required when node_runtime is other.
      examples: ["docker compose exec -w /app/theme node"]
    namespace:
      $ref: ../schemas.yml#/Namespace
    css_framework:
      type: string
      description: CSS framework to record in the config. Ask the user to choose; the choices are the installed designbook-css-* skills plus plain CSS (`css`). The CSS-framework detection rules pre-select the default; the user always confirms.
      examples: [css, tailwind]
result:
  type: object
  required: [config]
  properties:
    config:
      path: "{{ target_dir }}/designbook.config.yml"
      $ref: ../schemas.yml#/DesignbookConfig
---

# Write Config

Produce the designbook configuration file in the install target. The backend's
install blueprint supplies the concrete YAML shape (run command, directory layout,
extensions); the CSS-framework rules may extend it.

## Result: config

Record the detected backend, the chosen component framework, the `css_framework`
selection, the component namespace, and the active integration extensions. The config
must not already exist — the workflow preconditions stop when one is found, so never
overwrite an existing config without explicit user confirmation.

`backend` and `frameworks.component` are independent axes: the component framework is
never implied by the backend, and no backend may hard-require a specific component
framework. When the installed component-framework integration skill (e.g.
`designbook-vue`) offers a target-finding rule for the detected backend, use it; a
backend's own target-finding rule must not assume its own default component framework
(e.g. a Drupal theme directory) when a different `frameworks.component` was chosen.

`cli.exec` follows `node_runtime`:

| `node_runtime` | `cli.exec` |
|---|---|
| `host` | unset |
| `ddev` | `ddev exec --raw -d /var/www/html/<target_dir relative to project_root>` |
| `other` | `cli_exec` |
