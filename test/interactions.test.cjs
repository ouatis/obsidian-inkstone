const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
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
const PluginClass = cjsModule.exports.default ?? cjsModule.exports;

function makePlugin() {
  const plugin = new PluginClass(
    {
      workspace: { on: () => ({}) },
      vault: { getConfig: (k) => (k === 'useTab' ? false : 2) },
    },
    manifest,
  );
  plugin.settings = {
    typingHelper: true,
    digitLetterSpace: true,
    spaceExceptions: 'n8n, python3',
    formatFrontmatter: false,
    capitalizeHeadings: false,
    maxTableWidth: 40,
    ignoredPaths: [],
  };
  return plugin;
}

function makeEditor(initial, cursor = { line: 0, ch: 0 }) {
  let text = initial;
  let pos = { ...cursor };
  const toOffset = (p) => {
    const lines = text.split('\n');
    let offset = 0;
    for (let i = 0; i < p.line; i += 1) offset += lines[i].length + 1;
    return offset + p.ch;
  };
  const fromOffset = (offset) => {
    const before = text.slice(0, offset).split('\n');
    return { line: before.length - 1, ch: before[before.length - 1].length };
  };
  return {
    getValue: () => text,
    setValue: (v) => { text = v; },
    lineCount: () => text.split('\n').length,
    getLine: (n) => text.split('\n')[n],
    setLine: (n, v) => {
      const lines = text.split('\n');
      lines[n] = v;
      text = lines.join('\n');
    },
    getCursor: () => ({ ...pos }),
    setCursor: (p) => { pos = { ...p }; },
    somethingSelected: () => false,
    offsetToPos: fromOffset,
    replaceRange: (replacement, from, to = from) => {
      const a = toOffset(from);
      const b = toOffset(to);
      text = text.slice(0, a) + replacement + text.slice(b);
    },
  };
}

test('smartPasteText prefixes multi-line paste inside list and blockquote', () => {
  const plugin = makePlugin();
  const listEditor = makeEditor('- ', { line: 0, ch: 2 });
  assert.equal(plugin.smartPasteText(listEditor, 'line 1\nline 2'), 'line 1\n- line 2');

  const quoteEditor = makeEditor('> ', { line: 0, ch: 2 });
  assert.equal(plugin.smartPasteText(quoteEditor, 'a\nb'), 'a\n> b');
});

test('handleBackspace joins empty list item with previous item and renumbers ordered list', () => {
  const plugin = makePlugin();
  const editor = makeEditor('1. first\n2. \n3. third', { line: 1, ch: 3 });
  assert.equal(plugin.handleBackspace(editor), true);
  assert.equal(editor.getValue(), '1. first\n2. third');
  assert.deepEqual(editor.getCursor(), { line: 0, ch: 8 });
});

test('handleListTab indents and outdents list items cleanly', () => {
  const plugin = makePlugin();
  const editor = makeEditor('- item', { line: 0, ch: 6 });
  assert.equal(plugin.handleListTab(editor, false), true);
  assert.equal(editor.getValue(), '  - item');
  assert.deepEqual(editor.getCursor(), { line: 0, ch: 8 });

  assert.equal(plugin.handleListTab(editor, true), true);
  assert.equal(editor.getValue(), '- item');
  assert.deepEqual(editor.getCursor(), { line: 0, ch: 6 });
});

test('handleListEnter continues numbered lists and exits empty items', () => {
  const plugin = makePlugin();
  const editor = makeEditor('1. hello', { line: 0, ch: 8 });
  assert.equal(plugin.handleListEnter(editor), true);
  assert.equal(editor.getValue(), '1. hello\n2. ');
  assert.deepEqual(editor.getCursor(), { line: 1, ch: 3 });

  assert.equal(plugin.handleListEnter(editor), true);
  assert.equal(editor.getValue(), '1. hello\n');
});

test('handleTableTab and handleTableEnter move across cells and append rows at table end', () => {
  const plugin = makePlugin();
  const editor = makeEditor('| a | b |\n| --- | --- |\n| 1 | 2 |', { line: 0, ch: 2 });
  assert.equal(plugin.handleTableTab(editor, false), true);
  assert.deepEqual(editor.getCursor(), { line: 0, ch: 6 });

  editor.setCursor({ line: 2, ch: 9 });
  assert.equal(plugin.handleTableEnter(editor), true);
  assert.equal(editor.lineCount(), 4);
  assert.equal(editor.getLine(3), '|  |  |');
});

test('moveListItem swaps sibling blocks including nested children', () => {
  const plugin = makePlugin();
  const editor = makeEditor('- a\n  - a1\n- b', { line: 0, ch: 2 });
  assert.equal(plugin.moveListItem(editor, 1), true);
  assert.equal(editor.getValue(), '- b\n- a\n  - a1');
  assert.deepEqual(editor.getCursor(), { line: 1, ch: 2 });
});

test('footnoteNavigate jumps between reference and definition and lintFootnotes flags issues', () => {
  const plugin = makePlugin();
  const editor = makeEditor('正文[^1]。\n\n[^1]: 说明\n[^2]: 孤立\n', { line: 0, ch: 4 });
  plugin.footnoteNavigate(editor);
  assert.deepEqual(editor.getCursor(), { line: 2, ch: 8 });

  plugin.footnoteNavigate(editor);
  assert.deepEqual(editor.getCursor(), { line: 0, ch: 6 });

  const issues = plugin.lintFootnotes(editor);
  assert.equal(issues.length, 1);
  assert.ok(issues[0].includes('[^2]'));
});
