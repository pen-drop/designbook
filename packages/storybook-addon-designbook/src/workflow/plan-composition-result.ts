/**
 * Enforce sealed composition on task results: compile the expected mapping
 * expression and compare submitted scene/mapping/sample artifacts to params.
 */
import { existsSync, readFileSync } from 'node:fs';
import jsonata from 'jsonata';
import { load as parseYaml } from 'js-yaml';
import type { Plan, PlanTask } from './plan-document.js';
import {
  componentTreeFields,
  imageFieldStyle,
  isWrapFieldRef,
  mappingNodes,
  overlaySampleRecords,
  type Binding,
  type BindingWrap,
  type MappingNode,
} from './plan-composition.js';

interface SampleRec {
  id: string;
  summary?: string;
  values?: Record<string, unknown>;
}

function treeFieldsFor(task: PlanTask, plan: Plan): string[] {
  const mapping = task.params.mapping as { entity_type?: string; bundle?: string } | undefined;
  if (!mapping?.entity_type || !mapping.bundle) return [];
  return componentTreeFields(plan.composition?.data_model ?? {}, mapping.entity_type, mapping.bundle);
}

export function compilePlannedMapping(task: PlanTask, plan: Plan): string {
  const treeFields = treeFieldsFor(task, plan);
  if (treeFields.length > 1) {
    const mapping = task.params.mapping as { entity_type?: string; bundle?: string };
    throw new Error(`at most one component_tree field on ${mapping.entity_type}.${mapping.bundle}`);
  }
  if (treeFields.length === 1) {
    return `(
  $record := $;
  $record.${treeFields[0]}
)
`;
  }
  const mapping = task.params.mapping as { entity_type: string; bundle: string };
  const nodes = mappingNodes(task.params).map((node) => {
    if (!node.component) throw new Error('map-entity is missing component');
    const text = compileNode(node, plan, mapping);
    if (!node.when) return text;
    const cond = `$boolean(${fieldAccess(node.when)}) ? ${text}`;
    return node.fallback ? `${cond} : ${wrapperNode(node.fallback, '')}` : cond;
  });
  return `(
  $fields := $;
  [
    ${nodes.join(',\n    ')}
  ]
)
`;
}

function compileNode(node: MappingNode, plan: Plan, mapping: { entity_type: string; bundle: string }): string {
  const props = Object.entries(node.props ?? {}).map(
    ([k, v]) => `${JSON.stringify(k)}: ${isWrapFieldRef(v) ? fieldAccess(v) : JSON.stringify(v)}`,
  );
  const literalSlots = Object.entries(node.slots ?? {}).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  // Slot items in first-seen slot order; several bindings on one slot keep binding order.
  const slotItems = new Map<string, Array<{ binding: Binding; single: string; item: string }>>();
  for (const binding of node.bindings ?? []) {
    const fieldExpr = fieldAccess(binding);
    const imageStyle = imageFieldStyle(
      plan.composition?.data_model ?? {},
      mapping.entity_type,
      mapping.bundle,
      binding.field,
    );
    let item: string;
    if (imageStyle !== undefined) {
      if (!imageStyle || !binding.slot || binding.prop || binding.entity || binding.path?.length) {
        throw new Error(`invalid image binding for field ${binding.field}`);
      }
      item = `$map(${fieldExpr}, function($image) { { "image": ${JSON.stringify(imageStyle)}, "src": $image.src, "alt": $image.alt } })`;
    } else if (binding.prop) {
      props.push(`${JSON.stringify(binding.prop)}: ${fieldExpr}`);
      continue;
    } else if (binding.slot && binding.entity) {
      const index = indexById(plan, binding.entity.entity_type, binding.entity.bundle);
      const entity = `${binding.entity.entity_type}.${binding.entity.bundle}`;
      item = `$map(${fieldExpr}, function($id) { { "entity": ${JSON.stringify(entity)}, "view_mode": ${JSON.stringify(binding.entity.view_mode)}, "record": $lookup(${JSON.stringify(index)}, $string($id)) } })`;
    } else if (binding.slot) {
      item = fieldExpr;
    } else {
      throw new Error(`unrepresentable mapping binding for field ${binding.field}`);
    }
    // A lone image or reference binding keeps its array form; a plain field stays bare.
    let single = item === fieldExpr ? item : `[${item}]`;
    if (binding.wrap) {
      item = single = wrapperNode(binding.wrap, single);
    }
    if (binding.fallback) {
      const fallback = wrapperNode(binding.fallback, '');
      item = `$boolean(${fieldExpr}) ? ${item} : ${fallback}`;
      single = `$boolean(${fieldExpr}) ? ${single} : ${fallback}`;
    }
    const list = slotItems.get(binding.slot) ?? [];
    list.push({ binding, single, item });
    slotItems.set(binding.slot, list);
  }
  const slots = [
    ...literalSlots,
    ...[...slotItems].map(
      ([slot, list]) =>
        `${JSON.stringify(slot)}: ${list.length === 1 ? list[0]!.single : `[${list.map((x) => x.item).join(', ')}]`}`,
    ),
  ];
  const propsBlock = props.length ? `,\n      "props": {\n        ${props.join(',\n        ')}\n      }` : '';
  const slotsBlock = slots.length ? `,\n      "slots": {\n        ${slots.join(',\n        ')}\n      }` : '';
  return `{
      "component": ${JSON.stringify(node.component)}${propsBlock}${slotsBlock}
    }`;
}

