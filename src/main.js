import {
  Plugin,
  Notice,
  MarkdownView,
  Modal,
  Setting,
  parseYaml,
  stringifyYaml,
  editorInfoField,
} from 'obsidian';
import { keymap, EditorView } from '@codemirror/view';
import { EditorState, Prec } from '@codemirror/state';
import * as F from './engine.js';
import { DEFAULT_SETTINGS, FaircopySettingTab } from './settings.js';
import { t } from './strings.js';
import { PAIRS, needDigitLetterSpace, insideCode, computeTypingEdit } from './typing.js';

function sortDeep(value) {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = sortDeep(value[key]);
    return out;
  }
  return value;
}

function isTableLine(line) {
  return /^\s*\|/.test(line) && line.includes('|');
}

function cellStart(line, pipeIndex) {
  const next = F.pipePositions(line).find((position) => position > pipeIndex);
  const end = next === undefined ? line.length : next;
  const segment = line.slice(pipeIndex + 1, end);
  const offset = segment.search(/\S/);
  return offset === -1 ? pipeIndex + 1 : pipeIndex + 1 + offset;
}

export default class FaircopyPlugin extends Plugin {
  async onload() {
    await this.loadSettings();
    const s = t();
    this.addSettingTab(new FaircopySettingTab(this.app, this));
    this.addRibbonIcon('type', s.ribbonFormat, () => this.runFormat());

    this.addCommand({
      id: 'format-document',
      name: s.cmdFormatDocument,
      editorCallback: (editor) => this.runFormat(editor),
    });
    this.addCommand({
      id: 'format-selection',
      name: s.cmdFormatSelection,
      editorCallback: (editor) => this.formatSelection(editor),
    });
    this.addCommand({
      id: 'format-tables',
      name: s.cmdFormatTables,
      editorCallback: (editor) => this.formatTables(editor),
    });
    this.addCommand({
      id: 'format-folder',
      name: s.cmdFormatFolder,
      callback: () => this.formatFolder(),
    });
    this.addCommand({
      id: 'format-vault',
      name: s.cmdFormatVault,
      callback: () => this.formatVault(),
    });
    this.addCommand({
      id: 'sort-yaml-keys',
      name: s.cmdSortYaml,
      editorCallback: (editor) => this.transformYaml(editor),
    });
    this.addCommand({
      id: 'toggle-ignore-file',
      name: s.cmdToggleIgnoreFile,
      callback: () => this.toggleIgnore('file'),
    });
    this.addCommand({
      id: 'toggle-ignore-folder',
      name: s.cmdToggleIgnoreFolder,
      callback: () => this.toggleIgnore('folder'),
    });
    this.addCommand({
      id: 'paste-plain-text',
      name: s.cmdPastePlain,
      editorCallback: (editor) => this.pastePlainText(editor),
    });
    this.addCommand({
      id: 'shift-heading-up',
      name: s.cmdShiftHeadingUp,
      editorCallback: (editor) => this.shiftHeading(editor, 1),
    });
    this.addCommand({
      id: 'shift-heading-down',
      name: s.cmdShiftHeadingDown,
      editorCallback: (editor) => this.shiftHeading(editor, -1),
    });
    this.addCommand({
      id: 'list-move-up',
      name: s.cmdListMoveUp,
      editorCallback: (editor) => this.moveListItem(editor, -1),
    });
    this.addCommand({
      id: 'list-move-down',
      name: s.cmdListMoveDown,
      editorCallback: (editor) => this.moveListItem(editor, 1),
    });
    this.addCommand({
      id: 'footnote-navigate',
      name: s.cmdFootnoteNavigate,
      editorCallback: (editor) => this.footnoteNavigate(editor),
    });
    this.addCommand({
      id: 'renumber-footnotes',
      name: s.cmdRenumberFootnotes,
      editorCallback: (editor) => this.transformBody(editor, (body) => {
        const fixed = F.fixLazyFootnoteDefinitions(body);
        const merged = F.mergeDuplicateFootnoteDefinitions(fixed);
        return F.formatFootnotes(merged, { renumberFootnotes: true });
      }),
    });
    this.addCommand({
      id: 'lint-footnotes',
      name: s.cmdLintFootnotes,
      editorCallback: (editor) => this.lintFootnotes(editor),
    });

    this.registerEditorExtension(this.buildEditorExtensions());
    this.registerEvent(this.app.workspace.on('editor-paste', (event, editor) => this.onPaste(event, editor)));
  }

