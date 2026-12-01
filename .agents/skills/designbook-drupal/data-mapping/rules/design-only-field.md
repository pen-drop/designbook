---
trigger:
  domain: data-mapping
filter:
  backend: drupal
---

# Rule: Design-Only Field

A data-model field with `design_only: true` exists for design and sample data only — related
record ids or a precomputed label a mapping reads — never as a Drupal field.

## Constraints

- The export holds no `field.storage.*`, no `field.field.*`, no placement and no content value
  for a `design_only` field.
