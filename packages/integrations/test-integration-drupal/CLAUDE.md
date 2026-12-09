# Test Workspace: Drupal

This is a test workspace for the Drupal integration. It is a standalone git repo created by `setup-workspace.sh`.

## CLI

`debosh <command>` is the command contract (the launcher on PATH). Run the
command; stdout and stderr are the spec. Skill descriptions fire the skill;
they are not the command spec. Every intake starts with `debosh intake <id>`.
Source dumps with `debosh reference save --reference <dir> --url <url>`.
Screenshots with `debosh reference capture-image` (or `debosh capture matrix`).
Asset files with `debosh reference capture-file`. A nonzero CLI exit ends the
work with that exact message.

## Symlinks

| Path | Target | Purpose |
|------|--------|---------|
| `.claude/` | repo root `.claude/` | Claude Code skills, commands, settings |
| `.cursor/` | repo root `.cursor/` | Cursor skills, commands, MCP config |
| `.codex/` | repo root `.codex/` | Codex skills, commands |
| `.agents` | repo root `.agents` | Skill source files (shared by all agents) |
| `AGENTS.md` | workspace `CLAUDE.md` | Rules file read by Codex |
| `.cursorrules` | workspace `CLAUDE.md` | Rules file read by Cursor |