  async loadSettings() {
    const saved = (await this.loadData()) || {};
    const next = { ...DEFAULT_SETTINGS };
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      if (saved[key] !== undefined) next[key] = saved[key];
    }
    if (saved.typingHelper === undefined && saved.easyTyping === false) {
      next.typingHelper = false;
    }
    this.settings = next;
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  getEditor() {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    return view ? view.editor : null;
  }

  activeFile() {
    const workspace = this.app && this.app.workspace;
    return workspace && typeof workspace.getActiveFile === 'function' ? workspace.getActiveFile() : null;
  }

  // Replace only the changed span so undo, scroll and cursor survive.
  applyText(editor, before, after) {
    if (before === after) return false;
    if (typeof editor.offsetToPos !== 'function') {
      editor.setValue(after);
      return true;
    }
    let start = 0;
    const max = Math.min(before.length, after.length);
    while (start < max && before.charCodeAt(start) === after.charCodeAt(start)) start += 1;
    let endBefore = before.length;
    let endAfter = after.length;
    while (endBefore > start && endAfter > start && before.charCodeAt(endBefore - 1) === after.charCodeAt(endAfter - 1)) {
      endBefore -= 1;
      endAfter -= 1;
    }
    editor.replaceRange(after.slice(start, endAfter), editor.offsetToPos(start), editor.offsetToPos(endBefore));
    return true;
  }

  formatOptions() {
    return {
      capitalizeHeadings: Boolean(this.settings.capitalizeHeadings),
      cjkInnerSpace: Boolean(this.settings.removeCjkInnerSpace),
      maxTableWidth: Number(this.settings.maxTableWidth) || 40,
    };
  }

