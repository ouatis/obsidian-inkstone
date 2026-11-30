# Inkstone

CJK-aware Markdown formatting and writing input for Obsidian — spacing, punctuation, headings, lists, tables, footnotes, frontmatter, and typing helpers.

## Development

```bash
npm install
npm run verify        # runs test/engine.test.mjs and builds main.js
npm run install:vault # copies main.js, manifest.json, and styles.css into the local vault
```

## Source layout

- `src/engine.js` — pure text formatting engine (no Obsidian dependency, unit-tested with `node --test`)
- `src/typing.js` — typing-time autopair, CJK punctuation, and digit-letter spacing helpers
- `src/settings.js` — default settings and tabbed `PluginSettingTab`
- `src/main.js` — Obsidian plugin entry point and CM6 editor extensions
- `styles.css` — settings tabs and reading-view table sort indicators
