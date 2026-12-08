// End-to-end against the real addon CLI (dist/cli.js): a fresh shell at a project root (AC-8)
// and config-relative paths in everything the CLI prints or writes (AC-6c).
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const REPO = join(import.meta.dirname, '../../..');
const ADDON = join(REPO, 'packages/storybook-addon-designbook');
const CLI = join(ADDON, 'dist/cli.js');
const BIN = join(import.meta.dirname, '../bin/designbook.js');
// 1x1 transparent PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

let root;
const write = (rel, text) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
};
// The addon CLI itself, started from a subdirectory: it must chdir to the config dir on its own.
const cli = (args) => spawnSync(process.execPath, [CLI, ...args], { cwd: join(root, 'sub'), encoding: 'utf8' });
const noAbs = (text) => expect(text).not.toContain(root);

beforeAll(() => {
  if (!existsSync(CLI))
    execFileSync('npx', ['pnpm@9.1.0', '--filter', 'storybook-addon-designbook', 'build'], { cwd: REPO, stdio: 'inherit' });

  root = realpathSync(mkdtempSync(join(tmpdir(), 'designbook-project-')));
  write('designbook.config.yml', readFileSync(join(REPO, 'fixtures/drupal-petshop/designbook.config.yml'), 'utf8'));
  mkdirSync(join(root, 'node_modules'));
  symlinkSync(ADDON, join(root, 'node_modules/storybook-addon-designbook'));
  // Copied, not linked: skill discovery globs do not follow symlinked directories.
  cpSync(join(REPO, '.agents/skills/designbook'), join(root, '.agents/skills/designbook'), { recursive: true });
  mkdirSync(join(root, 'sub'));

  write(
    '.agents/skills/dbtest/workflows/envtest.md',
    '---\ntitle: Env test\ndescription: Env test\nstages:\n  run:\n    steps:\n      - envtest-step\n---\n\nTest workflow.\n',
  );
  write(
    '.agents/skills/dbtest/tasks/env-task.md',
    [
      '---',
      'title: Env task',
      'trigger:',
      '  steps: [envtest-step]',
      'result:',
      '  type: object',
      '  required: [out]',
      '  properties:',
      '    out:',
      '      path: $DESIGNBOOK_DATA/out.yml',
      '      type: object',
      '---',
      '',
      'Read $DESIGNBOOK_CSS_APP and ${DESIGNBOOK_DATA}; leave $DESIGNBOOK_NOPE alone.',
      '',
    ].join('\n'),
  );
  write('tasks.json', JSON.stringify({ tasks: [{ step: 'envtest-step', task: 'env-task', params: {} }] }));
  write('result.json', JSON.stringify({ out: { ok: true } }));
  write('designbook/ref/a.png', PNG);
}, 300_000);

describe('fresh shell (AC-8)', () => {
  it('runs a workflow step via the launcher from a project root with no prior definitions', () => {
    const nodeDir = dirname(process.execPath);
    const r = spawnSync('env', ['-i', `PATH=${nodeDir}:/usr/bin:/bin`, 'sh', '-c', `node '${BIN}' intake vision --palette`], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    const palette = JSON.parse(r.stdout);
    expect(palette.workflow).toBe('vision');
    expect(palette.steps.map((s) => s.step)).toContain('create-vision');
  });
});

describe('config-relative paths (AC-6c)', () => {
  it('config prints the resolved config as JSON with relative paths', () => {
    const r = cli(['config']);
    expect(r.status).toBe(0);
    const config = JSON.parse(r.stdout);
    expect(config['css.app']).toBe('css/app.src.css');
    expect(config['designbook.data']).toBe('designbook');
    noAbs(r.stdout);
  });

  it('intake, plan build, plan instructions and plan done stay relative; bodies expand $DESIGNBOOK_*', () => {
    const intake = cli(['intake', 'envtest']);
    expect(intake.status).toBe(0);
    noAbs(intake.stdout);

    const build = cli(['plan', 'build', 'envtest', '--tasks', 'tasks.json', '--name', 'inv', '--format', 'json']);
    expect(build.stderr).toBe('');
    const { plan } = JSON.parse(build.stdout);
    expect(plan).toMatch(/^designbook\/plans\/.*\/plan\.md$/);
    noAbs(build.stdout);
    noAbs(readFileSync(join(root, plan), 'utf8'));

    const instr = cli(['plan', 'instructions', plan, '--step', 'envtest-step']);
    expect(instr.status).toBe(0);
    noAbs(instr.stdout);
    const body = JSON.parse(instr.stdout).tasks[0].instruction_body;
    expect(body).toContain('Read css/app.src.css and designbook;');
    expect(body).toContain('$DESIGNBOOK_NOPE');

    const done = cli(['plan', 'done', plan, '--task', 'env-task', '--data-file', 'result.json']);
    expect(done.stderr).toBe('');
    noAbs(done.stdout);
    expect(existsSync(join(root, 'designbook/out.yml'))).toBe(true);
  }, 60_000);

  it('accepts a config-relative --reference from a subdir and prints relative locations', () => {
    const img = cli(['reference', 'image', '--reference', 'designbook/ref', '--path', 'a.png']);
    expect(img.stderr).toBe('');
    expect(JSON.parse(img.stdout)).toEqual({ path: 'a.png', width: 1, height: 1 });

    write('capture.json', JSON.stringify({ role: 'design', source: { kind: 'url', identity: 'http://x' }, scope: ['a'] }));
    const loc = cli(['reference', 'capture-location', '--capture', 'capture.json', '--workflow-id', 'w1']);
    expect(loc.stderr).toBe('');
    expect(JSON.parse(loc.stdout).directory).toMatch(/^designbook\/references\//);
  });

  it('compare-images prints a config-relative diff path', () => {
    const r = cli(['compare-images', '--reference', 'designbook/ref/a.png', '--actual', 'designbook/ref/a.png', '--diff', 'designbook/diff.png']);
    expect(r.stderr).toBe('');
    expect(JSON.parse(r.stdout)).toMatchObject({ match: true, diff_path: 'designbook/diff.png' });
  });
});
