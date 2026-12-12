---
trigger:
  steps: [write-config]
filter:
  backend: drupal
---

# Blueprint: Drupal designbook.config.yml

A starting point for the `designbook.config.yml` written into the theme root.
Substitute `__NAMESPACE__` with the resolved theme machine name.

```yaml
backend: drupal
frameworks:
  component: sdc
  css: css
designbook:
  cmd: npx storybook dev
  home: .
dirs:
  components: components
  css:
    tokens: css/tokens
    themes: css/themes
css:
  app: css/app.src.css
component:
  namespace: '__NAMESPACE__'
  src: components
extensions:
  - id: drupal
    skill: designbook-drupal
# Config-sync directory (sync-to output root), relative to this config's directory (the
# theme root) — resolves to <docroot>/sites/default/files/sync.
sync_target_dir: ../../../sites/default/files/sync
# Backend command strings — interpolated as {{ backend_cmd.* }} by sync tasks.
# Core runs these opaquely; no drush/Drupal knowledge lives in core.
# Both commands are provided by the designbook module, published to drupal.org
# (drupal/designbook, https://www.drupal.org/project/designbook, 1.x) and required
# like any other contrib module.
backend_cmd:
  cmd: "ddev drush"
  schema_cmd: "ddev drush designbook:config-schema"   # prints JSON Schema for a config name; append config name
  ui_pattern_cmd: "ddev drush designbook:ui-pattern"  # emits the whole ui_patterns block (component_id, variant_id, props, slots) as JSON; append '<set>:<component>' --props=<json ComponentNode props/slots>
  import: "ddev drush config:import --partial -y --source=/var/www/html/web/sites/default/files/sync"  # container path is the in-container view of the host sync_target_dir that transform's YAML lands in
  exists_cmd: "sh -c 'ddev drush config:get \"$(basename \"$1\" .yml)\"' --"  # exit 0 iff the unit's config object already exists; the intake existence filter appends the unit's absolute output path.
  # Scene branch (scene sync) only — the page URL of the synced page. page_url_cmd is a
  # SUBSTITUTION template ({scene}, like renderUrlCommand's {config_id}); it resolves the URL
  # from the page's config-derived identity (no content uuid — a Scene sync creates no content).
  # Plain drush eval — no custom module needed. This LAYOUT-BUILDER example resolves the page
  # bundle's canonical entity; it assumes the scene id equals the page bundle machine name. A
  # project whose scene id differs supplies a command that maps scene → page bundle first. For a
  # DISPLAY-BUILDER (canvas) page, replace this with a command that prints the page's page_layout
  # config route instead (there is no node to query).
  page_url_cmd: "ddev drush eval \"\\$ids=\\Drupal::entityQuery('node')->accessCheck(FALSE)->condition('type','{scene}')->range(0,1)->execute(); print \\$ids ? \\Drupal::entityTypeManager()->getStorage('node')->load(reset(\\$ids))->toUrl('canonical',['absolute'=>TRUE])->toString() : '';\""  # config-derived canonical URL of the synced Layout-Builder page; prints empty when no canonical entity exists yet.
```

There is no `designbook.url`. Storybook is always started via `debosh storybook start`,
which assigns a free port and records it in `$DESIGNBOOK_DATA/storybook.json`; every
consumer reads the live URL from `debosh storybook status`. The `storybook` script in
`package.json` needs no fixed `-p` port.

The chosen CSS framework's rules may update `frameworks.css` and append to
`extensions`.

`css.app` declares where the application CSS entry point will live; the file itself is
created later (by a CSS-framework rule or the css-generate workflow) — do not create it
during install for plain CSS.

## backend_cmd — data for sync task interpolation

The `backend_cmd` block is **data only** — its values are consumed as
`{{ backend_cmd.cmd }}`, `{{ backend_cmd.schema_cmd }}`, `{{ backend_cmd.ui_pattern_cmd }}`,
, `{{ backend_cmd.import }}`, and `{{ backend_cmd.exists_cmd }}`
by sync and data-mapping tasks. Core runs the resulting command strings opaquely: no drush or
Drupal knowledge lives in core.

Container variant: when Node runs in the ddev web container (`cli.exec: "ddev exec --raw -d
/var/www/html/<theme path>"`), values the CLI itself runs inside that container (`cmd:`
validators and prepare commands, e.g. `schema_cmd`) call `drush`. Values the agent runs in its
host shell (`import`, `exists_cmd`, `page_url_cmd`, `ui_pattern_cmd`) keep `ddev drush`.

sync-to task params declare `resolve: backend_cmd` so intake freezes this block from
config into the plan automatically — drivers do not re-pass `backend_cmd` in params unless overriding.

`schema_cmd` calls `designbook:config-schema <config_name>` → JSON Schema on stdout,
exit 0. `ui_pattern_cmd` calls
`designbook:ui-pattern '<set>:<component>' --props=<json>` → the whole `ui_patterns` block
(`component_id`, `variant_id`, `props`, `slots`) as JSON on stdout, exit 0; it is the source of
truth for the Drupal-registry half of the UI Patterns 2 mapping (see the `ui-patterns`
data-mapping blueprint). `schema_cmd` is implemented in the `designbook` module;
`ui_pattern_cmd` in its `designbook_ui_patterns` submodule (which depends on `ui_patterns` 2.x).
All are published to drupal.org as `drupal/designbook`
(https://www.drupal.org/project/designbook, 1.x) and required like any other contrib module.

`import` is a complete, ready-to-run command that applies the config-sync directory to
the live backend. `write-config`'s YAML lands host-side at the resolved
`sync_target_dir`; `import` targets that same directory from the backend's own vantage
point (e.g. a ddev container sees the host `<workspace>/web/sites/default/files/sync`
at `/var/www/html/web/sites/default/files/sync`) — same physical files, two path views.

`exists_cmd` maps the unit's output path back to its config name and calls `config:get` →
exit 0 when the config object already exists in the live backend, non-zero when it is absent.
The sync-to intake runs it once per candidate unit to decide whether to keep or drop that unit —
this is how the sync workflow skips config that already exists (core view modes,
previously-synced bundles/fields, environment-provided config) without any data-model markers or
pre-seeding. `sync_rewrite_generated` stays unset: the live config is the source, so existing
config is never rewritten.

`page_url_cmd` is used only by a scene-branch sync (it is absent from a config-only project).
It is a **substitution template** — the `{scene}` placeholder is replaced with the scene id
before running (the same mechanism `renderUrlCommand` uses for `{config_id}`), so it works as a
plain `drush eval` without a custom module. It resolves the synced page's URL from the page's
**config-derived identity** (Layout Builder: the canonical URL of the page bundle's entity;
Display Builder: the `page_layout` config route) — never a content uuid, because a Scene sync
creates no content. The Layout-Builder example above resolves the page **bundle**; it assumes the
scene id equals the page bundle machine name — a project where they differ supplies a command that
maps scene → page bundle, and a canvas project supplies the `page_layout`-route form. The command
prints empty (rather than erroring) when the page's canonical entity does not exist yet, so
`sync-to`'s outtake can omit `page_url` gracefully on a first run. No Drupal knowledge lives in
core — this is an opaque command string in project config.
