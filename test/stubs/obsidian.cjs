class Plugin {
  constructor(app, manifest) {
    this.app = app;
    this.manifest = manifest;
  }
  async loadData() { return {}; }
  async saveData() {}
  addSettingTab() {}
  addRibbonIcon() {}
  addCommand() {}
  registerEditorExtension() {}
  registerEvent() {}
}

class PluginSettingTab {
  constructor(app, plugin) {
    this.app = app;
    this.plugin = plugin;
    this.containerEl = {
      empty() {},
      addClass() {},
      createEl() { return {}; },
    };
  }
}

class Setting {
  constructor() {}
  setName() { return this; }
  setDesc() { return this; }
  addToggle() { return this; }
  addSlider() { return this; }
  addText() { return this; }
  addTextArea() { return this; }
  addButton() { return this; }
}

class Modal {
  constructor(app) {
    this.app = app;
    this.titleEl = { setText() {} };
    this.contentEl = { createEl() { return {}; } };
  }
  open() {}
  close() {}
}

class Notice {
  constructor(message) {
    this.message = message;
  }
}

class MarkdownView {}

module.exports = {
  Plugin,
  PluginSettingTab,
  Setting,
  Modal,
  Notice,
  MarkdownView,
  getLanguage: () => 'en',
  parseYaml: () => ({}),
  stringifyYaml: () => '',
  editorInfoField: null,
};
