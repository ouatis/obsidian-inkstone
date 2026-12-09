<div align="center">

# Faircopy（清稿）

_面向中英文混排的克制型 Obsidian 排版与写作输入插件。_

[English](./README.md) | **简体中文**

</div>

Faircopy（清稿）负责处理中英文混排 Markdown 笔记里的日常细节——中英文间距、全角标点、标题与块级空行、列表、中文双宽表格对齐、脚注以及安静的输入助手——而不把写作界面变成布满几十个开关的控制台。

界面默认跟随 Obsidian 语言自动切换英文与简体中文，支持桌面端与移动端（Obsidian 1.5.0 及以上）。

## 特性

- **有立场的默认品味**：中英文间距、全角标点清理、块级空行、列表规范、中文双宽表格对齐与脚注重排均作为默认规则内置，设置页仅保留单页 8 项必要选项。
- **克制的输入助手**：括号/引号自动配对（支持中文输入法选区包裹）、中文后半角标点转全角、列表与引用智能粘贴、增强退格、代码块缩进，以及仅在打字时生效的数字英文空格（支持例外词与正则）。
- **清晰的边界**：Frontmatter 整理、英文标题 Title Case 与删除中日韩文字之间的空格默认关闭；标题、引用、列表与任务的标记永远保留其后的空格；全库/文件夹批量格式化先弹窗确认并原子写入；不接管 `ArrowLeft`、`Home` 等原生导航键。

## 命令

全部 16 条核心命令均在命令面板中调用（不预占快捷键）：

- **格式化当前笔记** / **格式化选中文本** / **格式化当前笔记的表格**
- **格式化当前文件夹** / **格式化全库 Markdown** / **忽略或取消忽略当前文件 / 文件夹**
- **整理 Frontmatter** / **粘贴为纯文本**
- **标题降一级（H1 → H2）** / **标题升一级（H2 → H1）**
- **列表：当前项上移** / **列表：当前项下移**
- **插入脚注 / 在引用与定义间跳转** / **整理并重排脚注** / **检查脚注问题**

## 开发与验证

```bash
npm ci && npm run verify
npm run install:vault
```

`npm run verify` 串联依赖审计、ESLint（`eslint-plugin-obsidianmd`）、纯文本引擎单测、生产构建与产物冒烟测试。维护约定见 [AGENTS.md](./AGENTS.md)。

## SigiL 的其他作品

[Scriptorium](https://github.com/ouatis/obsidian-scriptorium)（Obsidian 长文主题）· [Desk Lamp](https://github.com/ouatis/obsidian-desklamp)（Obsidian 专注照明插件）· [Collate（比稿）](https://github.com/ouatis/obsidian-bigao)（Obsidian 并排对照插件）· [Skill Switchboard](https://github.com/ouatis/obsidian-skill-switchboard)（Agent Skills 本地分发插件）· [SIGIL](https://github.com/ouatis/hugo-theme-sigil)（极简 Hugo 博客主题）· [全部项目](https://ouatis.com/projects/)
