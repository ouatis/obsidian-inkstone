import { getLanguage } from 'obsidian';

const en = {
  ribbonFormat: 'Inkstone: format current note',
  settingsIntro:
    'CJK spacing, fullwidth punctuation, block blank lines, list and table alignment, and footnote ordering are built-in defaults. Only choices that vary by habit appear here.',

  settingTypingHelperName: 'Typing helper',
  settingTypingHelperDesc:
    'Auto-pair brackets and quotes, convert punctuation to fullwidth after CJK characters, smart paste, better backspace, and code-block indentation. Skipped inside code.',
  settingDigitLetterName: 'Space between digits and Latin letters while typing',
  settingDigitLetterDesc:
    'Applies only while typing; document and vault formatting never change this. Skips URLs, emails, paths, tags, links, and code.',
  settingExceptionsName: 'Digit-letter spacing exceptions',
  settingExceptionsDesc:
    'Comma- or newline-separated words or /regex/ patterns that stay unspaced.',
  settingCjkInnerSpaceName: 'Remove spaces between CJK characters when formatting',
  settingCjkInnerSpaceDesc:
    'Off by default. When on, formatting deletes every space between two CJK characters, including deliberate ones: pauses in verse, signatures, Korean word spacing.',
  settingFrontmatterName: 'Organize frontmatter when formatting',
  settingFrontmatterDesc:
    'Off by default so body formatting never rewrites metadata. You can still run "Organize frontmatter" explicitly.',
  settingTitleCaseName: 'Title-case English headings',
  settingTitleCaseDesc:
    'Off by default to avoid altering proper nouns or case-sensitive headings.',
  settingTableWidthName: 'Maximum table column width',
  settingTableWidthDesc:
    'Columns wider than this display width are not padded with extra spaces.',
  settingIgnoredPathsName: 'Ignored paths for batch formatting',
  settingIgnoredPathsDesc:
    'One file or folder path per line, e.g. archive/ or drafts/note.md.',

  cmdFormatDocument: 'Format current note',
  cmdFormatSelection: 'Format selection',
  cmdFormatTables: 'Format tables in current note',
  cmdFormatFolder: 'Format current folder',
  cmdFormatVault: 'Format entire vault',
  cmdSortYaml: 'Organize frontmatter',
  cmdToggleIgnoreFile: 'Ignore or unignore current file',
  cmdToggleIgnoreFolder: 'Ignore or unignore current folder',
  cmdPastePlain: 'Paste as plain text',
  cmdShiftHeadingUp: 'Demote heading level (H1 → H2)',
  cmdShiftHeadingDown: 'Promote heading level (H2 → H1)',
  cmdListMoveUp: 'Move list item up',
  cmdListMoveDown: 'Move list item down',
  cmdFootnoteNavigate: 'Insert footnote or jump between reference and definition',
  cmdRenumberFootnotes: 'Clean and renumber footnotes',
  cmdLintFootnotes: 'Check footnotes for issues',

  btnCancel: 'Cancel',
  btnStart: 'Start',

  confirmVaultTitle: 'Format entire vault',
  confirmVaultMessage: (n) =>
    `Format ${n} Markdown files. Make sure your vault is backed up or under version control first.`,
  confirmFolderTitle: 'Format current folder',
  confirmFolderMessage: (folder, n) =>
    `Format ${n} Markdown files under "${folder}" and its subfolders.`,
  batchLabelVault: 'Vault',
  batchLabelFolder: 'Folder',
  noticeBatchDone: (label, changed, failed) =>
    `Inkstone: ${label} formatting finished — ${changed} changed${failed ? `, ${failed} failed` : ''}`,

  noticeNoActiveNote: 'Inkstone: no active Markdown note',
  noticeNoChanges: 'Inkstone: no changes needed',
  noticeFormatted: 'Inkstone: formatted',
  noticeNoFolder: 'Inkstone: active file has no parent folder',
  noticeNoFiles: 'Inkstone: no Markdown files to format',
  noticeIgnored: (path) => `Inkstone: ignored ${path}`,
  noticeUnignored: (path) => `Inkstone: unignored ${path}`,
  noticeClipboardEmpty: 'Inkstone: clipboard is empty',
  noticeClipboardError: 'Inkstone: could not read clipboard',
  noticeNoFrontmatter: 'Inkstone: current note has no frontmatter',
  noticeNotHeading: 'Inkstone: current line is not a heading',
  noticeTablesUnchanged: 'Inkstone: tables need no changes',
  noticeFootnoteNoRef: 'Inkstone: no reference found for this footnote',
  noticeFootnoteNoDef: 'Inkstone: this footnote has no definition yet',
  noticeFootnotesOk: 'Inkstone: no footnote issues found',
  noticeFootnotesIssues: (parts) => `Inkstone footnote check:\n${parts.join('\n')}`,
  lintMissingDefs: (ids) => `Undefined references: ${ids}`,
  lintOrphanDefs: (ids) => `Unreferenced definitions: ${ids}`,
  lintDupDefs: (ids) => `Duplicate definitions: ${ids}`,
  lintLazyDefs: (n) => `${n} definitions missing a space after the colon`,
};

