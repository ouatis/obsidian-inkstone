import { PluginSettingTab, Setting } from 'obsidian';

export const DEFAULT_SETTINGS = {
  // Inline / body
  cjkSpacing: true,
  cjkInnerSpace: true,
  cjkPunctuationSpace: true,
  ellipsis: true,
  pasteEllipsis: true,
  headingBlankLines: true,
  headingsStartLine: true,
  capitalizeHeadings: true,
  trailingSpaces: true,
  collapseBlankLines: true,
  maxBlankLines: 1,
  listMarkers: true,
  listStyleDash: true,
  removeBlankBetweenListItems: true,
  tables: true,
  maxTableWidth: 40,
  blankAroundBlockquotes: true,
  blankAroundCodeFences: true,
  blankAroundTables: true,
  emphasisStyle: true,
  strongStyle: true,
  footnotes: true,
  renumberFootnotes: true,
  // Frontmatter
  yamlSortKeys: true,
  yamlSortArrays: true,
  yamlTitle: true,
  yamlCompact: true,
  yamlFormatTags: true,
  yamlRemoveKeysEnabled: false,
  yamlRemoveKeys: 'review-frequency, subTitle, datePublished, producer, score, publisher',
  // Editor behaviour
  autoFormatOnType: false,
  listEnter: true,
  listStickCursor: true,
  listSelectAll: true,
  listTab: true,
  tableTab: true,
  tableEnter: true,
  // Batch 3: input-time helpers ported from Easy Typing
  easyTyping: true,
  easyTypingAutopair: true,
  easyTypingPunctuation: true,
  smartPaste: true,
  betterBackspace: true,
  betterCodeEdit: true,
  // Reading view: click a table header to sort (ported from Sortable)
  tableSort: true,
  // Typing-only: digit <-> Latin letter spacing (never applied by document/vault formatting)
  digitLetterSpace: true,
  spaceExceptions: 'n8n, /[1234][dD]/\npython3, Python3',
  footnotePrefix: '',
  // File-level commands
  ignoredPaths: [],
};

