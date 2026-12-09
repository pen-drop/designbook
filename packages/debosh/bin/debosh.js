#!/usr/bin/env node
// Launcher only: finds the project's designbook.config.yml (or .yaml) and delegates. Holds no Designbook logic.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { constants } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CONFIG = 'designbook.config.yml';
const NAMES = [CONFIG, 'designbook.config.yaml'];
const configIn = (dir) => NAMES.map((n) => join(dir, n)).find((p) => existsSync(p));
const SKIP = new Set(['node_modules', 'vendor']);
const MAX_DEPTH = 6;

export function findConfig(cwd) {
  for (let d = resolve(cwd); ; d = dirname(d)) {
    if (configIn(d)) return { path: configIn(d) };
    if (dirname(d) === d) break;
  }
  const found = [];
  const walk = (dir, depth) => {
    if (configIn(dir)) return void found.push(configIn(dir));
    if (depth >= MAX_DEPTH) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name)) walk(join(dir, e.name), depth + 1);
    }
  };
  walk(resolve(cwd), 0);
  if (found.length === 1) return { path: found[0] };
  const looked = `looked for ${NAMES.join(' or ')} in ${resolve(cwd)} and its parents, and below it (depth <= ${MAX_DEPTH})`;
  return {
    none: !found.length,
    error: found.length
      ? `found more than one ${CONFIG}: ${found.join(', ')}; run from inside one of them`
      : `no ${CONFIG} found; ${looked}`,
  };
}

// shortcut: line-based, handles only `cli:` > `exec:` scalars; upgrade to a YAML parser if the config grows more shapes.
export function readExec(text) {
  let inCli = false;
  for (const line of text.split('\n')) {
    if (/^cli:\s*(#.*)?$/.test(line)) inCli = true;
    else if (/^\S/.test(line)) inCli = false;
    else if (inCli) {
      const m = line.match(/^\s+exec:\s*(.*)$/);
      if (!m) continue;
      const v = m[1].trim();
      const q = v.match(/^(["'])(.*?)\1/);
      return (q ? q[2] : v.replace(/\s+#.*$/, '')).trim();
    }
  }
  return '';
}

// The addon's cli.js as Node resolves it from dir; ok is false when it is not installed there.
const addonCli = (dir) => {
  let cli;
  try {
    cli = join(dirname(createRequire(join(dir, 'x.js')).resolve('storybook-addon-designbook/package.json')), 'dist/cli.js');
  } catch {
    cli = join(dir, 'node_modules/storybook-addon-designbook/dist/cli.js');
  }
  return { cli, ok: existsSync(cli) };
};

const unreachable = (expected, configPath) => {
  console.error(`debosh: cannot reach the Designbook CLI; expected ${expected} (from ${configPath})`);
  return 127;
};

export async function main(argv, cwd) {
  const found = findConfig(cwd);
  if (found.error) {
    // Bootstrap: no config yet (install writes it), so run the addon installed at cwd, cwd unchanged.
    const boot = found.none && argv[0] !== '--where' && addonCli(resolve(cwd));
    if (boot?.ok) return run(process.execPath, [boot.cli, ...argv], resolve(cwd), false);
    console.error(`debosh: ${found.error}${found.none ? '; storybook-addon-designbook not found from there either' : ''}`);
    return 2;
  }
  const configPath = found.path;
  const configDir = dirname(configPath);
  if (argv[0] === '--where') {
    console.log(configDir);
    return 0;
  }

  const exec = readExec(readFileSync(configPath, 'utf8'));
  let cmd, args, expected;
  if (exec) {
    expected = `${exec} npx --no-install storybook-addon-designbook`;
    cmd = 'sh';
    // args go in as positional parameters, never through shell parsing
    args = ['-c', `${exec} npx --no-install storybook-addon-designbook "$@"`, 'debosh', ...argv];
  } else {
    const { cli, ok } = addonCli(configDir);
    expected = `node ${cli}`;
    if (!ok) return unreachable(expected, configPath);
    cmd = process.execPath;
    args = [cli, ...argv];
  }

  return run(cmd, args, configDir, !!exec, () => unreachable(expected, configPath));
}

// npx's own first line when the addon is missing; replaced by the one debosh line.
// shortcut: exit 126/127 also counts as unreachable, so a CLI that itself exits 127 is misreported; the addon CLI never does.
const NOT_REACHED = /^npm error npx canceled due to missing packages/;

function run(cmd, args, cwd, viaExec, onUnreachable = () => 127) {
  return new Promise((done) => {
    // exec mode holds stderr until exit so an unreachable CLI prints one line; CLI calls are short (storybook runs detached).
    const child = spawn(cmd, args, { cwd, stdio: ['inherit', 'inherit', viaExec ? 'pipe' : 'inherit'] });
    const err = [];
    child.stderr?.on('data', (b) => err.push(b));
    child.on('error', (e) => done(e.code === 'ENOENT' ? onUnreachable() : (console.error(`debosh: ${e.message}`), 1)));
    child.on('close', (code, signal) => {
      const text = Buffer.concat(err).toString();
      if (viaExec && (code === 126 || code === 127 || (code && NOT_REACHED.test(text)))) return done(onUnreachable());
      process.stderr.write(text);
      done(code ?? (signal ? 128 + (constants.signals[signal] ?? 0) : 1));
    });
  });
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2), process.cwd());
}
