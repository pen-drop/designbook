/**
 * Result enforcement compares submitted map-entity / write-scene / sample
 * artifacts to the sealed composition contract before plan done completes.
 */
import { describe, it, expect } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { buildPlan, type TaskList } from '../plan-build.js';
import { planDigest, type Plan, type PlanTask } from '../plan-document.js';
import {
  compilePlannedMapping,
  validateCompositionResult,
  verifyReusedMappingSources,
} from '../plan-composition-result.js';
import {
  signageMeta,
  signageSections,
  withBadge,
  LIST_CELL,
  BADGE,
} from '../../__tests__/fixtures/plans/signage-meta.js';
import type { DesignbookConfig } from '../../shared/config.js';
import jsonata from 'jsonata';
import { deriveComposition, renderCompositionTree } from '../plan-composition.js';

const agents = resolve(process.cwd(), '../../.agents');
const vueOpts = {
  agentsDir: agents,
  config: {
    data: '/tmp/plan-composition-result',
    technology: 'html',
    backend: 'none',
    'frameworks.component': 'vue',
    'frameworks.css': 'tailwind',
    extensions: [],
    'component.namespace': 'test_integration_vue',
  } as unknown as DesignbookConfig,
};

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), 'src/__tests__/fixtures/plans/signage-tasks.json'), 'utf8'),
) as TaskList;

function findTask(plan: Plan, namePart: string, title: string): PlanTask {
  for (const step of plan.steps) {
    const found = step.tasks.find((t) => t.name.includes(namePart) && t.title === title);
    if (found) return found;
  }
  throw new Error(`task ${namePart} [${title}] not found`);
}

async function buildSignage(list: TaskList = fixture): Promise<Plan> {
  const { plan, errors } = await buildPlan(list, vueOpts);
  expect(errors).toEqual([]);
  expect(plan).not.toBeNull();
  return plan!;
}

describe('compilePlannedMapping', () => {
  it('compiles styled image slots and preserves image data for zero, one and many images', async () => {
    const list = structuredClone(fixture);
    const model = list.composition!.data_model as {
      content: { paragraph: { signage: { fields: Record<string, unknown> } } };
      config: Record<string, unknown>;
    };
    model.content.paragraph.signage.fields.field_image = { type: 'image', settings: { image_style: 'hero' } };
    model.config = { ...model.config, image_style: { hero: {} } };
    const write = list.tasks.find((t) => t.step === 'write-component' && t.title === 'signage')!;
    (write.params!.component as { slots: Record<string, unknown> }).slots.image = {
      description: 'Image',
      required: false,
    };
    const map = list.tasks.find((t) => t.step === 'map-entity' && t.title === 'signage')!;
    (map.params!.bindings as unknown[]).push({ field: 'field_image', slot: 'image' });
    const plan = await buildSignage(list);
    expect(renderCompositionTree(deriveComposition(plan).tree)).toContain('image hero');
    const expr = jsonata(compilePlannedMapping(findTask(plan, 'map-entity', 'signage'), plan));
    for (const images of [
      undefined,
      [],
      { src: '/chicken.png', alt: 'Chicken' },
      [{ alt: 'Placeholder' }, { src: '/salad.png', alt: '' }],
    ]) {
      const result = await expr.evaluate({ field_image: images });
      const expected = images == null ? [] : Array.isArray(images) ? images : [images];
      expect(result[0].slots.image).toEqual(expected.map((image) => ({ image: 'hero', ...image })));
    }
    model.content.paragraph.signage.fields.field_image = { type: 'image', settings: { image_style: 'missing' } };
    expect((await buildPlan(list, vueOpts)).errors.join('\n')).toContain('declared settings.image_style');
  });

  it('keeps reference slots as arrays for zero, one and many selected records', async () => {
    const plan = await buildSignage();
    const expr = jsonata(compilePlannedMapping(findTask(plan, 'map-entity', 'signage'), plan));
    for (const ids of [[], ['1'], ['1', '2']]) {
      const result = await expr.evaluate({ field_signage_item: ids });
      expect(result[0].slots.items).toEqual(
        ids.map((id) => ({
          entity: 'paragraph.signage_item',
          view_mode: 'full',
          record: Number(id) - 1,
        })),
      );
    }
  });

  it('emits field paths and a lookup by stable record id, not numeric id minus one', async () => {
    const list = structuredClone(fixture);
    const sample = list.tasks.find((t) => t.step === 'create-sample-data' && t.title === 'signage_item')!;
    sample.params = {
      ...sample.params,
      records: [
        { id: 'item-c', summary: 'c', values: { field_title: 'c' } },
        { id: 'item-a', summary: 'a', values: { field_title: 'a' } },
        { id: 'item-b', summary: 'b', values: { field_title: 'b' } },
      ],
    };
    const parent = list.tasks.find((t) => t.step === 'create-sample-data' && t.title === 'signage')!;
    const parentRecords = parent.params?.records as Array<{ values: { field_signage_item: string[] } }>;
    parentRecords[0]!.values.field_signage_item = ['item-a', 'item-c', 'item-b'];
    const plan = await buildSignage(list);
    const expr = compilePlannedMapping(findTask(plan, 'map-entity', 'signage'), plan);
    expect(expr).toContain('$fields.field_paragraph_style');
    expect(expr).toContain('$fields.field_overlapping_top');
    expect(expr).toContain('$fields.field_signage_item');
    expect(expr).toContain('test_integration_vue:signage');
    expect(expr).toContain('$lookup');
    expect(expr).toContain('item-a');
    expect(expr).not.toMatch(/\$number\(\$id\)\s*-\s*1/);
  });

  it('compiles a string-field slot as a direct field expression inside the wrapper', async () => {
    const list = structuredClone(fixture);
    const write = list.tasks.find((t) => t.step === 'write-component' && t.title === 'signage')!;
    (write.params!.component as { slots: Record<string, unknown> }).slots.kicker = {
      description: 'Style as slot content',
      required: false,
    };
    const map = list.tasks.find((t) => t.step === 'map-entity' && t.title === 'signage')!;
    (map.params!.bindings as unknown[]).push({ field: 'field_paragraph_style', slot: 'kicker' });
    const plan = await buildSignage(list);
    const expr = compilePlannedMapping(findTask(plan, 'map-entity', 'signage'), plan);
    expect(expr).toContain('$fields := $');
    expect(expr).toContain('"kicker": $fields.field_paragraph_style');
    expect(expr).toContain('$map($fields.field_signage_item');
  });
});

