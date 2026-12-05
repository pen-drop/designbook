import { describe, it, expect } from 'vitest';
import {
  buildConfigEntries,
  buildDataModelGraph,
  directNeighborIds,
  filterDataModelGraph,
  matchesQuery,
} from '../addon/components/display/data-model-graph.js';

const ref = (target_type: unknown, target_bundle?: unknown) => ({
  type: 'reference',
  settings: { target_type, target_bundle },
});

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object') {
    Object.values(obj).forEach(deepFreeze);
    Object.freeze(obj);
  }
  return obj;
}

describe('buildDataModelGraph', () => {
  it('derives nodes, resolved links and unresolved references without mutating input', () => {
    const model = {
      content: {
        node: {
          article: {
            title: 'Article',
            fields: {
              image: ref('media', 'image'),
              missing: ref('media', 'video'),
              title: { type: 'string' },
            },
          },
        },
        media: { image: {} },
      },
      config: { view: { recent: {} } },
    };
    const before = structuredClone(model);
    const graph = buildDataModelGraph(deepFreeze(model));

    expect(graph.nodes.map((n) => n.id).sort()).toEqual(['media.image', 'node.article']);
    expect(graph.nodes.find((n) => n.id === 'node.article')).toEqual({
      id: 'node.article',
      type: 'node',
      bundle: 'article',
      title: 'Article',
    });
    expect(graph.nodes.find((n) => n.id === 'media.image')?.title).toBe('image');
    expect(graph.links).toEqual([
      { id: 'node.article:image', source: 'node.article', target: 'media.image', field: 'image' },
    ]);
    expect(graph.unresolved).toEqual([
      expect.objectContaining({ source: 'node.article', field: 'missing', target: 'media.video' }),
    ]);
    expect(model).toEqual(before);
  });

  it('keeps parallel and self edges with distinct ids and ignores config-origin edges', () => {
    const graph = buildDataModelGraph({
      content: {
        node: {
          article: {
            fields: {
              hero: ref('media', 'image'),
              teaser: ref('media', 'image'),
              related: ref('node', 'article'),
            },
          },
        },
        media: { image: { fields: { used_in: ref('node', 'article') } } },
      },
      config: { view: { recent: { fields: { rows: ref('node', 'article') } } } },
    });
    const ids = graph.links.map((l) => l.id);
    expect(ids).toEqual(['node.article:hero', 'node.article:teaser', 'node.article:related', 'media.image:used_in']);
    expect(new Set(ids).size).toBe(ids.length);
    expect(graph.links.find((l) => l.field === 'related')).toMatchObject({
      source: 'node.article',
      target: 'node.article',
    });
    expect(graph.unresolved).toEqual([]);
  });

  it('reports incomplete or invalid targets as unresolved and ignores non-reference fields', () => {
    const graph = buildDataModelGraph({
      content: {
        node: {
          article: {
            fields: {
              no_settings: { type: 'reference' },
              no_bundle: ref('media'),
              empty: ref('media', ''),
              numeric: ref('media', 5),
              text: { type: 'text', settings: { target_type: 'media', target_bundle: 'image' } },
            },
          },
        },
      },
    });
    expect(graph.links).toEqual([]);
    expect(graph.unresolved.map((u) => u.field)).toEqual(['no_settings', 'no_bundle', 'empty', 'numeric']);
    expect(graph.unresolved.every((u) => u.source === 'node.article')).toBe(true);
    expect(graph.unresolved.map((u) => u.reason)).toEqual([
      'no target type',
      'undeclared target type',
      'undeclared target type',
      'undeclared target type',
    ]);
  });

  it('never emits nodes or edges from the config section, lists config references as unresolved', () => {
    const graph = buildDataModelGraph({
      content: {
        node: {
          article: { title: 'Article', fields: { rows: ref('view', 'recent') } },
        },
      },
      config: {
        view: { recent: { title: 'Recent', fields: { source: ref('node', 'article') } } },
        node: { page: { title: 'Config page', fields: { b: ref('node', 'article') } } },
      },
    });
    expect(graph.nodes).toEqual([{ id: 'node.article', type: 'node', bundle: 'article', title: 'Article' }]);
    expect(graph.links).toEqual([]);
    expect(graph.unresolved).toEqual([
      {
        source: 'node.article',
        field: 'rows',
        target: 'view.recent',
        reason: 'config target',
        config: { type: 'view', key: 'recent' },
      },
    ]);
  });

  it('handles empty and missing inputs', () => {
    expect(buildDataModelGraph({})).toEqual({ nodes: [], links: [], unresolved: [] });
    expect(buildDataModelGraph(undefined)).toEqual({ nodes: [], links: [], unresolved: [] });
    expect(buildDataModelGraph({ content: { node: { page: {} } } }).nodes).toHaveLength(1);
  });

  it('emits one link for entity_reference with a single target_bundles entry', () => {
    const graph = buildDataModelGraph({
      content: {
        node: {
          landing_page: {
            fields: {
              image: {
                type: 'entity_reference',
                settings: { target_type: 'media', target_bundles: ['image'] },
              },
            },
          },
        },
        media: { image: {} },
      },
    });
    expect(graph.links).toEqual([
      {
        id: 'node.landing_page:image',
        source: 'node.landing_page',
        target: 'media.image',
        field: 'image',
      },
    ]);
    expect(graph.unresolved).toEqual([]);
  });

  it('emits a distinct link per target_bundles entry on a reference field', () => {
    const graph = buildDataModelGraph({
      content: {
        node: {
          article: {
            fields: {
              related: {
                type: 'reference',
                settings: { target_type: 'node', target_bundles: ['page', 'article'] },
              },
            },
          },
          page: {},
        },
      },
    });
    expect(graph.links).toEqual([
      { id: 'node.article:related:page', source: 'node.article', target: 'node.page', field: 'related' },
      {
        id: 'node.article:related:article',
        source: 'node.article',
        target: 'node.article',
        field: 'related',
      },
    ]);
    expect(graph.unresolved).toEqual([]);
  });

  it('reports an undeclared target_bundles entry as unresolved and never as a link', () => {
    const graph = buildDataModelGraph({
      content: {
        node: {
          article: {
            fields: {
              image: {
                type: 'entity_reference',
                settings: { target_type: 'media', target_bundles: ['missing'] },
              },
            },
          },
        },
        media: { image: {} },
      },
    });
    expect(graph.links).toEqual([]);
    expect(graph.unresolved).toEqual([
      expect.objectContaining({
        source: 'node.article',
        field: 'image',
        target: 'media.missing',
        reason: 'undeclared target bundle',
      }),
    ]);
  });
});

