#!/usr/bin/env bash
# Setup a local Drupal-layout workspace for testing design-* integrations.
# Always rebuilds from scratch — removes any existing workspace first.
# Layout: Drupal fixture at workspace root, theme fixture at
#   web/themes/custom/test_integration_drupal (where Storybook/design-* run from).
# ddev is configured (worktree-namespaced project) but NOT started — use
#   ./scripts/start-drupal-workspace.sh <name> when you need Drupal running.
#
# Copies .agents, .claude, .cursor and .codex from the current working directory
# (CWD), so workspaces created from a git worktree reflect that worktree's skill
# state for Claude Code, Cursor and Codex alike.
#
# Usage: ./scripts/setup-workspace.sh [name] [--into <dir>] [--feature name=value]... [--features a=on,b=off]
#   name             Workspace name (default: drupal)
#   --into dir       Workspace directory (default: workspaces/<name>)
#   --feature k=v    Set a feature flag in the workspace's designbook.config.yml
#                    (repeatable). value: on/1/true/yes or off/0/false/no.
#   --features a=v,b=v   Comma-separated shorthand for several flags.
#
# Example: ./scripts/setup-workspace.sh ab-test --into /tmp/designbook-ab --feature region_properties=off

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FIX="$REPO_ROOT/packages/integrations/drupal-fixture"
WT_ID="$(printf '%s' "$REPO_ROOT" | cksum | cut -d' ' -f1)"   # stable per-worktree id
THEME="test_integration_drupal"

WORKSPACE_NAME=""
WORKSPACE_DIR_OVERRIDE=""
FEATURE_ARGS=()
while [ $# -gt 0 ]; do
  case "$1" in
    --into) WORKSPACE_DIR_OVERRIDE="${2:?--into needs a directory}"; shift 2 ;;
    --into=*) WORKSPACE_DIR_OVERRIDE="${1#*=}"; shift ;;
    --feature=*) FEATURE_ARGS+=("${1#*=}"); shift ;;
    --feature|-f) FEATURE_ARGS+=("${2:?--feature needs name=value}"); shift 2 ;;
    --features=*) IFS=',' read -ra _f <<< "${1#*=}"; FEATURE_ARGS+=("${_f[@]}"); shift ;;
    -*) echo "Unknown option: $1" >&2; exit 1 ;;
    *)
      if [ -z "$WORKSPACE_NAME" ]; then WORKSPACE_NAME="$1"; else
        echo "Unexpected argument: $1" >&2; exit 1
      fi
      shift ;;
  esac