type TreeRecord = { id: string; summary: string; values: Record<string, unknown> };

function treeContract(name: string, props: string[] = [], slots: string[] = []): Record<string, unknown> {
  return {
    component: name,
    group: 'layout',
    props: {
      type: 'object',
      properties: Object.fromEntries(props.map((p) => [p, { type: 'string' }])),
      required: [],
      additionalProperties: false,
    },
    slots: Object.fromEntries(slots.map((slot) => [slot, { description: slot, required: false }])),
  };
}

const sectionTree = [
  {
    component: 'test_integration_vue:section',
    props: { max_width: 'lg' },
    slots: {
      column_1: [
        { component: 'test_integration_vue:hero', props: { title: 'One' } },
        { component: 'test_integration_vue:hero', props: { title: 'Two' } },
      ],
    },
  },
];

function treeTaskList(field: string, records: TreeRecord[], fields?: Record<string, unknown>): TaskList {
  return {
    workflow: 'design-entity',
    composition: {
      components: [],
      mappings: [],
      samples: [],
      scenes: [],
      data_model: {
        content: {
          canvas_page: {
            landing_page: {
              fields: fields ?? { [field]: { type: 'component_tree' } },
              view_modes: { full: { template: 'canvas' } },
            },
          },
        },
      },
    },
    tasks: [
      {
        step: 'write-component',
        task: 'write-component',
        title: 'section',
        params: { component: treeContract('section', ['max_width'], ['column_1']) },
      },
      {
        step: 'write-component',
        task: 'write-component',
        title: 'hero',
        params: { component: treeContract('hero', ['title']) },
      },
      {
        step: 'create-sample-data',
        task: 'create-sample-data',
        title: 'landing_page',
        params: {
          section_id: 'home',
          bundle: { entity_type: 'canvas_page', bundle: 'landing_page' },
          data_model: {},
          components_dir: '/tmp/components',
          records,
        },
      },
      {
        step: 'map-entity',
        task: 'map-entity--design-screen',
        title: 'landing_page',
        params: {
          mapping: { entity_type: 'canvas_page', bundle: 'landing_page', mode_kind: 'view', view_mode: 'full' },
          data_model: {},
        },
      },
    ],
  };
}

const treeRecords = (field: string): TreeRecord[] => [
  { id: 'home', summary: 'Home', values: { [field]: sectionTree } },
  { id: 'about', summary: 'About', values: { [field]: [] } },
];

async function buildTreePlan(field: string, records = treeRecords(field)): Promise<Plan> {
  const { plan, errors } = await buildPlan(treeTaskList(field, records), vueOpts);
  expect(errors).toEqual([]);
  return plan!;
}

describe('compilePlannedMapping — component_tree passthrough', () => {
  it.each(['components', 'layout'])('compiles the %s field as a record passthrough', async (field) => {
    const plan = await buildTreePlan(field);
    expect(compilePlannedMapping(findTask(plan, 'map-entity', 'landing_page'), plan)).toBe(
      `(\n  $record := $;\n  $record.${field}\n)\n`,
    );
  });

  it.each([
    ['empty', []],
    ['one root', sectionTree],
    ['multiple roots', [...sectionTree, { component: 'test_integration_vue:hero', props: { title: 'Last' } }]],
  ])('evaluates to the exact %s sample tree', async (_label, tree) => {
    const plan = await buildTreePlan('layout', [{ id: 'home', summary: 'Home', values: { layout: tree } }]);
    const expr = compilePlannedMapping(findTask(plan, 'map-entity', 'landing_page'), plan);
    const out = await jsonata(expr).evaluate({ id: 'home', layout: tree });
    expect(JSON.parse(JSON.stringify(out ?? []))).toEqual(tree);
  });

  it('names the tree-field count instead of a missing component for two tree fields', async () => {
    const { plan, errors } = await buildPlan(
      treeTaskList('layout', treeRecords('layout'), {
        layout: { type: 'component_tree' },
        aside: { type: 'component_tree' },
      }),
      { ...vueOpts },
    );
    expect(plan).toBeNull();
    expect(errors.join('\n')).toMatch(/at most one component_tree field/);
    const draft = await buildTreePlan('layout');
    draft.composition!.data_model = treeTaskList('layout', [], {
      layout: { type: 'component_tree' },
      aside: { type: 'component_tree' },
    }).composition!.data_model;
    const task = findTask(draft, 'map-entity', 'landing_page');
    expect(() => compilePlannedMapping(task, draft)).toThrow(/at most one component_tree field/);
    const result = await validateCompositionResult(draft, task, { 'entity-mapping': '$record.layout' });
    expect(result.errors.join('\n')).toMatch(/at most one component_tree field/);
    expect(result.errors.join('\n')).not.toMatch(/missing component/);
  });
});

