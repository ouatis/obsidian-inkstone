import { PluginSettingTab, Setting } from 'obsidian';
import { t } from './strings.js';

// removeCjkInnerSpace is deliberately not named cjkInnerSpace: 0.5.1 defaulted
// cjkInnerSpace to true and wrote it to data.json, and loadSettings would revive it.
export const DEFAULT_SETTINGS = {
  typingHelper: true,
  digitLetterSpace: true,
  spaceExceptions: 'n8n, /[1234][dD]/\npython3, Python3',
  removeCjkInnerSpace: false,
  formatFrontmatter: false,
  capitalizeHeadings: false,
  maxTableWidth: 40,
  ignoredPaths: [],
};

export class FaircopySettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    const s = t();
    containerEl.empty();
    containerEl.addClass('faircopy-settings');
    containerEl.createEl('p', {
      cls: 'faircopy-setting-note',
      text: s.settingsIntro,
    });

    new Setting(containerEl)
      .setName(s.settingTypingHelperName)
      .setDesc(s.settingTypingHelperDesc)
      .addToggle((toggle) => {
        toggle.setValue(Boolean(this.plugin.settings.typingHelper)).onChange(async (value) => {
          this.plugin.settings.typingHelper = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName(s.settingDigitLetterName)
      .setDesc(s.settingDigitLetterDesc)
      .addToggle((toggle) => {
        toggle.setValue(Boolean(this.plugin.settings.digitLetterSpace)).onChange(async (value) => {
          this.plugin.settings.digitLetterSpace = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName(s.settingExceptionsName)
      .setDesc(s.settingExceptionsDesc)
      .addTextArea((area) => {
        area.setValue(String(this.plugin.settings.spaceExceptions || '')).onChange(async (value) => {
          this.plugin.settings.spaceExceptions = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName(s.settingCjkInnerSpaceName)
      .setDesc(s.settingCjkInnerSpaceDesc)
      .addToggle((toggle) => {
        toggle.setValue(Boolean(this.plugin.settings.removeCjkInnerSpace)).onChange(async (value) => {
          this.plugin.settings.removeCjkInnerSpace = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName(s.settingFrontmatterName)
      .setDesc(s.settingFrontmatterDesc)
      .addToggle((toggle) => {
        toggle.setValue(Boolean(this.plugin.settings.formatFrontmatter)).onChange(async (value) => {
          this.plugin.settings.formatFrontmatter = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName(s.settingTitleCaseName)
      .setDesc(s.settingTitleCaseDesc)
      .addToggle((toggle) => {
        toggle.setValue(Boolean(this.plugin.settings.capitalizeHeadings)).onChange(async (value) => {
          this.plugin.settings.capitalizeHeadings = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName(s.settingTableWidthName)
      .setDesc(s.settingTableWidthDesc)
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
      .setName(s.settingIgnoredPathsName)
      .setDesc(s.settingIgnoredPathsDesc)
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
