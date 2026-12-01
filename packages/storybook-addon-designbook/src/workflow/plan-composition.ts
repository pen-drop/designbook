/**
 * Derive a composition tree from a sealed (or draft) writing-design plan.
 * Task params plus the frozen snapshot are the only inputs — no workspace rediscovery.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, relative } from 'node:path';
import { substitute } from '../scene-model/builders/scene-builder.js';
import type { Plan, PlanTask } from './plan-document.js';

export const WRITING_DESIGN_WORKFLOWS = new Set(['design-entity', 'design-component', 'design-screen', 'design-shell']);

export interface CompositionComponentSnapshot {
  id: string;
  contract: Record<string, unknown>;
  source: string;
  hash: string;
}

export interface CompositionMappingSnapshot {
  identity: Record<string, unknown>;
  component?: string;
  bindings?: unknown[];
  nodes?: unknown[];
  source: string;
  hash: string;
}

export interface CompositionSampleSnapshot {
  entity_type: string;
  bundle: string;
  records: Array<{ id: string; summary?: string; values?: Record<string, unknown> }>;
}

export interface CompositionSceneSnapshot {
  path: string;
  file: Record<string, unknown>;
  hash?: string;
}

export interface CompositionInputs {
  components: CompositionComponentSnapshot[];
  mappings: CompositionMappingSnapshot[];
  samples: CompositionSampleSnapshot[];
  scenes: CompositionSceneSnapshot[];
  data_model: Record<string, unknown>;
  /** Configured `component.namespace`, sealed by plan build; qualifies bare planned writes. */
  namespace?: string;
  /** Configured data root, sealed for resolving filesystem scene aliases from snapshots. */
  data_dir?: string;
}

export type CompositionStatus = 'neu' | 'geändert' | 'wiederverwendet';

export interface CompositionNode {
  kind: 'scene' | 'entity' | 'component' | 'prop' | 'slot' | 'image' | 'scene-ref';
  identity: string;
  children: CompositionNode[];
  status?: CompositionStatus;
  source?: string;
  target?: string;
  mode?: string;
  count?: number;
  path?: string;
  scope?: string;
  record?: number | string;
}

export interface CompositionTree {
  roots: CompositionNode[];
}

export interface BindingWrap {
  component: string;
  /** Literal values, or `{ field, path? }` read from the mapped bundle. */
  props?: Record<string, unknown>;
  prop?: string;
  slot?: string;
  /** Literal string content per slot, emitted before `slot`. */
  slots?: Record<string, string>;
  /** Inner wrapper placed into this level's `prop`/`slot`; the binding's field goes into the innermost level. */
  wrap?: BindingWrap;
}

export interface WrapFieldRef {
  field: string;
  path?: string[];
}

/** A wrap prop value whose keys are exactly `field` and optional `path` reads a field; anything else is a literal. */
export function isWrapFieldRef(v: unknown): v is WrapFieldRef {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.field === 'string' &&
    Object.keys(o).every((k) => k === 'field' || k === 'path') &&
    (o.path === undefined || (Array.isArray(o.path) && o.path.every((x) => typeof x === 'string')))
  );
}

export interface Binding {
  field: string;
  prop?: string;
  slot?: string;
  path?: string[];
  entity?: { entity_type: string; bundle: string; view_mode: string };
  wrap?: BindingWrap;
  /** Slot bindings only: placed instead of the binding's content when its field is empty. */
  fallback?: LiteralNode;
}

/** A component node with literal props and literal string slots only. */
export interface LiteralNode {
  component: string;
  props?: Record<string, unknown>;
  slots?: Record<string, string>;
}

/** One top-level node of an entity-binding mapping. */
export interface MappingNode {
  component: string;
  /** Literal values, or `{ field, path? }` read from the mapped bundle. */
  props?: Record<string, unknown>;
  slots?: Record<string, string>;
  bindings?: Binding[];
  /** The node renders only when this field is non-empty. */
  when?: WrapFieldRef;
  /** Rendered instead when `when` is false. */
  fallback?: LiteralNode;
}

/** Every entity-binding mapping as its node list; the legacy `component` + `bindings` form is one node. */
export function mappingNodes(params: Record<string, unknown>): MappingNode[] {
  if (Array.isArray(params.nodes)) return params.nodes as MappingNode[];
  return [{ component: String(params.component ?? ''), bindings: (params.bindings as Binding[] | undefined) ?? [] }];
}

interface IndexedTask {
  step: string;
  task: PlanTask;
}

