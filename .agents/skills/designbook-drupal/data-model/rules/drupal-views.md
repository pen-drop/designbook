---
trigger:
  domain: data-model
  paths: ['$DESIGNBOOK_DATA/data-model.yml']
filter:
  backend: drupal
---

# Rule: Drupal Views Config Entities

`view` is a config entity type (defined in `entity-types/view.md`). Base fields and placement are defined there.

## Rules

- Set `view_modes.default.builder` to the view's build form, resolved by the view build-form matrix; the listed rows render through their row bundle's view mode, never through the view's template
- `rows` is generated at sample data time — do NOT set row values in the data model