describe('validateCompositionResult — component_tree mapping', () => {
  it('accepts the exact passthrough for every record', async () => {
    const plan = await buildTreePlan('layout');
    const task = findTask(plan, 'map-entity', 'landing_page');
    const result = await validateCompositionResult(plan, task, {
      'entity-mapping': compilePlannedMapping(task, plan),
    });
    expect(result).toEqual({ ok: true, errors: [] });
  });

  it.each([
    [
      'a wrapper',
      '(\n  $record := $;\n  [{ "component": "test_integration_vue:section", "slots": { "column_1": $record.layout } }]\n)',
    ],
    ['another field', '(\n  $record := $;\n  $record.components\n)'],
    ['an equal literal', `(\n  $record := $;\n  ${JSON.stringify(sectionTree)}\n)`],
    ['malformed JSONata', '(\n  $record := $;\n  $record.layout\n'],
  ])('rejects %s', async (_label, source) => {
    const plan = await buildTreePlan('layout');
    const task = findTask(plan, 'map-entity', 'landing_page');
    const result = await validateCompositionResult(plan, task, { 'entity-mapping': source });
    expect(result.ok).toBe(false);
  });
});

describe('validateCompositionResult — component_tree samples', () => {
  const rows = (records: TreeRecord[]) =>
    records.map((r) => ({ id: r.id, ...r.values, __designbook: { section: 'home' } }));

  it('accepts the exact sealed trees', async () => {
    const plan = await buildTreePlan('layout');
    const task = findTask(plan, 'create-sample-data', 'landing_page');
    expect((await validateCompositionResult(plan, task, { 'sample-data': rows(treeRecords('layout')) })).ok).toBe(true);
  });

  it.each([
    ['a changed nested prop', (t: typeof sectionTree) => (t[0]!.slots.column_1[1]!.props.title = 'Changed')],
    ['a removed child', (t: typeof sectionTree) => t[0]!.slots.column_1.pop()],
    ['reordered children', (t: typeof sectionTree) => t[0]!.slots.column_1.reverse()],
  ])('rejects %s', async (_label, mutate) => {
    const plan = await buildTreePlan('layout');
    const task = findTask(plan, 'create-sample-data', 'landing_page');
    const written = treeRecords('layout').map((r) => structuredClone(r));
    mutate(written[0]!.values.layout as typeof sectionTree);
    const result = await validateCompositionResult(plan, task, { 'sample-data': rows(written) });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/home field layout/);
  });

  it('rejects a second-record mismatch', async () => {
    const plan = await buildTreePlan('layout');
    const task = findTask(plan, 'create-sample-data', 'landing_page');
    const written = treeRecords('layout');
    written[1]!.values.layout = sectionTree;
    const result = await validateCompositionResult(plan, task, { 'sample-data': rows(written) });
    expect(result.errors.join('\n')).toMatch(/about field layout/);
  });
});

describe('validateCompositionResult — mapping', () => {
  it('accepts the compiled expression and rejects swapped fields, extra targets, missing bindings, and coincidental constants', async () => {
    const plan = await buildSignage();
    const task = findTask(plan, 'map-entity', 'signage');
    const compiled = compilePlannedMapping(task, plan);
    const ok = await validateCompositionResult(plan, task, { 'entity-mapping': compiled });
    expect(ok.ok).toBe(true);

    const swapped = compiled
      .replace('$fields.field_paragraph_style', '$TMP_STYLE')
      .replace('$fields.field_overlapping_top', '$fields.field_paragraph_style')
      .replace('$TMP_STYLE', '$fields.field_overlapping_top');
    expect((await validateCompositionResult(plan, task, { 'entity-mapping': swapped })).ok).toBe(false);

    const wrongComponent = compiled.replace('test_integration_vue:signage', 'test_integration_vue:other');
    expect(
      (await validateCompositionResult(plan, task, { 'entity-mapping': wrongComponent })).errors.join('\n'),
    ).toMatch(/component|AST|bindings/i);

    const extra = compiled.replace(
      '"overlapping": $fields.field_overlapping_top',
      '"overlapping": $fields.field_overlapping_top,\n        "extra": $fields.field_paragraph_style',
    );
    expect((await validateCompositionResult(plan, task, { 'entity-mapping': extra })).ok).toBe(false);

    const missing = compiled.replace(/\s*"style": \$fields\.field_paragraph_style,\n/, '\n');
    expect((await validateCompositionResult(plan, task, { 'entity-mapping': missing })).ok).toBe(false);

    const constant = compiled.replace('$fields.field_paragraph_style', '"default"');
    const constantResult = await validateCompositionResult(plan, task, { 'entity-mapping': constant });
    expect(constantResult.ok).toBe(false);
    expect(constantResult.errors.join('\n')).toMatch(/AST|binding|field_paragraph_style|constant/i);
  });

  it('validates a map-entity result even when its params carry no bindings', async () => {
    const plan = await buildSignage();
    const task = findTask(plan, 'map-entity', 'signage');
    delete task.params.bindings;
    expect((await validateCompositionResult(plan, task, { 'entity-mapping': '"garbage"' })).ok).toBe(false);
  });

  it('rejects a wrong child view mode and invalid JSONata', async () => {
    const plan = await buildSignage();
    const task = findTask(plan, 'map-entity', 'signage');
    const compiled = compilePlannedMapping(task, plan);
    const wrongMode = compiled.replace('"view_mode": "full"', '"view_mode": "card"');
    expect((await validateCompositionResult(plan, task, { 'entity-mapping': wrongMode })).ok).toBe(false);

    const invalid = await validateCompositionResult(plan, task, { 'entity-mapping': 'this is not jsonata {' });
    expect(invalid.ok).toBe(false);
    expect(invalid.errors.join('\n')).toMatch(/jsonata|parse|invalid/i);
  });
});