function allTasks(plan: Plan): IndexedTask[] {
  const out: IndexedTask[] = [];
  for (const step of plan.steps) for (const task of step.tasks) out.push({ step: step.name, task });
  return out;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function asString(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function loc(step: string, task: PlanTask, path: string): string {
  const title = task.title ? ` [${task.title}]` : '';
  const prefix = step === 'map-entity' ? 'map-entity' : task.name.replace(/--.*$/, '');
  return path ? `${prefix}${title} ${path}` : `${prefix}${title}`.trim();
}

function getBundle(
  model: Record<string, unknown>,
  entityType: string,
  bundle: string,
): Record<string, unknown> | undefined {
  const content = isObj(model.content) ? model.content : undefined;
  const config = isObj(model.config) ? model.config : undefined;
  for (const pool of [content, config]) {
    if (!pool) continue;
    const et = pool[entityType];
    if (!isObj(et)) continue;
    const b = et[bundle];
    if (isObj(b)) return b;
  }
  return undefined;
}

function componentTreeFieldNames(bundle: Record<string, unknown>): string[] {
  return Object.entries(bundleFields(bundle))
    .filter(([, def]) => isObj(def) && def.type === 'component_tree')
    .map(([name]) => name);
}

export function componentTreeFields(model: Record<string, unknown>, entityType: string, bundle: string): string[] {
  const def = getBundle(model, entityType, bundle);
  return def ? componentTreeFieldNames(def) : [];
}

function bundleFields(bundle: Record<string, unknown>): Record<string, unknown> {
  return isObj(bundle.fields) ? bundle.fields : {};
}

function viewModes(bundle: Record<string, unknown>): Record<string, unknown> {
  return isObj(bundle.view_modes) ? bundle.view_modes : {};
}

function fieldSettings(field: Record<string, unknown>): Record<string, unknown> {
  return isObj(field.settings) ? field.settings : {};
}

function isRefType(type: unknown): boolean {
  return type === 'reference' || type === 'entity_reference';
}

function isImageType(type: unknown): boolean {
  return type === 'image';
}

export function imageFieldStyle(
  model: Record<string, unknown>,
  entityType: string,
  bundleName: string,
  fieldName: string,
): string | undefined {
  const bundle = getBundle(model, entityType, bundleName);
  const field = bundle && bundleFields(bundle)[fieldName];
  return isObj(field) && isImageType(field.type) ? asString(fieldSettings(field).image_style) : undefined;
}

function declaredTargetBundles(settings: Record<string, unknown>): string[] {
  const out: string[] = [];
  const one = asString(settings.target_bundle);
  if (one) out.push(one);
  if (Array.isArray(settings.target_bundles)) {
    for (const item of settings.target_bundles) {
      if (typeof item === 'string' && item) out.push(item);
    }
  }
  return [...new Set(out)];
}

function parseEntityId(entity: string): { entity_type: string; bundle: string } {
  const dot = entity.indexOf('.');
  if (dot < 0) return { entity_type: entity, bundle: '' };
  return { entity_type: entity.slice(0, dot), bundle: entity.slice(dot + 1) };
}

function sha256(buf: Buffer | string): string {
  return createHash('sha256').update(buf).digest('hex');
}

export function overlaySampleRecords<T extends { id: string }>(baseline: T[], planned: T[]): T[] {
  const plannedById = new Map(planned.map((rec) => [String(rec.id), rec]));
  const seen = new Set<string>();
  const out: T[] = [];
  for (const rec of baseline) {
    const id = String(rec.id);
    seen.add(id);
    out.push(plannedById.get(id) ?? rec);
  }
  for (const rec of planned) {
    if (!seen.has(String(rec.id))) out.push(rec);
  }
  return out;
}

export function verifyCompositionHashes(composition: CompositionInputs): string[] {
  const errors: string[] = [];
  const check = (kind: string, items: Array<{ source?: string; hash?: string }>) => {
    items.forEach((item, i) => {
      if (!item.source) return;
      if (!existsSync(item.source)) {
        errors.push(`composition.${kind}[${i}].source: missing file ${item.source}`);
        return;
      }
      if (!item.hash) return;
      const actual = sha256(readFileSync(item.source));
      if (actual !== item.hash) errors.push(`composition.${kind}[${i}].hash: mismatch`);
    });
  };
  check('components', composition.components);
  check('mappings', composition.mappings);
  return errors;
}

function qualify(name: string, known: Iterable<string>): string {
  if (name.includes(':')) return name;
  const ids = [...known];
  const hit = ids.find((id) => id === name || id.endsWith(`:${name}`));
  if (hit) return hit;
  const prefixes = [
    ...new Set(ids.map((id) => (id.includes(':') ? id.slice(0, id.indexOf(':')) : '')).filter(Boolean)),
  ];
  if (prefixes.length === 1) return `${prefixes[0]}:${name}`;
  return name;
}

function contractProps(contract: Record<string, unknown>): Record<string, unknown> {
  const props = contract.props;
  const properties = isObj(props) && isObj(props.properties) ? props.properties : {};
  const variants = Array.isArray(contract.variants)
    ? contract.variants.map((variant) => (isObj(variant) ? asString(variant.id) : '')).filter(Boolean)
    : isObj(contract.variants)
      ? Object.keys(contract.variants)
      : [];
  return variants.length ? { ...properties, variant: { type: 'string', enum: variants } } : properties;
}

function contractSlots(contract: Record<string, unknown>): Record<string, unknown> {
  return isObj(contract.slots) ? contract.slots : {};
}

function literalTypeOk(schema: unknown, value: unknown): boolean {
  if (isObj(schema) && Array.isArray(schema.enum) && !schema.enum.includes(value)) return false;
  if (!isObj(schema) || schema.type == null) return true;
  const t = schema.type;
  if (t === 'boolean') return typeof value === 'boolean';
  if (t === 'string') return typeof value === 'string';
  if (t === 'number' || t === 'integer') return typeof value === 'number';
  if (t === 'array') return Array.isArray(value);
  if (t === 'object') return isObj(value);
  return true;
}

interface SamplePool {
  entity_type: string;
  bundle: string;
  records: Array<{ id: string; values?: Record<string, unknown> }>;
}

interface MappingRec {
  task: PlanTask;
  step: string;
  entity_type: string;
  bundle: string;
  mode_kind: string;
  view_mode: string;
  form_mode: string;
  /** `nodes[0].component` for a sections mapping. */
  component: string;
  /** All nodes' bindings for a sections mapping. */
  bindings: Binding[];
  /** Present only for a sections (`nodes`) mapping. */
  nodes?: MappingNode[];
}

function mappingShape(params: Record<string, unknown>): Pick<MappingRec, 'component' | 'bindings' | 'nodes'> {
  if (Array.isArray(params.nodes)) {
    const nodes = params.nodes as MappingNode[];
    return { nodes, component: asString(nodes[0]?.component), bindings: nodes.flatMap((n) => n.bindings ?? []) };
  }
  return {
    component: asString(params.component),
    bindings: Array.isArray(params.bindings) ? (params.bindings as Binding[]) : [],
  };
}

function mappingKey(m: {
  entity_type: string;
  bundle: string;
  mode_kind: string;
  view_mode: string;
  form_mode: string;
}): string {
  const mode = m.mode_kind === 'form' ? m.form_mode : m.view_mode;
  return `${m.entity_type}.${m.bundle}:${m.mode_kind}:${mode}`;
}

export function deriveComposition(plan: Plan): { tree: CompositionTree; errors: string[] } {
  const errors: string[] = [];
  const composition = plan.composition;
  if (!composition) {
    if (WRITING_DESIGN_WORKFLOWS.has(plan.workflow)) errors.push('composition snapshot is required');
    return { tree: { roots: [] }, errors };
  }

  const tasks = allTasks(plan);
  const model = composition.data_model ?? {};
  const knownIds = new Set<string>();
  for (const snap of composition.components) knownIds.add(snap.id);
  const collectQualifiedIds = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(collectQualifiedIds);
      return;
    }
    if (!isObj(value)) return;
    if (typeof value.component === 'string' && value.component.includes(':')) knownIds.add(value.component);
    for (const nested of Object.values(value)) collectQualifiedIds(nested);
  };
  // Sample values never name a contract, so they never qualify a planned write.
  for (const { task } of tasks) {
    if (task.name !== 'create-sample-data') collectQualifiedIds(task.params);
  }

  const plannedWrites = new Map<string, { task: PlanTask; step: string; contract: Record<string, unknown> }>();
  const producerCount = new Map<string, string[]>();
  for (const { step, task } of tasks) {
    if (task.name !== 'write-component') continue;
    const c = task.params.component;
    if (!isObj(c)) continue;
    const bare = asString(c.component);
    const id =
      composition.namespace && !bare.includes(':') ? `${composition.namespace}:${bare}` : qualify(bare, knownIds);
    knownIds.add(id);
    const titles = producerCount.get(id) ?? [];
    titles.push(task.title || bare);
    producerCount.set(id, titles);
    plannedWrites.set(id, { task, step, contract: c });
  }
  for (const [id, titles] of producerCount) {
    if (titles.length > 1) errors.push(`write-component: duplicate producer for ${id}`);
  }

  const components = new Map<string, { contract: Record<string, unknown>; status: CompositionStatus }>();
  for (const snap of composition.components) {
    const status: CompositionStatus = plannedWrites.has(snap.id) ? 'geändert' : 'wiederverwendet';
    components.set(snap.id, { contract: snap.contract, status });
  }
  for (const [id, w] of plannedWrites) {
    if (!components.has(id)) components.set(id, { contract: w.contract, status: 'neu' });
    else components.set(id, { contract: w.contract, status: 'geändert' });
  }

  const samples = new Map<string, SamplePool>();
  // Error locators point at each record's source: the planned task params or the frozen baseline.
  const sampleAt = new Map<string, (path: string) => string>();
  const recordAt = new Map<string, (path: string) => string>();
  composition.samples.forEach((snap, i) => {
    const key = `${snap.entity_type}.${snap.bundle}`;
    samples.set(key, { entity_type: snap.entity_type, bundle: snap.bundle, records: snap.records });
    sampleAt.set(key, (path) => `composition.samples[${i}]${path ? `.${path}` : ''}`);
    snap.records.forEach((rec, k) =>
      recordAt.set(`${key}#${rec.id}`, (path) => `composition.samples[${i}].records[${k}].${path}`),
    );
  });
  const sampleProducers = new Map<string, string[]>();
  for (const { step, task } of tasks) {
    if (task.name !== 'create-sample-data') continue;
    const bundle = isObj(task.params.bundle) ? task.params.bundle : {};
    const entity_type = asString(bundle.entity_type);
    const b = asString(bundle.bundle);
    const key = `${entity_type}.${b}`;
    const titles = sampleProducers.get(key) ?? [];
    titles.push(task.title || key);
    sampleProducers.set(key, titles);
    const planned = Array.isArray(task.params.records) ? (task.params.records as SamplePool['records']) : [];
    const baseline = samples.get(key)?.records ?? [];
    samples.set(key, { entity_type, bundle: b, records: overlaySampleRecords(baseline, planned) });
    sampleAt.set(key, (path) => loc(step, task, path));
    planned.forEach((rec, k) => recordAt.set(`${key}#${rec.id}`, (path) => loc(step, task, `records[${k}].${path}`)));
  }
  for (const [key, titles] of sampleProducers) {
    if (titles.length > 1) errors.push(`create-sample-data: duplicate producer for ${key}`);
  }

  const mappings = new Map<string, MappingRec>();
  const mappingProducers = new Map<string, string[]>();
  composition.mappings.forEach((snap, i) => {
    const identity = isObj(snap.identity) ? snap.identity : {};
    const rec: MappingRec = {
      task: {
        name: 'map-entity--design-screen',
        title: asString(identity.bundle) || `mapping-${i}`,
        done: false,
        params: {
          mapping: identity,
          ...(snap.component !== undefined && { component: snap.component }),
          ...(snap.bindings !== undefined && { bindings: snap.bindings }),
          ...(snap.nodes !== undefined && { nodes: snap.nodes }),
        },
        contract: { outputs: {} },
        results: null,
      },
      step: 'map-entity',
      entity_type: asString(identity.entity_type),
      bundle: asString(identity.bundle),
      mode_kind: asString(identity.mode_kind) || 'view',
      view_mode: asString(identity.view_mode),
      form_mode: asString(identity.form_mode),
      ...mappingShape({ ...snap }),
    };
    mappings.set(mappingKey(rec), rec);
  });
  for (const { step, task } of tasks) {
    if (task.name !== 'map-entity--design-screen' && !task.name.startsWith('map-entity')) continue;
    const mapping = isObj(task.params.mapping) ? task.params.mapping : {};
    const rec: MappingRec = {
      task,
      step,
      entity_type: asString(mapping.entity_type),
      bundle: asString(mapping.bundle),
      mode_kind: asString(mapping.mode_kind) || 'view',
      view_mode: asString(mapping.view_mode),
      form_mode: asString(mapping.form_mode),
      ...mappingShape(task.params),
    };
    const key = mappingKey(rec);
    const titles = mappingProducers.get(key) ?? [];
    titles.push(task.title || key);
    mappingProducers.set(key, titles);
    mappings.set(key, rec);
  }
  for (const [key, titles] of mappingProducers) {
    if (titles.length > 1) errors.push(`map-entity: duplicate producer for ${key}`);
  }

  for (const rec of mappings.values()) {
    const prefix = (path: string) => loc(rec.step, rec.task, path);
    const bundle = getBundle(model, rec.entity_type, rec.bundle);
    if (!bundle) {
      errors.push(`${prefix('mapping')}: unknown bundle ${rec.entity_type}.${rec.bundle}`);
      continue;
    }
    const mode = rec.mode_kind === 'form' ? rec.form_mode : rec.view_mode;
    if (rec.mode_kind !== 'form' && !(mode in viewModes(bundle))) {
      errors.push(`${prefix('mapping.view_mode')}: ${rec.entity_type}.${rec.bundle} has no view mode "${mode}"`);
    }
    const treeFields = componentTreeFieldNames(bundle);
    if (treeFields.length > 1) {
      errors.push(`${prefix('mapping')}: at most one component_tree field on ${rec.entity_type}.${rec.bundle}`);
      continue;
    }
    if (treeFields.length) {
      if (rec.task.params.component !== undefined || rec.task.params.nodes !== undefined) {
        errors.push(
          `${prefix('component')}: ${rec.entity_type}.${rec.bundle} has a component_tree field; omit the wrapping component`,
        );
      }
      if (rec.bindings.length) {
        errors.push(`${prefix('bindings')}: component_tree composition is the sample tree`);
      }
      const pool = samples.get(`${rec.entity_type}.${rec.bundle}`);
      if (!pool || pool.records.length === 0) {
        errors.push(`${prefix('mapping')}: empty required samples for ${rec.entity_type}.${rec.bundle}`);
      }
      continue;
    }
    if (rec.mode_kind !== 'form') {
      const modeDef = viewModes(bundle)[mode];
      const builder = isObj(modeDef) ? asString(modeDef.builder) : '';
      if (builder && builder !== 'entity-binding') {
        errors.push(
          `${prefix('mapping')}: ${rec.entity_type}.${rec.bundle}:${mode} uses unsupported builder ${builder}`,
        );
        continue;
      }
    }
    const sections = Array.isArray(rec.task.params.nodes);
    if (sections) {
      if (rec.task.params.component !== undefined || rec.task.params.bindings !== undefined) {
        errors.push(`${prefix('nodes')}: nodes excludes component and bindings`);
      }
      if (!rec.nodes?.length) {
        errors.push(`${prefix('nodes')}: nodes must not be empty`);
        continue;
      }
    } else {
      if (!rec.component) {
        errors.push(`${prefix('component')}: entity-binding mapping requires a component`);
        continue;
      }
      if (!Array.isArray(rec.task.params.bindings)) {
        errors.push(`${prefix('bindings')}: entity-binding mapping requires bindings`);
      }
    }
    const fields = bundleFields(bundle);
    /** A literal or (when `fieldRefs`) `{ field, path? }` value for prop `k` of a contract. */
    const checkPropValue = (
      k: string,
      v: unknown,
      contract: Record<string, unknown>,
      at: (sub: string) => string,
      fieldRefs: boolean,
    ) => {
      const schema = contract[k];
      if (!(k in contract)) errors.push(`${at(`.props.${k}`)}: unknown prop ${k}`);
      else if (fieldRefs && isWrapFieldRef(v)) {
        const ref = fields[v.field];
        if (!(v.field in fields)) errors.push(`${at(`.props.${k}`)}: unknown field ${v.field}`);
        else if (isObj(ref) && (isImageType(ref.type) || isRefType(ref.type))) {
          errors.push(`${at(`.props.${k}`)}: ${v.field} is an image or reference field`);
        }
      } else if (!literalTypeOk(schema, v)) {
        const type = isObj(schema) && schema.type != null ? String(schema.type) : 'enum';
        errors.push(`${at(`.props.${k}`)}: literal does not match ${type}`);
      }
    };
    const checkLiteralSlots = (
      values: Record<string, unknown> | undefined,
      contractSlotNames: Record<string, unknown>,
      at: (sub: string) => string,
      bound?: string,
    ) => {
      for (const [k, v] of Object.entries(values ?? {})) {
        if (!(k in contractSlotNames)) errors.push(`${at(`.slots.${k}`)}: unknown slot ${k}`);
        else if (typeof v !== 'string') errors.push(`${at(`.slots.${k}`)}: literal slot content must be a string`);
        else if (k === bound) errors.push(`${at(`.slots.${k}`)}: slot content is both literal and bound`);
      }
    };
    const checkLiteralNode = (node: LiteralNode, at: (sub: string) => string) => {
      const c = components.get(node.component);
      if (!c) {
        errors.push(`${at('.component')}: no contract for ${node.component}`);
        return;
      }
      const cProps = contractProps(c.contract);
      for (const [k, v] of Object.entries(node.props ?? {})) {
        // The compiler reads any `{ field, path? }` value as a field, so a fallback may not hold one.
        if (isWrapFieldRef(v)) errors.push(`${at(`.props.${k}`)}: fallback props are literal only`);
        else checkPropValue(k, v, cProps, at, false);
      }
      checkLiteralSlots(node.slots, contractSlots(c.contract), at);
    };
    const nodes: MappingNode[] = sections ? rec.nodes! : [{ component: rec.component, bindings: rec.bindings }];
    nodes.forEach((node, n) => {
      const np = sections ? `nodes[${n}]` : '';
      const nodeAt = (sub: string) => prefix(np ? `${np}${sub}` : sub.replace(/^\./, ''));
      if (sections) {
        if (node.when) {
          if (!(node.when.field in fields)) errors.push(`${nodeAt('.when')}: unknown field ${node.when.field}`);
        } else if (node.fallback) {
          errors.push(`${nodeAt('.fallback')}: fallback requires when`);
        }
        if (node.fallback) checkLiteralNode(node.fallback, (sub) => nodeAt(`.fallback${sub}`));
      }
      const comp = components.get(node.component);
      if (!comp) {
        errors.push(`${nodeAt('.component')}: no contract for ${node.component}`);
        return;
      }
      const props = contractProps(comp.contract);
      const slots = contractSlots(comp.contract);
      const used = new Set<string>();
      for (const [k, v] of Object.entries(node.props ?? {})) {
        used.add(`prop:${k}`);
        checkPropValue(k, v, props, nodeAt, true);
      }
      checkLiteralSlots(node.slots, slots, nodeAt);
      (node.bindings ?? []).forEach((b, i) => {
        const p = `${np ? `${np}.` : ''}bindings[${i}]`;
        const known = b.field in fields;
        if (!known) {
          errors.push(`${prefix(`${p}.field`)}: unknown field ${b.field}`);
        }
        const rawField = fields[b.field];
        const field = isObj(rawField) ? rawField : {};
        if (known && isImageType(field.type)) {
          const style = imageFieldStyle(model, rec.entity_type, rec.bundle, b.field);
          const styles = isObj(model.config) && isObj(model.config.image_style) ? model.config.image_style : {};
          if (!b.slot || b.prop || b.entity || b.path?.length) {
            errors.push(`${prefix(p)}: image field ${b.field} requires a slot binding without prop, entity or path`);
          }
          if (!style || !(style in styles)) {
            errors.push(`${prefix(p)}: image field ${b.field} requires a declared settings.image_style`);
          }
        }
        if (b.prop && b.slot) errors.push(`${prefix(p)}: names both prop and slot`);
        if (b.prop) {
          const t = `prop:${b.prop}`;
          if (used.has(t)) errors.push(`${prefix(`${p}.prop`)}: duplicate target ${b.prop}`);
          used.add(t);
          if (!(b.prop in props)) errors.push(`${prefix(`${p}.prop`)}: unknown prop ${b.prop}`);
        }
        if (b.fallback) {
          if (!b.slot || b.prop) errors.push(`${prefix(`${p}.fallback`)}: fallback requires a slot binding`);
          checkLiteralNode(b.fallback, (sub) => prefix(`${p}.fallback${sub}`));
        }
        if (b.wrap) {
          if (!b.slot) errors.push(`${prefix(`${p}.wrap`)}: requires a slot binding`);
          // Each level is checked alike; only the innermost one receives the binding's field.
          for (let w: BindingWrap | undefined = b.wrap, path = `${p}.wrap`; w; path += '.wrap', w = w.wrap) {
            const at = (sub: string) => prefix(`${path}${sub}`);
            if (w.prop && w.slot) errors.push(`${at('')}: names both prop and slot`);
            else if (!w.prop && !w.slot) errors.push(`${at('')}: names neither prop nor slot`);
            if (!w.wrap && w.prop && (isImageType(field.type) || isRefType(field.type))) {
              errors.push(`${at('.prop')}: ${b.field} requires wrap.slot`);
            }
            const wrapper = components.get(w.component);
            if (!wrapper) {
              errors.push(`${at('.component')}: no contract for ${w.component}`);
              continue;
            }
            const wrapProps = contractProps(wrapper.contract);
            const wrapSlots = contractSlots(wrapper.contract);
            if (w.prop && !(w.prop in wrapProps)) errors.push(`${at('.prop')}: unknown prop ${w.prop}`);
            if (w.slot && !(w.slot in wrapSlots)) {
              errors.push(`${at('.slot')}: unknown slot ${w.slot}`);
            }
            for (const [k, v] of Object.entries(w.props ?? {})) {
              if (k === w.prop) errors.push(`${at(`.props.${k}`)}: duplicates wrap.prop`);
              else checkPropValue(k, v, wrapProps, at, true);
            }
            checkLiteralSlots(w.slots, wrapSlots, at, w.slot);
          }
        }
        if (b.slot) {
          // Several slot bindings fill one slot in binding order; only props are unique.
          if (!(b.slot in slots)) errors.push(`${prefix(`${p}.slot`)}: unknown slot ${b.slot}`);
          if (node.slots && b.slot in node.slots) {
            errors.push(`${nodeAt(`.slots.${b.slot}`)}: slot content is both literal and bound`);
          }
          const imageBinding = known && isImageType(field.type);
          if (!imageBinding && known && isRefType(field.type) && !b.entity) {
            errors.push(`${prefix(`${p}.entity`)}: reference field ${b.field} requires an entity descriptor`);
          } else if (!imageBinding && b.entity) {
            if (known && !isRefType(field.type)) {
              errors.push(`${prefix(`${p}.entity`)}: ${b.field} is not a reference field`);
            }
            const settings = fieldSettings(field);
            const targetType = asString(settings.target_type);
            const targetBundles = declaredTargetBundles(settings);
            if (
              (targetType && b.entity.entity_type !== targetType) ||
              (targetBundles.length > 0 && !targetBundles.includes(b.entity.bundle))
            ) {
              const shown = targetBundles.length ? targetBundles.join('|') : asString(settings.target_bundle);
              errors.push(
                `${prefix(`${p}.entity`)}: ${b.entity.entity_type}.${b.entity.bundle} is not the declared target ${targetType}.${shown}`,
              );
            }
            const child = getBundle(model, b.entity.entity_type, b.entity.bundle);
            if (!child) {
              errors.push(`${prefix(`${p}.entity`)}: unknown bundle ${b.entity.entity_type}.${b.entity.bundle}`);
            } else if (!(b.entity.view_mode in viewModes(child))) {
              errors.push(
                `${prefix(`${p}.entity.view_mode`)}: ${b.entity.entity_type}.${b.entity.bundle} has no view mode "${b.entity.view_mode}"`,
              );
            }
            const childKey = `${b.entity.entity_type}.${b.entity.bundle}:view:${b.entity.view_mode}`;
            if (!mappings.has(childKey)) {
              errors.push(`${prefix(`${p}.entity`)}: missing mapping ${childKey}`);
            }
            const pool = samples.get(`${b.entity.entity_type}.${b.entity.bundle}`);
            if (!pool || pool.records.length === 0) {
              errors.push(
                `${prefix(`${p}.entity`)}: empty required samples for ${b.entity.entity_type}.${b.entity.bundle}`,
              );
            }
          }
        }
      });
    });
  }

  function treeField(entityType: string, bundle: string): string | undefined {
    const fields = componentTreeFields(model, entityType, bundle);
    return fields.length === 1 ? fields[0] : undefined;
  }

  function validateTree(items: unknown[], at: (path: string) => string, path: string): void {
    items.forEach((item, i) => {
      const p = `${path}[${i}]`;
      if (!isObj(item) || typeof item.component !== 'string') {
        errors.push(`${at(p)}: expected ComponentNode`);
        return;
      }
      const id = item.component;
      const comp = components.get(id);
      if (!comp) errors.push(`${at(`${p}.component`)}: no contract for ${id}`);
      if (item.props !== undefined && !isObj(item.props)) errors.push(`${at(`${p}.props`)}: expected object`);
      if (item.slots !== undefined && !isObj(item.slots)) errors.push(`${at(`${p}.slots`)}: expected object`);
      const props = comp ? contractProps(comp.contract) : {};
      if (comp && isObj(item.props)) {
        for (const [k, v] of Object.entries(item.props)) {
          if (!(k in props)) errors.push(`${at(`${p}.props.${k}`)}: unknown prop ${k}`);
          else if (!literalTypeOk(props[k], v)) errors.push(`${at(`${p}.props.${k}`)}: ${k} type mismatch`);
        }
      }
      if (!isObj(item.slots)) return;
      for (const [slot, val] of Object.entries(item.slots)) {
        if (typeof val === 'string') continue;
        if (Array.isArray(val)) validateTree(val, at, `${p}.slots.${slot}`);
        else errors.push(`${at(`${p}.slots.${slot}`)}: expected string or ComponentNode[]`);
      }
    });
  }

  // Every record of every tree bundle is validated once, independent of what is displayed.
  for (const [key, pool] of samples) {
    const fields = componentTreeFields(model, pool.entity_type, pool.bundle);
    if (!fields.length) continue;
    const at = sampleAt.get(key)!;
    if (fields.length > 1) {
      errors.push(`${at('')}: at most one component_tree field on ${key}`);
      continue;
    }
    const field = fields[0]!;
    for (const record of pool.records) {
      const recAt = recordAt.get(`${key}#${record.id}`)!;
      const path = `values.${field}`;
      const raw = record.values?.[field];
      if (!Array.isArray(raw)) errors.push(`${recAt(path)}: expected ComponentNode[]`);
      else validateTree(raw, recAt, path);
    }
  }

  function treeNodes(items: unknown[]): CompositionNode[] {
    const nodes: CompositionNode[] = [];
    for (const item of items) {
      if (!isObj(item) || typeof item.component !== 'string') continue;
      const id = item.component;
      const children: CompositionNode[] = [];
      if (isObj(item.slots)) {
        for (const [slot, val] of Object.entries(item.slots)) {
          if (typeof val !== 'string' && !Array.isArray(val)) continue;
          children.push({
            kind: 'slot',
            identity: slot,
            target: slot,
            children: Array.isArray(val) ? treeNodes(val) : [],
          });
        }
      }
      nodes.push({ kind: 'component', identity: id, status: components.get(id)?.status, children });
    }
    return nodes;
  }

  /** One entity node per selected record of a tree bundle, each carrying that record's tree. */
  function treeRecordNodes(
    entityType: string,
    bundle: string,
    field: string,
    indexes: number[],
    mode?: string,
  ): CompositionNode[] {
    const pool = samples.get(`${entityType}.${bundle}`);
    return indexes.map((idx) => {
      const raw = pool?.records[idx]?.values?.[field];
      return {
        kind: 'entity' as const,
        identity: `${entityType}.${bundle}`,
        mode,
        record: idx,
        children: Array.isArray(raw) ? treeNodes(raw) : [],
      };
    });
  }

  function allIndexes(entityType: string, bundle: string): number[] {
    return (samples.get(`${entityType}.${bundle}`)?.records ?? []).map((_, i) => i);
  }

  const sceneFiles = new Map<string, { path: string; file: Record<string, unknown> }>();
  for (const snap of composition.scenes) {
    const id = asString(snap.file.id) || snap.path;
    sceneFiles.set(id, { path: snap.path, file: snap.file });
    if (composition.data_dir) {
      const path = isAbsolute(snap.path) ? relative(composition.data_dir, snap.path) : snap.path;
      if (!path.startsWith('..') && path.endsWith('.scenes.yml')) {
        const aliases = [path.slice(0, -'.scenes.yml'.length), dirname(path)].filter((alias) => alias !== '.');
        for (const alias of aliases) {
          const existing = sceneFiles.get(alias);
          if (existing && existing.path !== snap.path)
            errors.push(`composition.scenes: ambiguous scene alias ${alias}`);
          else sceneFiles.set(alias, { path: snap.path, file: snap.file });
        }
      }
    }
  }
  const sceneTasks: IndexedTask[] = [];
  for (const it of tasks) {
    if (it.task.name === 'write-scene') sceneTasks.push(it);
  }

  const imageStyles = isObj(model.config) && isObj(model.config.image_style) ? model.config.image_style : {};

  function findScene(ref: string): { id: string; name: string; items: unknown[]; path: string } | undefined {
    const colon = ref.indexOf(':');
    const source = colon < 0 ? ref : ref.slice(0, colon);
    const name = colon < 0 ? ref : ref.slice(colon + 1);
    const snap = sceneFiles.get(source);
    if (!snap) return undefined;
    const scenes = Array.isArray(snap.file.scenes) ? snap.file.scenes : [];
    const def = scenes.find((s) => isObj(s) && s.name === name);
    if (!isObj(def)) return undefined;
    return { id: source, name, items: Array.isArray(def.items) ? def.items : [], path: snap.path };
  }

  function selectedCount(rec: MappingRec, binding: Binding, recordIndex: number | undefined): number | undefined {
    if (!binding.entity || !binding.slot) return undefined;
    const parentPool = samples.get(`${rec.entity_type}.${rec.bundle}`);
    if (!parentPool || recordIndex == null) {
      const childPool = samples.get(`${binding.entity.entity_type}.${binding.entity.bundle}`);
      return childPool?.records.length;
    }
    const record = parentPool.records[recordIndex];
    const values = record?.values ?? {};
    const raw = values[binding.field];
    const ids = Array.isArray(raw) ? raw.map((x) => String(x)) : raw != null ? [String(raw)] : [];
    const childPool = samples.get(`${binding.entity.entity_type}.${binding.entity.bundle}`);
    const have = new Set((childPool?.records ?? []).map((r) => r.id));
    const missing = ids.filter((id) => !have.has(id));
    if (missing.length) {
      errors.push(`${loc(rec.step, rec.task, `bindings`)}: missing child ids ${missing.join(', ')}`);
    }
    return ids.length;
  }

  function selectedIndexes(rec: MappingRec, binding: Binding, recordIndex: number | undefined): number[] {
    const child = binding.entity!;
    const childPool = samples.get(`${child.entity_type}.${child.bundle}`);
    const parent =
      recordIndex == null ? undefined : samples.get(`${rec.entity_type}.${rec.bundle}`)?.records[recordIndex];
    if (!parent) return allIndexes(child.entity_type, child.bundle);
    const raw = parent.values?.[binding.field];
    const ids = Array.isArray(raw) ? raw.map(String) : raw != null ? [String(raw)] : [];
    return ids.map((id) => (childPool?.records ?? []).findIndex((r) => r.id === id)).filter((i) => i >= 0);
  }

  /** Legacy mappings list their bindings; a sections mapping lists one component per node. */
  function entityChildren(rec: MappingRec, recordIndex?: number, chain: string[] = []): CompositionNode[] {
    if (!rec.nodes) return bindingNodes(rec, rec.bindings, recordIndex, chain);
    return rec.nodes.map((n) => ({
      kind: 'component' as const,
      identity: n.component,
      status: components.get(n.component)?.status,
      children: bindingNodes(rec, n.bindings ?? [], recordIndex, chain),
    }));
  }

  function bindingNodes(
    rec: MappingRec,
    bindings: Binding[],
    recordIndex?: number,
    chain: string[] = [],
  ): CompositionNode[] {
    const selfKey = mappingKey(rec);
    return bindings.map((b) => {
      if (b.prop) {
        return { kind: 'prop' as const, identity: b.prop, target: b.prop, source: b.field, children: [] };
      }
      const node: CompositionNode = {
        kind: 'slot',
        identity: b.slot ?? '',
        target: b.slot,
        source: b.field,
        children: [],
      };
      // A wrapped field hangs below the innermost wrapper component; `carrier` receives its image/entity children.
      let carrier = node;
      for (let w = b.wrap; w; w = w.wrap) {
        const into = w.slot ?? w.prop ?? '';
        const fieldProps: CompositionNode[] = Object.entries(w.props ?? {}).flatMap(([k, v]) =>
          isWrapFieldRef(v) ? [{ kind: 'prop' as const, identity: k, target: k, source: v.field, children: [] }] : [],
        );
        const next: CompositionNode = {
          kind: w.slot ? 'slot' : 'prop',
          identity: into,
          target: into,
          source: w.wrap ? undefined : b.field,
          children: [],
        };
        carrier.children.push({
          kind: 'component',
          identity: w.component,
          status: components.get(w.component)?.status,
          children: [...fieldProps, next],
        });
        carrier = next;
      }
      const imageStyle = imageFieldStyle(model, rec.entity_type, rec.bundle, b.field);
      if (imageStyle !== undefined) {
        carrier.children.push({ kind: 'image', identity: imageStyle, source: b.field, children: [] });
      } else if (b.entity) {
        carrier.count = selectedCount(rec, b, recordIndex);
        const childKey = `${b.entity.entity_type}.${b.entity.bundle}:view:${b.entity.view_mode}`;
        const child = mappings.get(childKey);
        const childComp = child ? components.get(child.component) : undefined;
        const field = treeField(b.entity.entity_type, b.entity.bundle);
        if (field) {
          carrier.children.push(
            ...treeRecordNodes(
              b.entity.entity_type,
              b.entity.bundle,
              field,
              selectedIndexes(rec, b, recordIndex),
              b.entity.view_mode,
            ),
          );
          return node;
        }
        const nextChain = chain.includes(selfKey) ? chain : [...chain, selfKey];
        if (nextChain.includes(childKey)) {
          errors.push(
            `${loc(rec.step, rec.task, 'bindings')}: cyclic entity reference ${[...nextChain, childKey].join(' → ')}`,
          );
          carrier.children.push({
            kind: 'entity',
            identity: `${b.entity.entity_type}.${b.entity.bundle}`,
            mode: b.entity.view_mode,
            target: child?.component,
            status: childComp?.status,
            children: [],
          });
        } else {
          carrier.children.push({
            kind: 'entity',
            identity: `${b.entity.entity_type}.${b.entity.bundle}`,
            mode: b.entity.view_mode,
            target: child?.component,
            status: childComp?.status,
            children: child ? entityChildren(child, undefined, nextChain) : [],
          });
        }
      }
      return node;
    });
  }

  function walkItems(items: unknown[], chain: string[], step: string, task: PlanTask, path: string): CompositionNode[] {
    const nodes: CompositionNode[] = [];
    items.forEach((item, i) => {
      if (!isObj(item)) return;
      const itemPath = `${path}[${i}]`;
      if (typeof item.entity === 'string') {
        const { entity_type, bundle } = parseEntityId(item.entity);
        const view_mode = asString(item.view_mode);
        if (!view_mode) errors.push(`${loc(step, task, `${itemPath}.view_mode`)}: view_mode is required`);
        const hasRecord = item.record !== undefined;
        const hasRecords = item.records !== undefined;
        if (hasRecord === hasRecords && !hasRecord) {
          // default record 0 is allowed by schema; treat missing as 0
        }
        if (hasRecord && hasRecords) {
          errors.push(`${loc(step, task, itemPath)}: exactly one of record or records`);
        }
        const pool = samples.get(`${entity_type}.${bundle}`);
        const indexes: number[] = hasRecords
          ? ((item.records as number[]) ?? [])
          : [typeof item.record === 'number' ? item.record : 0];
        for (const idx of indexes) {
          if (idx < 0 || (pool && idx >= pool.records.length)) {
            errors.push(`${loc(step, task, itemPath)}: record index ${idx} out of range`);
          }
        }
        const key = `${entity_type}.${bundle}:view:${view_mode}`;
        const rec = mappings.get(key);
        if (!rec) errors.push(`${loc(step, task, itemPath)}: missing mapping ${key}`);
        const field = treeField(entity_type, bundle);
        if (field) {
          nodes.push(...treeRecordNodes(entity_type, bundle, field, indexes, view_mode));
          return;
        }
        const recordIndex = indexes[0];
        const comp = rec ? components.get(rec.component) : undefined;
        nodes.push({
          kind: 'entity',
          identity: item.entity,
          mode: view_mode,
          record: recordIndex,
          target: rec?.component,
          status: comp?.status,
          children: rec ? entityChildren(rec, recordIndex) : [],
        });
        return;
      }
      if (typeof item.component === 'string') {
        const id = qualify(item.component, knownIds);
        const comp = components.get(id);
        if (!comp) errors.push(`${loc(step, task, `${itemPath}.component`)}: no contract for ${id}`);
        const props = comp ? contractProps(comp.contract) : {};
        if (isObj(item.props)) {
          for (const [k, v] of Object.entries(item.props)) {
            if (!(k in props)) errors.push(`${loc(step, task, `${itemPath}.props.${k}`)}: unknown prop ${k}`);
            else if (!literalTypeOk(props[k], v))
              errors.push(`${loc(step, task, `${itemPath}.props.${k}`)}: ${k} type mismatch`);
          }
        }
        const childNodes: CompositionNode[] = [];
        if (isObj(item.slots)) {
          for (const [slot, val] of Object.entries(item.slots)) {
            const nested = Array.isArray(val) ? val : val != null ? [val] : [];
            childNodes.push({
              kind: 'slot',
              identity: slot,
              target: slot,
              children: walkItems(nested, chain, step, task, `${itemPath}.slots.${slot}`),
            });
          }
        }
        nodes.push({
          kind: 'component',
          identity: id,
          status: comp?.status,
          children: childNodes,
        });
        return;
      }
      if (typeof item.scene === 'string') {
        const sceneRef = item.scene;
        if (chain.includes(sceneRef)) {
          errors.push(`${loc(step, task, itemPath)}: cyclic scene reference ${[...chain, sceneRef].join(' → ')}`);
          nodes.push({ kind: 'scene-ref', identity: sceneRef, children: [] });
          return;
        }
        const found = findScene(sceneRef);
        const items = found && isObj(item.with) ? (substitute(found.items, item.with) as unknown[]) : found?.items;
        const children = items ? walkItems(items, [...chain, sceneRef], step, task, `${itemPath}.scene`) : [];
        if (!found && !sceneTasks.some((s) => s.task.params.scene_name === sceneRef.split(':')[1])) {
          errors.push(`${loc(step, task, `${itemPath}.scene`)}: unknown scene ${sceneRef}`);
        }
        nodes.push({ kind: 'scene-ref', identity: sceneRef, children });
        return;
      }
      if (typeof item.image === 'string') {
        if (!(item.image in imageStyles)) {
          errors.push(`${loc(step, task, `${itemPath}.image`)}: unknown image style ${item.image}`);
        }
        nodes.push({ kind: 'image', identity: item.image, children: [] });
      }
    });
    return nodes;
  }

  const roots: CompositionNode[] = [];
  if (sceneTasks.length) {
    for (const { step, task } of sceneTasks) {
      const items = Array.isArray(task.params.items) ? task.params.items : [];
      roots.push({
        kind: 'scene',
        identity: asString(task.params.scene_name) || task.title,
        scope: asString(task.params.scene_scope),
        path: asString(task.params.scene_path),
        children: walkItems(items, [asString(task.params.scene_name)], step, task, 'items'),
      });
    }
  } else {
    const mappedBundles = new Set<string>();
    for (const rec of mappings.values()) {
      mappedBundles.add(`${rec.entity_type}.${rec.bundle}`);
      const mode = rec.mode_kind === 'form' ? rec.form_mode : rec.view_mode;
      const field = treeField(rec.entity_type, rec.bundle);
      if (field) {
        roots.push(
          ...treeRecordNodes(rec.entity_type, rec.bundle, field, allIndexes(rec.entity_type, rec.bundle), mode),
        );
        continue;
      }
      const comp = rec.component ? components.get(rec.component) : undefined;
      roots.push({
        kind: 'entity',
        identity: `${rec.entity_type}.${rec.bundle}`,
        mode,
        target: rec.component || undefined,
        status: comp?.status,
        children: entityChildren(rec),
      });
    }
    for (const [key, pool] of samples) {
      if (mappedBundles.has(key) || !sampleProducers.has(key)) continue;
      const field = treeField(pool.entity_type, pool.bundle);
      if (field)
        roots.push(...treeRecordNodes(pool.entity_type, pool.bundle, field, allIndexes(pool.entity_type, pool.bundle)));
    }
    const used = new Set<string>();
    const collect = (nodes: CompositionNode[]) => {
      for (const node of nodes) {
        if (node.kind === 'component') used.add(node.identity);
        if (node.target) used.add(node.target);
        collect(node.children);
      }
    };
    collect(roots);
    for (const [id, c] of components) {
      if (used.has(id)) continue;
      if (c.status === 'wiederverwendet') continue;
      roots.push({ kind: 'component', identity: id, status: c.status, children: [] });
    }
  }

  return { tree: { roots }, errors };
}