export class InkstoneSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass('inkstone-settings');
    containerEl.createEl('h2', { text: 'Inkstone' });

    const tabs = [
      ['body', '正文排版', (el) => this.renderBody(el)],
      ['table', '表格与列表', (el) => this.renderTable(el)],
      ['typing', '输入助手', (el) => this.renderTyping(el)],
      ['footnote', '脚注', (el) => this.renderFootnote(el)],
      ['yaml', 'Frontmatter', (el) => this.renderYaml(el)],
    ];
    if (!tabs.some(([id]) => id === this.activeTab)) this.activeTab = 'body';

    const nav = containerEl.createDiv({ cls: 'inkstone-tabs' });
    const panel = containerEl.createDiv({ cls: 'inkstone-tab-panel' });
    for (const [id, label, render] of tabs) {
      const button = nav.createEl('button', { text: label, cls: 'inkstone-tab' });
      if (id === this.activeTab) {
        button.addClass('is-active');
        render(panel);
      }
      button.addEventListener('click', () => {
        this.activeTab = id;
        this.display();
      });
    }
  }

  renderBody(el) {
    this.addToggle(el, '输入时自动规范', '仅在光标位于行尾时处理当前行；开启后会在输入停顿 200ms 后生效。', 'autoFormatOnType');
    el.createEl('h3', { text: '中文与标点' });
    this.addToggle(el, '中文与拉丁字母/数字之间加空格', '', 'cjkSpacing');
    this.addToggle(el, '删除中文之间的单个空格', '例如「语 义」会变成「语义」。', 'cjkInnerSpace');
    this.addToggle(el, '删除全角标点前后的空格', '例如「中文 ， 中文」会变成「中文，中文」。', 'cjkPunctuationSpace');
    this.addToggle(el, '省略号与重复标点规范化', '把 ... 变成 …，把重复的 。 和 ， 合并。', 'ellipsis');
    this.addToggle(el, '粘贴时也规范化省略号', '代码块内不处理。', 'pasteEllipsis');
    el.createEl('h3', { text: '标题与块' });
    this.addToggle(el, '标题前后空行', '', 'headingBlankLines');
    this.addToggle(el, '标题顶格', '删除标题行前的缩进。', 'headingsStartLine');
    this.addToggle(el, '英文标题用 Title Case', '只处理不含链接和行内代码的标题。', 'capitalizeHeadings');
    this.addToggle(el, '引用块前后空行', '', 'blankAroundBlockquotes');
    this.addToggle(el, '代码块前后空行', '', 'blankAroundCodeFences');
    this.addToggle(el, '表格前后空行', '', 'blankAroundTables');
    el.createEl('h3', { text: '空白与强调' });
    this.addToggle(el, '删除行尾空白', '', 'trailingSpaces');
    this.addToggle(el, '压缩连续空行', '', 'collapseBlankLines');
    this.addToggle(el, '斜体统一用 *', '把 _斜体_ 改成 *斜体*。', 'emphasisStyle');
    this.addToggle(el, '粗体统一用 **', '把 __粗体__ 改成 **粗体**。', 'strongStyle');
  }

  renderTable(el) {
    el.createEl('h3', { text: '表格' });
    new Setting(el)
      .setName('表格列宽上限')
      .setDesc('超过该显示宽度的列不再补齐空格，避免长文本列把文件撑大。')
      .addSlider((slider) => {
        slider
          .setLimits(20, 120, 5)
          .setValue(Number(this.plugin.settings.maxTableWidth) || 40)
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.maxTableWidth = value;
            await this.plugin.saveSettings();
          });
      });
    this.addToggle(el, '格式化时对齐表格', '', 'tables');
    this.addToggle(el, '表格内 Tab 跳格', '', 'tableTab');
    this.addToggle(el, '表格内 Enter 换行', '', 'tableEnter');
    el.createEl('h3', { text: '列表' });
    this.addToggle(el, '列表标记规范化', '删除空列表项，并保证标记后有一个空格。', 'listMarkers');
    this.addToggle(el, '无序列表统一用 -', '', 'listStyleDash');
    this.addToggle(el, '删除同级列表项之间的空行', '', 'removeBlankBetweenListItems');
    this.addToggle(el, '列表内 Enter 续写', '', 'listEnter');
    this.addToggle(el, '列表内 Tab 缩进', '缩进宽度跟随 Obsidian 的编辑器设置。', 'listTab');
    this.addToggle(el, '光标不进入列表符号', '左移和 Home 停在列表符号与复选框之后。', 'listStickCursor');
    this.addToggle(el, 'Ctrl+A 先选当前列表项', '再按一次选中全文。', 'listSelectAll');
  }

  renderTyping(el) {
    this.addToggle(el, '启用输入时助手', '总开关：括号/引号配对与成对删除、中文标点、行首符号、Tabout。代码内不生效。', 'easyTyping');
    this.addToggle(el, '括号与引号自动配对', '选中文本后输入左侧符号会两侧包住。', 'easyTypingAutopair');
    this.addToggle(el, 'CJK 后半角标点转全角', '例如中文后输入 , 变成 ，。', 'easyTypingPunctuation');
    this.addToggle(el, '智能粘贴', '在列表项或引用行行尾粘贴多行时，每行自动带上前缀并统一缩进。', 'smartPaste');
    this.addToggle(el, '增强退格', '空列表项或空引用行上按退格，先删标记，不整行删除。', 'betterBackspace');
    this.addToggle(el, '代码编辑增强', '代码块内 Tab 缩进、Enter 保持缩进；行内代码里 Tab 跳出反引号，Ctrl+A 先选中反引号内的内容。', 'betterCodeEdit');
    this.addToggle(el, '点击表头排序', '阅读视图和 Dataview 表格中点击表头：升序 → 降序 → 原顺序。只改显示，不改文件。', 'tableSort');
    this.addToggle(el, '输入时数字与英文之间加空格', '只在打字时生效；格式化全文和全库不处理。网址、邮箱、标签、路径、{{…}}、<…>、链接和代码内不加。', 'digitLetterSpace');
    new Setting(el)
      .setName('数字与英文空格的例外词')
      .setDesc('逗号或换行分隔；/…/ 写正则。命中的词内部不加空格。')
      .addTextArea((t) => t.setValue(this.plugin.settings.spaceExceptions || '').onChange(async (v) => {
        this.plugin.settings.spaceExceptions = v;
        await this.plugin.saveSettings();
      }));
  }

  renderFootnote(el) {
    this.addToggle(el, '格式化脚注时移到文末', '', 'footnotes');
    this.addToggle(el, '重排脚注编号', '', 'renumberFootnotes');
    this.addText(el, '脚注编号前缀', '例如填 doc，编号会变成 doc-1、doc-2；留空不改。', 'footnotePrefix');
  }

  renderYaml(el) {
    this.addToggle(el, '排序 YAML 键', '', 'yamlSortKeys');
    this.addToggle(el, '排序 tags', '只排序 tags；aliases 等列表保持原顺序。', 'yamlSortArrays');
    this.addToggle(el, '缺少 title 时自动补上', '优先用第一个 H1，没有 H1 才用文件名。', 'yamlTitle');
    this.addToggle(el, '压缩 YAML 空行', '', 'yamlCompact');
    this.addToggle(el, '规范 tags（去 #、去重）', '', 'yamlFormatTags');
    el.createEl('h3', { text: '删除废弃键' });
    this.addToggle(el, '删除废弃 YAML 键', '默认关闭；开启后按下面列表删除，删前请确认。', 'yamlRemoveKeysEnabled');
    this.addText(el, '要删除的 YAML 键', '逗号分隔，例如 review-frequency, subTitle。', 'yamlRemoveKeys');
  }

  addText(containerEl, name, desc, key) {
    new Setting(containerEl)
      .setName(name)
      .setDesc(desc)
      .addText((text) => {
        text.setValue(String(this.plugin.settings[key] ?? '')).onChange(async (value) => {
          this.plugin.settings[key] = value;
          await this.plugin.saveSettings();
        });
      });
  }

  addToggle(containerEl, name, desc, key) {
    new Setting(containerEl)
      .setName(name)
      .setDesc(desc)
      .addToggle((toggle) => {
        toggle.setValue(Boolean(this.plugin.settings[key])).onChange(async (value) => {
          this.plugin.settings[key] = value;
          await this.plugin.saveSettings();
        });
      });
  }
}
