# AGENTS.md

给在这台机器上干活的 AI Agent（以及偶尔失忆的人类）。

## 这是什么

Faircopy（清稿）—— Obsidian 中文 Markdown 排版与写作输入插件：中英文间距、全角标点、标题、列表、表格、脚注与克制的输入助手。

## 构建与验证

```bash
npm run verify        # 全链：audit:deps → lint → engine 测试 → build → bundle 冒烟
npm run install:vault # 显式将构建产物安装到本地 vault（默认探测 ~/Documents/JARDIN 或 QG_VAULT）
npm run dev           # esbuild watch
```

CI 的 `verify` 作业跑同一条链，并以 `needs: verify` 把守 `release` 作业——**verify 不过，发版不启动**。

## 地图

- `src/engine.js` —— 纯文本格式化引擎（无 Obsidian 依赖，`test/engine.test.mjs` 单测）。
- `src/typing.js` —— 输入期配对、CJK 标点与数字英文空格辅助。
- `src/strings.js` —— 英文默认 + 简体中文双语 UI 文案（跟随 Obsidian 语言）。
- `src/settings.js` —— 单页设置面板与 8 项默认配置。
- `src/main.js` —— Obsidian 接线（16 条核心命令、CM6 编辑器扩展、YAML 整理）。
- `eslint.config.mjs` —— `eslint-plugin-obsidianmd` 社区审核规则。
- `test/bundle.smoke.cjs` —— 直接加载根目录构建产物 `main.js` 做冒烟与回归检查。
- `manifest.json` —— id `qinggao`，name `Faircopy`；`isDesktopOnly: false`。

## 设计理念（Desk over panel）

本项目遵循 **Desk over panel**（https://ouatis.com/2026/11/desk-over-panel/）设计理念：软件应像一张安静的书桌，而不是布满仪表与开关的控制台。

- **主次与静默**：零悬浮工具栏、零状态栏徽章、零侧边面板；平时完全退居桌边，只在输入与主动格式化时发挥作用。
- **有立场的默认品味**：中英文间距、全角标点、块级空行、列表与表格对齐、脚注重排作为默认品味内置，设置页保持单页 8 项，不拆回几十个开关或分标签页。
- **顺应母语与媒介**：围绕中文视觉宽度、全角标点、IME 组合输入与中英混排习惯原生设计，而非拿英文工具硬套。
- **诚实与可逆**：不背后改写文件，批量格式化前二次确认并原子写入；Frontmatter 整理与英文标题 Title Case 保持默认关闭。

### 本项目红线

- **不越界**：阅读视图表头排序（`tableSort`）与打字停顿自动改写（`autoFormatOnType`）已刻意移除，不要加回来。
- **不拦截导航键**：`ArrowLeft`、`Home`、`Mod-a`（列表全选）不接管，避免干扰原生光标与选区。
- **命令保持克制**：维持核心命令集，不把细碎微操作铺满命令面板。
- **双语同步**：`README.md` / `README.zh-CN.md` 与 `src/strings.js` 保持中英同步，示例文案不得泄露真实库名或私有路径。
- **发布 = 打标签**：`release.yml` 构建并挂载 `dist/main.js`、`dist/manifest.json`、`dist/styles.css`。
