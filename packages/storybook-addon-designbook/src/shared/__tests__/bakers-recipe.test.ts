import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from 'js-yaml';

const REPO = resolve(__dirname, '../../../../..');
const SKILL_DIR = '.agents/skills/bb-recipe-designbook';
const read = (path: string): string => {
  const file = resolve(REPO, path);
  return existsSync(file) ? readFileSync(file, 'utf-8') : '';
};

const skill = read(`${SKILL_DIR}/SKILL.md`);
const [, frontmatterSource = '', body = ''] = skill.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];
const frontmatter = (load(frontmatterSource) ?? {}) as {
  name?: string;
  description?: string;
  metadata?: { requires?: string };
};

const section = (heading: string): string => body.split(new RegExp(`^## ${heading}$`, 'm'))[1]?.split(/^## /m)[0] ?? '';

describe('bakers recipe for Designbook', () => {
  it('is the one recipe skill, a single file classified as recipe designbook', () => {
    const recipes = readdirSync(resolve(REPO, '.agents/skills')).filter((entry) => entry.startsWith('bb-recipe-'));
    expect(recipes).toEqual(['bb-recipe-designbook']);
    expect(readdirSync(resolve(REPO, SKILL_DIR))).toEqual(['SKILL.md']);
    expect(frontmatter.name).toBe('bb-recipe-designbook');
    expect(frontmatter.description).toMatch(/for tickets of type feature, bug or chore/);
  });

  it.each(['qualification', 'plan', 'working', 'review'])('gives state %s a work slot', (state) => {
    expect(body).toMatch(new RegExp(`^## bb-state-${state}\\n+### bb-phase-work$`, 'm'));
  });

  it.each(['extract-reference', 'persist', 'plan tree', 'digest', 'revision', 'execute-workflow'])(
    'routes the Designbook flow through %s',
    (term) => {
      expect(body).toContain(term);
    },
  );

  it('covers the sync direction with sync-to', () => {
    expect(body).toContain('sync-to');
  });

  it('reviews with design-review after checking the recorded verify evidence', () => {
    const review = section('bb-state-review');
    expect(review).toContain('`design-review`');
    expect(review).toMatch(/evidence[^.]*submitted commit/);
    expect(review).toMatch(/missing or stale/);
    expect(review).toMatch(/repair nothing/);
    expect(review).not.toMatch(/design-verify|sync-verify/);
  });

  it('records verify evidence with commit and reference revision in working', () => {
    expect(section('bb-state-working')).toMatch(/record[^.]*commit[^.]*reference revision/);
  });

  it.each(['feature', 'bug', 'chore'])('declares default plus the three recipe gates for type %s', (type) => {
    expect(section('bb-gates')).toMatch(
      new RegExp(
        `^\\| ${type} \\| default, designbook:direction, designbook:reference, designbook:structure \\|$`,
        'm',
      ),
    );
  });

  it.each(['direction', 'reference', 'structure'])('states recipe gate designbook:%s in the gate form', (gate) => {
    expect(section('bb-gates')).toMatch(
      new RegExp(`^\`designbook:${gate}\`: a person confirms .+ in \\w+/work\\.$`, 'm'),
    );
  });

  it.each(['**design**', '**sync**', '**design, then sync**'])('offers direction %s in qualification', (name) => {
    expect(section('bb-state-qualification')).toContain(name);
  });

  it.each(['scenes', 'entities and view modes', 'views/lists', 'components', 'shell', 'tokens'])(
    'names structure part %s before the intake step',
    (part) => {
      const plan = section('bb-state-plan');
      const at = plan.indexOf(part);
      expect(at).toBeGreaterThan(-1);
      expect(at).toBeLessThan(plan.indexOf('Run the matching intake'));
    },
  );

  it('has a person confirm or correct the structure under designbook:structure before intake', () => {
    const plan = section('bb-state-plan');
    const ask = plan.search(/confirms or\s+corrects the overview \(`designbook:structure`\)/);
    expect(ask).toBeGreaterThan(-1);
    expect(ask).toBeLessThan(plan.indexOf('Run the matching intake'));
  });

  it('requires a build overview in counts and names, marked new, reused or changed', () => {
    const plan = section('bb-state-plan');
    expect(plan).toMatch(/per part count, names and new, reused or changed/);
    expect(plan).toContain('"1 scene with 1 entity detail and 3 views"');
  });

  it('carries workflows, targets, reference source per part and what is not built', () => {
    expect(section('bb-state-plan')).toMatch(
      /plus workflows, targets, reference source per\s+part or none, and what is not built/,
    );
  });

  it('starts the intake from the confirmed structure and names every difference to the plan tree', () => {
    const plan = section('bb-state-plan');
    expect(plan).toMatch(/intake, or `sync-to`, from the confirmed structure/);
    expect(plan).toMatch(/Name every difference between confirmed structure\s+and tree; never drop one\./);
  });

  it('hands the build overview off beside path, revision, digest and plan tree', () => {
    expect(section('bb-state-plan')).toMatch(
      /path, git revision, digest, the build overview\s+and the unmodified `designbook plan tree <plan>` output/,
    );
  });

  it('skips structure and overview on a direct edit', () => {
    expect(section('bb-state-plan')).toMatch(/skips reference, structure, overview and sealed plan/);
  });

  it('passes the plan without a question when the ticket has no reference source', () => {
    expect(section('bb-state-plan')).toContain('not_required');
  });

  it('orders design, then sync: design-verify, sync-to, sync-verify', () => {
    const working = section('bb-state-working');
    const design = working.indexOf('design-verify');
    const syncTo = working.indexOf('sync-to');
    expect(design).toBeGreaterThan(-1);
    expect(syncTo).toBeGreaterThan(design);
    expect(working.indexOf('sync-verify')).toBeGreaterThan(syncTo);
  });

  it.each(['extract-reference', 'sync-to', 'execute-workflow', 'design-verify', 'sync-verify', 'design-review'])(
    'requires the Designbook skill %s',
    (name) => {
      expect((frontmatter.metadata?.requires ?? '').split(/\s+/)).toContain(name);
    },
  );

  it('states the direct edit that skips the sealed plan', () => {
    expect(body).toContain('instructions --file');
    expect(body).toContain('validate file');
  });

  it('stays a method: short, no frame reference, no publication, gate or transition of its own', () => {
    const words = skill.split(/\s+/).filter(Boolean);
    expect(words.length).toBeGreaterThan(0);
    expect(words.length).toBeLessThanOrEqual(500);
    expect(skill).not.toMatch(/bb-workflow|@bakers-build\/|bakers:/);
    expect(skill).not.toMatch(/^### bb-phase-(deliver|outtake|transition)$/m);
  });

  it('is named beside the code recipe in the project work hints', () => {
    const work =
      read('WORKFLOW.md')
        .split(/^## bb-phase-work$/m)[1]
        ?.split(/^## /m)[0] ?? '';
    expect(work).toContain('bb-recipe-designbook');
    expect(work).toContain('bakers:bb-recipe-superpowers');
  });

  it('is distributed by a marketplace plugin whose source holds the skill', () => {
    const { plugins } = JSON.parse(read('.claude-plugin/marketplace.json')) as { plugins: { source: string }[] };
    const names = plugins.map(({ source }) => read(`${source}/SKILL.md`).match(/^name: (.+)$/m)?.[1]);
    expect(names).toContain('bb-recipe-designbook');
  });

  it('is documented under integrations and reachable from the navigation', () => {
    expect(read('docs/integrations/bakers.md')).not.toBe('');
    expect(read('docs/integrations/index.md')).toContain('/integrations/bakers');
    expect(read('website/.vitepress/manual.mjs')).toContain('/integrations/bakers');
    expect(read('website/routes.json')).toContain('"/integrations/bakers"');
  });

  it.each([`${SKILL_DIR}/SKILL.md`, 'docs/integrations/bakers.md', 'docs/integrations/index.md'])(
    'keeps the removed integration out of %s',
    (path) => {
      expect(read(path)).not.toMatch(/gaia/i);
    },
  );
});

describe('bakers integration docs', () => {
  const docs = read('docs/integrations/bakers.md');

  it('declares three gates, with designbook:structure in plan', () => {
    expect(docs).toContain('The recipe declares three gates.');
    expect(docs).not.toMatch(/two (gates|confirmations)/);
    expect(docs).toMatch(/^\| `designbook:structure` \| plan \| /m);
  });

  it('lists the build overview in the plan handoff', () => {
    expect(docs).toMatch(/digest, the build overview and the unmodified \[`plan tree`\]/);
  });

  it('reports the structure instead of asking on a ticket labelled auto', () => {
    expect(docs).toMatch(/labelled `auto`[^\n]*reported in the overview, not asked/);
  });

  it('describes verify once and the review skill', () => {
    expect(docs).toMatch(/^\| working \|[^\n]*commit and reference revision/m);
    expect(docs).toMatch(/^\| review \|[^\n]*`design-review`/m);
    expect(docs).not.toMatch(/^\| review \|[^\n]*Gathers/m);
  });

  it('skips structure and overview on a direct edit', () => {
    expect(docs).toMatch(/skips reference, structure, overview and sealed plan/);
  });
});
