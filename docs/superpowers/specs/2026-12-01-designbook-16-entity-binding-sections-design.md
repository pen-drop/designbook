# DESIGNBOOK-16 — Entity-binding sections: several nodes, literal slots, conditions, related records

## Intent

Real entity view modes (bakers.build `bb_run.overlay`, `bb_run.full`, `bb_ticket.full`,
`bb_comment.teaser`) cannot be written as entity-binding mappings today. `compilePlannedMapping`
always emits one wrapping node, so these hand-written mappings fail `plan build` / `plan done`
with "mapping AST does not match the declared bindings". The consumer wants to build them through
Designbook plans.

## Goals

- An entity-binding mapping can declare (1) several ordered top-level nodes, (2) literal slot
  content, (3) a presence condition with an optional fallback node, (4) related records without a
  real reference field.
- Every form compiles deterministically; `plan done` AST-compares as today.
- Existing bindings compile byte-identically.

## Non-goals / anti-goals

- No query language in bindings (filter, sort, limit over pools). Related records are data in the
  sample record, not a computed selection.
- No raw-JSONata escape hatch: anything not compiled from bindings stays unverifiable.
- Computed tones, glyphs and formatted strings stay design-only sample fields.
- No release tagging (ship ticket), no consumer-repo changes, no DESIGNBOOK-6 reuse fix.
- Anti-goal: any change to the compile of an existing mapping.

## Approaches

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | Declarative extensions of the existing binding model: `nodes` list, literal `slots`, `when` / `fallback`, `design_only` data-model fields | Small additions, reuses the `$map`/`$lookup` and wrap compilers; related records are sample data, not derived | **Chosen** |
| B | Per-mapping raw JSONata, verified only by evaluating samples | Expresses anything; loses the deterministic compile and the AST check the ticket relies on | Rejected |
| C | Declared relation (reverse lookup with filter/sort/limit compiled to `$filter` over an inlined pool) | Derives "newest summary comment" exactly; needs a mini query language, and Drupal sync cannot express it either | Rejected |

Chosen by the run under the `auto` label (technical decision): A is the smallest change that covers
all four structures and keeps the AST check meaningful.

## Design

### 1. Several top-level nodes — `nodes`

A map-entity task (and a `CompositionMappingSnapshot`) may give `nodes` instead of
`component` + `bindings`; they are mutually exclusive. Each node:

```yaml
nodes:
  - component: ns:hero              # required, contract must exist
    props: { tone: info, title: { field: field_title } }   # optional, literal or { field, path? }
    slots: { heading: Origin }      # optional, literal strings
    bindings: [ … ]                 # optional, today's binding shape
    when: { field: field_error }    # optional presence condition
    fallback: { component: ns:empty-state, props: { message: "No errors" } }  # optional, needs when
```

Compile: the same `( $fields := $; [ … ] )` wrapper; the array holds one node object per entry in
order, joined by `,\n    `. Node object text is exactly today's single-node text; node `props`
come before binding props, node `slots` before binding slots. The legacy form is normalised to a
single node and therefore compiles byte-identically.

### 2. Literal slot content

- Node level: `slots: { <slot>: "<string>" }`.
- Wrap level: `wrap.slots: { <slot>: "<string>" }`, emitted before the binding's `wrap.slot`
  target inside `"slots": { … }`.
- Values are strings only. A slot that is both literal and bound is rejected.

### 3. Conditional presence and fallback

- Node `when: { field, path? }` compiles to `$boolean(<access>) ? <node>` and, with `fallback`,
  `… : <fallback>`. JSONata drops an undefined array item, so an absent section disappears
  (verified: `[ {a}, false ? {b} ]` → `[{a}]`).
- Slot binding `fallback: <literal node>` compiles its slot value/item to
  `$boolean(<field access>) ? <item> : <fallback>`; the condition is the binding's own field. Not
  allowed on prop bindings.
- A literal node (`fallback`) is `{ component, props?, slots? }` with literal values only, emitted
  one-line like a wrap node: `{ "component": X, "props": { … }, "slots": { … } }`.
- Empty means `$boolean` false: missing, null, `""`, `[]`, `{}`, `false`, `0`.

### 4. Related records — `design_only` fields

A data-model field may set `design_only: true`. To the compiler and validator it is an ordinary
field (a `reference` one uses the existing `$map`/`$lookup` slot template; a string one holds a
computed label). Its sample value carries the related ids ("newest summary comment", "the N runs")
or the precomputed string. `sync-to` never exports it: no `field.storage.*`, `field.field.*`,
display placement or content value (Drupal sync-units rule + a data-mapping rule, mirroring the
`_formatted` companion rule).

### Validation (`plan build`)

`deriveComposition` normalises every mapping to `nodes` and checks each node like today's single
component, plus: `nodes` excludes `component`/`bindings`; `nodes` non-empty; node/wrap/fallback
literal props match the contract; literal slots exist and are strings; no literal/bound slot
collision; `when.field` is declared; node `fallback` needs `when`; binding `fallback` needs a slot.
Errors use the `nodes[i].…` path prefix.

### `plan done`

AST comparison is unchanged. The per-record evaluation checks (component, prop, lone reference
slot) run only for a single node without `when`; bindings with `fallback` are skipped by the lone
reference check. Other forms are pinned by the AST comparison, and evaluation errors still fail.

### Composition tree

Legacy mappings render unchanged. A `nodes` mapping renders its entity node with one `component`
child per node, each carrying its binding nodes.

## Constraints

- Project policy: no migration or compatibility code for on-disk artifacts.
- Skill files under `.agents/skills/designbook*/` are edited with `designbook-skill-creator` loaded.
- `pnpm check` passes; runtime skill change needs a `debo-test` fixture run.

## Left to the builder

Helper names and file-internal structure, error message wording beyond the listed conditions,
fixture names.
