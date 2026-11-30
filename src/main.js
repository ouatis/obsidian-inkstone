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
import { DEFAULT_SETTINGS, InkstoneSettingTab } from './settings.js';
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

export default class InkstonePlugin extends Plugin {
  async onload() {
    await this.loadSettings();
    this.addSettingTab(new InkstoneSettingTab(this.app, this));
    this._sortStates = new WeakMap();
    this.syncTableSortClass();
    if (typeof window !== 'undefined') {
      this.registerDomEvent(window, 'click', (ev) => {
        if (this.settings.tableSort) this.onTableHeadClick(ev);
      });
    }
    this.addRibbonIcon('type', 'Inkstone: 格式化当前笔记', () => this.runFormat());

    this.addCommand({
      id: 'format-document',
      name: '格式化当前笔记',
      editorCallback: (editor) => this.runFormat(editor),
    });
    this.addCommand({
      id: 'shift-heading-up',
      name: '标题降一级（H1 → H2）',
      editorCallback: (editor) => this.shiftHeading(editor, 1),
    });
    this.addCommand({
      id: 'shift-heading-down',
      name: '标题升一级（H2 → H1）',
      editorCallback: (editor) => this.shiftHeading(editor, -1),
    });
    this.addCommand({
      id: 'format-tables',
      name: '格式化当前笔记的表格',
      editorCallback: (editor) => this.formatTables(editor),
    });
    this.addCommand({
      id: 'insert-footnote',
      name: '插入脚注',
      editorCallback: (editor) => this.insertFootnote(editor),
    });
    this.addCommand({
      id: 'renumber-footnotes',
      name: '重排脚注编号并移到底部',
      editorCallback: (editor) => this.transformBody(editor, (body) => F.formatFootnotes(body, this.settings)),
    });
    this.addCommand({
      id: 'move-footnotes-to-bottom',
      name: '把脚注定义移到底部（不改编号）',
      editorCallback: (editor) => this.transformBody(editor, (body) => F.formatFootnotes(body, { ...this.settings, renumberFootnotes: false })),
    });
    this.addCommand({
      id: 'sort-yaml-keys',
      name: '排序 frontmatter 键',
      editorCallback: (editor) => this.transformYaml(editor),
    });
    this.addCommand({
      id: 'format-vault',
      name: '格式化全库 Markdown',
      callback: () => this.formatVault(),
    });
    this.addCommand({
      id: 'format-folder',
      name: '格式化当前文件夹',
      callback: () => this.formatFolder(),
    });
    this.addCommand({
      id: 'paste-plain-text',
      name: '粘贴为纯文本',
      editorCallback: (editor) => this.pastePlainText(editor),
    });
    this.addCommand({
      id: 'toggle-ignore-file',
      name: '忽略/取消忽略当前文件',
      callback: () => this.toggleIgnore('file'),
    });
    this.addCommand({
      id: 'toggle-ignore-folder',
      name: '忽略/取消忽略当前文件夹',
      callback: () => this.toggleIgnore('folder'),
    });

    // Batch 3: Easy Typing subset
    this.addCommand({
      id: 'format-selection',
      name: '格式化选中文本',
      editorCallback: (editor) => this.formatSelection(editor),
    });
    this.addCommand({
      id: 'wrap-selection',
      name: '用成对符号包裹选区',
      editorCallback: (editor) => this.wrapSelection(editor),
    });

    // Batch 3: Advanced Tables subset
    const tableCommands = [
      ['table-format-all', '格式化全篇表格', (editor) => this.formatTables(editor)],
      ['table-next-cell', '表格：下一格', (editor) => this.moveTableCell(editor, 1, 0)],
      ['table-previous-cell', '表格：上一格', (editor) => this.moveTableCell(editor, -1, 0)],
      ['table-next-row', '表格：下一行同列', (editor) => this.moveTableCell(editor, 0, 1)],
      ['table-insert-row', '表格：在下方插入行', (editor) => this.tableInsertRow(editor)],
      ['table-delete-row', '表格：删除当前行', (editor) => this.tableDeleteRow(editor)],
      ['table-move-row-up', '表格：当前行上移', (editor) => this.tableMoveRow(editor, -1)],
      ['table-move-row-down', '表格：当前行下移', (editor) => this.tableMoveRow(editor, 1)],
      ['table-insert-column', '表格：在右侧插入列', (editor) => this.tableInsertColumn(editor)],
      ['table-delete-column', '表格：删除当前列', (editor) => this.tableDeleteColumn(editor)],
      ['table-move-column-left', '表格：当前列左移', (editor) => this.tableMoveColumn(editor, -1)],
      ['table-move-column-right', '表格：当前列右移', (editor) => this.tableMoveColumn(editor, 1)],
      ['table-sort-ascending', '表格：按当前列升序', (editor) => this.tableSort(editor, true)],
      ['table-sort-descending', '表格：按当前列降序', (editor) => this.tableSort(editor, false)],
      ['table-align-left', '表格：当前列左对齐', (editor) => this.tableAlign(editor, 'left')],
      ['table-align-center', '表格：当前列居中', (editor) => this.tableAlign(editor, 'center')],
      ['table-align-right', '表格：当前列右对齐', (editor) => this.tableAlign(editor, 'right')],
    ];
    for (const [id, name, callback] of tableCommands) {
      this.addCommand({ id, name, editorCallback: callback });
    }

    // Batch 3: Outliner subset
    this.addCommand({ id: 'list-indent', name: '列表：缩进当前项', editorCallback: (editor) => this.handleListTab(editor, false) });
    this.addCommand({ id: 'list-outdent', name: '列表：减少缩进', editorCallback: (editor) => this.handleListTab(editor, true) });
    this.addCommand({ id: 'list-move-up', name: '列表：当前项上移', editorCallback: (editor) => this.moveListItem(editor, -1) });
    this.addCommand({ id: 'list-move-down', name: '列表：当前项下移', editorCallback: (editor) => this.moveListItem(editor, 1) });

    // Batch 3: Heading Shifter subset
    this.addCommand({ id: 'insert-heading-same', name: '在下方插入同级标题', editorCallback: (editor) => this.insertHeading(editor, 0) });
    this.addCommand({ id: 'insert-heading-deeper', name: '在下方插入低一级标题', editorCallback: (editor) => this.insertHeading(editor, 1) });
    this.addCommand({ id: 'insert-heading-higher', name: '在下方插入高一级标题', editorCallback: (editor) => this.insertHeading(editor, -1) });

    // Batch 3: Footnote Shortcut subset
    this.addCommand({ id: 'insert-named-footnote', name: '插入命名脚注', editorCallback: (editor) => this.insertNamedFootnote(editor) });
    this.addCommand({ id: 'insert-inline-footnote', name: '插入行内脚注', editorCallback: (editor) => this.insertInlineFootnote(editor) });
    this.addCommand({ id: 'merge-duplicate-footnotes', name: '合并重复脚注定义', editorCallback: (editor) => this.transformBody(editor, (body) => F.mergeDuplicateFootnoteDefinitions(body)) });
    this.addCommand({ id: 'fix-lazy-footnotes', name: '补全脚注定义冒号后的空格', editorCallback: (editor) => this.transformBody(editor, (body) => F.fixLazyFootnoteDefinitions(body)) });
    this.addCommand({ id: 'remove-orphan-footnotes', name: '删除无引用的脚注定义', editorCallback: (editor) => this.transformBody(editor, (body) => F.removeOrphanedFootnoteDefinitions(body)) });
    this.addCommand({ id: 'apply-footnote-prefix', name: '给脚注编号加前缀', editorCallback: (editor) => this.transformBody(editor, (body) => F.applyFootnotePrefix(body, this.settings.footnotePrefix)) });
    this.addCommand({ id: 'footnote-after-punctuation', name: '把脚注标记移到标点之后', editorCallback: (editor) => this.transformBody(editor, (body) => F.footnoteAfterPunctuation(body)) });
    this.addCommand({ id: 'footnote-navigate', name: '插入编号脚注 / 在引用与定义间跳转', editorCallback: (editor) => this.footnoteNavigate(editor, false) });
    this.addCommand({ id: 'footnote-navigate-named', name: '插入命名脚注 / 在引用与定义间跳转', editorCallback: (editor) => this.footnoteNavigate(editor, true) });
    this.addCommand({ id: 'remove-orphan-footnote-refs', name: '删除没有定义的脚注引用', editorCallback: (editor) => this.transformBody(editor, (body) => this.removeOrphanRefs(body)) });
    this.addCommand({ id: 'rename-footnote', name: '重命名当前脚注', editorCallback: (editor) => this.renameFootnote(editor) });
    this.addCommand({ id: 'lint-footnotes', name: '检查脚注问题', editorCallback: (editor) => this.lintFootnotes(editor) });
    this.addCommand({ id: 'paste-inline-footnote', name: '把剪贴板粘贴为行内脚注', editorCallback: (editor) => this.pasteInlineFootnote(editor) });
    for (let level = 0; level <= 6; level += 1) {
      this.addCommand({ id: `apply-heading${level}`, name: level ? `设为 H${level}` : '取消标题', editorCallback: (editor) => this.applyHeading(editor, level) });
    }

    this.registerEditorExtension(this.buildEditorExtensions());
    this.registerEvent(this.app.workspace.on('editor-paste', (event, editor) => this.onPaste(event, editor)));
    this.registerEvent(this.app.workspace.on('editor-change', (editor) => this.onEditorChange(editor)));
  }

