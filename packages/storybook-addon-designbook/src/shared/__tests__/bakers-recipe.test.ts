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

  it.each(['design-verify', 'sync-verify'])('gathers %s evidence in the review slot', (term) => {
    expect(section('bb-state-review')).toContain(term);
  });

  it.each(['feature', 'bug', 'chore'])('declares default plus both recipe gates for type %s', (type) => {
    expect(section('bb-gates')).toMatch(
      new RegExp(`^\\| ${type} \\| default, designbook:direction, designbook:reference \\|$`, 'm'),
    );
  });

  it.each(['direction', 'reference'])('states recipe gate designbook:%s in the gate form', (gate) => {
    expect(section('bb-gates')).toMatch(
      new RegExp(`^\`designbook:${gate}\`: a person confirms .+ in \\w+/work\\.$`, 'm'),
    );
  });

  it.each(['**design**', '**sync**', '**design, then sync**'])('offers direction %s in qualification', (name) => {
    expect(section('bb-state-qualification')).toContain(name);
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

  it.each(['extract-reference', 'sync-to', 'execute-workflow', 'design-verify', 'sync-verify'])(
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
