# References in Storybook

A reference is a published set of captures of a source, such as a website or a Figma file. Designbook shows every reference in Storybook under **Designbook/References**. A story built from a reference links to it, and the reference links back to that story.

## Overview

Open **Designbook/References › Overview**. It has one row per reference:

- **Reference**: the source, for example `website: https://leando.de`, with the `<id>/<revision>` binding below it in small type.
- **Captured**: the subjects, views and states that were captured, and a link to the current revision.
- **Published**: when the current revision was published.
- **Approval**: `approved`, `pending`, `rejected`, `stale` or `none`.
- **Used by**: a link to each story bound to the current revision.

A reference that is not yet published, or that fails validation, shows its status and error in place of the source.

## Detail page

Each capture has its own page in the sidebar under `Designbook/References/<source>/Revision N/<subject · view · state>`. It shows the frozen capture image, then:

- **Subject**, **View**, **State**, **Source**, **Published** and **Approval**.
- **Covers**: the subject's locator, for example `css: app-site-header`. This is the part of the screen the capture shows.
- **Capture matrix**: links to the other captures of the same revision.
- **Used by**: a link to each story bound to this revision.
- **Identifiers**: the binding (`<id>/<revision>`), the capture file and the capture plan.

## Revisions

Capturing the same source again publishes a new revision. Revisions are numbered by publication time. The highest number is the **current** revision.

- The overview row shows the current revision. Older revisions are listed under it in a collapsed **History (n)** block, each with its number, date, approval and the stories still using it (`still used`).
- The sidebar keeps every valid published revision, so a story bound to an older revision can always open it. A revision whose capture is invalid is not listed.
- The detail page of an older revision shows `Revision 2 of 3` and a notice that links to the current revision.

## From a story to its reference

A story is bound to a reference by `reference: <id>/<revision>` in its `meta.yml`. Storybook reads that binding at runtime. Neither you nor a workflow has to add a link to the story.

Open the **Visual Compare** menu in the toolbar of a bound story. Its first entry is `Open reference — Revision N`. It opens:

1. The capture of the view, state and subject you selected in the menu.
2. If no capture matches that subject, the first capture of the selected view and state.
3. If nothing is selected, the revision's first capture.

If the story is bound to an older revision, the entry reads `Open reference — Revision 2 of 3 (newer revision exists)`. A story without a binding has no such entry.