done
WORKSPACE_NAME="${WORKSPACE_NAME:-drupal}"
if [ -n "$WORKSPACE_DIR_OVERRIDE" ]; then
  if [[ "$WORKSPACE_DIR_OVERRIDE" = /* ]]; then
    WORKSPACE_DIR="$WORKSPACE_DIR_OVERRIDE"
  else
    WORKSPACE_DIR="$REPO_ROOT/$WORKSPACE_DIR_OVERRIDE"
  fi
else
  WORKSPACE_DIR="$REPO_ROOT/workspaces/$WORKSPACE_NAME"
fi
mkdir -p "$(dirname "$WORKSPACE_DIR")"
WORKSPACE_DIR="$(realpath -m "$WORKSPACE_DIR")"
if [ "$WORKSPACE_DIR" = "$REPO_ROOT" ] || [ "$WORKSPACE_DIR" = "/" ]; then
  echo "Refusing to rebuild repository root or filesystem root: $WORKSPACE_DIR" >&2
  exit 1
fi
WORKSPACE_KEY="$WORKSPACE_NAME"
if [ -n "$WORKSPACE_DIR_OVERRIDE" ]; then
  WORKSPACE_KEY="$(basename "$WORKSPACE_DIR")-$(printf '%s' "$WORKSPACE_DIR" | cksum | cut -d' ' -f1)"
fi
WORKSPACE_KEY="$(printf '%s' "$WORKSPACE_KEY" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9-]/-/g; s/--*/-/g; s/^-//; s/-$//')"
WORKSPACE_KEY="${WORKSPACE_KEY:-workspace}"
# Detect the backend from the suite fixture's designbook.config.yml, if the
# workspace name matches a committed fixture suite (fixtures/<name>/…). Falls
# back to the Drupal layout (the default/legacy behaviour) when no fixture
# config declares otherwise — e.g. `./scripts/setup-workspace.sh` with no
# suite, or a suite fixture with no `backend` key.
BACKEND="drupal"
FIXTURE_CFG="$REPO_ROOT/fixtures/$WORKSPACE_NAME/designbook.config.yml"
if [ -f "$FIXTURE_CFG" ]; then
  BACKEND="$(
    FIXTURE_CFG="$FIXTURE_CFG" \
    NODE_PATH="$REPO_ROOT/node_modules" \
    node -e '
      const fs = require("fs");
      const yaml = require("js-yaml");
      const cfg = yaml.load(fs.readFileSync(process.env.FIXTURE_CFG, "utf8")) || {};
      process.stdout.write(String(cfg.backend || "drupal"));
    '
  )"
fi

if [ "$BACKEND" = "none" ]; then
  # backend: none — no Drupal docroot/theme nesting. The workspace root itself
  # is the Storybook app (analogous to $THEME_DIR in the Drupal layout).
  THEME_REL=""
  THEME_DIR="$WORKSPACE_DIR"

  echo "Setting up workspace: $WORKSPACE_DIR (backend: none)"

  SRC_APP="$REPO_ROOT/packages/integrations/test-integration-vue"
  [ -d "$SRC_APP" ] || { echo "Missing $SRC_APP — vue app fixture not committed" >&2; exit 1; }

  # Materialize the base Vue/Storybook app scaffold directly at the workspace
  # root. No drupal-fixture clone, no prepare-drupal-fixture.sh, no composer/ddev.
  rm -rf "$WORKSPACE_DIR"
  mkdir -p "$WORKSPACE_DIR"
  rsync -a --exclude='node_modules' --exclude='.git' "$SRC_APP/" "$WORKSPACE_DIR/"

  # No workspace-root designbook.config.yml is written here: for backend:none
  # the suite fixture's own config (fixtures/<suite>/designbook.config.yml) is
  # merged directly onto the workspace root by setup-test.sh (THEME_REL="."),
  # so there is nothing Drupal-shaped to rewrite paths against yet.
elif [ "$BACKEND" = "wordpress" ]; then
  # backend: wordpress — WordPress root at the workspace root, theme (the Storybook
  # app) under wp-content/themes. Like backend: none, setup-test.sh merges the suite
  # config into the workspace root. DDEV is NOT started — use
  # ./scripts/start-wordpress-workspace.sh (imports the fixture's db.sql.gz).
  THEME="test_integration_wordpress"
  THEME_REL="wp-content/themes/$THEME"
  THEME_DIR="$WORKSPACE_DIR/$THEME_REL"
  echo "Setting up workspace: $WORKSPACE_DIR (backend: wordpress)"
  FIX_WP="$REPO_ROOT/packages/integrations/wordpress-fixture"
  [ -d "$FIX_WP" ] || { echo "Missing $FIX_WP" >&2; exit 1; }
  # Ensure the fixture's gitignored core/composer tree is materialized (deterministic, once).
  "$REPO_ROOT/scripts/prepare-wordpress-fixture.sh"
  rm -rf "$WORKSPACE_DIR"; mkdir -p "$WORKSPACE_DIR"
  rsync -a --exclude='.git' "$FIX_WP/" "$WORKSPACE_DIR/"
  mkdir -p "$THEME_DIR" "$WORKSPACE_DIR/wp-content/plugins"
  rsync -a --exclude='node_modules' --exclude='.git' \
    "$REPO_ROOT/packages/integrations/test-integration-wordpress/" "$THEME_DIR/"
else
  THEME_REL="web/themes/custom/$THEME"
  THEME_DIR="$WORKSPACE_DIR/$THEME_REL"

  echo "Setting up workspace: $WORKSPACE_DIR"

  # Verify fixture is committed.
  [ -d "$FIX" ] || { echo "Missing $FIX — fixture not committed" >&2; exit 1; }

  # Ensure the fixture's gitignored composer tree is materialized (deterministic, once).
  "$REPO_ROOT/scripts/prepare-drupal-fixture.sh"

  # Clone the committed Drupal fixture into a fresh workspace.
  rm -rf "$WORKSPACE_DIR"
  mkdir -p "$WORKSPACE_DIR"
  rsync -a --exclude='.git' "$FIX/" "$WORKSPACE_DIR/"

  # Drop the (separate) fixture theme into the Drupal docroot.
  mkdir -p "$THEME_DIR"
  rsync -a --exclude='node_modules' --exclude='.git' \
    "$REPO_ROOT/packages/integrations/test-integration-drupal/" \
    "$THEME_DIR/"

  # Generate the WORKSPACE-ROOT designbook.config.yml from the theme fixture's
  # config. The designbook CLI resolves everything from configDir (findConfig
  # walks UP from cwd), and sync-to targets the Drupal root (config/sync, drush,
  # ddev) — so the config must live at the workspace root, not the theme dir.
  # `designbook.home` stays pointed at the theme so DESIGNBOOK_DATA (data,
  # workflows, data-model) keeps its current physical location inside the theme.
  THEME_REL="$THEME_REL" \
  WORKSPACE_DIR="$WORKSPACE_DIR" \
  SRC_CONFIG="$REPO_ROOT/packages/integrations/test-integration-drupal/designbook.config.yml" \
  NODE_PATH="$REPO_ROOT/node_modules" \
  node -e '
    const fs = require("fs");
    const path = require("path");
    const yaml = require("js-yaml");
    const themeRel = process.env.THEME_REL;
    const cfg = yaml.load(fs.readFileSync(process.env.SRC_CONFIG, "utf8")) || {};

    cfg.designbook = cfg.designbook || {};
    cfg.designbook.home = themeRel;

    cfg.dirs = cfg.dirs || {};
    if (cfg.dirs.components) cfg.dirs.components = path.join(themeRel, cfg.dirs.components);
    cfg.dirs.css = cfg.dirs.css || {};
    if (cfg.dirs.css.tokens) cfg.dirs.css.tokens = path.join(themeRel, cfg.dirs.css.tokens);
    if (cfg.dirs.css.themes) cfg.dirs.css.themes = path.join(themeRel, cfg.dirs.css.themes);

    cfg.css = cfg.css || {};
    if (cfg.css.app) cfg.css.app = path.join(themeRel, cfg.css.app);

    cfg.component = cfg.component || {};
    if (cfg.component.src) cfg.component.src = path.join(themeRel, cfg.component.src);

    fs.writeFileSync(
      path.join(process.env.WORKSPACE_DIR, "designbook.config.yml"),
      yaml.dump(cfg, { lineWidth: -1 })
    );
  '
  # The theme dir must NOT keep its own config — findConfig walking up from the
  # theme would otherwise find this one first and shadow the root config.
  rm -f "$THEME_DIR/designbook.config.yml"

  # init-worktree: give this workspace its own ddev project via a gitignored
  # config.local.yaml overlay (worktree-namespaced), NOT by mutating the committed
  # .ddev/config.yaml with `ddev config`. config.local.yaml is ddev-gitignored and
  # merges OVER config.yaml, so it overrides only the project name while type
  # (drupal11) and docroot (web) stay as the copied fixture config declares them.
  #
  # Why an overlay, not `ddev config --project-name`: the workspace inherits the
  # fixture's committed name (designbook-drupal-fixture). Rewriting config.yaml in
  # place both dirties the copied fixture config and races ddev's global project
  # registry against the fixture dir (which prepare-drupal-fixture.sh registers
  # under dbfix-<WT_ID>), producing "name already used by another project" errors.
  # A per-worktree config.local.yaml keeps config.yaml pristine and gives each
  # worktree a distinct project so parallel worktrees never collide. DO NOT start it.
  mkdir -p "$WORKSPACE_DIR/.ddev"
  printf 'name: db-%s-%s\n' "$WT_ID" "$WORKSPACE_KEY" > "$WORKSPACE_DIR/.ddev/config.local.yaml"
fi

# Apply feature-flag overrides into the workspace-root designbook.config.yml.
# Note: this rewrites the YAML (comments are dropped) — only runs when flags
# are passed; a flag-less setup keeps the generated config verbatim.
if [ ${#FEATURE_ARGS[@]} -gt 0 ]; then
  CONFIG_FILE="$WORKSPACE_DIR/designbook.config.yml" \
  FEATURE_PAIRS="${FEATURE_ARGS[*]}" \
  NODE_PATH="$REPO_ROOT/node_modules" \
  node -e '
    const fs = require("fs");
    const yaml = require("js-yaml");
    const file = process.env.CONFIG_FILE;
    const cfg = (fs.existsSync(file) ? yaml.load(fs.readFileSync(file, "utf8")) : {}) || {};
    cfg.features = cfg.features || {};
    const truthy = new Set(["on", "1", "true", "yes"]);
    const falsy = new Set(["off", "0", "false", "no"]);
    for (const pair of (process.env.FEATURE_PAIRS || "").split(/\s+/).filter(Boolean)) {
      const i = pair.indexOf("=");
      const k = i === -1 ? pair : pair.slice(0, i);
      const v = (i === -1 ? "true" : pair.slice(i + 1)).toLowerCase();
      if (truthy.has(v)) cfg.features[k] = true;
      else if (falsy.has(v)) cfg.features[k] = false;
      else { console.error(`Invalid feature value in "${pair}" (use on/off)`); process.exit(1); }
    }
    fs.writeFileSync(file, yaml.dump(cfg, { lineWidth: -1 }));
    console.log("Applied feature flags:", JSON.stringify(cfg.features));
  '
fi

# Copy agent directories into the WORKSPACE ROOT (not the theme) so the CLI
# and every agent (Claude, Cursor, Codex) can resolve skills and commands from
# where designbook.config.yml now lives.
# The skills/commands inside .claude, .cursor and .codex are themselves relative
# symlinks into .agents, so .agents must also be present alongside them.
cp -a "$REPO_ROOT/.agents" "$WORKSPACE_DIR/.agents"
cp -a "$REPO_ROOT/.claude" "$WORKSPACE_DIR/.claude"
cp -a "$REPO_ROOT/.cursor" "$WORKSPACE_DIR/.cursor"
cp -a "$REPO_ROOT/.codex" "$WORKSPACE_DIR/.codex"

# Shipped skills load from the linked addon package (dist/skills), as in a real
# install; the workspace keeps only the entry skill and repo dev skills.
for skill in designbook designbook-drupal designbook-vue designbook-css-tailwind designbook-stitch designbook-wordpress designbook-figma; do
  rm -rf "$WORKSPACE_DIR/.agents/skills/$skill"
done
cp -a "$REPO_ROOT/plugins/designbook-entry" "$WORKSPACE_DIR/.agents/skills/designbook-entry"

# No theme-dir .agents symlink is needed: debo-test drives workflow CLI commands
# from the WORKSPACE ROOT (where designbook.config.yml lives). Storybook still
# runs from the theme dir. resolveSkillsRoot walks UP from the config dir and
# finds the copied skills at the workspace root. Later source edits do not alter
# an already provisioned run's instruction inputs.

# Initialize git repo in the theme dir (where Storybook runs from).
cd "$THEME_DIR"
git init
git config user.email "workspace@designbook.local"
git config user.name "Designbook Workspace"
git add .
git commit -m "init: $(basename "$THEME_DIR") workspace"

# Build the local addon so dist/ is current before the workspace install.
# Always build (deterministic beats fast) — tsup is fast and avoids stale-dist
# bugs when new CLI features exist only in source.
echo "Building storybook-addon-designbook..."
(cd "$REPO_ROOT/packages/storybook-addon-designbook" && pnpm run build)

# Install dependencies in the theme dir.
# workspaces/*/web/themes/custom/* is a pnpm workspace member, so this resolves
# workspace:* deps (e.g. storybook-addon-designbook) against the monorepo.
# An explicit --into path may live outside the monorepo. In that layout pnpm
# cannot resolve workspace:*; rewrite the disposable workspace package to a
# local link before installing. The fixture's committed package stays unchanged
# because this happens after the initial theme commit.
#   --no-frozen-lockfile: a fresh workspace name is not yet in pnpm-lock.yaml; the
#     lockfile MUST be allowed to update (frozen is the default under CI=true and
#     would abort with ERR_PNPM_OUTDATED_LOCKFILE).
#   --config.confirmModulesPurge=false: a public-hoist-pattern diff in a stale
#     root node_modules otherwise triggers an interactive purge prompt that hangs
#     in a non-TTY script, leaving deps unlinked (e.g. @tailwindcss/vite missing →
#     Storybook fails to boot).
case "$WORKSPACE_DIR" in
  "$REPO_ROOT"/workspaces/*) ;;
  *)
    PACKAGE_FILE="$THEME_DIR/package.json" \
    ADDON_DIR="$REPO_ROOT/packages/storybook-addon-designbook" \
    NODE_PATH="$REPO_ROOT/node_modules" \
    node -e '
      const fs = require("fs");
      const file = process.env.PACKAGE_FILE;
      const pkg = JSON.parse(fs.readFileSync(file, "utf8"));
      for (const section of ["dependencies", "devDependencies", "optionalDependencies"]) {
        if (pkg[section]?.["storybook-addon-designbook"] === "workspace:*") {
          pkg[section]["storybook-addon-designbook"] = `link:${process.env.ADDON_DIR}`;
        }
      }
      fs.writeFileSync(file, `${JSON.stringify(pkg, null, 4)}\n`);
    '
    # External workspaces are discovered as their own pnpm workspace. Explicitly
    # allow the native build steps needed by Storybook and its watcher.
    if [ "$BACKEND" = "none" ]; then
      PNPM_WS_PACKAGE="."
    else
      PNPM_WS_PACKAGE="$THEME_REL"
    fi
    cat > "$WORKSPACE_DIR/pnpm-workspace.yaml" <<EOF
packages:
  - $PNPM_WS_PACKAGE
allowBuilds:
  "@parcel/watcher": true
  esbuild: true
EOF
    ;;
esac
pnpm install --no-frozen-lockfile --config.confirmModulesPurge=false

# Link the LOCAL addon build into the theme workspace so that
# `npx storybook-addon-designbook` resolves the repo dist instead of falling
# back to the registry/cache.
#
# Use `link:` (symlink), NOT `file:` (hard copy). A `file:` dep is copied into
# node_modules/.pnpm/storybook-addon-designbook@file+.../, so a later
# `pnpm run build` in the package does NOT propagate to the workspace — the
# workspace keeps running the stale copy. That staleness is a silent footgun:
# a fixed-and-rebuilt addon looks "still broken" in the workspace, which sends
# you chasing the wrong cause. `link:` symlinks the package dir instead, so
# every rebuild is picked up immediately (the build at the top of this script
# keeps dist current; the vite watcher already ignores the symlinked tree).
echo "Linking local storybook-addon-designbook..."
# backend: none workspaces declare a single-package pnpm-workspace.yaml
# ("packages: - .") so `allowBuilds` applies; that makes the workspace root
# and the only package the same directory, and pnpm then treats `pnpm add`
# there as "adding to the workspace root", which requires -w outside a TTY.
ADD_FLAGS=()
[ "$BACKEND" = "none" ] && ADD_FLAGS+=(-w)
pnpm add -D "${ADD_FLAGS[@]}" "link:$REPO_ROOT/packages/storybook-addon-designbook"

# Skills call `designbook <command>`; the debo-test provider puts <workspace>/.bin on PATH.
mkdir -p "$WORKSPACE_DIR/.bin"
ln -sfn "$REPO_ROOT/packages/designbook/bin/designbook.js" "$WORKSPACE_DIR/.bin/designbook"

if [ "$BACKEND" = "none" ]; then
  # backend: none has no separate driver/theme split — the workspace root IS
  # the Storybook app, so its own package.json (already installed above) is
  # the only one. No second driver package.json/pnpm install.
  echo ""
  echo "✓ Workspace ready (backend: none, no Drupal/ddev)"
  echo ""
  echo "  Workspace root : $WORKSPACE_DIR"
  echo ""
  echo "designbook.config.yml is written by setup-test.sh once a suite/case is"
  echo "layered on top. Run designbook CLI commands and Storybook both from:"
  echo "  cd $WORKSPACE_DIR"
  echo "  designbook <command>   (or $WORKSPACE_DIR/.bin/designbook)"
  echo "  npx storybook dev"
  exit 0
fi

# The driver runs from the workspace root containing designbook.config.yml.
# Give that directory its own local CLI and delegate Storybook builds to the theme.
WORKSPACE_DIR="$WORKSPACE_DIR" THEME_REL="$THEME_REL" ADDON_DIR="$REPO_ROOT/packages/storybook-addon-designbook" \
node -e '
  const fs = require("fs");
  const path = require("path");
  fs.writeFileSync(path.join(process.env.WORKSPACE_DIR, "package.json"), JSON.stringify({
    name: "designbook-test-workspace",
    private: true,
    scripts: { "build-storybook": `pnpm --dir ${process.env.THEME_REL} build-storybook` },
    devDependencies: { "storybook-addon-designbook": `link:${process.env.ADDON_DIR}` }
  }, null, 2) + "\n");
'
(cd "$WORKSPACE_DIR" && pnpm install --no-frozen-lockfile --config.confirmModulesPurge=false)

if [ "$BACKEND" = "wordpress" ]; then
  echo ""
  echo "✓ Workspace ready (WordPress layout, ddev NOT started)"
  echo "  Workspace root : $WORKSPACE_DIR"
  echo "  Theme dir      : $THEME_DIR"
  echo "To boot WordPress: ./scripts/start-wordpress-workspace.sh ${WORKSPACE_DIR_OVERRIDE:+--workspace }${WORKSPACE_DIR_OVERRIDE:-$WORKSPACE_NAME}"
  exit 0
fi

echo ""
echo "✓ Workspace ready (Drupal layout, ddev NOT started)"
echo ""
echo "  Workspace root : $WORKSPACE_DIR"
echo "  Theme dir      : $THEME_DIR"
echo ""
echo "designbook.config.yml lives at the workspace root — run designbook CLI"
echo "commands (including sync-to) from there:"
echo "  cd $WORKSPACE_DIR"
echo "  npx storybook-addon-designbook <command>"
echo "  # or directly: node $REPO_ROOT/packages/storybook-addon-designbook/dist/cli.js <command>"
echo ""
echo "Storybook itself still runs from the theme dir:"
echo "  cd $THEME_DIR && npx storybook dev"
echo ""
echo "To boot Drupal for sync/verify:"
if [ -n "$WORKSPACE_DIR_OVERRIDE" ]; then
  echo "  ./scripts/start-drupal-workspace.sh --workspace $WORKSPACE_DIR"
else
  echo "  ./scripts/start-drupal-workspace.sh $WORKSPACE_NAME"
fi
