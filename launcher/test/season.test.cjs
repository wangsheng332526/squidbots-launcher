'use strict';
// The holiday look (user 23/12: the garland): 20 December to 2 January, a setting to turn it off, no animation.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const file = name => fs.readFileSync(path.join(__dirname, '..', 'public', name), 'utf8');

function season(now, state = {}) {
  const context = { App: { state: { tab: 'home', settings: {}, ...state }, render() {} }, document: { documentElement: { dataset: {} } }, setInterval() {}, esc: String, t: (key, text) => text, Date: class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } } };
  vm.createContext(context);
  vm.runInContext(`${file('js/season.js')}\nthis.Season = Season;`, context);
  context.Season.apply();
  return { on: context.document.documentElement.dataset.season, note: context.Season.note(), context };
}
test('holiday look: on from 20 December to 2 January included, off before and after', () => {
  for (const day of [new Date(2026, 11, 19, 23), new Date(2027, 0, 3), new Date(2026, 5, 1)]) assert.deepEqual([season(day).on, season(day).note], [undefined, '']);
  for (const day of [new Date(2026, 11, 20), new Date(2026, 11, 26, 23)]) assert.match(season(day).note, /Merry Christmas/);
  for (const day of [new Date(2026, 11, 27), new Date(2027, 0, 2, 23)]) assert.match(season(day).note, /Happy New Year/);
  assert.equal(season(new Date(2026, 11, 24)).on, 'noel');
});
test('holiday look: the setting turns it off at once, and it is on by default', () => {
  const day = new Date(2026, 11, 24);
  assert.equal(season(day, { settings: { seasonal: false } }).on, undefined);
  const { context } = season(day);
  context.App.state.settings.seasonal = false; context.Season.apply();
  assert.equal(context.document.documentElement.dataset.season, undefined);
  const { sanitize } = require('../src/settings.cjs');
  if (sanitize) { assert.equal(sanitize({}).seasonal, true); assert.equal(sanitize({ seasonal: false }).seasonal, false); }
});
test('holiday look: no animation, no click taken, nothing shown out of season', () => {
  const css = file('css/season.css');
  assert.doesNotMatch(css, /animation|@keyframes|transition/);
  assert.equal((css.match(/pointer-events: none/g) || []).length, 2);
  assert.match(css, /^\.season-note, \.logo \.season-hat \{ display: none; \}$/m);
});
