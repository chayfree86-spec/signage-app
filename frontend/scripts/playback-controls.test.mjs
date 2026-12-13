import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/screenLayout.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const { navigationForRegion, setPublishedPause } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const command = { id: 7, region: 'bottom', from: 'one', target: 'two', expiresAt: Date.now() / 1000 + 18 };
assert.equal(navigationForRegion({ playerNavigation: command }, 'bottom'), command);
assert.equal(navigationForRegion({ playerNavigation: command }, 'top'), null);
assert.equal(navigationForRegion({ playerNavigation: { ...command, expiresAt: 0 } }, 'bottom'), null);
const config = { override: { mode: 'split', splitPosition: 'shop-top' }, slots: [] };
const paused = setPublishedPause(config, Date.now(), 'top', true);
assert.equal(paused.override.bottomPaused, true);
assert.equal(config.override.bottomPaused, undefined);
console.log('Playback navigation and swapped-window pause checks passed.');
