const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const Module = require('node:module');

const PROJECT = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(PROJECT, 'manifest.json'), 'utf8'));
const BUNDLE = process.env.QG_BUNDLE ?? process.env.JY_BUNDLE ?? path.resolve(PROJECT, 'main.js');
const src = fs.readFileSync(BUNDLE, 'utf8');

const externals = {
  obsidian: path.join(__dirname, 'stubs', 'obsidian.cjs'),
  '@codemirror/state': require.resolve('@codemirror/state', { paths: [PROJECT] }),
  '@codemirror/view': require.resolve('@codemirror/view', { paths: [PROJECT] }),
};

const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (externals[request]) return externals[request];
  return origResolve.call(this, request, ...rest);
};

const cjsModule = new Module(BUNDLE, module);
cjsModule.filename = BUNDLE;
cjsModule.paths = Module._nodeModulePaths(PROJECT);
cjsModule._compile(src, BUNDLE);
const mod = cjsModule.exports;
const PluginClass = mod.default ?? mod;

let pass = 0;
let fail = 0;
function t(name, fn) {
  try {
    fn();
    pass += 1;
    console.log('  ok   ' + name);
  } catch (e) {
    fail += 1;
    console.log('  FAIL ' + name + '\n       ' + String(e.message).split('\n')[0]);
  }
}

console.log('Faircopy — shipped-bundle smoke test');
console.log('artifact: ' + BUNDLE + '\n');

t('bundle loads and exports a plugin class with onload', () => {
  assert.equal(typeof PluginClass, 'function');
  assert.equal(typeof PluginClass.prototype.onload, 'function');
});

t('keeps CodeMirror external rather than bundling it', () => {
  for (const m of ['@codemirror/state', '@codemirror/view']) {
    assert.ok(src.includes(`require("${m}")`), `${m} must stay external`);
  }
});

t('registers exactly the 16 core commands on onload', async () => {
  const commands = [];
  const plugin = new PluginClass(
    { workspace: { on: () => ({}) } },
    manifest,
  );
  plugin.addCommand = (cmd) => commands.push(cmd.id);
  await plugin.onload();
  assert.equal(commands.length, 16, `expected 16 commands, got ${commands.length}: ${commands.join(', ')}`);
  assert.ok(commands.includes('format-document'));
  assert.ok(commands.includes('sort-yaml-keys'));
  assert.ok(commands.includes('footnote-navigate'));
});

t('migrates legacy easyTyping: false to typingHelper: false cleanly', async () => {
  const plugin = new PluginClass(
    { workspace: { on: () => ({}) } },
    manifest,
  );
  plugin.loadData = async () => ({ easyTyping: false, maxTableWidth: 60 });
  await plugin.loadSettings();
  assert.equal(plugin.settings.typingHelper, false);
  assert.equal(plugin.settings.maxTableWidth, 60);
  assert.equal(plugin.settings.formatFrontmatter, false);
  assert.equal(plugin.settings.capitalizeHeadings, false);
  assert.equal(plugin.settings.removeCjkInnerSpace, false);
  assert.deepEqual(Object.keys(plugin.settings).sort(), [
    'capitalizeHeadings',
    'digitLetterSpace',
    'formatFrontmatter',
    'ignoredPaths',
    'maxTableWidth',
    'removeCjkInnerSpace',
    'spaceExceptions',
    'typingHelper',
  ]);
});

// 0.5.1 had a cjkInnerSpace toggle that defaulted to true, and its saved data
// still carries that value. The new setting is off by default and must not
// pick it up, so it lives under a different key.
t('ignores a legacy cjkInnerSpace value and keeps CJK inner spaces by default', async () => {
  const plugin = new PluginClass(
    { workspace: { on: () => ({}) } },
    manifest,
  );
  plugin.loadData = async () => ({ cjkInnerSpace: true, capitalizeHeadings: true });
  await plugin.loadSettings();
  assert.equal(plugin.settings.removeCjkInnerSpace, false);
  assert.equal(plugin.formatOptions().cjkInnerSpace, false);
  assert.equal(plugin.formatText('不 我已经没有力量了\n'), '不 我已经没有力量了\n');
  plugin.settings.removeCjkInnerSpace = true;
  assert.equal(plugin.formatText('不 我已经没有力量了\n'), '不我已经没有力量了\n');
});

t('keeps removed scope-creep features out of the bundle', () => {
  for (const gone of [
    'onTableHeadClick',
    'inkstone-no-sort',
    'inkstone-tabs',
    'autoFormatOnType',
    'apply-heading0',
    'table-sort-ascending',
  ]) {
    assert.ok(!src.includes(gone), `removed symbol ${gone} must not reappear`);
  }
});

t('ships bilingual strings without private vault leaks', () => {
  assert.ok(src.includes('Format current note'), 'English command strings must ship');
  for (const leak of ['OUATIS', 'JARDIN', 'LOULOULOU']) {
    assert.ok(!src.includes(leak), `must not leak private name ${leak}`);
  }
});

t('ships LICENSE and community-compliant manifest metadata', () => {
  assert.ok(fs.existsSync(path.join(PROJECT, 'LICENSE')), 'MIT LICENSE file must exist');
  assert.ok(
    !/^(faircopy|inkstone)\b/i.test(manifest.description),
    'manifest description should not repeat plugin name',
  );
  assert.ok(
    !/\bfor obsidian\b/i.test(manifest.description),
    'manifest description should not repeat "for Obsidian"',
  );
});

t('bundle stays lean (< 50KB)', () => {
  const kb = Buffer.byteLength(src) / 1024;
  assert.ok(kb < 50, `bundle is ${kb.toFixed(1)}KB, expected < 50KB`);
  console.log(`       (${kb.toFixed(1)}KB)`);
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