function formatNode(node: CompositionNode): string {
  switch (node.kind) {
    case 'scene': {
      const scope = node.scope ? ` (${node.scope})` : '';
      const path = node.path ? ` ${node.path}` : '';
      return `Scene "${node.identity}"${scope}${path}`;
    }
    case 'entity': {
      let s = node.identity;
      if (node.mode) s += ` [${node.mode}]`;
      if (node.record !== undefined) s += ` record ${node.record}`;
      if (node.target) s += ` → ${node.target}`;
      if (node.status) s += ` (${node.status})`;
      return s;
    }
    case 'prop':
      return `prop ${node.target ?? node.identity}${node.source ? ` ← ${node.source}` : ''}`;
    case 'slot': {
      let s = `slot ${node.target ?? node.identity}`;
      if (node.source) s += ` ← ${node.source}`;
      if (node.count !== undefined) s += ` (reference, ${node.count} selected records)`;
      return s;
    }
    case 'component':
      return `${node.identity}${node.status ? ` (${node.status})` : ''}`;
    case 'image':
      return `image ${node.identity}`;
    case 'scene-ref':
      return `scene ${node.identity}`;
    default:
      return node.identity;
  }
}

export function renderCompositionTree(tree: CompositionTree): string {
  const lines: string[] = [];
  const walk = (node: CompositionNode, prefix: string, isLast: boolean, isRoot: boolean) => {
    if (isRoot) lines.push(formatNode(node));
    else lines.push(prefix + (isLast ? '└─ ' : '├─ ') + formatNode(node));
    const childPrefix = isRoot ? '' : prefix + (isLast ? '   ' : '│  ');
    node.children.forEach((child, i) => {
      walk(child, childPrefix, i === node.children.length - 1, false);
    });
  };
  tree.roots.forEach((root, i) => walk(root, '', i === tree.roots.length - 1, true));
  return lines.join('\n');
}
