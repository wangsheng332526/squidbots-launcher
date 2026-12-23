'use strict';
// A redraw between the press and the release of the mouse loses the click (0.6.4: the first click on a tab, while the
// page was still loading): every render waits for the release, not only App.redraw.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'public/js/core.js'), 'utf8');

test('no render while the mouse is pressed; it comes right after the release', () => {
  const listeners = {}, timers = [];
  let drawn = 0;
  const window = {};
  const context = { window, Date, console, setTimeout: work => timers.push(work), clearTimeout() {}, setInterval() {}, addEventListener: (name, work) => (listeners[name] ||= []).push(work), document: { activeElement: null, querySelectorAll: () => [], documentElement: { dataset: {} }, getElementById: () => null, addEventListener() {}, querySelector: () => ({ innerHTML: '', style: {} }) } };
  vm.createContext(context);
  vm.runInContext(`${source}\nthis.App = App;`, context);
  const { App } = context;
  Object.assign(context, { t: (key, text) => text, icon: () => '', esc: String, isNew: () => false, applyBars() {} });
  App.state.config = { edition: 'server', game: {} };
  App.state.tab = 'home';
  App.pages.home = { render: () => { drawn += 1; return ''; } };
  const fire = (name, target = {}) => { for (const work of listeners[name] || []) work({ target }); };
  fire('pointerdown');
  App.render();
  assert.equal(drawn, 0);
  fire('pointerup');
  timers.splice(0).forEach(work => work());
  assert.equal(drawn, 1);
  App.render();
  assert.equal(drawn, 2, 'at once when nothing is pressed');
});
