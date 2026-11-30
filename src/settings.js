import { PluginSettingTab, Setting } from 'obsidian';

export const DEFAULT_SETTINGS = {
  typingHelper: true,
  digitLetterSpace: true,
  spaceExceptions: 'n8n, /[1234][dD]/\npython3, Python3',
  formatFrontmatter: false,
  capitalizeHeadings: false,
  maxTableWidth: 40,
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
    containerEl.createEl('p', {
      cls: 'inkstone-setting-note',
      text: '中英文间距、全角标点、块级空行、列表与表格对齐、脚注重排已作为默认排版规则内置，仅保留需要按习惯选择的选项。',
    });

    new Setting(containerEl)
      .setName('启用输入助手')
      .setDesc('打字时提供括号/引号配对与成对删除、中文后标点转全角、智能粘贴、增强退格及代码块缩进；代码内不触发标点转换。')
      .addToggle((toggle) => {
        toggle.setValue(Boolean(this.plugin.settings.typingHelper)).onChange(async (value) => {
          this.plugin.settings.typingHelper = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName('输入时数字与英文之间加空格')
      .setDesc('仅在打字时生效，格式化全文或全库不会改动；网址、邮箱、路径、标签、链接与代码内不加。')
      .addToggle((toggle) => {
        toggle.setValue(Boolean(this.plugin.settings.digitLetterSpace)).onChange(async (value) => {
          this.plugin.settings.digitLetterSpace = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName('数字与英文空格例外词')
      .setDesc('逗号或换行分隔，支持 /…/ 正则；命中的词内部不加空格。')
      .addTextArea((area) => {
        area.setValue(String(this.plugin.settings.spaceExceptions || '')).onChange(async (value) => {
          this.plugin.settings.spaceExceptions = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName('格式化时整理 Frontmatter')
      .setDesc('默认关闭，避免格式化正文时改写元数据；关闭时仍可通过「整理 Frontmatter」命令单独执行。')
      .addToggle((toggle) => {
        toggle.setValue(Boolean(this.plugin.settings.formatFrontmatter)).onChange(async (value) => {
          this.plugin.settings.formatFrontmatter = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName('英文标题使用 Title Case')
      .setDesc('默认关闭，避免误改英文专有名词或大小写敏感标题。')
      .addToggle((toggle) => {
        toggle.setValue(Boolean(this.plugin.settings.capitalizeHeadings)).onChange(async (value) => {
          this.plugin.settings.capitalizeHeadings = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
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

    new Setting(containerEl)
      .setName('批量格式化忽略路径')
      .setDesc('每行一个文件或文件夹路径，也可使用命令「忽略/取消忽略当前文件/文件夹」。')
      .addTextArea((area) => {
        const current = Array.isArray(this.plugin.settings.ignoredPaths)
          ? this.plugin.settings.ignoredPaths.join('\n')
          : '';
        area.setValue(current).onChange(async (value) => {
          this.plugin.settings.ignoredPaths = value
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);
          await this.plugin.saveSettings();
        });
      });
  }
}