  // Sortable port: ascending -> descending -> original order, reading view & Dataview tables only.
  onTableHeadClick(evt) {
    const el = evt.target;
    if (!el || typeof el.closest !== 'function') return;
    const dv = el.closest('.dataview');
    if (!(dv instanceof HTMLTableElement) && !el.closest('.markdown-reading-view')) return;
    const th = el.closest('thead th');
    if (!th) return;
    const table = th.closest('table');
    const body = table && table.querySelector('tbody');
    if (!body) return;
    const heads = Array.from(th.parentNode.children);
    const col = heads.indexOf(th);
    let st = this._sortStates.get(table);
    if (!st) { st = { col: null, order: 0, rows: Array.from(body.rows) }; this._sortStates.set(table, st); }
    heads.forEach((h) => { if (h !== th) h.removeAttribute('inkstone-sort'); });
    st.order = st.col === col ? (st.order + 1) % 3 : 1;
    st.col = col;
    const rows = [...st.rows];
    if (st.order) {
      const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
      const ISO = /^(\d{4}-\d{2}-\d{2})(T\d{2}:\d{2}(:\d{2}(\.\d{3})?)?(Z|[+-]\d{2}:\d{2})?)?$/;
      const val = (row) => {
        const t = ((row.cells[col] && row.cells[col].textContent) || '').trim();
        if (ISO.test(t)) return [new Date(t).getTime(), 1];
        const n = t === '' ? NaN : Number(t.replace(/,/g, ''));
        return Number.isNaN(n) ? [t, 0] : [n, 1];
      };
      rows.sort((a, b) => {
        let [va, ta] = val(a);
        let [vb, tb] = val(b);
        if (st.order === 2) [va, ta, vb, tb] = [vb, tb, va, ta];
        if (ta && tb) return va === vb ? 0 : va < vb ? -1 : 1;
        return collator.compare(String(va), String(vb));
      });
    }
    rows.forEach((r) => body.appendChild(r));
    if (st.order === 0) {
      this._sortStates.delete(table);
      th.removeAttribute('inkstone-sort');
    } else th.setAttribute('inkstone-sort', st.order === 1 ? 'asc' : 'desc');
  }

