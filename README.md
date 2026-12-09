<div align="center">

# Inkstone

_Quiet CJK-aware Markdown formatting and writing input for Obsidian._

**English** | [简体中文](./README.zh-CN.md)

</div>

Inkstone handles the repetitive craft of mixed CJK and Latin Markdown notes — spacing, fullwidth punctuation, headings, lists, double-width table alignment, footnotes, and quiet typing helpers — without turning your editor into a forty-toggle control panel.

English is the default interface language; Simplified Chinese activates automatically when Obsidian is set to Chinese. Works on both desktop and mobile (Obsidian 1.5.0+).

## Features

- **Opinionated formatting defaults**: CJK/Latin spacing, fullwidth punctuation cleanup, block blank lines, normalized list markers, double-width CJK table alignment, and footnote ordering work out of the box with minimal settings.
- **Quiet typing helpers**: auto-pair brackets and quotes (including IME selection wrap), CJK-aware punctuation conversion, smart multi-line paste in lists/quotes, better backspace, code-block indentation, and typing-only digit-letter spacing with exceptions.
- **Honest boundaries**: frontmatter organization, English heading Title Case, and removing spaces between CJK characters stay off by default; heading, quote, list, and task markers always keep the space after them; batch formatting asks for confirmation and writes atomically via `vault.process`; navigation keys (`ArrowLeft`, `Home`) are never hijacked.

## Commands

Core commands live in the command palette (no default hotkeys):

- **Format current note** / **Format selection** / **Format tables in current note**
- **Format current folder** / **Format entire vault** / **Ignore or unignore current file / folder**
- **Organize frontmatter** / **Paste as plain text**
- **Demote heading level (H1 → H2)** / **Promote heading level (H2 → H1)**
- **Move list item up** / **Move list item down**
- **Insert footnote or jump between reference and definition** / **Clean and renumber footnotes** / **Check footnotes for issues**

## Development

```bash
npm ci && npm run verify
npm run install:vault
```

`npm run verify` runs dependency audit, ESLint (`eslint-plugin-obsidianmd`), engine unit tests, production build, and the shipped-bundle smoke test. Conventions live in [AGENTS.md](./AGENTS.md).

## More from SigiL

[Scriptorium](https://github.com/ouatis/obsidian-scriptorium) (Obsidian long-form theme) · [Desk Lamp](https://github.com/ouatis/obsidian-desklamp) (Obsidian focus-mode plugin) · [Collate (比稿)](https://github.com/ouatis/obsidian-bigao) (Obsidian side-by-side diff plugin) · [Skill Switchboard](https://github.com/ouatis/obsidian-skill-switchboard) (Agent Skills sync plugin) · [SIGIL](https://github.com/ouatis/hugo-theme-sigil) (Minimal Hugo blog theme) · [All projects](https://ouatis.com/projects/)