describe('validateCompositionResult — scene', () => {
  it('accepts matching items and rejects record, mode, and nested slot-order changes', async () => {
    const plan = await buildSignage();
    const task = findTask(plan, 'write-scene', 'Signage');
    const matchingItems = structuredClone(task.params.items) as Array<Record<string, unknown>>;
    const matching = {
      'scene-file': {
        id: 'signage',
        title: 'Signage',
        scenes: [{ name: 'Signage', items: matchingItems }],
      },
    };
    expect((await validateCompositionResult(plan, task, matching)).ok).toBe(true);

    const recordChanged = structuredClone(matching);
    (recordChanged['scene-file'].scenes[0]!.items[0] as { record: number }).record = 1;
    expect((await validateCompositionResult(plan, task, recordChanged)).ok).toBe(false);

    const modeChanged = structuredClone(matching);
    (modeChanged['scene-file'].scenes[0]!.items[0] as { view_mode: string }).view_mode = 'teaser';
    expect((await validateCompositionResult(plan, task, modeChanged)).ok).toBe(false);

    const nested = structuredClone(plan);
    const nestedTask = findTask(nested, 'write-scene', 'Signage');
    nestedTask.params.items = [
      {
        component: 'test_integration_vue:signage',
        slots: {
          items: [
            { entity: 'paragraph.signage_item', view_mode: 'full', record: 0 },
            { entity: 'paragraph.signage_item', view_mode: 'full', record: 1 },
          ],
        },
      },
    ];
    nested.digest = planDigest(nested);
    const nestedItems = structuredClone(nestedTask.params.items) as Array<Record<string, unknown>>;
    const nestedOk = {
      'scene-file': {
        id: 'signage',
        title: 'Signage',
        scenes: [{ name: 'Signage', items: nestedItems }],
      },
    };
    expect((await validateCompositionResult(nested, nestedTask, nestedOk)).ok).toBe(true);
    const reordered = structuredClone(nestedOk);
    const slotItems = (
      reordered['scene-file'].scenes[0]!.items[0] as {
        slots: { items: unknown[] };
      }
    ).slots.items;
    [slotItems[0], slotItems[1]] = [slotItems[1], slotItems[0]];
    expect((await validateCompositionResult(nested, nestedTask, reordered)).ok).toBe(false);
  });

  it('keeps unchanged sibling scenes valid and rejects rewritten siblings', async () => {
    const plan = await buildSignage();
    const task = findTask(plan, 'write-scene', 'Signage');
    const sibling = { name: 'Hero', items: [{ component: 'test_integration_vue:hero' }] };
    plan.composition = {
      ...(plan.composition ?? { components: [], mappings: [], samples: [], scenes: [], data_model: {} }),
      scenes: [
        {
          path: String(task.params.scene_path),
          file: {
            id: 'signage',
            title: 'Signage',
            scenes: [sibling, { name: 'Signage', items: [] }],
          },
        },
      ],
    };
    plan.digest = planDigest(plan);
    const withSibling = {
      'scene-file': {
        id: 'signage',
        title: 'Signage',
        scenes: [structuredClone(sibling), { name: 'Signage', items: structuredClone(task.params.items) }],
      },
    };
    expect((await validateCompositionResult(plan, task, withSibling)).ok).toBe(true);
    const rewritten = structuredClone(withSibling);
    (rewritten['scene-file'].scenes[0] as { name: string }).name = 'Rewritten';
    expect((await validateCompositionResult(plan, task, rewritten)).ok).toBe(false);
  });
});

