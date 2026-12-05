const REFERENCE_TYPES = new Set(['reference', 'entity_reference']);

/** Non-empty string entries from `target_bundle` and each `target_bundles` item, unique, in order. */
function targetBundlesOf(settings) {
  const seen = new Set();
  const bundles = [];
  const add = (value) => {
    if (typeof value === 'string' && value !== '' && !seen.has(value)) {
      seen.add(value);
      bundles.push(value);
    }
  };
  add(settings?.target_bundle);
  if (Array.isArray(settings?.target_bundles)) settings.target_bundles.forEach(add);
  return bundles;
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Config entries of `data.config`: a top-level key with a dot is one entry (type before the
 * last dot, key after it); any other key is a type whose object children are entries.
 * Non-object values are skipped. Declaration order.
 * @returns {{id: string, type: string, key: string, title: string, description: string, def: object}[]}
 */
export function buildConfigEntries(data) {
  const entries = [];
  const add = (type, key, def) => {
    entries.push({
      id: `config:${type}:${key}`,
      type,
      key,
      title: def.label || def.title || key,
      description: def.purpose || def.description || '',
      def,
    });
  };
  for (const [name, value] of Object.entries(data?.config || {})) {
    if (!isObject(value)) continue;
    const dot = name.lastIndexOf('.');
    if (dot >= 0) {
      add(name.slice(0, dot), name.slice(dot + 1), value);
      continue;
    }
    for (const [key, def] of Object.entries(value)) if (isObject(def)) add(name, key, def);
  }
  return entries;
}

/**
 * Derive a graph from a data model: one node per declared content
 * `<entity_type>.<bundle>` and one directed link per `type: reference`
 * or `type: entity_reference` field and target bundle. A reference without bundles targets
 * every declared bundle of its type. Config entities are never nodes. Every reference that
 * cannot become a link is returned in `unresolved` with a reason: `no target type`,
 * `undeclared target bundle`, `undeclared target type` or `config target` (which also
 * carries `config: {type, key}`). A type declared in content and config resolves as content.
 * Returns fresh objects; the input is not mutated.
 */
export function buildDataModelGraph(data) {
  const bundles = new Map();
  const bundlesByType = new Map();
  for (const [type, typeBundles] of Object.entries(data?.content || {})) {
    for (const [bundle, def] of Object.entries(typeBundles || {})) {
      bundles.set(`${type}.${bundle}`, { type, bundle, def: def || {} });
      if (!bundlesByType.has(type)) bundlesByType.set(type, []);
      bundlesByType.get(type).push(bundle);
    }
  }
  const configTypes = new Set(buildConfigEntries(data).map((e) => e.type));

  const nodes = [];
  const links = [];
  const unresolved = [];
  for (const [id, { type, bundle, def }] of bundles) {
    nodes.push({ id, type, bundle, title: def.title || bundle });
    for (const [field, fieldDef] of Object.entries(def.fields || {})) {
      if (!REFERENCE_TYPES.has(fieldDef?.type)) continue;
      const targetType = fieldDef.settings?.target_type;
      if (typeof targetType !== 'string' || targetType === '') {
        unresolved.push({ source: id, field, target: '', reason: 'no target type' });
        continue;
      }
      const declared = bundlesByType.get(targetType);
      const inContent = Object.hasOwn(data.content || {}, targetType);
      const named = targetBundlesOf(fieldDef.settings);
      const targetBundles = named.length || !declared ? named : declared;
      const suffix = targetBundles.length > 1;
      // [undefined] stands for a bundle-less reference to a type without declared bundles.
      for (const targetBundle of targetBundles.length ? targetBundles : [undefined]) {
        const target = targetBundle ? `${targetType}.${targetBundle}` : targetType;
        if (inContent) {
          if (bundles.has(target)) {
            links.push({
              id: suffix ? `${id}:${field}:${targetBundle}` : `${id}:${field}`,
              source: id,
              target,
              field,
            });
          } else {
            const reason = targetBundle ? 'undeclared target bundle' : 'undeclared target type';
            unresolved.push({ source: id, field, target, reason });
          }
        } else if (configTypes.has(targetType)) {
          unresolved.push({
            source: id,
            field,
            target,
            reason: 'config target',
            config: { type: targetType, key: targetBundle ?? null },
          });
        } else unresolved.push({ source: id, field, target, reason: 'undeclared target type' });
      }
    }
  }
  return { nodes, links, unresolved };
}

/** Case-insensitive substring match of the trimmed query over type, bundle/key and title. */
export function matchesQuery(item, query) {
  const q = query.trim().toLowerCase();
  return (
    !q ||
    [item.type, item.bundle ?? item.key, item.title].some((v) =>
      String(v ?? '')
        .toLowerCase()
        .includes(q),
    )
  );
}

/**
 * Visible subgraph. `nodes`: type selected, id not in `hiddenBundles`, matches `query`.
 * `ghosts`: hidden nodes at the other end of a link with exactly one visible end.
 * `links`: links whose ends are each visible or ghost and at least one is visible.
 * Returns fresh arrays; the graph is not mutated.
 * @param {ReturnType<typeof buildDataModelGraph>} graph
 * @param {{types: string[], hiddenBundles: string[], query: string}} filter
 */
export function filterDataModelGraph(graph, { types, hiddenBundles, query }) {
  const selected = new Set(types);
  const hidden = new Set(hiddenBundles);
  const nodes = graph.nodes.filter((n) => selected.has(n.type) && !hidden.has(n.id) && matchesQuery(n, query));
  const visible = new Set(nodes.map((n) => n.id));
  const ghostIds = new Set();
  for (const l of graph.links) {
    if (visible.has(l.source) && !visible.has(l.target)) ghostIds.add(l.target);
    if (visible.has(l.target) && !visible.has(l.source)) ghostIds.add(l.source);
  }
  return {
    nodes,
    links: graph.links.filter(
      (l) =>
        (visible.has(l.source) || visible.has(l.target)) &&
        (visible.has(l.source) || ghostIds.has(l.source)) &&
        (visible.has(l.target) || ghostIds.has(l.target)),
    ),
    ghosts: graph.nodes.filter((n) => ghostIds.has(n.id)),
  };
}

/**
 * Ids of the focused node and its direct neighbors, incoming and outgoing, within `graph`;
 * `null` when nothing (or a node absent from the graph) is focused.
 * @param {Pick<ReturnType<typeof buildDataModelGraph>, 'nodes' | 'links'>} graph
 * @param {string | null} focusedId
 */
export function directNeighborIds(graph, focusedId) {
  if (!focusedId || !graph.nodes.some((n) => n.id === focusedId)) return null;
  const ids = new Set([focusedId]);
  for (const link of graph.links) {
    if (link.source === focusedId) ids.add(link.target);
    if (link.target === focusedId) ids.add(link.source);
  }
  return ids;
}
