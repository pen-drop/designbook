import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { readExec } from '../bin/debosh.js';

const BIN = join(import.meta.dirname, '../bin/debosh.js');
let root;

const write = (rel, text) => {
  mkdirSync(join(root, rel, '..'), { recursive: true });
  writeFileSync(join(root, rel), text);
};
const run = (cwd, args = [], env = {}) =>
  spawnSync(process.execPath, [BIN, ...args], { cwd: join(root, cwd), encoding: 'utf8', env: { ...process.env, ...env } });

const fakeAddon = (dir = '') => {
  write(join(dir, 'node_modules/storybook-addon-designbook/package.json'), '{"name":"storybook-addon-designbook","version":"0.0.0","type":"module"}');
  write(
    join(dir, 'node_modules/storybook-addon-designbook/dist/cli.js'),
    'console.log(JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd() })); process.exit(Number(process.env.FAKE_EXIT ?? 0));',
  );
};

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'designbook-launcher-')));
});

describe('readExec', () => {
  it.each([
    ['cli:\n  exec: ddev exec -d /x\n', 'ddev exec -d /x'],
    ['cli:\n  exec: "ddev exec"  # c\n', 'ddev exec'],
    ["cli:\n  exec: 'a b'\n", 'a b'],
    ['designbook:\n  exec: no\ncli:\n  other: 1\n', ''],
    ['designbook:\n  home: x\n', ''],
  ])('%j', (text, out) => expect(readExec(text)).toBe(out));
});

describe('config discovery', () => {
  it('walks up to a parent config', () => {
    write('designbook.config.yml', '');
    fakeAddon();
    mkdirSync(join(root, 'a/b'), { recursive: true });
    expect(run('a/b', ['--where']).stdout.trim()).toBe(root);
  });

  it('searches down to a single child config', () => {
    write('sub/theme/designbook.config.yml', '');
    expect(run('.', ['--where']).stdout.trim()).toBe(join(root, 'sub/theme'));
  });

  it('skips node_modules and dot-dirs when searching down', () => {
    write('node_modules/x/designbook.config.yml', '');
    write('.hidden/designbook.config.yml', '');
    const r = run('.');
    expect(r.status).toBe(2);
  });

  it('errors on more than one child config, listing candidates', () => {
    write('a/designbook.config.yml', '');
    write('b/designbook.config.yml', '');
    const r = run('.');
    expect(r.status).toBe(2);
    expect(r.stderr).toContain(join(root, 'a'));
    expect(r.stderr).toContain(join(root, 'b'));
    expect(r.stderr.trim().split('\n')).toHaveLength(1);
  });

  it('finds designbook.config.yaml too', () => {
    write('sub/designbook.config.yaml', '');
    expect(run('.', ['--where']).stdout.trim()).toBe(join(root, 'sub'));
  });

  it('errors when none is found', () => {
    const r = run('.');
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/^debosh: no designbook\.config\.yml found.*addon/);
    expect(r.stderr.trim().split('\n')).toHaveLength(1);
  });
});

describe('local mode', () => {
  it('runs the addon cli with argv unchanged, cwd = config dir, exit code passed through', () => {
    write('proj/designbook.config.yml', '');
    fakeAddon('proj');
    mkdirSync(join(root, 'proj/deep'), { recursive: true });
    const r = run('proj/deep', ['plan', '--x', 'a b'], { FAKE_EXIT: '3' });
    expect(r.status).toBe(3);
    expect(JSON.parse(r.stdout)).toEqual({ argv: ['plan', '--x', 'a b'], cwd: join(root, 'proj') });
  });

  it('reports a missing addon as unreachable', () => {
    write('designbook.config.yml', '');
    const r = run('.', ['plan']);
    expect(r.status).toBe(127);
    expect(r.stderr.trimEnd().split('\n').at(-1)).toMatch(/^debosh: cannot reach the Designbook CLI; expected .*storybook-addon-designbook.* \(from .*designbook\.config\.yml\)$/);
  });
});

