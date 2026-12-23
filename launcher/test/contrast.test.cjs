'use strict';
// Contrasts of the audit of 23/12: the small grey text and the main buttons at 4.5:1 at least, in both palettes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const css = name => fs.readFileSync(path.join(__dirname, '..', 'public', 'css', name), 'utf8');
const luminance = hex => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const last = (text, re) => [...text.matchAll(re)].at(-1)[1];

for (const [name, file, panel, primaryInk] of [['abyss', 'abyss.css', '#0c171e', '#f2fffd'], ['ember', 'forge.css', null, '#fff4e8']]) {
  test(`${name}: the small grey text and the main buttons read at 4.5:1`, () => {
    const text = css(file);
    const solid = panel || last(text, /--panel-solid: (#[0-9a-f]{6})/g);
    assert.ok(ratio(last(text, /--faint: (#[0-9a-f]{6})/g), solid) >= 4.5);
    const ink = last(text, /--cta-ink: (#[0-9a-f]{6})/g);
    for (const [gradient, color] of [[last(text, /--cta: linear-gradient\(([^;]*)\);/g), ink], [last(text, /\.button\.primary \{ background: linear-gradient\(([^;]*)\);/g), primaryInk]]) {
      for (const [stop] of gradient.matchAll(/#[0-9a-f]{6}/g)) assert.ok(ratio(stop, color) >= 4.5, `${stop} / ${color}: ${ratio(stop, color).toFixed(2)}`);
    }
  });
}
