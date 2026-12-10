import test from 'node:test';
import assert from 'node:assert/strict';
import {
  splitFrontmatter,
  joinFrontmatter,
  normalizeInlineLine,
  formatBody,
  formatDocument,
  formatTables,
  formatFootnotes,
  mergeDuplicateFootnoteDefinitions,
  fixLazyFootnoteDefinitions,
  removeOrphanedFootnoteDefinitions,
  footnoteAfterPunctuation,
  visualWidth,
} from '../src/engine.js';
import { computeTypingEdit, needDigitLetterSpace, insideCode } from '../src/typing.js';

test('CJK spacing and punctuation cleanup preserve inline code and links', () => {
  const input = '中文English混排 ， 语 义 `code_here` 和 [[中文 笔记]] ... 。。。';
  const out = normalizeInlineLine(input, { cjkInnerSpace: true });
  assert.equal(out, '中文 English 混排，语义 `code_here` 和 [[中文 笔记]] …。');
});

test('a space between two CJK characters stays unless cjkInnerSpace is on', () => {
  for (const line of ['不 我已经没有力量了', '刘方 译', '莫斯科\u3000一八八〇年五月二十九日', '한국어 문장입니다']) {
    assert.equal(normalizeInlineLine(line), line);
  }
  assert.equal(normalizeInlineLine('不 我已经没有力量了', { cjkInnerSpace: true }), '不我已经没有力量了');
});

test('punctuation spacing never reaches the markers that open a line', () => {
  const keep = [
    '## 「标题」',
    '###### （六级）',
    '- 「引文」',
    '* 《书名》',
    '1. 「第一」',
    '2) 『第二』',
    '- [ ] 「待办」',
    '- [x] 「已办」',
    '> 「引文」',
    '> > ## 「嵌套」',
    '  - 「缩进」',
  ];
  for (const line of keep) assert.equal(normalizeInlineLine(line), line);
  // The rule still applies after the marker, and runs of spaces in it still collapse.
  assert.equal(normalizeInlineLine('## 标题 「引文」'), '## 标题「引文」');
  assert.equal(normalizeInlineLine('##   「标题」'), '## 「标题」');
  // Hashes without a space are not a heading, so there is nothing to protect.
  assert.equal(normalizeInlineLine('#标签 「引文」'), '#标签「引文」');
  assert.equal(formatBody('## 「标题」\n\n正文\n'), '## 「标题」\n\n正文\n');
});

test('formatBody handles headings, lists, fences, and trailing spaces without forcing Title Case by default', () => {
  const input = '  ##   hello world   \n* item 1\n\n* item 2\n*\n```\nkeep_underscore\n```\n';
  assert.equal(formatBody(input), '## hello world\n\n- item 1\n- item 2\n\n```\nkeep_underscore\n```\n');
  assert.equal(
    formatBody(input, { capitalizeHeadings: true }),
    '## Hello World\n\n- item 1\n- item 2\n\n```\nkeep_underscore\n```\n',
  );
});

test('a star that opens italics is not taken for a bullet missing its space', () => {
  // A stanza set in italics: the closing star ends the stanza's last line.
  const stanza = '*我离金色黎明更近了 [^1]\n沉进克劳利那身意象的制服 [^2]\n扮演希姆莱神圣的梦境王国 [^3]*\n';
  assert.equal(formatBody(stanza), stanza);
  assert.equal(formatBody('*David Bowie, 1971*\n'), '*David Bowie, 1971*\n');
  assert.equal(formatBody('*注意：*后面\n'), '*注意：*后面\n');
  // No star can close it before the paragraph ends: still a bullet missing its space.
  assert.equal(formatBody('*第一项\n*第二项\n'), '- 第一项\n- 第二项\n');
  assert.equal(formatBody('*第一行\n\n第二段*\n'), '- 第一行\n\n第二段*\n');
  assert.equal(formatBody('*see `a*b` here\n'), '- see `a*b` here\n');
});

test('formatDocument leaves frontmatter untouched when yamlFormatter is omitted', () => {
  const doc = '---\nz_key: 1\na_key: 2\n---\n\n中文English\n';
  assert.equal(formatDocument(doc, {}), '---\nz_key: 1\na_key: 2\n---\n\n中文 English\n');
});

