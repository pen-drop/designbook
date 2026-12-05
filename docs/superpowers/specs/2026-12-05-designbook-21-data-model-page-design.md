# DESIGNBOOK-21 — Data model page: missing references, filters, config view

## Intent

A designer opens Storybook › Foundation › Data Model to understand the model. Today the page
hides problems: some references never show up, the filter can only toggle content types, and
config entities are invisible. After this change, every reference either appears as a link or is
listed with the reason it can't be drawn, the model can be narrowed by type, bundle and text,
and config gets its own view, cleanly separated from content.

## Findings: when references go missing

Probed by running `buildDataModelGraph` (`origin/next` 7fa31bd) over every `fixtures/**/data-model.yml`:

| # | Case | Seen in | Today |
|---|---|---|---|
| R1 | Reference field with no `settings` / no `target_type` | `drupal-stitch/data-model` (`node.doc.field_topic`, `field_next`) | unresolved "incomplete target" |
| R2 | Target bundle not declared | `drupal-petshop/*` (`node.pet.field_media → media.image`) | unresolved "undeclared target" |
| R3 | `target_type` set, no bundle (Drupal: any bundle) | code | unresolved "incomplete target" |
| R4 | Target is a config entry (`target_type: view`) | code | unresolved "undeclared target" |
| R5 | One endpoint's type filtered out | code (`filterDataModelGraph`) | link silently dropped |
| R6 | Unresolved list rendered only under the graph view | code (`DeboDataModelGraph`) | cards view shows nothing |

R5 and R6 are why references "sometimes" vanish: the reason exists but is never shown.

## Goals (acceptance AC1–AC8, adjusted by the plan decisions below)

- AC1 one unit test per case R1–R5 in `src/__tests__/data-model-graph.test.ts`, real-shaped models.
- AC2 one "Unresolved references" list on the Content view (cards **and** graph), built from the
  **unfiltered** graph: source · field → target — reason. Nothing silently absent.
- AC3 (changed) config entries appear in a separate **Config** view, grouped by config type, with
  the type filter listing config types. A content→config reference is not a link; it is listed
  as unresolved with reason "config target" and a control that opens that config entry.
- AC4 narrowing by entity type, by bundle and by case-insensitive text search over type, bundle/id
  and title.
- AC5 one **Reset** control clears all filters (both scopes); filter state survives Storybook
  navigation (detail → back, tab remounts) the same way the type selection does today.
- AC6 a link whose other end is hidden by a filter stays drawn, ending in a dashed placeholder
  node labelled with the hidden node's id.
- AC7 `docs/get-started/preview.md` gains a "Data model page" section: Content/Config switch,
  filters and reset, placeholders, the unresolved list and its reasons.
- AC8 `pnpm check` passes.

## Non-goals / anti-goals

- No change to the data model schema or to workflows that write `data-model.yml`. The dual config
  shape (nested `config.view.<id>` for the renderer, flat `config['views.view.<id>']` Drupal
  config-object name for sync) is the integration's choice; cleaning it up is a follow-up ticket.
  The page shows both as declared.
- No references inside config, no config graph, no config→content edges (e.g. a view's `row`).
- No filters beyond type, bundle and search (no "only unresolved", no "used by a scene").
- Anti-goal: a reference that disappears without a trace, for any reason.

## Decisions (made with the requester at plan)

1. **Filter UI: chips + search.** A search input and a Reset button, then the existing type chip row,
   then a bundle chip row listing only bundles of the selected types. Reuses `FilterChip`.
2. **Content | Config switch**, global and next to Cards | Graph. Content = today's cards and graph
   plus filters and the unresolved list. Config = cards grouped by config type; the Cards | Graph
   switch is hidden there (no graph, no references).
3. **Flat dotted config keys show as declared.** A top-level `config` key containing a dot is one
   entry: type = text before the last dot, id = text after it (`views.view` / `landing_teasers`).
   Any other key is a config type whose children are entries (`view` / `landing_teasers`).
4. **No bundle → link to every declared bundle of `target_type`.** If that type declares no bundles,
   unresolved with reason "undeclared target type".
5. **Content→config reference → unresolved "config target"** with a control that switches to the
   Config view showing that entry (search set to the entry id). No config node in the content graph.
6. **Config detail: simple.** Clicking a config card opens a reduced detail: title, description,
   and the entry's other properties as a read-only key/value list (nested values as formatted text).

## Reasons (fixed vocabulary, shown verbatim)

| Reason | When |
|---|---|
| `no target type` | reference field without `settings.target_type` (R1) |
| `undeclared target type` | `target_type` is neither a content type nor a config type (R3 with no bundles, typos) |
| `undeclared target bundle` | `target_type.bundle` not declared under content (R2) |
| `config target` | `target_type` names a config type (R4) |

Precedence: no target type → `target_type` is a content type (no bundle: link to all its bundles;
else per bundle: link or undeclared target bundle) → `target_type` is a config type: config target
→ otherwise undeclared target type. A type name declared in both sections resolves as content.

## Shape of the work

- `data-model-graph.js` stays the pure core: `buildDataModelGraph` (content nodes, links,
  `unresolved` with the reasons above), `buildConfigEntries(data)` (flat list of
  `{ id, type, key, title, def }`, rule from decision 3), and `filterDataModelGraph(graph, filter)`
  with `filter = { types, hiddenBundles, query }` returning `{ nodes, links, ghosts }`: `ghosts` are
  hidden endpoints of links with one visible end. Search/bundle matching is a shared helper so the
  cards view and config view filter identically.
- `DeboDataModel.jsx` owns the session: `scope`, per-scope filter `{ types, hiddenBundles, query }`,
  layout, focus. As today, the whole session resets when the model contents change (AC5 asks only
  for navigation). Reset clears both scopes' filters and the focus. `resetDataModelLayout` (source
  Reload of unchanged data) restores the computed layout and keeps filters, as today.
- *(builder call)* The graph lays out the **full** content graph once per model; filters hide nodes
  in place instead of recomputing the layout, so typing a search never makes nodes jump. Ghosts
  are hidden endpoints drawn dashed at their usual position, non-interactive (tooltip "hidden by
  filter"). The remount key no longer includes the filter; "Fit" fits visible nodes and ghosts.
- The unresolved list moves out of `DeboDataModelGraph.jsx` into `DeboDataModel` so both content
  views show it.
- `DeboDataModelDetail.jsx` gets the reduced config variant. Config selection uses an id that cannot
  collide with content `type.bundle`, round-trips through the `debo-entity` URL state.

## Config view details *(builder calls, settled after the builder check)*

- Config filters: type chips and search only; no bundle row (entry ids are matched by search).
- Config entry title = `label || title || id`, description = `purpose || description` — real
  fixtures use `label`/`purpose`. Search matches type, id and title. The reduced detail lists every
  other property.
- A content→config reference yields one unresolved row per target bundle, like content targets;
  with no bundle, one row whose target is the config type.
- "Open config entry" switches to Config, clears the Config filters, and sets search to the entry id
  (or, with no bundle, shows only that config type).

## Left to the builder

Exact styling of ghosts and of the config cards (reuse `DeboCard`, badges); the config selection id
format; how the "open config entry" control looks; empty-state wording; test seams beyond the
required ones (UI tests live in `src/__tests__/data-model-graph-ui.test.ts`).