const zh = {
  ribbonFormat: 'Inkstone：格式化当前笔记',
  settingsIntro:
    '中英文间距、全角标点、块级空行、列表与表格对齐、脚注重排已作为默认排版规则内置，仅保留需要按习惯选择的选项。',

  settingTypingHelperName: '启用输入助手',
  settingTypingHelperDesc:
    '打字时提供括号/引号配对与成对删除、中文后标点转全角、智能粘贴、增强退格及代码块缩进；代码内不触发标点转换。',
  settingDigitLetterName: '输入时数字与英文之间加空格',
  settingDigitLetterDesc:
    '仅在打字时生效，格式化全文或全库不会改动；网址、邮箱、路径、标签、链接与代码内不加。',
  settingExceptionsName: '数字与英文空格例外词',
  settingExceptionsDesc: '逗号或换行分隔，支持 /…/ 正则；命中的词内部不加空格。',
  settingCjkInnerSpaceName: '格式化时删除中日韩文字之间的空格',
  settingCjkInnerSpaceDesc:
    '默认关闭。开启后，两个中日韩文字之间的空格一律删除，诗句里的停顿、书信落款、韩文词间的空格也会被删掉。',
  settingFrontmatterName: '格式化时整理 Frontmatter',
  settingFrontmatterDesc:
    '默认关闭，避免格式化正文时改写元数据；关闭时仍可通过「整理 Frontmatter」命令单独执行。',
  settingTitleCaseName: '英文标题使用 Title Case',
  settingTitleCaseDesc: '默认关闭，避免误改英文专有名词或大小写敏感标题。',
  settingTableWidthName: '表格列宽上限',
  settingTableWidthDesc: '超过该显示宽度的列不再补齐空格，避免长文本列把文件撑大。',
  settingIgnoredPathsName: '批量格式化忽略路径',
  settingIgnoredPathsDesc: '每行一个文件或文件夹路径，例如 archive/ 或 drafts/note.md。',

  cmdFormatDocument: '格式化当前笔记',
  cmdFormatSelection: '格式化选中文本',
  cmdFormatTables: '格式化当前笔记的表格',
  cmdFormatFolder: '格式化当前文件夹',
  cmdFormatVault: '格式化全库 Markdown',
  cmdSortYaml: '整理 Frontmatter',
  cmdToggleIgnoreFile: '忽略/取消忽略当前文件',
  cmdToggleIgnoreFolder: '忽略/取消忽略当前文件夹',
  cmdPastePlain: '粘贴为纯文本',
  cmdShiftHeadingUp: '标题降一级（H1 → H2）',
  cmdShiftHeadingDown: '标题升一级（H2 → H1）',
  cmdListMoveUp: '列表：当前项上移',
  cmdListMoveDown: '列表：当前项下移',
  cmdFootnoteNavigate: '插入脚注 / 在引用与定义间跳转',
  cmdRenumberFootnotes: '整理并重排脚注',
  cmdLintFootnotes: '检查脚注问题',

  btnCancel: '取消',
  btnStart: '开始',

  confirmVaultTitle: '格式化全库',
  confirmVaultMessage: (n) =>
    `将格式化 ${n} 个 Markdown 文件。建议先备份或确认这些文件已在版本控制里。`,
  confirmFolderTitle: '格式化当前文件夹',
  confirmFolderMessage: (folder, n) =>
    `将格式化「${folder}」及其子文件夹下的 ${n} 个 Markdown 文件。`,
  batchLabelVault: '全库',
  batchLabelFolder: '文件夹',
  noticeBatchDone: (label, changed, failed) =>
    `Inkstone：${label}格式化完成，改动 ${changed} 个文件${failed ? `，失败 ${failed} 个` : ''}`,

  noticeNoActiveNote: 'Inkstone：没有打开的 Markdown 笔记',
  noticeNoChanges: 'Inkstone：无需修改',
  noticeFormatted: 'Inkstone：已格式化',
  noticeNoFolder: 'Inkstone：当前文件不在文件夹里',
  noticeNoFiles: 'Inkstone：没有可格式化的 Markdown 文件',
  noticeIgnored: (path) => `Inkstone：已忽略 ${path}`,
  noticeUnignored: (path) => `Inkstone：已取消忽略 ${path}`,
  noticeClipboardEmpty: 'Inkstone：剪贴板是空的',
  noticeClipboardError: 'Inkstone：无法读取剪贴板',
  noticeNoFrontmatter: 'Inkstone：当前笔记没有 frontmatter',
  noticeNotHeading: 'Inkstone：当前行不是标题',
  noticeTablesUnchanged: 'Inkstone：表格无需修改',
  noticeFootnoteNoRef: 'Inkstone：没有找到这条脚注的引用',
  noticeFootnoteNoDef: 'Inkstone：这条脚注还没有定义',
  noticeFootnotesOk: 'Inkstone：脚注没有问题',
  noticeFootnotesIssues: (parts) => `Inkstone 脚注检查：\n${parts.join('\n')}`,
  lintMissingDefs: (ids) => `无定义的引用：${ids}`,
  lintOrphanDefs: (ids) => `无引用的定义：${ids}`,
  lintDupDefs: (ids) => `重复定义：${ids}`,
  lintLazyDefs: (n) => `${n} 条定义冒号后缺空格`,
};

export function currentLocale() {
  try {
    if (typeof getLanguage === 'function') {
      const lang = getLanguage();
      if (lang) return String(lang).toLowerCase();
    }
  } catch {
    // fall through
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const stored = window.localStorage.getItem('language');
      if (stored) return String(stored).toLowerCase();
    }
  } catch {
    // fall through
  }
  return 'en';
}

export function t(lang = currentLocale()) {
  return String(lang).startsWith('zh') ? zh : en;
}

export { en, zh };