test('formatTables aligns CJK double-width columns', () => {
  const input = '| 名称 | 值 |\n| --- | ---: |\n| 中文 | 42 |';
  const out = formatTables(input);
  assert.equal(out, '| 名称 |   值 |\n| ---- | ---: |\n| 中文 |   42 |');
});

test('formatFootnotes renumbers and moves definitions to bottom', () => {
  const input = '正文[^b]和[^a]。\n[^a]: 第一条\n[^b]: 第二条\n';
  const out = formatFootnotes(input);
  assert.equal(out, '正文[^1]和[^2]。\n\n[^1]: 第二条\n[^2]: 第一条\n');
});

test('footnote maintenance helpers handle duplicates, lazy colons, orphans, and punctuation', () => {
  assert.equal(fixLazyFootnoteDefinitions('[^1]:no space\n'), '[^1]: no space\n');
  assert.equal(removeOrphanedFootnoteDefinitions('正文[^1]。\n\n[^1]: a\n[^2]: b\n'), '正文[^1]。\n\n[^1]: a\n');
  assert.equal(mergeDuplicateFootnoteDefinitions('正文[^1]。\n\n[^1]: a\n[^1]: b\n'), '正文[^1]。\n\n[^1]: a / b\n');
  assert.equal(footnoteAfterPunctuation('句子[^1]。'), '句子。[^1]');
});

test('splitFrontmatter and joinFrontmatter round-trip cleanly', () => {
  const doc = '---\ntitle: 测试\n---\n\n正文\n';
  const parsed = splitFrontmatter(doc);
  assert.equal(parsed.hasYaml, true);
  assert.equal(parsed.yaml, 'title: 测试');
  assert.equal(joinFrontmatter(parsed.yaml, parsed.body, parsed.leadingBlankAfterYaml), doc);
});

test('typing helpers handle CJK punctuation, autopair, and digit-letter exceptions', () => {
  assert.deepEqual(computeTypingEdit('中文', '', ','), { deleteBefore: 0, deleteAfter: 0, insert: '，', cursor: 1 });
  assert.deepEqual(computeTypingEdit('中文', '', '('), { deleteBefore: 0, deleteAfter: 0, insert: '（）', cursor: 1 });
  assert.equal(needDigitLetterSpace('第3', '章', ''), false);
  assert.equal(needDigitLetterSpace('python', '3', 'n8n, python3'), false);
  assert.equal(needDigitLetterSpace('test', '1', 'n8n, python3'), true);
});

test('normalizeInlineLine protects bare URLs and inline/display math from underscore rewrites', () => {
  assert.equal(
    normalizeInlineLine('参考 https://example.com/a_b_c 和 $a_1 + b_2$ 以及 $$x_1 + y_2$$ 与 _斜体_。'),
    '参考 https://example.com/a_b_c 和 $a_1 + b_2$ 以及 $$x_1 + y_2$$ 与 *斜体*。',
  );
  assert.equal(
    normalizeInlineLine('价格 $5 and $10 与 __粗体__'),
    '价格 $5 and $10 与 **粗体**',
  );
});

test('visualWidth and formatTables count CJK fullwidth punctuation as double width', () => {
  assert.equal(visualWidth('「中文」，'), 10);
  const input = '| 名称 | 备注 |\n| --- | --- |\n| 「中文」， | ok |';
  assert.equal(
    formatTables(input),
    '| 名称       | 备注 |\n| ---------- | ---- |\n| 「中文」， | ok   |',
  );
});

test('formatFootnotes preserves multi-line definitions and keeps unnumbered orphans after numbered ones', () => {
  const input = '正文[^a]。\n\n[^orphan]: 孤立条目\n[^a]: 第一行\n    第二行\n\n    第三段\n';
  assert.equal(
    formatFootnotes(input),
    '正文[^1]。\n\n[^1]: 第一行\n    第二行\n\n    第三段\n[^orphan]: 孤立条目\n',
  );
});

test('insideCode matches opening fence character and length', () => {
  assert.equal(insideCode(['```md', '~~~', 'still inside'], ''), true);
  assert.equal(insideCode(['````md', '```', 'still inside'], ''), true);
  assert.equal(insideCode(['```md', '~~~', '```'], ''), false);
});