describe('bootstrap (no config)', () => {
  it('runs the addon resolved from cwd with cwd unchanged', () => {
    fakeAddon('proj');
    mkdirSync(join(root, 'proj/web'), { recursive: true });
    const r = run('proj', ['intake', 'install', '--config', 'x.json']);
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({ argv: ['intake', 'install', '--config', 'x.json'], cwd: join(root, 'proj') });
  });
});

it('a child killed by a signal exits 128 + signal number', () => {
  write('designbook.config.yml', '');
  fakeAddon();
  write('node_modules/storybook-addon-designbook/dist/cli.js', "process.kill(process.pid, 'SIGTERM');");
  expect(run('.', ['x']).status).toBe(128 + 15);
});

describe('exec mode', () => {
  const fakeNpx = () => {
    write(
      'bin/npx',
      '#!/bin/sh\nnode -e \'console.log(JSON.stringify({ foo: process.env.FOO, argv: process.argv.slice(1), cwd: process.cwd() }))\' -- "$@"\n',
    );
    chmodSync(join(root, 'bin/npx'), 0o755);
  };

  it('prefixes the command and passes args unchanged without shell interpretation', () => {
    write('designbook.config.yml', 'cli:\n  exec: env FOO=1\n');
    fakeNpx();
    const args = ['a b', "it's", '"q"', '$x', 'a;b', '`id`'];
    const r = run('.', args, { PATH: `${join(root, 'bin')}:${process.env.PATH}` });
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.foo).toBe('1');
    expect(out.cwd).toBe(root);
    expect(out.argv).toEqual(['--no-install', 'storybook-addon-designbook', ...args]);
  });

  it('reports a bad prefix as unreachable with one line', () => {
    write('designbook.config.yml', 'cli:\n  exec: no-such-prefix-cmd\n');
    const r = run('.', ['plan']);
    expect(r.status).toBe(127);
    expect(r.stderr).toMatch(/^debosh: cannot reach the Designbook CLI; expected no-such-prefix-cmd npx --no-install storybook-addon-designbook \(from .*designbook\.config\.yml\)\n$/);
  });

  const npxScript = (body) => {
    write('bin/npx', `#!/bin/sh\n${body}\n`);
    chmodSync(join(root, 'bin/npx'), 0o755);
    return { PATH: `${join(root, 'bin')}:${process.env.PATH}` };
  };

  it('reports an addon npx cannot find as unreachable with one line', () => {
    write('designbook.config.yml', 'cli:\n  exec: env\n');
    const env = npxScript(
      'echo \'npm error npx canceled due to missing packages and no YES option: ["storybook-addon-designbook@0.21.0"]\' >&2\necho "npm error A complete log of this run can be found in: /x.log" >&2\nexit 1',
    );
    const r = run('.', ['plan'], env);
    expect(r.status).toBe(127);
    expect(r.stderr).toMatch(/^debosh: cannot reach the Designbook CLI; expected env npx --no-install storybook-addon-designbook \(from .*\)\n$/);
  });

  it("passes a reachable CLI's stderr and exit code through", () => {
    write('designbook.config.yml', 'cli:\n  exec: env\n');
    const env = npxScript('echo "storybook-addon-designbook: bad step" >&2\nexit 3');
    const r = run('.', ['plan'], env);
    expect(r.status).toBe(3);
    expect(r.stderr).toBe('storybook-addon-designbook: bad step\n');
  });

  it("keeps a reachable CLI's error that only quotes npx's message", () => {
    write('designbook.config.yml', 'cli:\n  exec: env\n');
    const env = npxScript('echo "step failed: npx canceled due to missing packages" >&2\nexit 1');
    const r = run('.', ['plan'], env);
    expect(r.status).toBe(1);
    expect(r.stderr).toBe('step failed: npx canceled due to missing packages\n');
  });
});

it('--where prints the config dir', () => {
  write('p/designbook.config.yml', '');
  expect(run('p', ['--where']).stdout).toBe(`${join(root, 'p')}\n`);
});
