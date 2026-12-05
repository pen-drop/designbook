# Preview in Storybook

Start Storybook through the Designbook CLI and inspect the artifact the workflow wrote. The `sb` skill is a passthrough to these commands.

**You need:** a project with `designbook.config.yml`, generated stories or CSS, and Node available so `npx storybook-addon-designbook` can run.

1. Ask the agent to start Storybook, or run the CLI yourself.

**AI prompt**

```text
Start Designbook Storybook with npx storybook-addon-designbook storybook start.
Then run storybook status and tell me the URL.
```

**Shell**

```bash
npx storybook-addon-designbook storybook start
npx storybook-addon-designbook storybook status
```

`storybook start` starts the dev server as a daemon and exits when ready. `--port` is auto-detected when omitted. `--force` stops a previous daemon first.

2. Open the URL from `storybook status`. Find the story that matches the workflow result: a token visualization, a component, or a screen scene.

3. If the story looks stale, check daemon logs and restart:

```bash
npx storybook-addon-designbook storybook logs
npx storybook-addon-designbook storybook restart
```

`storybook check <story-url>` validates a story (staleness preflight, console-error scan, font check, optional behavior probe). Use it when a visual check needs a machine gate, not for first viewing.

**Done when:** `storybook status` reports a running daemon and you can see the workflow artifact in the Storybook UI.

Stop with `npx storybook-addon-designbook storybook stop`. Options for every child command: [storybook CLI](/advanced/cli/storybook).

## Data model page

The data model page shows `data-model.yml` in two scopes. Switch between them with **Content** | **Config**.

- **Content** lists every entity type and bundle. Switch between **Cards** and **Graph**. The graph draws one node per bundle and one link per reference field.
- **Config** lists config entries (for example `node_type` or `view_mode`) as cards grouped by type. There is no graph. Click a card to open its detail page.

Both scopes use the same filters, and each scope remembers its own:

- **Search entities** matches type, bundle (or key) and title.
- **Type chips** hide or show a whole entity type. **Bundle chips** (content only) hide single bundles.
- **Reset filters** restores all filters and the graph layout.

In the graph, the layout stays fixed while you filter. A hidden bundle that is still linked to a visible one stays as a ghost node labelled with its id, so links do not dangle. Config entities are never graph nodes.

A config card and its detail page use `label` (or `title`) as the title and `purpose` (or `description`) as the description. The detail page lists every other property in a read-only table.

### Unresolved references

Reference fields that cannot become a graph link are listed under **Unresolved references** below the content view, as `source · field → target — reason`:

- `no target type`: the field has no `settings.target_type`.
- `undeclared target type`: the target type is declared neither in `content` nor in `config`.
- `undeclared target bundle`: the target type is declared in `content`, but not the named bundle.
- `config target`: the target type is a config type, so there is no node to link to. Click **Open config entry** to jump to it in the Config scope.

For a Drupal project, continue on [Designbook for Drupal](/drupal/) to sync the previewed selection into configuration Drupal actually imports.
