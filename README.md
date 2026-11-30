# Inkstone

CJK-aware Markdown formatting and writing input for Obsidian — spacing, punctuation, headings, lists, tables, footnotes, and quiet typing helpers.

## Development

```bash
npm install
npm run verify        # runs test/engine.test.mjs and builds main.js
npm run install:vault # copies main.js, manifest.json, and styles.css into the local vault
```

## Source layout

- `src/engine.js` — pure text formatting engine (no Obsidian dependency, unit-tested with `node --test`)
- `src/typing.js` — typing-time autopair, CJK punctuation, and digit-letter spacing helpers
- `src/settings.js` — minimal single-page `PluginSettingTab` and defaults
- `src/main.js` — Obsidian plugin entry point, core commands, and CM6 editor extensions
- `styles.css` — minimal settings note styling
