#!/usr/bin/env node
// Launcher only: finds the project's designbook.config.yml and delegates. Holds no Designbook logic.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CONFIG = 'designbook.config.yml';
const SKIP = new Set(['node_modules', 'vendor']);
const MAX_DEPTH = 6;

export function findConfig(cwd) {
  for (let d = resolve(cwd); ; d = dirname(d)) {
    if (existsSync(join(d, CONFIG))) return { path: join(d, CONFIG) };
    if (dirname(d) === d) break;
  }
  const found = [];
  const walk = (dir, depth) => {
    if (existsSync(join(dir, CONFIG))) return void found.push(join(dir, CONFIG));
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
  const looked = `looked for ${CONFIG} in ${resolve(cwd)} and its parents, and below it (depth <= ${MAX_DEPTH})`;
  return {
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

const unreachable = (expected, configPath) => {
  console.error(`designbook: cannot reach the Designbook CLI; expected ${expected} (from ${configPath})`);
  return 127;
};

export async function main(argv, cwd) {
  const found = findConfig(cwd);
  if (found.error) {
    console.error(`designbook: ${found.error}`);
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
    args = ['-c', `${exec} npx --no-install storybook-addon-designbook "$@"`, 'designbook', ...argv];
  } else {
    let cli;
    try {
      cli = join(dirname(createRequire(join(configDir, 'x.js')).resolve('storybook-addon-designbook/package.json')), 'dist/cli.js');
    } catch {
      cli = join(configDir, 'node_modules/storybook-addon-designbook/dist/cli.js');
    }
    expected = `node ${cli}`;
    if (!existsSync(cli)) return unreachable(expected, configPath);
    cmd = process.execPath;
    args = [cli, ...argv];
  }

  return new Promise((done) => {
    // stderr is held back so a shell "not found" cannot add a second line to our unreachable message
    const child = spawn(cmd, args, { cwd: configDir, stdio: ['inherit', 'inherit', 'pipe'] });
    const err = [];
    child.stderr.on('data', (c) => err.push(c));
    const flush = () => process.stderr.write(Buffer.concat(err));
    child.on('error', (e) => done(e.code === 'ENOENT' ? unreachable(expected, configPath) : (console.error(`designbook: ${e.message}`), 1)));
    child.on('close', (code, signal) => {
      if (exec && (code === 126 || code === 127)) return done(unreachable(expected, configPath));
      flush();
      done(code ?? (signal ? 128 : 1));
    });
  });
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2), process.cwd());
}
