'use strict';
// 22/11 (user's PC): « Add them » said the navigation of the new maps was added while nothing ran. The build started
// after « Update the data » had been killed by an update in its first seconds and left its lock; the next one stopped
// at once, its output thrown away. Now: a lock with no build behind it is removed, the output goes to a log, and the
// build is said started only once it is seen at work (its reason otherwise, kept in the state for the home page).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const assembler = require('../src/assembler.cjs');

let pythonHome = '';
try { pythonHome = execFileSync('python', ['-c', 'import sys; print(sys.base_prefix)'], { encoding: 'utf8' }).trim(); } catch {}

// A repack whose « assembler » does what `mode` says; its Python is the one of this PC (a junction).
const FAKE = `# def curl_download(  (a package script of a high revision: never replaced by the launcher's copy)
ASSEMBLER_REV = 999
import json, os, pathlib, sys, time
root = pathlib.Path.cwd()
mode = (root / "mode.txt").read_text().strip()
def emit(**kw): print(json.dumps(kw), flush=True)
state_file = root / ".state" / "assemble.json"
lock = root / ".state" / "mmaps.lock"
if mode == "error":
    emit(event="error", message="Extract the maps and vmaps first.")
    sys.exit(2)
if lock.exists():
    emit(event="log", step="mmaps", text="The navigation maps are already being built (process %s)." % lock.read_text())
    emit(event="done", steps=["mmaps"])
    sys.exit(0)
lock.write_text(str(os.getpid()))
state = json.loads(state_file.read_text())
state.setdefault("mmaps", {}).update({"running": True, "pid": os.getpid(), "total": 3})
state_file.write_text(json.dumps(state))
time.sleep(4)
state["mmaps"]["running"] = False
state_file.write_text(json.dumps(state))
lock.unlink()
emit(event="done", steps=["mmaps"])
`;

function repack(mode) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmaps-start-'));
  fs.mkdirSync(path.join(root, 'Assembler'), { recursive: true });
  fs.mkdirSync(path.join(root, 'Runtime'), { recursive: true });
  fs.mkdirSync(path.join(root, '.state'), { recursive: true });
  fs.symlinkSync(pythonHome, path.join(root, 'Runtime', 'python'), 'junction');
  fs.writeFileSync(path.join(root, 'Assembler', 'coa_assemble.py'), FAKE);
  fs.writeFileSync(path.join(root, 'mode.txt'), mode);
  fs.writeFileSync(path.join(root, '.state', 'assemble.json'), JSON.stringify({ mmaps: { maps: { 13: 'x' }, total: 1 } }));
  return root;
}
const tidy = root => { try { fs.rmdirSync(path.join(root, 'Runtime', 'python')); } catch {} fs.rmSync(root, { recursive: true, force: true }); };
const saved = root => JSON.parse(fs.readFileSync(path.join(root, '.state', 'assemble.json'), 'utf8')).mmaps;
const skip = !pythonHome || process.platform !== 'win32';

test('the run log is read: error, already being built, done', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmaps-log-'));
  const log = path.join(dir, 'run.log');
  fs.writeFileSync(log, '{"event":"log","step":"mmaps","text":"The navigation maps are already being built (process 26452)."}\n{"event":"done","steps":["mmaps"]}\n');
  assert.deepEqual(assembler.readRunLog(log), { error: '', already: true, done: true, tail: '' });
  fs.writeFileSync(log, 'Traceback (most recent call last):\n{"event":"error","message":"boom"}\n');
  assert.equal(assembler.readRunLog(log).error, 'boom');
  assert.deepEqual(assembler.readRunLog(path.join(dir, 'none.log')), { error: '', already: false, done: false, tail: '' });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a lock left by a killed build (dead pid, or a pid that is now another program) is removed', { skip }, () => {
  const root = repack('run');
  const lock = path.join(root, '.state', 'mmaps.lock');
  fs.writeFileSync(lock, '4194300');
  assert.equal(assembler.clearStaleLock(root), true);
  assert.ok(!fs.existsSync(lock));
  // This test's own process: alive, but no build of this repack.
  fs.writeFileSync(lock, String(process.pid));
  assert.equal(assembler.clearStaleLock(root), true);
  assert.ok(!fs.existsSync(lock));
  tidy(root);
});

