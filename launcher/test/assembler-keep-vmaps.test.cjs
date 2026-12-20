'use strict';
// 3.6.1 / launcher 0.6.4 (Pilote, 20/12): the vmaps laid by an update (Akhen 1911, Road 937 in 3.6.0) are not in
// every client. « Update (steps 2 and 3) » replaced Data/vmaps whole and erased them: the assembler now keeps the
// files of the maps its new extraction did not produce. « mmaps-adopt » records navigation laid by an update as built
// from the data here. The launcher hands its copy to a package whose assembler is of an older revision.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { refreshScript, mapHash } = require('../src/assembler.cjs');

const BUNDLED = path.join(__dirname, '..', 'src', 'data', 'coa_assemble.py');
let python = '';
try { execFileSync('python', ['-c', 'print(1)'], { encoding: 'utf8' }); python = 'python'; } catch {}

function tree() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'keep-vmaps-'));
  const put = (file, text = 'x') => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), text); };
  return { root, put, read: file => fs.readFileSync(path.join(root, file), 'utf8'), has: file => fs.existsSync(path.join(root, file)) };
}

test('the launcher gives its assembler to a package whose copy is of an older revision, and only then', () => {
  const bundled = fs.readFileSync(BUNDLED, 'utf8');
  assert.match(bundled, /^ASSEMBLER_REV = [1-9]\d*$/m);
  const commands = [...bundled.matchAll(/add_parser\("([\w-]+)"/g)].map(match => match[1]);
  const pkg = extra => `def curl_download():\n    pass\n${extra}\n${commands.filter(name => name !== 'mmaps-adopt').map(name => `sub.add_parser("${name}")`).join('\n')}\n`;
  // 3.6.0 package: the copy of 0.6.3, with the curl fallback but no revision. Replaced, the old one kept as .bak.
  const a = tree();
  a.put('Assembler/coa_assemble.py', pkg(''));
  refreshScript(a.root);
  assert.equal(a.read('Assembler/coa_assemble.py'), bundled);
  assert.equal(a.read('Assembler/coa_assemble.py.bak'), pkg(''));
  // A package of the same or a later revision keeps its own.
  const b = tree();
  b.put('Assembler/coa_assemble.py', pkg('ASSEMBLER_REV = 99'));
  refreshScript(b.root);
  assert.equal(b.read('Assembler/coa_assemble.py'), pkg('ASSEMBLER_REV = 99'));
  assert.equal(b.has('Assembler/coa_assemble.py.bak'), false);
  // An older copy that knows a command the bundled one lacks is kept too.
  const c = tree();
  c.put('Assembler/coa_assemble.py', pkg('sub.add_parser("from-the-future")'));
  refreshScript(c.root);
  assert.equal(c.read('Assembler/coa_assemble.py'), pkg('sub.add_parser("from-the-future")'));
  for (const t of [a, b, c]) fs.rmSync(t.root, { recursive: true, force: true });
});

test('Update the data keeps the vmaps of the maps the client does not have, never mixes those of an extracted map', { skip: !python }, () => {
  const t = tree();
  fs.mkdirSync(path.join(t.root, 'Assembler'));
  fs.copyFileSync(BUNDLED, path.join(t.root, 'Assembler', 'coa_assemble.py'));
  // The vmaps before: those of the update (1911, 937), an old map 0 and models.
  for (const name of ['1911.vmtree', '1911_28_23.vmtile', '937.vmtree', '937_31_31.vmtile', '000.vmtree', '000_26_38.vmtile', 'akhen_pillar.m2.vmo', 'shared.vmo']) t.put(`old/${name}`, `old ${name}`);
  // The new extraction: map 0 again (another tile set), map 937 again (from a client that has it), the shared model.
  for (const name of ['000.vmtree', '000_27_38.vmtile', '937.vmtree', '937_32_31.vmtile', 'shared.vmo']) t.put(`new/${name}`, `new ${name}`);
  const out = execFileSync(python, ['-B', '-c', [
    'import sys, json; from pathlib import Path',
    'sys.path.insert(0, sys.argv[1]); import coa_assemble as a',
    'print(json.dumps(a.keep_absent_vmaps(Path(sys.argv[2]), Path(sys.argv[3]))))',
  ].join('\n'), path.join(t.root, 'Assembler'), path.join(t.root, 'new'), path.join(t.root, 'old')], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(out.trim().split(/\r?\n/).pop()), ['1911']);
  const now = fs.readdirSync(path.join(t.root, 'new')).sort();
  assert.deepEqual(now, ['000.vmtree', '000_27_38.vmtile', '1911.vmtree', '1911_28_23.vmtile', '937.vmtree', '937_32_31.vmtile', 'akhen_pillar.m2.vmo', 'shared.vmo']);
  assert.equal(t.read('new/shared.vmo'), 'new shared.vmo');
  assert.equal(t.read('new/1911_28_23.vmtile'), 'old 1911_28_23.vmtile');
  fs.rmSync(t.root, { recursive: true, force: true });
});

test('mmaps-adopt records the navigation laid by an update as built from the data here, with its published source', { skip: !python }, () => {
  const t = tree();
  fs.mkdirSync(path.join(t.root, 'Assembler'));
  fs.copyFileSync(BUNDLED, path.join(t.root, 'Assembler', 'coa_assemble.py'));
  t.put('Data/maps/19112328.map', 'terrain');
  t.put('Data/vmaps/1911.vmtree', 'tree');
  t.put('Data/vmaps/1911_28_23.vmtile', 'tile');
  t.put('Data/mmaps/1911.mmap', 'nav');
  t.put('Data/maps/9373131.map', 'road');
  t.put('.state/assemble.json', JSON.stringify({ mmaps: { maps: { 1911: 'old' }, failed: { 1911: 'crash' }, done: 3 } }));
  t.put('manifest.json', JSON.stringify({ format: 1, maps: { 1911: { sha256: 'abc' } } }));
  const run = (...args) => spawnSync(python, ['-B', 'Assembler/coa_assemble.py', '--json', 'mmaps-adopt', ...args], { cwd: t.root, encoding: 'utf8' });
  const ok = run('--map', '1911', '--manifest', 'manifest.json');
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  const mm = JSON.parse(t.read('.state/assemble.json')).mmaps;
  assert.equal(mm.maps['1911'], mapHash(t.root, 1911));
  assert.equal(mm.source['1911'], 'abc');
  assert.equal(mm.failed['1911'], undefined);
  assert.equal(mm.done, 3);
  // 937 has data but no navigation here: refused, nothing written.
  const before = t.read('.state/assemble.json');
  const refused = run('--map', '937');
  assert.equal(refused.status, 2);
  assert.match(refused.stdout, /Map 937 has no data or no navigation here/);
  assert.equal(t.read('.state/assemble.json'), before);
  fs.rmSync(t.root, { recursive: true, force: true });
});
