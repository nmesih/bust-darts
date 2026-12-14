import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;

function walk(dir, base) {
  if (!existsSync(join(root, dir))) return [];
  const out = [];
  for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
    const rel = `${base}/${e.name}`;
    if (e.isDirectory()) out.push(...walk(`${dir}/${e.name}`, rel));
    else out.push(rel);
  }
  return out;
}

test('shell list covers all js files', () => {
  const src = readFileSync(join(root, 'sw.js'), 'utf8');
  const m = src.match(/const SHELL = \[([\s\S]*?)\];/);
  assert.ok(m, 'SHELL not found');
  const shell = [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]);
  const disk = [...walk('js', './js'), ...walk('vendor', './vendor')];
  const required = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
  const want = new Set([...required, ...disk]);
  const have = new Set(shell);
  assert.deepEqual([...want].filter(x => !have.has(x)).sort(), [], 'missing from SHELL');
  assert.deepEqual([...have].filter(x => !want.has(x)).sort(), [], 'stale in SHELL');
  assert.equal(shell.length, have.size, 'duplicates in SHELL');
});
