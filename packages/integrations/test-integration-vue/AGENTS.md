# Test Workspace: Vue (backend: none)

This is a test workspace for the Vue Storybook integration (`backend: none`,
`frameworks.component: vue`). It is a standalone git repo created by
`setup-workspace.sh`, materialized directly at the workspace root — there is
no Drupal theme nesting (no `web/themes/custom/...`).

## CLI

`debosh <command>` is the command contract (the launcher on PATH). Run the
command; stdout and stderr are the spec. Every intake starts with
`debosh intake <id>`.

## Symlinks

| Path | Target | Purpose |
|------|--------|---------|
| `.claude/` | repo root `.claude/` | Claude Code skills, commands, settings |
| `.cursor/` | repo root `.cursor/` | Cursor skills, commands, MCP config |
