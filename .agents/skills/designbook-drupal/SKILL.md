---
name: designbook-drupal
disable-model-invocation: true
user-invocable: false
description: Unified Drupal/SDC skill root. Contains all Drupal-backend and SDC-framework content organized by concern.
---

# Designbook — Drupal

Unified skill root for all Drupal-specific and SDC-framework content. Sub-directories are organized by concern: data model conventions, data mapping, sample data generation, and SDC component creation.

## Data Model

Rules and resources for Drupal-compatible data model creation (`when: backend: drupal`).

- [data-model/rules/conventions.md](data-model/rules/conventions.md) — Entity mapping, `composition` per bundle, `field_` prefix convention
- [data-model/rules/canvas.md](data-model/rules/canvas.md) — Canvas-specific data model rules
- [data-model/rules/layout-builder.md](data-model/rules/layout-builder.md) — Layout Builder data model rules

## Data Mapping

Rules and resources for mapping Drupal fields to component props in the `map-entity` stage (`when: backend: drupal`).

- [data-mapping/blueprints/entity-binding.md](data-mapping/blueprints/entity-binding.md) — Blueprint for `builder: entity-binding`; generates JSONata mapping Drupal fields to `ComponentNode[]` (`frameworks.component: sdc`)
- [data-mapping/blueprints/ui-patterns.md](data-mapping/blueprints/ui-patterns.md), [list-binding.md](data-mapping/blueprints/list-binding.md), [layout-builder-display.md](data-mapping/blueprints/layout-builder-display.md), [theme.md](data-mapping/blueprints/theme.md), [pager.md](data-mapping/blueprints/pager.md) — SDC/UI-Patterns mapping and display-config blueprints (`frameworks.component: sdc`)
- [data-mapping/rules/image-fields.md](data-mapping/rules/image-fields.md) — Hard constraints for image and reference field mapping
- [data-mapping/rules/field-cardinality.md](data-mapping/rules/field-cardinality.md) — Cardinality boundary: multi-value fields render as field-level collections; single-value fields may be unwrapped
- [data-mapping/rules/formatted-companion.md](data-mapping/rules/formatted-companion.md) — A `<field>_formatted` sample-data companion never becomes Drupal config or content
- [data-mapping/rules/design-only-field.md](data-mapping/rules/design-only-field.md) — A `design_only` data-model field never becomes Drupal config or content
- [data-mapping/blueprints/canvas.md](data-mapping/blueprints/canvas.md) — Canvas-specific mapping blueprint
- [data-mapping/blueprints/layout-builder.md](data-mapping/blueprints/layout-builder.md) — Layout Builder mapping blueprint
- [data-mapping/resources/field-mapping.md](data-mapping/resources/field-mapping.md) — Drupal field type → component mapping guide

## Sample Data

Rules for generating Drupal-compatible sample data (`when: backend: drupal`).

- [sample-data/rules/sample-canvas.md](sample-data/rules/sample-canvas.md) — Sample data rules for Canvas
- [sample-data/rules/sample-layout-builder.md](sample-data/rules/sample-layout-builder.md) — Sample data rules for Layout Builder
- [sample-data/rules/sample-formatted-text.md](sample-data/rules/sample-formatted-text.md) — Sample formatted text field data
- [sample-data/rules/sample-image.md](sample-data/rules/sample-image.md) — Sample image field data
- [sample-data/rules/sample-link.md](sample-data/rules/sample-link.md) — Sample link field data

## Components

Rules, tasks, and blueprints for creating Drupal SDC components (`when: frameworks.component: sdc`).

- [components/schemas.yml](components/schemas.yml) — `SdcComponent` / `SdcStory` / `SdcStoryNode` / `SdcTemplate` — naming, slot rules, YAML quoting, variants, placeholder images, Twig conventions (single source)
- [components/tasks/write-component.md](components/tasks/write-component.md) — Complete SDC artifacts for a selected component and requested delta
- [components/rules/sdc-components.md](components/rules/sdc-components.md) — Constraints for `.component.yml`, `.twig`, `.story.yml` (global naming + per-file-type rules)
- [components/rules/reference-field-semantics.md](components/rules/reference-field-semantics.md) — Prevents raw field values, placeholder links, and duplicate action fields from leaking into reference-derived component markup
- [components/rules/layout-constraints.md](components/rules/layout-constraints.md) — Layout component constraints

## Blueprints

Layout component blueprints with tokens, props/slots summary (`when: steps: [write-component]`).

- [blueprints/container.md](blueprints/container.md) — Universal structural wrapper (max-width, padding, header, background)
- [blueprints/grid.md](blueprints/grid.md) — Responsive column grid layout
- [blueprints/section.md](blueprints/section.md) — Layout Builder adapter (container + grid + column slots)

## Install

Backend-specific install rules and blueprints, loaded by the core install workflow
(`designbook/skills/install/workflows/install.md`) when their `trigger.steps` match and
`filter: backend: drupal` passes.

- [install/rules/detect-drupal.md](install/rules/detect-drupal.md) — `detect-backend` match (composer `drupal/core*`) + docroot resolution
- [install/rules/find-theme.md](install/rules/find-theme.md) — `find-target`: theme scan, choose/scaffold → target_dir + namespace
- [install/blueprints/designbook-config.md](install/blueprints/designbook-config.md) — `write-config`: the designbook.config.yml YAML starting point
- [install/blueprints/storybook-setup.md](install/blueprints/storybook-setup.md) — `setup-storybook`: fresh vs extend, deps, template copy
- [install/templates/](install/templates/) — `.storybook/` file templates