test('started only once seen at work; the stale lock of 22/11 no longer stops it; output in the run log', { skip }, async () => {
  const root = repack('run');
  fs.writeFileSync(path.join(root, '.state', 'mmaps.lock'), String(process.pid));
  const result = await assembler.mmapsStart(root);
  assert.equal(result.started, true);
  assert.equal(saved(root).running, true);
  assert.notEqual(Number(fs.readFileSync(path.join(root, '.state', 'mmaps.lock'), 'utf8')), process.pid);
  for (let i = 0; i < 20 && saved(root).running; i++) await new Promise(resolve => setTimeout(resolve, 500));
  await new Promise(resolve => setTimeout(resolve, 1000));
  assert.match(fs.readFileSync(path.join(root, 'Assembler', 'logs', 'mmaps-run.log'), 'utf8'), /"done"/);
  assert.equal(saved(root).error, undefined, 'a build that ends well leaves no reason');
  tidy(root);
});

test('a build that stops at once: its reason is thrown and kept in the state for the home page', { skip }, async () => {
  const root = repack('error');
  fs.writeFileSync(path.join(root, '.state', 'assemble.json'), JSON.stringify({ mmaps: { maps: { 13: 'x' }, total: 1, error: 'old', errorAt: 1 } }));
  await assert.rejects(assembler.mmapsStart(root), /Extract the maps and vmaps first/);
  await new Promise(resolve => setTimeout(resolve, 300));
  const mm = saved(root);
  assert.equal(mm.error, 'Extract the maps and vmaps first.');
  assert.ok(mm.errorAt > 1);
  assert.equal(mm.running, false);
  tidy(root);
});

test('another build really at work: said already running, no error written', { skip }, async () => {
  const root = repack('run');
  const first = await assembler.mmapsStart(root);
  assert.equal(first.started, true);
  // A second start from another launcher window (the one-per-minute guard is per process: cleared here).
  const second = await assembler.startMmaps(root);
  assert.equal(second.already, true);
  for (let i = 0; i < 20 && saved(root).running; i++) await new Promise(resolve => setTimeout(resolve, 500));
  await new Promise(resolve => setTimeout(resolve, 800));
  assert.equal(saved(root).error, undefined);
  tidy(root);
});

// 0.6.3 (Pilote, 20/12): after « Update (steps 2 and 3) » the maps whose data changed got the new fingerprint written
// over the old one and were never built again (only the new maps were). Now they are built again; a map with navigation
// but no fingerprint (a repack's own) is still recorded as it is, never built again.
test('Update the data: maps whose data changed are built again, their fingerprint is not written over', { skip }, async () => {
  const root = repack('run');
  const put = (file, size) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), Buffer.alloc(size)); };
  for (const [id, size] of [[13, 10], [33, 11], [40, 12], [47, 13]]) put(`Data/maps/${String(id).padStart(3, '0')}3131.map`, size);
  for (const id of [13, 33, 40]) put(`Data/mmaps/${String(id).padStart(3, '0')}.mmap`, 4);
  const h13 = assembler.mapHash(root, 13);
  fs.writeFileSync(path.join(root, '.state', 'assemble.json'), JSON.stringify({ mmaps: { maps: { 13: h13, 33: 'built-from-the-old-data' }, total: 4 } }));
  assert.deepEqual(assembler.changedMmaps(root), [33]);
  assert.deepEqual(assembler.missingMmaps(root), [47]);
  const result = await assembler.buildMissingMmaps(root);
  assert.equal(result.started, true);
  const maps = saved(root).maps;
  assert.equal(maps['13'], h13, 'unchanged: kept');
  assert.equal(maps['33'], 'built-from-the-old-data', 'changed: left for the generator to build again');
  assert.equal(maps['40'], assembler.mapHash(root, 40), "a repack's own navigation: recorded, not built");
  assert.equal(maps['47'], undefined, 'new: built');
  for (let i = 0; i < 20 && saved(root).running; i++) await new Promise(resolve => setTimeout(resolve, 500));
  await new Promise(resolve => setTimeout(resolve, 1000));
  // Nothing new nor changed: nothing is started.
  const quiet = repack('run');
  fs.mkdirSync(path.join(quiet, 'Data', 'maps'), { recursive: true });
  fs.writeFileSync(path.join(quiet, 'Data', 'maps', '0133131.map'), Buffer.alloc(10));
  fs.mkdirSync(path.join(quiet, 'Data', 'mmaps'), { recursive: true });
  fs.writeFileSync(path.join(quiet, 'Data', 'mmaps', '013.mmap'), Buffer.alloc(4));
  fs.writeFileSync(path.join(quiet, '.state', 'assemble.json'), JSON.stringify({ mmaps: { maps: { 13: assembler.mapHash(quiet, 13) }, total: 1 } }));
  assert.deepEqual(assembler.changedMmaps(quiet), []);
  assert.equal((await assembler.buildMissingMmaps(quiet)).already, true);
  tidy(quiet);
  tidy(root);
});