describe('empty content types', () => {
  const article = {
    fields: { image: { type: 'entity_reference', settings: { target_type: 'media', target_bundles: ['image'] } } },
  };
  it.each([
    ['empty content type', {}],
    ['empty content type also under config', { config: { media: { image: { label: 'x' } } } }],
  ])('%s + bundle is "undeclared target bundle"', (_n, extra) => {
    const g = buildDataModelGraph({ content: { node: { article }, media: {} }, ...extra });
    expect(g.unresolved).toEqual([
      expect.objectContaining({ target: 'media.image', reason: 'undeclared target bundle' }),
    ]);
  });
});

describe('reasons', () => {
  it('R1 lists a reference without settings as "no target type"', () => {
    const g = buildDataModelGraph({ content: { node: { doc: { fields: { field_topic: { type: 'reference' } } } } } });
    expect(g.unresolved).toEqual([{ source: 'node.doc', field: 'field_topic', target: '', reason: 'no target type' }]);
  });

  it('R2 lists an undeclared target bundle', () => {
    const g = buildDataModelGraph({
      content: { node: { pet: { fields: { field_media: ref('media', 'image') } } }, media: { video: {} } },
    });
    expect(g.unresolved).toEqual([
      { source: 'node.pet', field: 'field_media', target: 'media.image', reason: 'undeclared target bundle' },
    ]);
  });

  it('R3 links a bundle-less reference to every declared bundle of its type', () => {
    const g = buildDataModelGraph({
      content: {
        node: { article: { fields: { field_tags: ref('taxonomy_term') } } },
        taxonomy_term: { tags: {}, topic: {} },
      },
    });
    expect(g.links.map((l) => l.id)).toEqual(['node.article:field_tags:tags', 'node.article:field_tags:topic']);
    expect(g.unresolved).toEqual([]);
  });

  it('R3 lists a bundle-less reference to an unknown type as "undeclared target type"', () => {
    const g = buildDataModelGraph({ content: { node: { a: { fields: { p: ref('commerce_product') } } } } });
    expect(g.unresolved[0]).toMatchObject({ target: 'commerce_product', reason: 'undeclared target type' });
  });

  it('R4 lists a content to config reference as "config target", per bundle, never a node', () => {
    const g = buildDataModelGraph({
      content: {
        node: {
          page: {
            fields: {
              field_list: {
                type: 'entity_reference',
                settings: { target_type: 'view', target_bundles: ['landing_teasers', 'recent'] },
              },
            },
          },
        },
      },
      config: { view: { landing_teasers: {}, recent: {} } },
    });
    expect(g.unresolved).toEqual([
      {
        source: 'node.page',
        field: 'field_list',
        target: 'view.landing_teasers',
        reason: 'config target',
        config: { type: 'view', key: 'landing_teasers' },
      },
      {
        source: 'node.page',
        field: 'field_list',
        target: 'view.recent',
        reason: 'config target',
        config: { type: 'view', key: 'recent' },
      },
    ]);
    expect(g.nodes.map((n) => n.id)).not.toContain('view.landing_teasers');
  });

  it('resolves a type declared in content and config as content', () => {
    const g = buildDataModelGraph({
      content: { node: { a: { fields: { r: ref('view', 'recent') } } }, view: { recent: {} } },
      config: { view: { recent: {} } },
    });
    expect(g.links.map((l) => l.id)).toEqual(['node.a:r']);
    expect(g.unresolved).toEqual([]);
  });
});

