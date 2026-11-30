# AGENTS.md

给在这台机器上干活的 AI Agent（以及偶尔失忆的人类）。

## 这是什么

Inkstone —— Obsidian 中文 Markdown 排版与写作输入插件：中英文间距、全角标点、标题、列表、表格、脚注与克制的输入助手。

## 构建与验证

```bash
npm run verify        # 全链：audit:deps → engine 测试 → build → bundle 冒烟
npm run install:vault # 显式将构建产物安装到本地 vault（默认探测 ~/Documents/JARDIN 或 JY_VAULT）
npm run dev           # esbuild watch
```

CI 的 `verify` 作业跑同一条链，并以 `needs: verify` 把守 `release` 作业——**verify 不过，发版不启动**。

## 地图

- `src/engine.js` —— 纯文本格式化引擎（无 Obsidian 依赖，`test/engine.test.mjs` 单测）。
- `src/typing.js` —— 输入期配对、CJK 标点与数字英文空格辅助。
- `src/settings.js` —— 单页设置面板与 7 项默认配置。
- `src/main.js` —— Obsidian 接线（16 条核心命令、CM6 编辑器扩展、YAML 整理）。
- `test/bundle.smoke.cjs` —— 直接加载根目录构建产物 `main.js` 做冒烟与回归检查。
- `manifest.json` —— id `inkstone`；`isDesktopOnly: false`。

## 约定（Desk over panel）

- **设置保持单页克制**：中英文间距、全角标点、块级空行、列表/表格对齐等默认品味直接内置，不拆回几十个开关或分标签页。
- **不越界、不背后改文件**：阅读视图表头排序（`tableSort`）与打字停顿自动改写（`autoFormatOnType`）已刻意移除，不要加回来；Frontmatter 整理与英文标题 Title Case 保持默认关闭。
- **不拦截导航键**：`ArrowLeft`、`Home`、`Mod-a`（列表全选）不接管，避免干扰原生光标与选区。
- **发布 = 打标签**：`release.yml` 构建并挂载 `dist/main.js`、`dist/manifest.json`、`dist/styles.css`。
