'use strict';
// Page rules of the audit of 23/12: one test each.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '..', 'public', 'js', name), 'utf8');

test('a profile never changes who can join the server', () => {
  assert.doesNotMatch(/async function importProfileDialog[\s\S]*?\n\}/.exec(read('server.js'))[0], /saveNetwork/);
});

test('Cancel cancels on the addon card', () => {
  assert.match(read('update.js'), /if \(yes\) addonDone\(\(\) => App\.api\.addonSetup\(true\)/);
});

test('the Settings button of a realm never drops unsaved changes', () => {
  assert.match(/'realm-settings': button => \{[\s\S]*?\n  \},/.exec(read('realms.js'))[0], /pending[\s\S]*saveFirst[\s\S]*return;[\s\S]*pending = \{\}/);
});