describe('validateCompositionResult — sample data', () => {
  it('checks declared ids, values, order and preserved records', async () => {
    const plan = await buildSignage();
    const task = findTask(plan, 'create-sample-data', 'signage_item');
    const declared = task.params.records as Array<{ id: string; values?: Record<string, unknown> }>;
    const matching = {
      'sample-data': declared.map((r) => ({ id: r.id, ...r.values, __designbook: { section: 'signage' } })),
    };
    expect((await validateCompositionResult(plan, task, matching)).ok).toBe(true);

    const wrongOrder = {
      'sample-data': [...matching['sample-data']].reverse(),
    };
    expect((await validateCompositionResult(plan, task, wrongOrder)).ok).toBe(false);

    const missingId = {
      'sample-data': matching['sample-data'].slice(1),
    };
    expect((await validateCompositionResult(plan, task, missingId)).ok).toBe(false);
  });

  it('expects overlay order: update matching ids in place, then append new ones', async () => {
    const plan = await buildSignage();
    const task = findTask(plan, 'create-sample-data', 'signage_item');
    plan.composition = {
      ...(plan.composition ?? { components: [], mappings: [], samples: [], scenes: [], data_model: {} }),
      samples: [
        {
          entity_type: 'paragraph',
          bundle: 'signage_item',
          records: [
            { id: 'a', summary: 'a', values: { field_title: 'a' } },
            { id: 'b', summary: 'old-b', values: { field_title: 'old-b' } },
            { id: 'c', summary: 'c', values: { field_title: 'c' } },
          ],
        },
      ],
    };
    task.params.records = [
      { id: 'b', summary: 'new-b', values: { field_title: 'new-b' } },
      { id: 'd', summary: 'd', values: { field_title: 'd' } },
    ];
    const overlay = {
      'sample-data': [
        { id: 'a', field_title: 'a' },
        { id: 'b', field_title: 'new-b' },
        { id: 'c', field_title: 'c' },
        { id: 'd', field_title: 'd' },
      ],
    };
    expect((await validateCompositionResult(plan, task, overlay)).ok).toBe(true);
    const replaced = {
      'sample-data': [
        { id: 'a', field_title: 'a' },
        { id: 'c', field_title: 'c' },
        { id: 'b', field_title: 'new-b' },
        { id: 'd', field_title: 'd' },
      ],
    };
    expect((await validateCompositionResult(plan, task, replaced)).ok).toBe(false);
  });
});

describe('validateCompositionResult — direct missing file', () => {
  it('fails a direct output whose declared path is absent', async () => {
    const plan = await buildSignage();
    const task = findTask(plan, 'map-entity', 'signage');
    const output = Object.values(task.contract.outputs)[0]!;
    output.submission = 'direct';
    output.path = join(tmpdir(), 'missing-composition-mapping.jsonata');
    const result = await validateCompositionResult(plan, task, { 'entity-mapping': true });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/not found|missing/i);
  });
});