export async function validateCompositionResult(
  plan: Plan,
  task: PlanTask,
  result: Record<string, unknown>,
): Promise<{ ok: boolean; errors: string[] }> {
  const errors: string[] = [];
  if (task.name.includes('map-entity')) {
    await validateMapping(plan, task, result, errors);
  } else if (task.name === 'write-scene' && Array.isArray(task.params.items)) {
    validateScene(plan, task, result, errors);
  } else if (task.name === 'create-sample-data' && Array.isArray(task.params.records)) {
    validateSample(plan, task, result, errors);
  } else if (task.name === 'write-component' && isObj(task.params.component)) {
    validateComponent(task, result, errors);
  }
  return { ok: errors.length === 0, errors };
}

function mappingIdentityKey(identity: Record<string, unknown>): string {
  const entityType = String(identity.entity_type ?? '');
  const bundle = String(identity.bundle ?? '');
  const modeKind = String(identity.mode_kind ?? 'view') || 'view';
  const mode = modeKind === 'form' ? String(identity.form_mode ?? '') : String(identity.view_mode ?? '');
  return `${entityType}.${bundle}:${modeKind}:${mode}`;
}

/** Compare each reused snapshot mapping file to the expression compiled from its declared bindings. */
export function verifyReusedMappingSources(plan: Plan): string[] {
  const errors: string[] = [];
  const snaps = plan.composition?.mappings ?? [];
  if (!snaps.length) return errors;
  const planned = new Set<string>();
  for (const step of plan.steps) {
    for (const task of step.tasks) {
      if (!task.name.includes('map-entity')) continue;
      const mapping = isObj(task.params.mapping) ? task.params.mapping : undefined;
      if (mapping) planned.add(mappingIdentityKey(mapping));
    }
  }
  snaps.forEach((snap, i) => {
    const identity = isObj(snap.identity) ? snap.identity : {};
    if (planned.has(mappingIdentityKey(identity))) return;
    const fake: PlanTask = {
      name: 'map-entity--design-screen',
      title: String(identity.bundle ?? `mapping-${i}`),
      done: false,
      params: snap.nodes
        ? { mapping: identity, nodes: snap.nodes }
        : { mapping: identity, component: snap.component, bindings: snap.bindings },
      contract: { outputs: {} },
      results: null,
    };
    let expected: string;
    try {
      expected = compilePlannedMapping(fake, plan);
    } catch (err: unknown) {
      errors.push(`composition.mappings[${i}]: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    if (!snap.source || !existsSync(snap.source)) {
      errors.push(`composition.mappings[${i}].source: missing file ${snap.source}`);
      return;
    }
    const source = readFileSync(snap.source, 'utf8');
    try {
      if (JSON.stringify(astOf(source)) !== JSON.stringify(astOf(expected))) {
        errors.push(`composition.mappings[${i}]: mapping AST does not match the declared bindings`);
      }
    } catch (err: unknown) {
      errors.push(`composition.mappings[${i}]: invalid JSONata: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
  return errors;
}

function wrapperNode(wrap: BindingWrap, field: string): string {
  const inner = wrap.wrap ? wrapperNode(wrap.wrap, field) : field;
  const props = Object.entries(wrap.props ?? {}).map(
    ([k, v]) => `${JSON.stringify(k)}: ${isWrapFieldRef(v) ? fieldAccess(v) : JSON.stringify(v)}`,
  );
  if (wrap.prop) props.push(`${JSON.stringify(wrap.prop)}: ${inner}`);
  const parts = [`"component": ${JSON.stringify(wrap.component)}`];
  if (props.length) parts.push(`"props": { ${props.join(', ')} }`);
  const slots = Object.entries(wrap.slots ?? {}).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  if (wrap.slot) slots.push(`${JSON.stringify(wrap.slot)}: ${inner}`);
  if (slots.length) parts.push(`"slots": { ${slots.join(', ')} }`);
  return `{ ${parts.join(', ')} }`;
}

function fieldAccess(ref: { field: string; path?: string[] }): string {
  return `$fields.${[ref.field, ...(ref.path ?? [])].join('.')}`;
}

function indexById(plan: Plan, entityType: string, bundle: string): Record<string, number> {
  const recs = recordsFor(plan, entityType, bundle);
  const out: Record<string, number> = {};
  recs.forEach((rec, i) => {
    out[String(rec.id)] = i;
  });
  return out;
}

function recordsFor(plan: Plan, entityType: string, bundle: string): SampleRec[] {
  const baseline =
    plan.composition?.samples.find((sample) => sample.entity_type === entityType && sample.bundle === bundle)
      ?.records ?? [];
  for (const step of plan.steps) {
    for (const task of step.tasks) {
      const ident = task.params.bundle as { entity_type?: string; bundle?: string } | undefined;
      if (task.name === 'create-sample-data' && ident?.entity_type === entityType && ident.bundle === bundle) {
        return overlaySampleRecords(baseline, (task.params.records as SampleRec[] | undefined) ?? []);
      }
    }
  }
  return baseline;
}

function normalizeAst(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(normalizeAst);
  if (node && typeof node === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (key === 'position') continue;
      out[key] = normalizeAst(value);
    }
    return out;
  }
  return node;
}

function astOf(source: string): unknown {
  return normalizeAst(jsonata(source).ast());
}

async function validateMapping(
  plan: Plan,
  task: PlanTask,
  result: Record<string, unknown>,
  errors: string[],
): Promise<void> {
  const source = readOutputText(task, result, 'entity-mapping', errors);
  if (source == null) return;
  let expected: string;
  try {
    expected = compilePlannedMapping(task, plan);
  } catch (err: unknown) {
    errors.push(err instanceof Error ? err.message : String(err));
    return;
  }
  try {
    if (JSON.stringify(astOf(source)) !== JSON.stringify(astOf(expected))) {
      errors.push('mapping AST does not match the declared bindings');
    }
  } catch (err: unknown) {
    errors.push(`invalid JSONata: ${err instanceof Error ? err.message : String(err)}`);
    return;
  }
  const mapping = task.params.mapping as { entity_type?: string; bundle?: string } | undefined;
  if (!mapping?.entity_type || !mapping.bundle) return;
  let compiled;
  try {
    compiled = jsonata(source);
  } catch {
    return;
  }
  const treeFields = treeFieldsFor(task, plan);
  if (treeFields.length === 1) {
    const field = treeFields[0]!;
    for (const rec of recordsFor(plan, mapping.entity_type, mapping.bundle)) {
      const values: Record<string, unknown> = { id: rec.id, ...(rec.values ?? {}) };
      let out: unknown;
      try {
        out = await compiled.evaluate(values);
      } catch (err: unknown) {
        errors.push(`jsonata evaluation failed: ${err instanceof Error ? err.message : String(err)}`);
        continue;
      }
      if (!sameValue(out, values[field])) {
        errors.push(`evaluated ${field} tree does not match the sealed sample record`);
      }
    }
    return;
  }
  const nodes = mappingNodes(task.params);
  // Several or conditional nodes are pinned by the AST comparison above.
  if (nodes.length !== 1 || nodes[0]!.when) return;
  const component = nodes[0]!.component;
  const bindings = nodes[0]!.bindings ?? [];
  // Shared, wrapped or fallback slots are pinned by the AST comparison above; only a lone reference slot is a plain list.
  const loneSlot = (b: Binding) =>
    !b.wrap && !b.fallback && bindings.filter((other) => other.slot === b.slot).length === 1;
  for (const rec of recordsFor(plan, mapping.entity_type, mapping.bundle)) {
    const values: Record<string, unknown> = { id: rec.id, ...(rec.values ?? {}) };
    let out: unknown;
    try {
      out = await compiled.evaluate(values);
    } catch (err: unknown) {
      errors.push(`jsonata evaluation failed: ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }
    const node = (Array.isArray(out) ? out[0] : out) as
      | { component?: string; props?: Record<string, unknown>; slots?: Record<string, unknown> }
      | undefined;
    if (node?.component !== component) {
      errors.push(`evaluated component ${JSON.stringify(node?.component)} does not match ${component}`);
    }
    for (const binding of bindings) {
      if (binding.prop) {
        const expectedValue = getPath(values, [binding.field, ...(binding.path ?? [])]);
        if (!sameValue(node?.props?.[binding.prop], expectedValue)) {
          errors.push(`evaluated prop ${binding.prop} does not come from ${binding.field}`);
        }
      }
      if (binding.slot && binding.entity && loneSlot(binding)) {
        const ids = getPath(values, [binding.field, ...(binding.path ?? [])]);
        const idList = Array.isArray(ids) ? ids : ids == null ? [] : [ids];
        const actual = node?.slots?.[binding.slot];
        const arr = Array.isArray(actual) ? actual : [];
        if (arr.length !== idList.length) {
          errors.push(`slot ${binding.slot} selected ${arr.length} records, expected ${idList.length}`);
        }
        const pool = recordsFor(plan, binding.entity.entity_type, binding.entity.bundle);
        const entity = `${binding.entity.entity_type}.${binding.entity.bundle}`;
        idList.forEach((id, i) => {
          const idx = pool.findIndex((row) => String(row.id) === String(id));
          const item = arr[i] as { entity?: string; view_mode?: string; record?: number } | undefined;
          if (item?.entity !== entity || item.view_mode !== binding.entity!.view_mode || item.record !== idx) {
            errors.push(`slot ${binding.slot}[${i}] expected ${entity} [${binding.entity!.view_mode}] record ${idx}`);
          }
        });
      }
    }
  }
}

function validateScene(plan: Plan, task: PlanTask, result: Record<string, unknown>, errors: string[]): void {
  const file = readOutputObject(task, result, 'scene-file', errors);
  if (!file) return;
  const name = String(task.params.scene_name ?? '');
  const scenes = Array.isArray(file.scenes) ? file.scenes : [];
  const selected = scenes.filter((scene) => isObj(scene) && scene.name === name);
  if (selected.length !== 1) {
    errors.push(`scene-file must contain exactly one scene named ${JSON.stringify(name)}`);
    return;
  }
  if (!equalIgnoreKeyOrder(selected[0]!.items, task.params.items)) {
    errors.push('write-scene items do not match the sealed params');
  }
  const baseline = plan.composition?.scenes.find((snap) => snap.path === task.params.scene_path);
  const baselineScenes = Array.isArray(baseline?.file?.scenes) ? (baseline!.file.scenes as unknown[]) : [];
  const expectedSiblings = baselineScenes.filter((scene) => isObj(scene) && scene.name !== name);
  const actualSiblings = scenes.filter((scene) => isObj(scene) && scene.name !== name);
  if (expectedSiblings.length && !equalIgnoreKeyOrder(actualSiblings, expectedSiblings)) {
    errors.push('sibling scenes do not match the frozen baseline');
  }
}

function validateSample(plan: Plan, task: PlanTask, result: Record<string, unknown>, errors: string[]): void {
  const output = readOutputValue(task, result, 'sample-data', errors);
  if (output == null) return;
  const written = Array.isArray(output) ? output : [];
  const declared = (task.params.records as SampleRec[]) ?? [];
  const bundle = task.params.bundle as { entity_type?: string; bundle?: string } | undefined;
  const baseline =
    bundle?.entity_type && bundle.bundle
      ? (plan.composition?.samples.find((s) => s.entity_type === bundle.entity_type && s.bundle === bundle.bundle)
          ?.records ?? [])
      : [];
  const expectedIds = overlaySampleRecords(baseline, declared).map((rec) => String(rec.id));
  const writtenIds = written.map((row) => (isObj(row) ? String(row.id) : ''));
  if (JSON.stringify(writtenIds) !== JSON.stringify(expectedIds)) {
    errors.push('sample ids/order do not match the sealed records');
  }
  for (const rec of declared) {
    const found = written.find((row) => isObj(row) && String(row.id) === String(rec.id));
    if (!found || !isObj(found)) {
      errors.push(`sample record ${rec.id} is missing`);
      continue;
    }
    for (const [key, value] of Object.entries(rec.values ?? {})) {
      if (!sameValue(found[key], value)) errors.push(`sample record ${rec.id} field ${key} does not match`);
    }
  }
}

function validateComponent(task: PlanTask, result: Record<string, unknown>, errors: string[]): void {
  const component = task.params.component as {
    props?: { properties?: Record<string, unknown> };
    slots?: Record<string, unknown>;
  };
  const propNames = Object.keys(component.props?.properties ?? {});
  const slotNames = Object.keys(component.slots ?? {});
  if (!propNames.length && !slotNames.length) return;
  const inspection = isObj(result.inspection) ? result.inspection : undefined;
  const inspectedProps = Array.isArray(inspection?.props) ? inspection.props.map(String) : [];
  const inspectedSlots = Array.isArray(inspection?.slots) ? inspection.slots.map(String) : [];
  const blobs = Object.values(result)
    .filter((value): value is string => typeof value === 'string')
    .join('\n');
  for (const name of propNames) {
    if (inspectedProps.includes(name) || blobs.includes(name)) continue;
    errors.push(`component prop "${name}" is not evidenced in the result`);
  }
  for (const name of slotNames) {
    if (inspectedSlots.includes(name) || blobs.includes(name)) continue;
    errors.push(`component slot "${name}" is not evidenced in the result`);
  }
}

function readOutputText(task: PlanTask, result: Record<string, unknown>, key: string, errors: string[]): string | null {
  const value = readOutputValue(task, result, key, errors);
  if (value == null) return null;
  if (typeof value === 'string') return value;
  errors.push(`${key} must be a string`);
  return null;
}

function readOutputObject(
  task: PlanTask,
  result: Record<string, unknown>,
  key: string,
  errors: string[],
): Record<string, unknown> | null {
  const value = readOutputValue(task, result, key, errors);
  if (value == null) return null;
  if (isObj(value)) return value;
  if (typeof value === 'string') {
    const parsed = parseYaml(value);
    if (isObj(parsed)) return parsed;
  }
  errors.push(`${key} must be an object`);
  return null;
}

function readOutputValue(task: PlanTask, result: Record<string, unknown>, key: string, errors: string[]): unknown {
  const output = task.contract.outputs[key] ?? Object.values(task.contract.outputs)[0];
  if (!output) {
    errors.push(`missing output contract ${key}`);
    return null;
  }
  if (output.submission === 'direct') {
    if (!output.path || !existsSync(output.path)) {
      errors.push(`file not found: ${output.path ?? key}`);
      return null;
    }
    const raw = readFileSync(output.path, 'utf8');
    if (/\.ya?ml$/.test(output.path)) return parseYaml(raw);
    return raw;
  }
  if (!(key in result) && !(Object.keys(task.contract.outputs)[0]! in result)) {
    errors.push(`missing required output "${key}"`);
    return null;
  }
  return result[key] ?? result[Object.keys(task.contract.outputs)[0]!];
}

function getPath(obj: unknown, parts: string[]): unknown {
  let current = obj;
  for (const part of parts) {
    if (!isObj(current)) return undefined;
    current = current[part];
  }
  return current;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

function equalIgnoreKeyOrder(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((value, i) => equalIgnoreKeyOrder(value, b[i]));
  }
  if (isObj(a) && isObj(b)) {
    const aKeys = Object.keys(a).sort();
    const bKeys = Object.keys(b).sort();
    if (aKeys.length !== bKeys.length || aKeys.some((key, i) => key !== bKeys[i])) return false;
    return aKeys.every((key) => equalIgnoreKeyOrder(a[key], b[key]));
  }
  return Object.is(a, b);
}

function isObj(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