  resetSortedTables() {
    if (!this._sortStates || typeof document === 'undefined') return;
    for (const table of Array.from(document.querySelectorAll('table'))) {
      const st = this._sortStates.get(table);
      const body = table.querySelector('tbody');
      if (st && body) st.rows.forEach((r) => body.appendChild(r));
      table.querySelectorAll('th[inkstone-sort]').forEach((h) => h.removeAttribute('inkstone-sort'));
    }
    this._sortStates = new WeakMap();
  }

  syncTableSortClass() {
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('inkstone-no-sort', !this.settings.tableSort);
    }
  }

  onunload() {
    this.resetSortedTables();
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.remove('inkstone-no-sort');
    }
    if (this._typeTimer) clearTimeout(this._typeTimer);
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings() {
    this.syncTableSortClass();
    if (!this.settings.tableSort) this.resetSortedTables();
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

  // file: the TFile being formatted; undefined means the active file.
  formatText(text, file) {
    const h1 = (F.splitFrontmatter(text).body.match(/^# +(.+?)\s*#*\s*$/m) || [])[1];
    return F.formatDocument(text, this.settings, (yaml) => this.formatYaml(yaml, file, h1));
  }

  formatYaml(yamlText, file, h1) {
    let data;
    try {
      data = parseYaml(yamlText);
    } catch (error) {
      return yamlText;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return yamlText;

    if (this.settings.yamlRemoveKeysEnabled) {
      const keys = String(this.settings.yamlRemoveKeys ?? '')
        .split(/[,，\n]/)
        .map((key) => key.trim().replace(/:$/, ''))
        .filter(Boolean);
      for (const key of keys) delete data[key];
    }
    if (this.settings.yamlFormatTags && data.tags !== undefined) {
      const clean = (tag) => String(tag).trim().replace(/^#+/, '');
      if (Array.isArray(data.tags)) {
        data.tags = [...new Set(data.tags.map(clean).filter(Boolean))];
      } else if (typeof data.tags === 'string') {
        data.tags = [...new Set(data.tags.split(/[,，\s]+/).map(clean).filter(Boolean))];
      }
    }
    if (this.settings.yamlTitle) {
      const target = file === undefined ? this.activeFile() : file;
      const title = h1 ? h1.trim() : target && target.basename;
      if (title && data.title === undefined) data.title = title;
    }
    if (this.settings.yamlSortKeys) data = sortDeep(data);
    // Only tags: aliases and other lists can carry meaningful order.
    if (this.settings.yamlSortArrays && Array.isArray(data.tags)) data.tags = [...data.tags].sort();

    try {
      let out = stringifyYaml(data).trimEnd();
      if (this.settings.yamlCompact) out = out.replace(/\n{2,}/g, '\n');
      return out;
    } catch (error) {
      return yamlText;
    }
  }

  runFormat(editor) {
    const target = editor || this.getEditor();
    if (!target) {
      new Notice('Inkstone: 没有打开的 Markdown 笔记');
      return;
    }
    const before = target.getValue();
    if (!this.applyText(target, before, this.formatText(before))) {
      new Notice('Inkstone: 无需修改');
      return;
    }
    new Notice('Inkstone: 已格式化');
  }

  showConfirm(title, message, onConfirm) {
    const modal = new Modal(this.app);
    modal.titleEl.setText(title);
    modal.contentEl.createEl('p', { text: message });
    new Setting(modal.contentEl)
      .addButton((button) => button.setButtonText('取消').onClick(() => modal.close()))
      .addButton((button) =>
        button
          .setButtonText('开始')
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
    const files = this.app.vault.getMarkdownFiles().filter((file) => !this.isIgnored(file.path));
    this.batchFormat(files, '格式化全库', `将格式化 ${files.length} 个 Markdown 文件。建议先备份或确认这些文件已在版本控制里。`, '全库');
  }

  formatFolder() {
    const active = this.app.workspace.getActiveFile();
    if (!active) {
      new Notice('Inkstone: 没有打开的笔记');
      return;
    }
    const folder = active.parent;
    if (!folder) {
      new Notice('Inkstone: 当前文件不在文件夹里');
      return;
    }
    const isRoot = typeof folder.isRoot === 'function' ? folder.isRoot() : !folder.path || folder.path === '/';
    const prefix = isRoot ? '' : `${folder.path}/`;
    const files = this.app.vault
      .getMarkdownFiles()
      .filter((file) => file.path.startsWith(prefix))
      .filter((file) => !this.isIgnored(file.path));
    this.batchFormat(files, '格式化当前文件夹', `将格式化「${folder.path}」及其子文件夹下的 ${files.length} 个 Markdown 文件。`, '文件夹');
  }

  batchFormat(files, title, message, label) {
    if (files.length === 0) {
      new Notice('Inkstone: 没有可格式化的 Markdown 文件');
      return;
    }
    this.showConfirm(title, message, async () => {
      let changed = 0;
      let failed = 0;
      for (const file of files) {
        try {
          let didChange = false;
          // vault.process reads and writes atomically, so sync or other plugins cannot interleave.
          await this.app.vault.process(file, (before) => {
            const after = this.formatText(before, file);
            didChange = after !== before;
            return after;
          });
          if (didChange) changed += 1;
        } catch (error) {
          failed += 1;
          console.error('Inkstone: failed to format', file.path, error);
        }
      }
      new Notice(`Inkstone: ${label}格式化完成，改动 ${changed} 个文件${failed ? `，失败 ${failed} 个` : ''}`);
    });
  }

  async toggleIgnore(kind) {
    const active = this.app.workspace.getActiveFile();
    if (!active) {
      new Notice('Inkstone: 没有打开的笔记');
      return;
    }
    const path = kind === 'folder' ? `${active.parent ? active.parent.path : ''}/` : active.path;
    const list = Array.isArray(this.settings.ignoredPaths) ? [...this.settings.ignoredPaths] : [];
    const index = list.indexOf(path);
    if (index >= 0) {
      list.splice(index, 1);
      new Notice(`Inkstone: 已取消忽略 ${path}`);
    } else {
      list.push(path);
      new Notice(`Inkstone: 已忽略 ${path}`);
    }
    this.settings.ignoredPaths = list;
    await this.saveSettings();
  }

  async pastePlainText(editor) {
    if (!editor) return;
    try {
      const text = await navigator.clipboard.readText();
      if (!text) {
        new Notice('Inkstone: 剪贴板是空的');
        return;
      }
      editor.replaceSelection(text);
    } catch (error) {
      new Notice('Inkstone: 无法读取剪贴板');
    }
  }

  transformBody(editor, transform) {
    if (!editor) return false;
    const text = editor.getValue();
    const { yaml, body } = F.splitFrontmatter(text);
    const changed = this.applyText(editor, text, F.joinFrontmatter(yaml, transform(body)));
    if (!changed) new Notice('Inkstone: 无需修改');
    return changed;
  }

  transformYaml(editor) {
    if (!editor) return;
    const text = editor.getValue();
    const { yaml, body, hasYaml } = F.splitFrontmatter(text);
    if (!hasYaml) {
      new Notice('Inkstone: 当前笔记没有 frontmatter');
      return;
    }
    if (!this.applyText(editor, text, F.joinFrontmatter(this.formatYaml(yaml, undefined, (body.match(/^# +(.+?)\s*#*\s*$/m) || [])[1]), body))) new Notice('Inkstone: 无需修改');
  }

  shiftHeading(editor, delta) {
    if (!editor) return;
    const cursor = editor.getCursor();
    const line = editor.getLine(cursor.line);
    const next = F.shiftHeadingLine(line, delta);
    if (next === line) {
      new Notice('Inkstone: 当前行不是标题');
      return;
    }
    editor.setLine(cursor.line, next);
    editor.setCursor({ line: cursor.line, ch: next.length });
  }

  formatTables(editor) {
    if (!editor) return;
    const before = editor.getValue();
    if (!this.applyText(editor, before, F.formatTables(before, this.settings))) new Notice('Inkstone: 表格无需修改');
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
        run: run((editor) => (this.settings.betterCodeEdit && this.handleCodeTab(editor))
          || (this.settings.tableTab && this.handleTableTab(editor, false))
          || (this.settings.listTab && this.handleListTab(editor, false))
          || (this.settings.easyTyping && this.handleTabout(editor))),
      },
      {
        key: 'Shift-Tab',
        run: run((editor) => (this.settings.tableTab && this.handleTableTab(editor, true))
          || (this.settings.listTab && this.handleListTab(editor, true))),
      },
      { key: 'ArrowLeft', run: run((editor) => this.settings.listStickCursor && this.stickCursor(editor, 'left')) },
      { key: 'Home', run: run((editor) => this.settings.listStickCursor && this.stickCursor(editor, 'home')) },
      {
        key: 'Mod-a',
        run: run((editor) => (this.settings.betterCodeEdit && this.selectInlineCode(editor))
          || (this.settings.listSelectAll && this.selectListItem(editor))),
      },
      {
        key: 'Enter',
        run: run((editor) => (this.settings.betterCodeEdit && this.handleCodeEnter(editor))
          || (this.settings.tableEnter && this.handleTableEnter(editor))
          || (this.settings.listEnter && this.handleListEnter(editor))),
      },
      { key: 'Backspace', run: run((editor) => this.settings.betterBackspace && this.handleBackspace(editor)) },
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
    if (!this.settings.easyTyping || !tr.docChanged) return tr;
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
      if (text !== '' || toA - fromA !== 1 || !sel.empty) return tr;
      const close = PAIRS[state.sliceDoc(fromA, toA)];
      if (close && state.sliceDoc(toA, toA + close.length) === close) {
        return { changes: { from: fromA, to: toA + close.length }, selection: { anchor: fromA }, userEvent: 'delete.backward' };
      }
      return tr;
    }

    const wrap = this._imeWrap;
    if (wrap && Date.now() - wrap.at > 10000) this._imeWrap = null;
    if (wrap && this._imeWrap && fromA === wrap.from && this.settings.easyTypingAutopair) {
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
      if (fromA !== toA || text === '') return tr; // still composing over the selection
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
      const close = this.settings.easyTypingAutopair ? PAIRS[text] : null;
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
    let edit = computeTypingEdit(beforeText, line.text.slice(ch), text, this.settings);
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

  // Fenced block containing the cursor line (not the fence lines themselves), or null.
  inFencedBody(editor, lineNo) {
    let open = false;
    for (let i = 0; i < lineNo; i += 1) if (/^\s*(```|~~~)/.test(editor.getLine(i))) open = !open;
    return open && !/^\s*(```|~~~)/.test(editor.getLine(lineNo) ?? '');
  }

  // Content range [from, to) of the inline code span around ch on this line, or null.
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

  // Easy Typing BetterCodeEdit: Tab indents inside fences, escapes inline code.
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

  // Enter inside a fenced block keeps the current line's indentation.
  handleCodeEnter(editor) {
    if (typeof editor.somethingSelected === 'function' && editor.somethingSelected()) return false;
    const cursor = editor.getCursor();
    if (!this.inFencedBody(editor, cursor.line)) return false;
    const indent = (editor.getLine(cursor.line) ?? '').match(/^[ \t]*/)[0];
    editor.replaceRange('\n' + indent, cursor);
    editor.setCursor({ line: cursor.line + 1, ch: indent.length });
    return true;
  }

  // First Mod-A inside inline code selects its content.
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
    if (event.defaultPrevented || !editor) return;
    if (!this.settings.pasteEllipsis && !this.settings.smartPaste) return;
    const clipboard = event.clipboardData;
    if (!clipboard || typeof clipboard.getData !== 'function') return;
    const original = clipboard.getData('text/plain');
    if (!original) return;
    if (this.cursorInCode(editor)) return;
    let text = original;
    if (this.settings.pasteEllipsis) {
      text = text.replace(/\.{3,}/g, '…').replace(/。{2,}/g, '。').replace(/，{2,}/g, '，');
    }
    if (this.settings.smartPaste) text = this.smartPasteText(editor, text);
    if (text === original) return;
    event.preventDefault();
    editor.replaceSelection(text);
  }

  // Easy Typing SmartPaste: multi-line paste at the end of a list / quote line keeps the structure.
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
      let t = l.substring(min).replace(/\t/g, unit);
      if (pasteList && listMatch) {
        if (i === 0) return t.replace(/^([-*+] \[.\]|[-*+]|\d+\.)\s/, '');
        return indent + t;
      }
      return i === 0 ? t : prefix + t;
    }).join('\n');
  }

  // Easy Typing BetterBackspace: on an empty list item / quote line, remove the marker first.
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
    // Renumber following ordered items of the same indent.
    const num = line.match(/^(\s*)(\d+)\.\s/);
    if (num) {
      let expected = Number(num[2]) + 1;
      for (let k = n + 1; k < editor.lineCount(); k += 1) {
        const t = editor.getLine(k);
        const nm = t.match(/^(\s*)(\d+)\.\s/);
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

  // Follows the vault's own indent settings (Editor → Indent using tabs / Tab size).
  indentUnit() {
    const vault = this.app && this.app.vault;
    const get = (key) => (vault && typeof vault.getConfig === 'function' ? vault.getConfig(key) : undefined);
    if (get('useTab') === true) return '\t';
    return ' '.repeat(Number(get('tabSize')) || 2);
  }

  listContentStart(line) {
    const m = String(line ?? '').match(/^(\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)/);
    return m ? m[1].length : -1;
  }

  // Keep the caret out of the bullet / checkbox prefix (Outliner "stick cursor").
  stickCursor(editor, mode) {
    if (typeof editor.somethingSelected === 'function' && editor.somethingSelected()) return false;
    const cursor = editor.getCursor();
    const start = this.listContentStart(editor.getLine(cursor.line));
    if (start < 0) return false;
    if (mode === 'home' ? cursor.ch !== start : cursor.ch > start) {
      if (mode === 'left' || cursor.ch < start) return false;
      editor.setCursor({ line: cursor.line, ch: start });
      return true;
    }
    if (mode === 'left' && cursor.ch === start && cursor.line > 0) {
      editor.setCursor({ line: cursor.line - 1, ch: editor.getLine(cursor.line - 1).length });
      return true;
    }
    return false;
  }

  // First Mod-A selects the list item's text; a second one falls through to select all.
  selectListItem(editor) {
    const cursor = editor.getCursor();
    const line = editor.getLine(cursor.line);
    const start = this.listContentStart(line);
    if (start < 0 || typeof editor.setSelection !== 'function') return false;
    const from = { line: cursor.line, ch: start };
    const to = { line: cursor.line, ch: line.length };
    const selected = typeof editor.getSelection === 'function' ? editor.getSelection() : '';
    if (selected === line.slice(start) && selected) return false;
    editor.setSelection(from, to);
    return true;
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

  // ---- Batch 3: Easy Typing subset -------------------------------------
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

  wrapSelection(editor) {
    if (!editor || typeof editor.getSelection !== 'function' || typeof editor.replaceSelection !== 'function') return;
    const selection = editor.getSelection();
    if (!selection) {
      new Notice('Inkstone: 请先选中文本');
      return;
    }
    editor.replaceSelection(`“${selection}”`);
  }

  // Editor-API twin of filterTyping, used by tests and commands.
  handleEasyTypingChar(event, editor) {
    const cursor = editor.getCursor();
    const line = editor.getLine(cursor.line) ?? '';
    const edit = computeTypingEdit(line.slice(0, cursor.ch), line.slice(cursor.ch), event.key, this.settings);
    if (!edit || this.cursorInCode(editor)) return false;
    const from = { line: cursor.line, ch: cursor.ch - edit.deleteBefore };
    editor.replaceRange(edit.insert, from, { line: cursor.line, ch: cursor.ch + edit.deleteAfter });
    editor.setCursor({ line: cursor.line, ch: from.ch + edit.cursor });
    return true;
  }

  // ---- Batch 3: Advanced Tables subset ---------------------------------
  tableBounds(lines, index) {
    let start = index;
    let end = index;
    while (start > 0 && isTableLine(lines[start - 1])) start -= 1;
    while (end < lines.length - 1 && isTableLine(lines[end + 1])) end += 1;
    return { start, end };
  }

  cellIndexOf(line, ch) {
    const pipes = F.pipePositions(line);
    const index = pipes.filter((position) => position < ch).length - 1;
    return Math.max(0, Math.min(index, Math.max(0, pipes.length - 2)));
  }

  withTableBlock(editor, transform) {
    const cursor = editor.getCursor();
    const lines = editor.getValue().split('\n');
    if (!isTableLine(lines[cursor.line] ?? '')) {
      new Notice('Inkstone: 光标不在表格内');
      return false;
    }
    const { start, end } = this.tableBounds(lines, cursor.line);
    const rows = lines.slice(start, end + 1).map((line) => F.parseTableRow(line));
    const result = transform(rows, this.cellIndexOf(lines[cursor.line], cursor.ch), cursor.line - start);
    if (!result) return false;
    const rendered = F.formatTableBlock(result.rows.map((cells) => F.serializeTableRow(cells)), this.settings);
    const next = [...lines.slice(0, start), ...rendered, ...lines.slice(end + 1)];
    this.applyText(editor, editor.getValue(), next.join('\n'));
    editor.setCursor({ line: start + (result.cursorRow ?? 0), ch: result.cursorCh ?? 2 });
    return true;
  }

  moveTableCell(editor, columnDelta, rowDelta) {
    const cursor = editor.getCursor();
    const lines = editor.getValue().split('\n');
    if (!isTableLine(lines[cursor.line] ?? '')) return false;
    const { start, end } = this.tableBounds(lines, cursor.line);
    const targetRow = cursor.line + rowDelta;
    if (targetRow < start || targetRow > end) return false;
    const targetLine = lines[targetRow];
    const pipes = F.pipePositions(targetLine);
    if (pipes.length < 2) return false;
    const columnCount = pipes.length - 1;
    const currentColumn = columnDelta === 0 ? this.cellIndexOf(lines[cursor.line], cursor.ch) : this.cellIndexOf(lines[cursor.line], cursor.ch) + columnDelta;
    const targetColumn = Math.max(0, Math.min(currentColumn, columnCount - 1));
    const pipe = pipes[targetColumn];
    editor.setCursor({ line: targetRow, ch: cellStart(targetLine, pipe) });
    return true;
  }

  tableInsertRow(editor) {
    return this.withTableBlock(editor, (rows, column, row) => {
      const width = Math.max(...rows.map((cells) => cells.length), 1);
      const blank = Array.from({ length: width }, () => '');
      const insertAt = Math.min(rows.length, row + 1);
      rows.splice(insertAt, 0, blank);
      return { rows, cursorRow: insertAt, cursorCh: 2 };
    });
  }

  tableDeleteRow(editor) {
    return this.withTableBlock(editor, (rows, column, row) => {
      if (row <= 1) {
        new Notice('Inkstone: 表头与分隔行不能删除');
        return null;
      }
      if (rows.length <= 2) {
        new Notice('Inkstone: 表格至少保留一行正文');
        return null;
      }
      rows.splice(row, 1);
      return { rows, cursorRow: Math.min(row, rows.length - 1), cursorCh: 2 };
    });
  }

  tableMoveRow(editor, delta) {
    return this.withTableBlock(editor, (rows, column, row) => {
      if (row < 2) {
        new Notice('Inkstone: 表头与分隔行不能移动');
        return null;
      }
      const target = row + delta;
      if (target < 2 || target >= rows.length) return null;
      [rows[row], rows[target]] = [rows[target], rows[row]];
      return { rows, cursorRow: target, cursorCh: 2 };
    });
  }

  tableInsertColumn(editor) {
    return this.withTableBlock(editor, (rows, column) => {
      const at = column + 1;
      for (const cells of rows) cells.splice(at, 0, cells === rows[1] ? '---' : '');
      return { rows, cursorRow: 0, cursorCh: 2 };
    });
  }

  tableDeleteColumn(editor) {
    return this.withTableBlock(editor, (rows, column) => {
      if (rows[0].length <= 1) {
        new Notice('Inkstone: 表格至少保留一列');
        return null;
      }
      for (const cells of rows) cells.splice(column, 1);
      return { rows, cursorRow: 0, cursorCh: 2 };
    });
  }

  tableMoveColumn(editor, delta) {
    return this.withTableBlock(editor, (rows, column) => {
      const target = column + delta;
      if (target < 0 || target >= rows[0].length) return null;
      for (const cells of rows) [cells[column], cells[target]] = [cells[target], cells[column]];
      return { rows, cursorRow: 0, cursorCh: 2 };
    });
  }

  tableSort(editor, ascending) {
    return this.withTableBlock(editor, (rows, column) => {
      if (rows.length <= 3) return null;
      const data = rows.slice(2);
      data.sort((a, b) => {
        const result = String(a[column] ?? '').localeCompare(String(b[column] ?? ''), 'zh-CN');
        return ascending ? result : -result;
      });
      return { rows: [...rows.slice(0, 2), ...data], cursorRow: 2, cursorCh: 2 };
    });
  }

  tableAlign(editor, align) {
    return this.withTableBlock(editor, (rows, column) => {
      if (rows.length < 2 || column >= rows[1].length) return null;
      rows[1][column] = align === 'center' ? ':---:' : align === 'right' ? '---:' : ':---';
      return { rows, cursorRow: 1, cursorCh: 2 };
    });
  }

  // ---- Batch 3: Outliner / Heading / Footnote subset -------------------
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

  insertHeading(editor, delta) {
    const cursor = editor.getCursor();
    const line = editor.getLine(cursor.line) ?? '';
    const match = line.match(/^(#{1,6})\s+/);
    const base = match ? match[1].length : 0;
    const level = Math.max(1, Math.min(6, (base || 1) + delta));
    const heading = `${'#'.repeat(level)} `;
    editor.replaceRange(`\n${heading}`, { line: cursor.line, ch: line.length });
    editor.setCursor({ line: cursor.line + 1, ch: heading.length });
  }

  insertNamedFootnote(editor) {
    const selection = typeof editor.getSelection === 'function' ? editor.getSelection() : '';
    const text = editor.getValue();
    const ids = [...text.matchAll(/\[\^(\d+)\]/g)].map((match) => Number(match[1]));
    const next = ids.length ? Math.max(...ids) + 1 : 1;
    const candidate = String(selection ?? '').trim();
    const id = /^[\w\u4e00-\u9fff-]+$/.test(candidate) ? candidate : `note${next}`;
    const cursor = editor.getCursor();
    if (selection && typeof editor.replaceSelection === 'function') editor.replaceSelection(`[^${id}]`);
    else editor.replaceRange(`[^${id}]`, cursor);
    const lastLine = editor.lineCount() - 1;
    const lastText = editor.getLine(lastLine);
    editor.replaceRange(`\n\n[^${id}]: `, { line: lastLine, ch: lastText.length });
    editor.setCursor({ line: lastLine + 2, ch: `[^${id}]: `.length });
  }

  insertInlineFootnote(editor) {
    const cursor = editor.getCursor();
    editor.replaceRange('^[注：]', cursor);
    editor.setCursor({ line: cursor.line, ch: cursor.ch + 3 });
  }

  // ---- Footnote navigation and maintenance ---------------------------
  footnoteRefAt(line, ch) {
    for (const match of line.matchAll(/\[\^([^\]\s]+)\]/g)) {
      const end = match.index + match[0].length;
      if (line[end] === ':' && match.index === 0) continue;
      if (ch >= match.index && ch <= end) return match[1];
    }
    return null;
  }

  footnoteNavigate(editor, named) {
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
      new Notice('Inkstone: 没有找到这条脚注的引用');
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
      new Notice('Inkstone: 这条脚注还没有定义');
      return;
    }
    if (named) this.insertNamedFootnote(editor);
    else this.insertFootnote(editor);
  }

  removeOrphanRefs(body) {
    const defined = new Set([...body.matchAll(/^\[\^([^\]\s]+)\]:/gm)].map((m) => m[1]));
    return body
      .split('\n')
      .map((line) => (/^\[\^[^\]]+\]:/.test(line)
        ? line
        : line.replace(/\[\^([^\]\s]+)\](?!:)/g, (all, id) => (defined.has(id) ? all : ''))))
      .join('\n');
  }

  renameFootnote(editor) {
    const cursor = editor.getCursor();
    const line = editor.getLine(cursor.line) ?? '';
    const def = line.match(/^\[\^([^\]\s]+)\]:/);
    const oldId = def ? def[1] : this.footnoteRefAt(line, cursor.ch);
    if (!oldId) {
      new Notice('Inkstone: 光标不在脚注上');
      return;
    }
    const modal = new Modal(this.app);
    modal.titleEl.setText(`重命名脚注 [^${oldId}]`);
    let value = oldId;
    new Setting(modal.contentEl).setName('新名称').addText((text) => {
      text.setValue(oldId).onChange((next) => { value = next.trim(); });
    });
    new Setting(modal.contentEl)
      .addButton((button) => button.setButtonText('取消').onClick(() => modal.close()))
      .addButton((button) => button.setButtonText('重命名').setCta().onClick(() => {
        modal.close();
        if (!/^[^\]\s^]+$/.test(value) || value === oldId) return;
        const text = editor.getValue();
        if (text.includes(`[^${value}]`)) {
          new Notice(`Inkstone: [^${value}] 已存在`);
          return;
        }
        this.applyText(editor, text, text.split(`[^${oldId}]`).join(`[^${value}]`));
      }));
    modal.open();
  }

  lintFootnotes(editor) {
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
    if (missing.length) parts.push(`无定义的引用 ${missing.map((id) => `[^${id}]`).join(' ')}`);
    if (orphan.length) parts.push(`无引用的定义 ${orphan.map((id) => `[^${id}]`).join(' ')}`);
    if (dup.length) parts.push(`重复定义 ${dup.map((id) => `[^${id}]`).join(' ')}`);
    if (lazy) parts.push(`${lazy} 条定义冒号后缺空格`);
    new Notice(parts.length ? `Inkstone 脚注检查：\n${parts.join('\n')}` : 'Inkstone: 脚注没有问题', parts.length ? 8000 : undefined);
    return parts;
  }

  async pasteInlineFootnote(editor) {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        new Notice('Inkstone: 剪贴板是空的');
        return;
      }
      editor.replaceSelection(`^[${text.replace(/\s*\n\s*/g, ' ')}]`);
    } catch (error) {
      new Notice('Inkstone: 无法读取剪贴板');
    }
  }

  applyHeading(editor, level) {
    const cursor = editor.getCursor();
    const line = editor.getLine(cursor.line) ?? '';
    const content = line.replace(/^\s{0,3}#{1,6}\s+/, '').replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, '');
    const next = level ? `${'#'.repeat(level)} ${content}` : content;
    if (next === line) return;
    editor.setLine(cursor.line, next);
    editor.setCursor({ line: cursor.line, ch: Math.max(0, cursor.ch + next.length - line.length) });
  }

  onEditorChange(editor) {
    if (!this.settings.autoFormatOnType || this._formatting) return;
    if (!editor || editor.somethingSelected()) return;
    if (this._typeTimer) clearTimeout(this._typeTimer);
    this._typeTimer = setTimeout(() => this.formatCurrentLine(editor), 200);
  }

  formatCurrentLine(editor) {
    if (!editor || editor.somethingSelected()) return;
    const cursor = editor.getCursor();
    const line = editor.getLine(cursor.line);
    if (cursor.ch !== line.length) return;
    const next = F.normalizeInlineLine(line, this.settings);
    if (next === line) return;
    this._formatting = true;
    editor.setLine(cursor.line, next);
    editor.setCursor({ line: cursor.line, ch: next.length });
    setTimeout(() => {
      this._formatting = false;
    }, 0);
  }
};