  // file: the TFile being formatted; undefined means the active file.
  formatText(text, file) {
    const h1 = (F.splitFrontmatter(text).body.match(/^# +(.+?)\s*#*\s*$/m) || [])[1];
    const yamlFormatter = this.settings.formatFrontmatter
      ? (yaml) => this.formatYaml(yaml, file, h1)
      : null;
    return F.formatDocument(text, this.formatOptions(), yamlFormatter);
  }

  formatYaml(yamlText, file, h1) {
    let data;
    try {
      data = parseYaml(yamlText);
    } catch {
      return yamlText;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return yamlText;

    if (data.tags !== undefined) {
      const clean = (tag) => String(tag).trim().replace(/^#+/, '');
      if (Array.isArray(data.tags)) {
        data.tags = [...new Set(data.tags.map(clean).filter(Boolean))];
      } else if (typeof data.tags === 'string') {
        data.tags = [...new Set(data.tags.split(/[,，\s]+/).map(clean).filter(Boolean))];
      }
    }
    const target = file === undefined ? this.activeFile() : file;
    const title = h1 ? h1.trim() : target && target.basename;
    if (title && data.title === undefined) data.title = title;

    data = sortDeep(data);
    // Only tags: aliases and other lists can carry meaningful order.
    if (Array.isArray(data.tags)) data.tags = [...data.tags].sort();

    try {
      return stringifyYaml(data).trimEnd().replace(/\n{2,}/g, '\n');
    } catch {
      return yamlText;
    }
  }

  runFormat(editor) {
    const s = t();
    const target = editor || this.getEditor();
    if (!target) {
      new Notice(s.noticeNoActiveNote);
      return;
    }
    const before = target.getValue();
    if (!this.applyText(target, before, this.formatText(before))) {
      new Notice(s.noticeNoChanges);
      return;
    }
    new Notice(s.noticeFormatted);
  }

  formatSelection(editor) {
    if (!editor) return;
    const selection = typeof editor.getSelection === 'function' ? editor.getSelection() : '';
    if (!selection) {
      this.runFormat(editor);
      return;
    }
    if (typeof editor.replaceSelection !== 'function') return;
    editor.replaceSelection(this.formatText(selection));
  }

  showConfirm(title, message, onConfirm) {
    const s = t();
    const modal = new Modal(this.app);
    modal.titleEl.setText(title);
    modal.contentEl.createEl('p', { text: message });
    new Setting(modal.contentEl)
      .addButton((button) => button.setButtonText(s.btnCancel).onClick(() => modal.close()))
      .addButton((button) =>
        button
          .setButtonText(s.btnStart)
          .setCta()
          .onClick(async () => {
            modal.close();
            await onConfirm();
          }),
      );
    modal.open();
  }

  isIgnored(path) {
    const list = Array.isArray(this.settings.ignoredPaths) ? this.settings.ignoredPaths : [];
    return list.some((prefix) => {
      if (!prefix) return false;
      const normalized = prefix.endsWith('/') ? prefix : `${prefix}/`;
      return path === prefix || path.startsWith(normalized);
    });
  }

  formatVault() {
    const s = t();
    const files = this.app.vault.getMarkdownFiles().filter((file) => !this.isIgnored(file.path));
    this.batchFormat(files, s.confirmVaultTitle, s.confirmVaultMessage(files.length), s.batchLabelVault);
  }

  formatFolder() {
    const s = t();
    const active = this.app.workspace.getActiveFile();
    if (!active) {
      new Notice(s.noticeNoActiveNote);
      return;
    }
    const folder = active.parent;
    if (!folder) {
      new Notice(s.noticeNoFolder);
      return;
    }
    const isRoot = typeof folder.isRoot === 'function' ? folder.isRoot() : !folder.path || folder.path === '/';
    const prefix = isRoot ? '' : `${folder.path}/`;
    const files = this.app.vault
      .getMarkdownFiles()
      .filter((file) => file.path.startsWith(prefix))
      .filter((file) => !this.isIgnored(file.path));
    this.batchFormat(files, s.confirmFolderTitle, s.confirmFolderMessage(folder.path, files.length), s.batchLabelFolder);
  }

  batchFormat(files, title, message, label) {
    const s = t();
    if (files.length === 0) {
      new Notice(s.noticeNoFiles);
      return;
    }
    this.showConfirm(title, message, async () => {
      let changed = 0;
      let failed = 0;
      for (const file of files) {
        try {
          let didChange = false;
          await this.app.vault.process(file, (before) => {
            const after = this.formatText(before, file);
            didChange = after !== before;
            return after;
          });
          if (didChange) changed += 1;
        } catch (error) {
          failed += 1;
          console.error('Faircopy: failed to format', file.path, error);
        }
      }
      new Notice(s.noticeBatchDone(label, changed, failed));
    });
  }

  async toggleIgnore(kind) {
    const s = t();
    const active = this.app.workspace.getActiveFile();
    if (!active) {
      new Notice(s.noticeNoActiveNote);
      return;
    }
    const path = kind === 'folder' ? `${active.parent ? active.parent.path : ''}/` : active.path;
    const list = Array.isArray(this.settings.ignoredPaths) ? [...this.settings.ignoredPaths] : [];
    const index = list.indexOf(path);
    if (index >= 0) {
      list.splice(index, 1);
      new Notice(s.noticeUnignored(path));
    } else {
      list.push(path);
      new Notice(s.noticeIgnored(path));
    }
    this.settings.ignoredPaths = list;
    await this.saveSettings();
  }

  async pastePlainText(editor) {
    if (!editor) return;
    const s = t();
    try {
      const text = await navigator.clipboard.readText();
      if (!text) {
        new Notice(s.noticeClipboardEmpty);
        return;
      }
      editor.replaceSelection(text);
    } catch {
      new Notice(s.noticeClipboardError);
    }
  }

  transformBody(editor, transform) {
    if (!editor) return false;
    const text = editor.getValue();
    const { yaml, body, leadingBlankAfterYaml } = F.splitFrontmatter(text);
    const changed = this.applyText(editor, text, F.joinFrontmatter(yaml, transform(body), leadingBlankAfterYaml));
    if (!changed) new Notice(t().noticeNoChanges);
    return changed;
  }

  transformYaml(editor) {
    if (!editor) return;
    const s = t();
    const text = editor.getValue();
    const { yaml, body, hasYaml, leadingBlankAfterYaml } = F.splitFrontmatter(text);
    if (!hasYaml) {
      new Notice(s.noticeNoFrontmatter);
      return;
    }
    const h1 = (body.match(/^# +(.+?)\s*#*\s*$/m) || [])[1];
    const next = F.joinFrontmatter(this.formatYaml(yaml, undefined, h1), body, leadingBlankAfterYaml);
    if (!this.applyText(editor, text, next)) new Notice(s.noticeNoChanges);
  }

  shiftHeading(editor, delta) {
    if (!editor) return;
    const cursor = editor.getCursor();
    const line = editor.getLine(cursor.line);
    const next = F.shiftHeadingLine(line, delta);
    if (next === line) {
      new Notice(t().noticeNotHeading);
      return;
    }
    editor.setLine(cursor.line, next);
    editor.setCursor({ line: cursor.line, ch: next.length });
  }

  formatTables(editor) {
    if (!editor) return;
    const before = editor.getValue();
    if (!this.applyText(editor, before, F.formatTables(before, this.formatOptions()))) {
      new Notice(t().noticeTablesUnchanged);
    }
  }

  insertFootnote(editor) {
    if (!editor) return;
    const text = editor.getValue();
    const ids = [...text.matchAll(/\[\^(\d+)\]/g)].map((match) => Number(match[1]));
    const next = ids.length ? Math.max(...ids) + 1 : 1;
    const cursor = editor.getCursor();
    editor.replaceRange(`[^${next}]`, cursor);
    const lastLine = editor.lineCount() - 1;
    const lastText = editor.getLine(lastLine);
    const insertAt = { line: lastLine, ch: lastText.length };
    editor.replaceRange(`\n\n[^${next}]: `, insertAt);
    editor.setCursor({ line: lastLine + 2, ch: `[^${next}]: `.length });
  }

  editorFromView(view) {
    if (editorInfoField && view && view.state) {
      const info = view.state.field(editorInfoField, false);
      if (info && info.editor) return info.editor;
    }
    return this.getEditor();
  }

  // CodeMirror extensions scoped to each editor: keys go to the editor that owns them,
  // and typing rules see IME-committed text instead of keydown 'Process'.
  buildEditorExtensions() {
    const run = (handler) => (view) => {
      if (view.composing) return false;
      const editor = this.editorFromView(view);
      return editor ? Boolean(handler(editor)) : false;
    };
    const keys = keymap.of([
      {
        key: 'Tab',
        run: run((editor) => (this.settings.typingHelper && this.handleCodeTab(editor))
          || this.handleTableTab(editor, false)
          || this.handleListTab(editor, false)
          || (this.settings.typingHelper && this.handleTabout(editor))),
      },
      {
        key: 'Shift-Tab',
        run: run((editor) => this.handleTableTab(editor, true) || this.handleListTab(editor, true)),
      },
      {
        key: 'Mod-a',
        run: run((editor) => this.settings.typingHelper && this.selectInlineCode(editor)),
      },
      {
        key: 'Enter',
        run: run((editor) => (this.settings.typingHelper && this.handleCodeEnter(editor))
          || this.handleTableEnter(editor)
          || this.handleListEnter(editor)),
      },
      {
        key: 'Backspace',
        run: run((editor) => this.settings.typingHelper && this.handleBackspace(editor)),
      },
    ]);
    const ime = EditorView.domEventHandlers({
      compositionstart: (event, view) => {
        const sel = view.state.selection.main;
        this._imeWrap = sel.empty ? null : { from: sel.from, text: view.state.sliceDoc(sel.from, sel.to), at: Date.now() };
        return false;
      },
    });
    return [Prec.highest(keys), ime, EditorState.transactionFilter.of((tr) => this.filterTyping(tr))];
  }

  filterTyping(tr) {
    if ((!this.settings.typingHelper && !this.settings.digitLetterSpace) || !tr.docChanged) return tr;
    const isInput = tr.isUserEvent('input.type');
    const isDelete = tr.isUserEvent('delete.backward');
    if (!isInput && !isDelete) return tr;
    const changes = [];
    tr.changes.iterChanges((fromA, toA, fromB, toB, inserted) => changes.push({ fromA, toA, text: inserted.toString() }));
    if (changes.length !== 1) return tr;
    const { fromA, toA, text } = changes[0];
    const state = tr.startState;
    const sel = state.selection.main;

    if (isDelete) {
      if (!this.settings.typingHelper || text !== '' || toA - fromA !== 1 || !sel.empty) return tr;
      const close = PAIRS[state.sliceDoc(fromA, toA)];
      if (close && state.sliceDoc(toA, toA + close.length) === close) {
        return { changes: { from: fromA, to: toA + close.length }, selection: { anchor: fromA }, userEvent: 'delete.backward' };
      }
      return tr;
    }

    const wrap = this._imeWrap;
    if (wrap && Date.now() - wrap.at > 10000) this._imeWrap = null;
    if (wrap && this._imeWrap && fromA === wrap.from && this.settings.typingHelper) {
      const close = [...text].length === 1 ? PAIRS[text] : null;
      if (close) {
        this._imeWrap = null;
        const anchor = fromA + text.length;
        return {
          changes: { from: fromA, to: toA, insert: text + wrap.text + close },
          selection: { anchor, head: anchor + wrap.text.length },
          userEvent: 'input.type',
        };
      }
      if (fromA !== toA || text === '') return tr;
      this._imeWrap = null;
    }

    if ([...text].length !== 1) return tr;
    const line = state.doc.lineAt(fromA);
    const previous = [];
    const inCode = () => {
      for (let n = 1; n < line.number; n += 1) previous.push(state.doc.line(n).text);
      return insideCode(previous, line.text.slice(0, fromA - line.from));
    };

    if (!sel.empty && fromA === sel.from && toA === sel.to) {
      const close = this.settings.typingHelper ? PAIRS[text] : null;
      if (!close || inCode()) return tr;
      const inner = state.sliceDoc(sel.from, sel.to);
      const anchor = sel.from + text.length;
      return {
        changes: { from: sel.from, to: sel.to, insert: text + inner + close },
        selection: { anchor, head: anchor + inner.length },
        userEvent: 'input.type',
      };
    }
    if (fromA !== toA) return tr;

    const ch = fromA - line.from;
    const beforeText = line.text.slice(0, ch);
    let edit = this.settings.typingHelper
      ? computeTypingEdit(beforeText, line.text.slice(ch), text)
      : null;
    if (!edit && this.settings.digitLetterSpace
      && needDigitLetterSpace(beforeText, text, this.settings.spaceExceptions)) {
      edit = { deleteBefore: 0, deleteAfter: 0, insert: ' ' + text, cursor: 2 };
    }
    if (!edit || inCode()) return tr;
    const from = fromA - edit.deleteBefore;
    return {
      changes: { from, to: fromA + edit.deleteAfter, insert: edit.insert },
      selection: { anchor: from + edit.cursor },
      userEvent: 'input.type',
    };
  }

  inFencedBody(editor, lineNo) {
    let fence = null;
    for (let i = 0; i < lineNo; i += 1) fence = F.nextFenceState(fence, editor.getLine(i));
    if (!fence) return false;
    return F.nextFenceState(fence, editor.getLine(lineNo) ?? '') !== null;
  }

  inlineCodeSpan(line, ch) {
    const re = /(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g;
    let m;
    while ((m = re.exec(line)) !== null) {
      const from = m.index + m[1].length;
      const to = from + m[2].length;
      if (ch >= from && ch <= to) return { from, to, end: to + m[1].length };
      if (m.index > ch) break;
    }
    return null;
  }

  handleCodeTab(editor) {
    if (typeof editor.somethingSelected === 'function' && editor.somethingSelected()) return false;
    const cursor = editor.getCursor();
    if (this.inFencedBody(editor, cursor.line)) {
      const unit = this.indentUnit();
      editor.replaceRange(unit, cursor);
      editor.setCursor({ line: cursor.line, ch: cursor.ch + unit.length });
      return true;
    }
    const span = this.inlineCodeSpan(editor.getLine(cursor.line) ?? '', cursor.ch);
    if (span) {
      editor.setCursor({ line: cursor.line, ch: span.end });
      return true;
    }
    return false;
  }

  handleCodeEnter(editor) {
    if (typeof editor.somethingSelected === 'function' && editor.somethingSelected()) return false;
    const cursor = editor.getCursor();
    if (!this.inFencedBody(editor, cursor.line)) return false;
    const indent = (editor.getLine(cursor.line) ?? '').match(/^[ \t]*/)[0];
    editor.replaceRange('\n' + indent, cursor);
    editor.setCursor({ line: cursor.line + 1, ch: indent.length });
    return true;
  }

  selectInlineCode(editor) {
    if (typeof editor.setSelection !== 'function') return false;
    const cursor = editor.getCursor();
    const span = this.inlineCodeSpan(editor.getLine(cursor.line) ?? '', cursor.ch);
    if (!span) return false;
    const selected = typeof editor.getSelection === 'function' ? editor.getSelection() : '';
    const line = editor.getLine(cursor.line);
    if (selected && selected === line.slice(span.from, span.to)) return false;
    editor.setSelection({ line: cursor.line, ch: span.from }, { line: cursor.line, ch: span.to });
    return true;
  }

  handleTabout(editor) {
    const cursor = editor.getCursor();
    const line = editor.getLine(cursor.line) ?? '';
    const next = line[cursor.ch];
    const closers = new Set([')', ']', '}', '>', '」', '』', '”', '’', '》', '）']);
    if (closers.has(next)) {
      editor.setCursor({ line: cursor.line, ch: cursor.ch + 1 });
      return true;
    }
    return false;
  }

  onPaste(event, editor) {
    if (event.defaultPrevented || !editor || !this.settings.typingHelper) return;
    const clipboard = event.clipboardData;
    if (!clipboard || typeof clipboard.getData !== 'function') return;
    const original = clipboard.getData('text/plain');
    if (!original || this.cursorInCode(editor)) return;
    let text = original.replace(/\.{3,}/g, '…').replace(/。{2,}/g, '。').replace(/，{2,}/g, '，');
    text = this.smartPasteText(editor, text);
    if (text === original) return;
    event.preventDefault();
    editor.replaceSelection(text);
  }

  smartPasteText(editor, text) {
    if (!text.includes('\n')) return text;
    if (typeof editor.somethingSelected === 'function' && editor.somethingSelected()) return text;
    const cursor = editor.getCursor();
    const line = editor.getLine(cursor.line) ?? '';
    if (cursor.ch !== line.length) return text;
    const LIST = /^(\s*)([-*+] \[.\]|[-*+]|\d+\.)\s/;
    const listMatch = line.match(LIST);
    const quoteMatch = listMatch ? null : line.match(/^(\s*)(>+)(\s)?/);
    if (!listMatch && !quoteMatch) return text;
    const m = listMatch || quoteMatch;
    const prefix = m[1] + m[2] + ' ';
    const indent = m[1];
    const unit = this.indentUnit();
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    let min = Infinity;
    for (const l of lines) if (!/^\s*$/.test(l)) min = Math.min(min, l.match(/^\s*/)[0].length);
    if (!Number.isFinite(min)) min = 0;
    let pasteList = true;
    for (const l of lines) {
      if (LIST.test(l) || /^\s*$/.test(l)) continue;
      if (l.match(/^\s*/)[0].length < min + 2) { pasteList = false; break; }
    }
    return lines.map((l, i) => {
      let tText = l.substring(min).replace(/\t/g, unit);
      if (pasteList && listMatch) {
        if (i === 0) return tText.replace(/^([-*+] \[.\]|[-*+]|\d+\.)\s/, '');
        return indent + tText;
      }
      return i === 0 ? tText : prefix + tText;
    }).join('\n');
  }

  handleBackspace(editor) {
    if (typeof editor.somethingSelected === 'function' && editor.somethingSelected()) return false;
    const cursor = editor.getCursor();
    const n = cursor.line;
    const line = editor.getLine(n) ?? '';
    if (cursor.ch !== line.length) return false;
    const listEmpty = line.match(/^\s*([-*+]|\d+\.) $/);
    const quoteEmpty = line.match(/^(\s*)(>+) ?$/);
    if (!listEmpty && !quoteEmpty) return false;
    const prev = n > 0 ? editor.getLine(n - 1) : null;
    const lineEnd = { line: n, ch: line.length };
    const joinPrev = () => {
      editor.replaceRange('', { line: n - 1, ch: prev.length }, lineEnd);
      editor.setCursor({ line: n - 1, ch: prev.length });
    };
    const clearLine = (insert = '') => {
      editor.replaceRange(insert, { line: n, ch: 0 }, lineEnd);
      editor.setCursor({ line: n, ch: insert.length });
    };
    if (quoteEmpty) {
      const ind = quoteEmpty[1];
      const level = quoteEmpty[2].length;
      if (level > 1) {
        const pm = prev !== null ? prev.match(/^(\s*)(>+) ?$/) : null;
        const lower = ind + '>'.repeat(level - 1) + ' ';
        if (pm && pm[1] === ind && pm[2].length === level) {
          const ins = lower + '\n' + lower;
          editor.replaceRange(ins, { line: n - 1, ch: 0 }, lineEnd);
          editor.setCursor({ line: n, ch: lower.length });
        } else clearLine('>'.repeat(level - 1) + ' ');
      } else if (prev !== null && /^\s*>+/.test(prev)) joinPrev();
      else clearLine();
      return true;
    }
    const num = line.match(/^(\s*)(\d+)\.\s/);
    if (num) {
      let expected = Number(num[2]) + 1;
      for (let k = n + 1; k < editor.lineCount(); k += 1) {
        const lineText = editor.getLine(k);
        const nm = lineText.match(/^(\s*)(\d+)\.\s/);
        if (!nm || nm[1] !== num[1] || Number(nm[2]) !== expected) break;
        editor.replaceRange(`${nm[1]}${expected - 1}. `, { line: k, ch: 0 }, { line: k, ch: nm[0].length });
        expected += 1;
      }
    }
    if (prev !== null && /^\s*([-*+]|\d+\.)\s/.test(prev)) joinPrev();
    else clearLine();
    return true;
  }

  cursorInCode(editor) {
    const cursor = editor.getCursor();
    const previous = [];
    for (let i = 0; i < cursor.line; i += 1) previous.push(editor.getLine(i));
    return insideCode(previous, (editor.getLine(cursor.line) ?? '').slice(0, cursor.ch));
  }

  indentUnit() {
    const vault = this.app && this.app.vault;
    const get = (key) => (vault && typeof vault.getConfig === 'function' ? vault.getConfig(key) : undefined);
    if (get('useTab') === true) return '\t';
    return ' '.repeat(Number(get('tabSize')) || 2);
  }

  handleListTab(editor, outdent) {
    const cursor = editor.getCursor();
    const line = editor.getLine(cursor.line);
    const match = line.match(/^(\s*)([-*+]|\d+\.)\s+/);
    if (!match) return false;
    const indent = match[1];
    const unit = this.indentUnit();
    if (outdent) {
      if (!indent) return false;
      const width = indent.endsWith('\t') ? 1 : Math.min(indent.length, unit === '\t' ? 4 : unit.length);
      editor.setLine(cursor.line, indent.slice(0, indent.length - width) + line.slice(indent.length));
      editor.setCursor({ line: cursor.line, ch: Math.max(0, cursor.ch - width) });
      return true;
    }
    if (cursor.ch < indent.length) return false;
    editor.setLine(cursor.line, indent + unit + line.slice(indent.length));
    editor.setCursor({ line: cursor.line, ch: cursor.ch + unit.length });
    return true;
  }

  handleListEnter(editor) {
    const cursor = editor.getCursor();
    const line = editor.getLine(cursor.line);
    const task = line.match(/^(\s*)([-*+])\s+(\[[ xX]\])\s+(.*)$/);
    if (task) {
      if (task[4].trim() === '') {
        editor.setLine(cursor.line, task[1]);
        editor.setCursor({ line: cursor.line, ch: task[1].length });
        return true;
      }
      editor.replaceRange(`\n${task[1]}${task[2]} [ ] `, cursor);
      editor.setCursor({ line: cursor.line + 1, ch: `${task[1]}${task[2]} [ ] `.length });
      return true;
    }

    const match = line.match(/^(\s*)([-*+]|\d+\.)(\s+)(.*)$/);
    if (!match) return false;
    if (match[4].trim() === '') {
      editor.setLine(cursor.line, match[1]);
      editor.setCursor({ line: cursor.line, ch: match[1].length });
      return true;
    }
    const marker = F.nextListMarker(match[2]);
    editor.replaceRange(`\n${match[1]}${marker} `, cursor);
    editor.setCursor({ line: cursor.line + 1, ch: `${match[1]}${marker} `.length });
    return true;
  }

  handleTableTab(editor, outdent) {
    const cursor = editor.getCursor();
    const line = editor.getLine(cursor.line);
    if (!isTableLine(line)) return false;
    const pipes = F.pipePositions(line);

    if (outdent) {
      const previous = [...pipes].reverse().find((position) => position < cursor.ch);
      if (previous === undefined) return false;
      editor.setCursor({ line: cursor.line, ch: cellStart(line, previous) });
      return true;
    }

    const next = pipes.find((position) => position > cursor.ch);
    if (next === undefined) {
      const nextLine = cursor.line + 1 < editor.lineCount() ? editor.getLine(cursor.line + 1) : '';
      if (isTableLine(nextLine)) {
        const nextPipes = F.pipePositions(nextLine);
        if (nextPipes.length >= 2) {
          editor.setCursor({ line: cursor.line + 1, ch: cellStart(nextLine, nextPipes[0]) });
          return true;
        }
      }
      const columnCount = Math.max(2, pipes.length - 1);
      const newRow = `|${'  |'.repeat(columnCount)}`;
      editor.replaceRange(`\n${newRow}`, { line: cursor.line, ch: line.length });
      editor.setCursor({ line: cursor.line + 1, ch: 2 });
      return true;
    }
    editor.setCursor({ line: cursor.line, ch: cellStart(line, next) });
    return true;
  }

  handleTableEnter(editor) {
    const cursor = editor.getCursor();
    const line = editor.getLine(cursor.line);
    if (!isTableLine(line)) return false;

    const pipes = F.pipePositions(line);
    const cellIndex = Math.max(0, pipes.filter((position) => position < cursor.ch).length - 1);
    const nextLine = cursor.line + 1 < editor.lineCount() ? editor.getLine(cursor.line + 1) : '';

    if (isTableLine(nextLine)) {
      const nextPipes = F.pipePositions(nextLine);
      const target = nextPipes[Math.min(cellIndex, nextPipes.length - 1)];
      if (target !== undefined) {
        editor.setCursor({ line: cursor.line + 1, ch: cellStart(nextLine, target) });
        return true;
      }
    }

    const columnCount = Math.max(2, pipes.length - 1);
    const newRow = `|${'  |'.repeat(columnCount)}`;
    editor.replaceRange(`\n${newRow}`, { line: cursor.line, ch: line.length });
    editor.setCursor({ line: cursor.line + 1, ch: 2 });
    return true;
  }

  listItemIndent(line) {
    const match = String(line ?? '').match(/^(\s*)([-*+]|\d+\.)\s+/);
    return match ? match[1].length : -1;
  }

  listBlockEnd(lines, index, indent) {
    let end = index + 1;
    while (end < lines.length) {
      const nextIndent = this.listItemIndent(lines[end]);
      if (nextIndent >= 0 && nextIndent <= indent) break;
      if (nextIndent < 0 && lines[end].trim() === '') break;
      end += 1;
    }
    return end;
  }

  findListSibling(lines, index, direction, indent) {
    for (let i = index + direction; i >= 0 && i < lines.length; i += direction) {
      const nextIndent = this.listItemIndent(lines[i]);
      if (nextIndent === indent) return i;
      if (nextIndent >= 0 && nextIndent < indent) return -1;
    }
    return -1;
  }

  moveListItem(editor, direction) {
    const lines = editor.getValue().split('\n');
    const cursor = editor.getCursor();
    const indent = this.listItemIndent(lines[cursor.line]);
    if (indent < 0) return false;
    const start = cursor.line;
    const end = this.listBlockEnd(lines, start, indent);
    const sibling = this.findListSibling(lines, start, direction, indent);
    if (sibling < 0) return false;
    const siblingEnd = this.listBlockEnd(lines, sibling, indent);
    const current = lines.slice(start, end);
    const other = lines.slice(sibling, siblingEnd);
    if (sibling > start) {
      lines.splice(sibling, other.length, ...current);
      lines.splice(start, current.length, ...other);
    } else {
      lines.splice(start, current.length, ...other);
      lines.splice(sibling, other.length, ...current);
    }
    const targetLine = sibling > start ? sibling + other.length - current.length : sibling;
    this.applyText(editor, editor.getValue(), lines.join('\n'));
    editor.setCursor({ line: targetLine, ch: cursor.ch });
    return true;
  }

  footnoteRefAt(line, ch) {
    for (const match of line.matchAll(/\[\^([^\]\s]+)\]/g)) {
      const end = match.index + match[0].length;
      if (line[end] === ':' && match.index === 0) continue;
      if (ch >= match.index && ch <= end) return match[1];
    }
    return null;
  }

  footnoteNavigate(editor) {
    const s = t();
    const cursor = editor.getCursor();
    const line = editor.getLine(cursor.line) ?? '';
    const esc = (id) => id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const def = line.match(/^\[\^([^\]\s]+)\]:/);
    if (def) {
      const ref = new RegExp(`\\[\\^${esc(def[1])}\\](?!:)`);
      for (let i = 0; i < editor.lineCount(); i += 1) {
        const text = editor.getLine(i);
        const m = text.match(ref);
        if (m && !(m.index === 0 && /^\[\^[^\]]+\]:/.test(text))) {
          editor.setCursor({ line: i, ch: m.index + m[0].length });
          return;
        }
      }
      new Notice(s.noticeFootnoteNoRef);
      return;
    }
    const id = this.footnoteRefAt(line, cursor.ch);
    if (id) {
      const target = new RegExp(`^\\[\\^${esc(id)}\\]:`);
      for (let i = 0; i < editor.lineCount(); i += 1) {
        if (target.test(editor.getLine(i))) {
          editor.setCursor({ line: i, ch: editor.getLine(i).length });
          return;
        }
      }
      new Notice(s.noticeFootnoteNoDef);
      return;
    }
    this.insertFootnote(editor);
  }

  lintFootnotes(editor) {
    const s = t();
    const { body } = F.splitFrontmatter(editor.getValue());
    const defs = [...body.matchAll(/^\[\^([^\]\s]+)\]:/gm)].map((m) => m[1]);
    const refs = new Set();
    for (const line of body.split('\n')) {
      if (/^\[\^[^\]]+\]:/.test(line)) continue;
      for (const m of line.matchAll(/\[\^([^\]\s]+)\](?!:)/g)) refs.add(m[1]);
    }
    const defSet = new Set(defs);
    const missing = [...refs].filter((id) => !defSet.has(id));
    const orphan = [...defSet].filter((id) => !refs.has(id));
    const dup = [...new Set(defs.filter((id, i) => defs.indexOf(id) !== i))];
    const lazy = (body.match(/^\[\^[^\]\s]+\]:(?=\S)/gm) || []).length;
    const parts = [];
    if (missing.length) parts.push(s.lintMissingDefs(missing.map((id) => `[^${id}]`).join(' ')));
    if (orphan.length) parts.push(s.lintOrphanDefs(orphan.map((id) => `[^${id}]`).join(' ')));
    if (dup.length) parts.push(s.lintDupDefs(dup.map((id) => `[^${id}]`).join(' ')));
    if (lazy) parts.push(s.lintLazyDefs(lazy));
    new Notice(parts.length ? s.noticeFootnotesIssues(parts) : s.noticeFootnotesOk, parts.length ? 8000 : undefined);
    return parts;
  }
}
