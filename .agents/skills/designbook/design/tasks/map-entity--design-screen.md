---
title: >-
  Map Entity: {{ mapping.entity_type }}.{{ mapping.bundle }}.{{ mapping.mode_kind = 'form' ? mapping.form_mode
  : mapping.view_mode }}
trigger:
  steps:
    - design-screen:map-entity
    - design-entity:map-entity
    - design-component:map-entity
    - design-shell:map-entity
domain:
  - data-mapping
params:
  type: object
  required:
    - mapping
    - data_model
  properties:
    mapping:
      type: object
      $ref: ../schemas.yml#/EntityMapping
    data_model:
      path: $DESIGNBOOK_DATA/data-model.yml
      workflow: debo-data-model
      type: object
    component:
      type: string
      description: >
        Qualified target component ID (`namespace:name`) for an entity-binding mapping.
        Omitted when the mapped bundle carries a `component_tree` field — that tree
        is the composition, passed through from sample records.
      examples: [test_integration_vue:signage]
    bindings:
      type: array
      description: >
        Field-to-prop and field-to-slot bindings for the target component.
        Empty or omitted when the mapped bundle carries a `component_tree` field.
      items:
        $ref: ../schemas.yml#/MappingBinding
    nodes:
      type: array
      description: >
        Ordered top-level nodes of an entity-binding mapping, given instead of `component` and
        `bindings`: several sections, literal slot content, and conditional nodes with a fallback.
      items:
        $ref: ../schemas.yml#/MappingNode
result:
  type: object
  required:
    - entity-mapping
  properties:
    entity-mapping:
      path: >-
        $DESIGNBOOK_DATA/{{ mapping.mode_kind = 'form' ? 'form-mapping' : 'entity-mapping' }}/{{
        mapping.entity_type }}.{{ mapping.bundle }}.{{ mapping.mode_kind = 'form' ? mapping.form_mode :
        mapping.view_mode }}.jsonata
      validators:
        - entity-mapping
---

# Map Entity

Produce the complete mapping expression for the one entity type, bundle and mode selected by `mapping`. An entity-binding mapping targets `component` and binds exactly the listed `bindings`, or renders the listed `nodes` in order. A mapping whose bundle has a `component_tree` field passes that field through from the sample records. Apply the requested field-output delta to the existing expression when present, preserving unrelated assignments and references.

Retain other view/form modes, bundles, model/display settings and sample records. Any necessary model, sample or consumer changes are separate outputs/tasks declared by intake. Reuse components that already satisfy the mapping.

Completion: the selected mapping expresses the requested delta. Entity-binding mappings bind exactly the declared fields; `component_tree` mappings evaluate to the sealed sample tree. All preserved assignments remain equivalent. The saved definition includes the standalone preview and concrete mapped-field browser observations.