describe('compilePlannedMapping — several and wrapped slot bindings', () => {
  const record = {
    id: '1',
    field_paragraph_style: 'default',
    field_overlapping_top: false,
    field_version: '1.2',
    field_license: 'MIT',
    field_signage_item: ['1', '2'],
  };
  const entity = (index: number) => ({ entity: 'paragraph.signage_item', view_mode: 'full', record: index });
  const cell = (caption: string, value?: string) => ({
    component: LIST_CELL,
    props: value === undefined ? { caption } : { caption, value },
  });

  function mapBindings(list: TaskList): unknown[] {
    return list.tasks.find((t) => t.step === 'map-entity' && t.title === 'signage')!.params!.bindings as unknown[];
  }

  it('keeps one-binding-per-slot output identical', async () => {
    const plan = await buildSignage();
    expect(compilePlannedMapping(findTask(plan, 'map-entity', 'signage'), plan)).toBe(
      '(\n  $fields := $;\n  [\n    {\n      "component": "test_integration_vue:signage",\n      "props": {\n        "style": $fields.field_paragraph_style,\n        "overlapping": $fields.field_overlapping_top\n      },\n      "slots": {\n        "items": [$map($fields.field_signage_item, function($id) { { "entity": "paragraph.signage_item", "view_mode": "full", "record": $lookup({"1":0,"2":1,"3":2}, $string($id)) } })]\n      }\n    }\n  ]\n)\n',
    );
    expect(compilePlannedMapping(findTask(plan, 'map-entity', 'signage_item'), plan)).toBe(
      '(\n  $fields := $;\n  [\n    {\n      "component": "test_integration_vue:signage_item",\n      "props": {\n        "title": $fields.field_title,\n        "description": $fields.field_description,\n        "icon": $fields.field_icon,\n        "links": $fields.field_links,\n        "buttonAnonymous": $fields.field_button_anonymous,\n        "buttonAuthenticated": $fields.field_button_authenticated\n      }\n    }\n  ]\n)\n',
    );
  });

  it('orders several bindings on one slot', async () => {
    const plan = await buildSignage(signageMeta(fixture));
    const expr = jsonata(compilePlannedMapping(findTask(plan, 'map-entity', 'signage'), plan));
    const out = (await expr.evaluate(record))[0];
    expect(Object.keys(out.slots)).toEqual(['meta', 'items']);
    expect(out.slots.items).toEqual([entity(0), entity(1)]);
    expect(out.slots.meta).toEqual(['default', cell('Version', '1.2'), entity(0), entity(1), cell('License', 'MIT')]);
    const sparse = (await expr.evaluate({ ...record, field_paragraph_style: undefined, field_version: undefined }))[0];
    expect(sparse.slots.meta).toEqual([cell('Version'), entity(0), entity(1), cell('License', 'MIT')]);
  });

  it('wraps a field with fixed props', async () => {
    const list = signageMeta(fixture);
    const bindings = mapBindings(list);
    list.tasks.find((t) => t.step === 'map-entity' && t.title === 'signage')!.params!.bindings = [
      bindings[0],
      bindings[1],
      bindings[3],
      bindings[4],
    ];
    let plan = await buildSignage(list);
    let out = (await jsonata(compilePlannedMapping(findTask(plan, 'map-entity', 'signage'), plan)).evaluate(record))[0];
    expect(out.slots.meta).toEqual(cell('Version', '1.2'));

    const bySlot = structuredClone(list);
    const wrapped = mapBindings(bySlot)[2] as { wrap: Record<string, unknown> };
    wrapped.wrap = { component: LIST_CELL, props: { caption: 'Version' }, slot: 'content' };
    plan = await buildSignage(bySlot);
    out = (await jsonata(compilePlannedMapping(findTask(plan, 'map-entity', 'signage'), plan)).evaluate(record))[0];
    expect(out.slots.meta).toEqual({ component: LIST_CELL, props: { caption: 'Version' }, slots: { content: '1.2' } });

    const refs = structuredClone(list);
    mapBindings(refs)[2] = {
      field: 'field_signage_item',
      slot: 'meta',
      entity: { entity_type: 'paragraph', bundle: 'signage_item', view_mode: 'full' },
      wrap: { component: LIST_CELL, slot: 'content' },
    };
    plan = await buildSignage(refs);
    out = (await jsonata(compilePlannedMapping(findTask(plan, 'map-entity', 'signage'), plan)).evaluate(record))[0];
    expect(out.slots.meta).toEqual({ component: LIST_CELL, slots: { content: [entity(0), entity(1)] } });
  });

  it('accepts the compiled multi/wrapped mapping', async () => {
    const plan = await buildSignage(signageMeta(fixture));
    const task = findTask(plan, 'map-entity', 'signage');
    const compiled = compilePlannedMapping(task, plan);
    expect(await validateCompositionResult(plan, task, { 'entity-mapping': compiled })).toEqual({
      ok: true,
      errors: [],
    });
    const swapped = compiled
      .replace('"caption": "Version"', '"caption": "TMP"')
      .replace('"caption": "License"', '"caption": "Version"')
      .replace('"caption": "TMP"', '"caption": "License"');
    expect(swapped).not.toBe(compiled);
    expect((await validateCompositionResult(plan, task, { 'entity-mapping': swapped })).ok).toBe(false);
  });

  it('verifies a reused snapshot with wrapped bindings', async () => {
    const full = await buildSignage(signageMeta(fixture));
    const expected = compilePlannedMapping(findTask(full, 'map-entity', 'signage'), full);
    const dir = mkdtempSync(join(tmpdir(), 'comp-map-wrap-'));
    const source = join(dir, 'paragraph.signage.view.full.jsonata');
    writeFileSync(source, expected);
    try {
      const list = signageMeta(fixture);
      const parent = list.tasks.find((t) => t.step === 'map-entity' && t.title === 'signage')!;
      list.composition = {
        ...list.composition!,
        mappings: [
          {
            identity: parent.params!.mapping as Record<string, unknown>,
            component: parent.params!.component as string,
            bindings: parent.params!.bindings as unknown[],
            source,
            hash: createHash('sha256').update(expected).digest('hex'),
          },
        ],
      };
      list.tasks = list.tasks.filter((t) => t !== parent);
      const plan = await buildSignage(list);
      expect(verifyReusedMappingSources(plan)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('compilePlannedMapping — field-valued and nested wrap', () => {
  /** Signage with `meta` holding only `binding`, plus a badge component. */
  function withMeta(binding: Record<string, unknown>): TaskList {
    const list = withBadge(signageMeta(fixture));
    const map = list.tasks.find((t) => t.step === 'map-entity' && t.title === 'signage')!;
    const b = map.params!.bindings as unknown[];
    map.params!.bindings = [b[0], b[1], { field: 'field_version', slot: 'meta', ...binding }, b[4]];
    return list;
  }

  async function compiled(binding: Record<string, unknown>): Promise<string> {
    const plan = await buildSignage(withMeta(binding));
    return compilePlannedMapping(findTask(plan, 'map-entity', 'signage'), plan);
  }

  it('compiles a field-valued wrap prop', async () => {
    expect(
      await compiled({
        wrap: { component: BADGE, props: { tone: { field: 'field_license' } }, prop: 'label' },
      }),
    ).toContain(
      `"meta": { "component": "${BADGE}", "props": { "tone": $fields.field_license, "label": $fields.field_version } }`,
    );
    expect(
      await compiled({
        wrap: { component: BADGE, props: { tone: { field: 'field_license', path: ['value'] } }, prop: 'label' },
      }),
    ).toContain('"tone": $fields.field_license.value,');
  });

  it('compiles a nested wrap into the outer slot', async () => {
    expect(
      await compiled({
        wrap: {
          component: LIST_CELL,
          props: { caption: 'Version' },
          slot: 'content',
          wrap: { component: BADGE, props: { tone: 'neutral' }, prop: 'label' },
        },
      }),
    ).toContain(
      `"meta": { "component": "${LIST_CELL}", "props": { "caption": "Version" }, "slots": { "content": { "component": "${BADGE}", "props": { "tone": "neutral", "label": $fields.field_version } } } }`,
    );
  });

  it('compiles a nested wrap with field-valued props', async () => {
    const out = await compiled({
      wrap: {
        component: LIST_CELL,
        props: { caption: { field: 'field_license' } },
        prop: 'value',
        wrap: { component: BADGE, props: { tone: 'info' }, prop: 'label' },
      },
    });
    expect(out).toContain(
      `"meta": { "component": "${LIST_CELL}", "props": { "caption": $fields.field_license, "value": { "component": "${BADGE}", "props": { "tone": "info", "label": $fields.field_version } } } }`,
    );
  });

  it('accepts the compiled nested mapping and rejects a differing one', async () => {
    const plan = await buildSignage(
      withMeta({
        wrap: {
          component: LIST_CELL,
          props: { caption: 'Version' },
          slot: 'content',
          wrap: { component: BADGE, props: { tone: { field: 'field_license' } }, prop: 'label' },
        },
      }),
    );
    const task = findTask(plan, 'map-entity', 'signage');
    const expr = compilePlannedMapping(task, plan);
    expect(await validateCompositionResult(plan, task, { 'entity-mapping': expr })).toEqual({ ok: true, errors: [] });
    const differing = expr.replace('"label": $fields.field_version', '"label": $fields.field_license');
    expect(differing).not.toBe(expr);
    expect((await validateCompositionResult(plan, task, { 'entity-mapping': differing })).ok).toBe(false);
  });
});

describe('compilePlannedMapping — sections', () => {
  const SIG = 'test_integration_vue:signage';
  const ITEMS = {
    field: 'field_signage_item',
    slot: 'items',
    entity: { entity_type: 'paragraph', bundle: 'signage_item', view_mode: 'full' },
  };
  const MAP =
    '$map($fields.field_signage_item, function($id) { { "entity": "paragraph.signage_item", "view_mode": "full", "record": $lookup({"1":0,"2":1,"3":2}, $string($id)) } })';
  const wrapper = (body: string) => `(\n  $fields := $;\n  [\n    ${body}\n  ]\n)\n`;
  const cellText = (caption: string) =>
    `{\n      "component": "${LIST_CELL}",\n      "props": {\n        "caption": "${caption}"\n      }\n    }`;

  /** Compiles the signage map task with its params replaced by `nodes`; the validator is not involved. */
  async function compileNodes(nodes: unknown[]): Promise<string> {
    const plan = await buildSignage(withBadge(signageMeta(fixture)));
    const task = findTask(plan, 'map-entity', 'signage');
    task.params = { mapping: task.params.mapping, nodes };
    return compilePlannedMapping(task, plan);
  }

  it('(a) compiles two ordered top-level nodes', async () => {
    expect(
      await compileNodes([
        { component: SIG, bindings: [{ field: 'field_paragraph_style', prop: 'style' }] },
        { component: LIST_CELL, props: { caption: 'Version' }, bindings: [{ field: 'field_version', prop: 'value' }] },
      ]),
    ).toBe(
      '(\n  $fields := $;\n  [\n    {\n      "component": "test_integration_vue:signage",\n      "props": {\n        "style": $fields.field_paragraph_style\n      }\n    },\n    {\n      "component": "test_integration_vue:list_cell",\n      "props": {\n        "caption": "Version",\n        "value": $fields.field_version\n      }\n    }\n  ]\n)\n',
    );
  });

  it('(b) compiles literal node slots and literal wrap slots', async () => {
    expect(
      await compileNodes([{ component: LIST_CELL, props: { caption: 'Origin' }, slots: { content: 'Origin zone' } }]),
    ).toBe(
      wrapper(
        `{\n      "component": "${LIST_CELL}",\n      "props": {\n        "caption": "Origin"\n      },\n      "slots": {\n        "content": "Origin zone"\n      }\n    }`,
      ),
    );
    expect(
      await compileNodes([
        {
          component: SIG,
          bindings: [
            {
              field: 'field_version',
              slot: 'meta',
              wrap: { component: LIST_CELL, props: { caption: 'Version' }, slots: { content: 'v' }, prop: 'value' },
            },
          ],
        },
      ]),
    ).toBe(
      wrapper(
        `{\n      "component": "${SIG}",\n      "slots": {\n        "meta": { "component": "${LIST_CELL}", "props": { "caption": "Version", "value": $fields.field_version }, "slots": { "content": "v" } }\n      }\n    }`,
      ),
    );
  });

  it('(c) compiles a conditional node without and with a fallback, and a when path', async () => {
    const when = { field: 'field_license' };
    expect(await compileNodes([{ component: LIST_CELL, props: { caption: 'License' }, when }])).toBe(
      wrapper(`$boolean($fields.field_license) ? ${cellText('License')}`),
    );
    expect(
      await compileNodes([
        {
          component: LIST_CELL,
          props: { caption: 'License' },
          when,
          fallback: { component: LIST_CELL, props: { caption: 'No license' } },
        },
      ]),
    ).toBe(
      wrapper(
        `$boolean($fields.field_license) ? ${cellText('License')} : { "component": "${LIST_CELL}", "props": { "caption": "No license" } }`,
      ),
    );
    expect(
      await compileNodes([
        { component: LIST_CELL, props: { caption: 'License' }, when: { field: 'field_license', path: ['value'] } },
      ]),
    ).toBe(wrapper(`$boolean($fields.field_license.value) ? ${cellText('License')}`));
  });

  it('(c) compiles a slot binding fallback', async () => {
    expect(
      await compileNodes([
        {
          component: SIG,
          bindings: [{ ...ITEMS, fallback: { component: LIST_CELL, props: { caption: 'No items' } } }],
        },
      ]),
    ).toBe(
      wrapper(
        `{\n      "component": "${SIG}",\n      "slots": {\n        "items": $boolean($fields.field_signage_item) ? [${MAP}] : { "component": "${LIST_CELL}", "props": { "caption": "No items" } }\n      }\n    }`,
      ),
    );
  });

  it('(d) compiles a design_only related-record reference like any reference slot', async () => {
    expect(await compileNodes([{ component: SIG, bindings: [{ ...ITEMS, field: 'field_latest_item' }] }])).toBe(
      wrapper(
        `{\n      "component": "${SIG}",\n      "slots": {\n        "items": [${MAP.replace('field_signage_item', 'field_latest_item')}]\n      }\n    }`,
      ),
    );
  });

  it('evaluates conditions and fallbacks on empty and filled records', async () => {
    const expr = jsonata(
      await compileNodes([
        {
          component: SIG,
          bindings: [{ ...ITEMS, fallback: { component: LIST_CELL, props: { caption: 'No items' } } }],
        },
        {
          component: LIST_CELL,
          props: { caption: 'License' },
          when: { field: 'field_license' },
          fallback: { component: LIST_CELL, props: { caption: 'No license' } },
        },
        { component: LIST_CELL, props: { caption: 'Version' }, when: { field: 'field_version' } },
      ]),
    );
    const cell = (caption: string) => ({ component: LIST_CELL, props: { caption } });
    const entity = (record: number) => ({ entity: 'paragraph.signage_item', view_mode: 'full', record });
    expect(await expr.evaluate({ field_signage_item: [], field_license: undefined, field_version: '' })).toEqual([
      { component: SIG, slots: { items: cell('No items') } },
      cell('No license'),
    ]);
    expect(await expr.evaluate({ field_signage_item: ['1', '2'], field_license: 'MIT', field_version: '1.2' })).toEqual(
      [{ component: SIG, slots: { items: [entity(0), entity(1)] } }, cell('License'), cell('Version')],
    );
  });
});

describe('validateCompositionResult — sections', () => {
  const sections = () => signageSections(withBadge(signageMeta(fixture)));
  const AST = 'mapping AST does not match the declared bindings';

  it('accepts the compiled sections mapping and rejects one changed node', async () => {
    const plan = await buildSignage(sections());
    const task = findTask(plan, 'map-entity', 'signage');
    const compiled = compilePlannedMapping(task, plan);
    expect(await validateCompositionResult(plan, task, { 'entity-mapping': compiled })).toEqual({
      ok: true,
      errors: [],
    });
    const changed = compiled.replace('"caption": "Version"', '"caption": "Release"');
    expect(changed).not.toBe(compiled);
    expect((await validateCompositionResult(plan, task, { 'entity-mapping': changed })).errors).toContain(AST);
  });

  it('keeps per-record checks for a single unconditioned node', async () => {
    const plan = await buildSignage(sections());
    const task = findTask(plan, 'map-entity', 'signage');
    task.params.nodes = [
      { component: 'test_integration_vue:signage', bindings: [{ field: 'field_paragraph_style', prop: 'style' }] },
    ];
    const compiled = compilePlannedMapping(task, plan);
    expect((await validateCompositionResult(plan, task, { 'entity-mapping': compiled })).ok).toBe(true);
    const wrong = compiled.replace('$fields.field_paragraph_style', '$fields.field_version');
    expect((await validateCompositionResult(plan, task, { 'entity-mapping': wrong })).errors).toContain(
      'evaluated prop style does not come from field_paragraph_style',
    );
  });

  it('verifies a reused snapshot carrying nodes', async () => {
    const full = await buildSignage(sections());
    const expected = compilePlannedMapping(findTask(full, 'map-entity', 'signage'), full);
    const dir = mkdtempSync(join(tmpdir(), 'comp-map-nodes-'));
    const source = join(dir, 'paragraph.signage.view.full.jsonata');
    try {
      for (const [text, errors] of [
        [expected, []],
        [expected.replace('"caption": "Version"', '"caption": "Release"'), [`composition.mappings[0]: ${AST}`]],
      ] as const) {
        writeFileSync(source, text);
        const list = sections();
        const parent = list.tasks.find((t) => t.step === 'map-entity' && t.title === 'signage')!;
        list.composition = {
          ...list.composition!,
          mappings: [
            {
              identity: parent.params!.mapping as Record<string, unknown>,
              nodes: parent.params!.nodes as unknown[],
              source,
              hash: createHash('sha256').update(text).digest('hex'),
            },
          ],
        };
        list.tasks = list.tasks.filter((t) => t !== parent);
        if (errors.length) expect((await buildPlan(list, vueOpts)).errors).toEqual(errors);
        else expect(verifyReusedMappingSources(await buildSignage(list))).toEqual([]);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