describe('buildConfigEntries', () => {
  it('reads nested and flat dotted keys, label/purpose first, skips non-objects', () => {
    const entries = buildConfigEntries({
      content: {},
      config: {
        view: { landing_teasers: { label: 'Landing teasers', purpose: 'Lists pages' }, bad: null, arr: [] },
        'views.view.landing_teasers': { label: 'Landing teasers' },
        image_style: { ratio_16_9: { aspect_ratio: '16:9' } },
        broken: null,
        scalar: 3,
        list: [1],
      },
    });
    expect(entries.map((e) => e.id)).toEqual([
      'config:view:landing_teasers',
      'config:views.view:landing_teasers',
      'config:image_style:ratio_16_9',
    ]);
    expect(entries[0]).toMatchObject({
      type: 'view',
      key: 'landing_teasers',
      title: 'Landing teasers',
      description: 'Lists pages',
    });
    expect(entries[2]?.title).toBe('ratio_16_9');
    expect(buildConfigEntries(undefined)).toEqual([]);
  });
});

describe('matchesQuery', () => {
  it('is case-insensitive, trimmed, over type, bundle/key and title; empty matches', () => {
    expect(matchesQuery({ type: 'node', bundle: 'article', title: 'Story' }, '')).toBe(true);
    expect(matchesQuery({ type: 'node', bundle: 'article', title: 'Story' }, ' ARTIC ')).toBe(true);
    expect(matchesQuery({ type: 'node', key: 'k_one', title: 'Story' }, 'K_ONE')).toBe(true);
    expect(matchesQuery({ type: 'node', bundle: 'article', title: 'Story' }, 'tor')).toBe(true);
    expect(matchesQuery({ type: 'node', bundle: 'article', title: 'Story' }, 'media')).toBe(false);
  });
});

describe('filterDataModelGraph', () => {
  const model = {
    content: {
      node: {
        article: { title: 'Article', fields: { field_image: ref('media', 'image'), related: ref('node', 'page') } },
        page: { title: 'Page' },
      },
      media: { image: { fields: { used_in: ref('user', 'user') } } },
      user: { user: {} },
    },
  };
  const ALL = ['node', 'media', 'user'];
  const f = (filter: Partial<{ types: string[]; hiddenBundles: string[]; query: string }>) =>
    filterDataModelGraph(deepFreeze(buildDataModelGraph(model)), {
      types: ALL,
      hiddenBundles: [],
      query: '',
      ...filter,
    });

  it('R5 keeps a link to a filtered-out end and returns that end as a ghost', () => {
    const r = f({ types: ['node'] });
    expect(r.nodes.map((n) => n.id)).toEqual(['node.article', 'node.page']);
    expect(r.links.map((l) => l.id)).toContain('node.article:field_image');
    expect(r.ghosts.map((n) => n.id)).toEqual(['media.image']);
  });

  it('drops a link whose both ends are hidden and does not ghost it', () => {
    const r = f({ types: ['node'] });
    expect(r.links.map((l) => l.id)).not.toContain('media.image:used_in');
    expect(r.ghosts.map((n) => n.id)).not.toContain('user.user');
  });

  it('returns empty arrays for an empty selection', () => {
    expect(f({ types: [] })).toEqual({ nodes: [], links: [], ghosts: [] });
  });

  it('filters by hidden bundle id and query over type, bundle and title', () => {
    expect(f({ hiddenBundles: ['node.page'] }).nodes.map((n) => n.id)).not.toContain('node.page');
    expect(f({ query: '  ARTIC ' }).nodes.map((n) => n.id)).toEqual(['node.article']);
    expect(() => f({ query: 'node.(' })).not.toThrow();
  });
});

describe('directNeighborIds', () => {
  // A → B → C, D → A, isolated E; A also references itself and B twice.
  const graph = buildDataModelGraph({
    content: {
      node: {
        a: { fields: { b: ref('node', 'b'), b2: ref('node', 'b'), self: ref('node', 'a') } },
        b: { fields: { c: ref('node', 'c') } },
        c: {},
        e: {},
      },
      media: { d: { fields: { a: ref('node', 'a') } } },
    },
  });
  const sorted = (ids: Set<string> | null) => (ids ? [...ids].sort() : ids);

  it('returns the focused node with its direct incoming and outgoing neighbors only', () => {
    expect(sorted(directNeighborIds(graph, 'node.a'))).toEqual(['media.d', 'node.a', 'node.b']);
    expect(sorted(directNeighborIds(graph, 'node.c'))).toEqual(['node.b', 'node.c']);
    expect(sorted(directNeighborIds(graph, 'node.e'))).toEqual(['node.e']);
  });

  it('reaches a ghost end of a kept link but is null without a visible focus', () => {
    const visible = filterDataModelGraph(graph, { types: ['node'], hiddenBundles: [], query: '' });
    expect(sorted(directNeighborIds(visible, 'node.a'))).toEqual(['media.d', 'node.a', 'node.b']);
    expect(directNeighborIds(visible, 'media.d')).toBeNull();
    expect(directNeighborIds(graph, null)).toBeNull();
  });
});
