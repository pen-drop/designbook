# References traceability in Storybook — design

## Intent

A designer opening Storybook cannot tell which reference a story was built from, what a capture
shows, or how one revision relates to the earlier ones. This change makes references traceable in
both directions: readable reference pages, a fixed policy for older revisions, and a link from every
bound story to its reference capture.

## Current state

- Binding: `stories/<storyId>/meta.yml` → `reference: <id>/<revision>`. It names a whole revision,
  not one capture (`scene-model/story-entity.ts`).
- `/__designbook/story/<storyId>` returns the binding, the reference elements and captures. The
  Visual Compare toolbar tool (`addon/components/VisualCompareTool.tsx`) already fetches it, and the
  pure `addon/visual-compare-menu.ts` turns that response into its menu.
- `tools/reference-library.ts` lists every revision under `references/<id>/<revision>/`. Published
  revisions are numbered by publication time; every one is a row in the overview and a sidebar
  group (`…/Revision N/<subject · view · state>`), one story per capture rendering `DeboReferencePage`.
  Old revisions stay on disk. There is no notion of a "current" revision.
- Real examples (fixtures): `drupal-web/design-shell` (website leando.de; subjects header and footer
  with locators `app-site-header`/`app-footer`; views sm and xl; state rest); `drupal-recipe/reference`
  (one capture). The overview shows each only as an id hash, a revision number and counts: no subjects,
  views, states or story names.

## Goals

- Overview row (AC-1): source, captured subjects, views and states, publication date, approval and
  bound stories as links. `<id>/<revision>` is shown small and monospaced, secondary.
- Detail page (AC-2): the same facts for one capture, plus which part of the screen it covers (the
  subject's locator, e.g. `css: app-site-header`), and bound stories as links. Identifiers (binding,
  capture path, capture plan) are in a secondary "Identifiers" block.
- Revision policy (AC-3), outdated marking, story link (AC-4), docs (AC-5).

## Non-goals

How references are captured or approved; Visual Compare overlay behaviour; data-model entity
references; migration of on-disk references (artifacts are disposable).

## Anti-goals

- A bound revision that becomes unreachable.
- A story link written into story markup or `meta.yml` by hand or by a generator; it is derived at
  runtime from the binding.

## Decisions (chosen by the developer)

1. **Older revisions as history.** The overview shows one row per reference id: its *current*
   revision is the highest-numbered published revision. Older revisions are listed under that row in a
   collapsed "History (n)" block. Each history line shows its revision number, date, approval and the
   stories still using it. The sidebar keeps every revision, so each bound revision stays reachable
   (AC-4).
   *Why:* old revisions stay on disk and stories can stay bound to them. Hiding nothing that a link
   needs is the least surprising choice, and it needs no indexer change.
   *Rejected:* "current only" leaves pages that are indexed but invisible in the overview. "Older only
   while bound" makes the indexer read story bindings and changes the sidebar whenever a binding changes.
2. **Story link in the Visual Compare menu.** The existing dropdown gets an entry at the top: "Open
   reference — Revision N". It opens the capture that matches the active view/state/region selection,
   or the revision's first capture when nothing is selected. A story without a binding shows no link
   (the menu keeps its "No reference bound" message).
   *Rejected:* a separate toolbar button (a second tool on the same endpoint); the Structure panel
   (only scene/entity stories have it).
3. **Outdated marking.** A story bound to a non-current revision shows its link as "Open reference —
   Revision 2 of 3 (newer revision exists)". The detail page of a non-current revision says
   "Revision 2 of 3", with a notice that links to the current revision's first capture.

## Approach

- A pure module `tools/reference-history.ts`, free of `node:` imports, so both the server and the
  preview JSX can use it: `groupByReference(entries)`.
- `reference-library.ts` adds two fields to each entry. `latest` holds the current revision's number,
  revision and first-capture story id. `subjects` holds each subject's id and locator.
- `/__designbook/story/<id>` adds `referenceEntry` (from `loadReferenceEntry`) to its payload.
  `visual-compare-menu.ts` gets a pure `referenceLink(story, selection)`, and the tool navigates with
  `api.selectStory`.
- The pages render from those fields. Docs: a new page `docs/get-started/references.md` in the manual
  sidebar after "Preview in Storybook".

## Left to the builder

Exact styling and table layout inside the existing `Debo*` UI components; wording of headings beyond
the copy fixed above.
