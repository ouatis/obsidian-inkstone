<div align="center">

# Faircopy

_CJK と欧文の混植 Markdown を静かに整える、控えめな Obsidian 整形・入力プラグイン。_

[English](./README.md) | [简体中文](./README.zh-CN.md) | **日本語**

<a href="https://community.obsidian.md/plugins/qinggao"><img src="img/open-in-obsidian-button.svg" alt="Obsidian で Faircopy を開く" width="150"></a>

<p>
  <img src="https://img.shields.io/github/v/release/ouatis/obsidian-qinggao?style=flat-square&label=version&color=ad3e32" alt="Latest release">
  <img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&query=$.qinggao.downloads&style=flat-square&logo=obsidian&logoColor=white&label=downloads&color=d0a85c&cacheSeconds=3600" alt="Gallery downloads">
  <img src="https://img.shields.io/github/license/ouatis/obsidian-qinggao?style=flat-square&label=license&color=2f6754" alt="MIT License">
  <a href="https://community.obsidian.md/plugins/qinggao"><img src="https://img.shields.io/badge/Obsidian-1.5.0%2B-d0a85c?style=flat-square&logo=obsidian&logoColor=white" alt="Obsidian 1.5.0 or newer"></a>
</p>

</div>

[img/cover.svg]

Faircopy（清稿）は、CJK と欧文が混じる Markdown ノートの細かな手作業——文字間スペース、全角約物、見出し・段落の空行、リスト、全角幅を考慮したテーブル整列、脚注、そして控えめな入力補助——を、控えめな設定のまま引き受けるプラグインです。

UI 言語は英語がデフォルトで、Obsidian の言語が中国語のときは自動で簡体字中国語に切り替わります。デスクトップ版・モバイル版のどちらでも動作します（Obsidian 1.5.0 以上）。

## インストール

Obsidian 公式コミュニティプラグインから導入できます。**設定 → コミュニティプラグイン → 参照** で **Faircopy** を検索するか、[Obsidian で開く](obsidian://show-plugin?id=qinggao) から直接開けます。

手動で入れる場合は、[リリースページ](https://github.com/ouatis/obsidian-qinggao/releases) から `main.js`、`manifest.json`、`styles.css` をダウンロードし、`<vault>/.obsidian/plugins/qinggao/` に配置して有効化してください。

## 特徴

- **立場のあるデフォルト設計**：CJK／欧文間のスペース、全角約物の整理、ブロック間の空行、リスト記号の統一、CJK 全角幅対応のテーブル整列、脚注の番号振り直しを最小限の設定でそのまま使えます。
- **静かな入力補助**：括弧・引用符の自動ペア補完（IME 選択範囲ラップ対応）、CJK 直後の半角約物変換、リストや引用内でのスマート貼り付け、改善された Backspace、コードブロック内のインデント、入力時のみ働く数字・英字間スペースを備えます。
- **誠実な境界**：Frontmatter 整理、英語見出しの Title Case、CJK 文字間スペース削除はデフォルトでオフ。一括整形前には確認ダイアログを出して `vault.process` でアトミックに書き込みます。

## コマンド

主なコマンドはコマンドパレットから呼び出せます（デフォルトのショートカットキーは未割り当て）：

- **現在のノートを整形** / **選択範囲を整形** / **現在のノートのテーブルを整形**
- **現在のフォルダを整形** / **保管庫全体を整形** / **現在のファイル／フォルダを除外・除外解除**
- **Frontmatter を整理** / **プレーンテキストとして貼り付け**
- **見出しレベルを下げる（H1 → H2）** / **見出しレベルを上げる（H2 → H1）**
- **リスト項目を上へ移動** / **リスト項目を下へ移動**
- **脚注を挿入・参照と定義の間を移動** / **脚注を整理して番号を振り直す** / **脚注の問題をチェック**

## 開発

```bash
npm ci && npm run verify
npm run install:vault
```

規約は [AGENTS.md](./AGENTS.md) にまとめています。

## ライセンス

[MIT](LICENSE)。

## その他のプロジェクト

[Scriptorium](https://github.com/ouatis/obsidian-scriptorium)（長文読書・執筆向け Obsidian テーマ） · [Desk Lamp](https://github.com/ouatis/obsidian-desklamp)（Obsidian 執筆フォーカスプラグイン） · [Collate](https://github.com/ouatis/obsidian-bigao)（Obsidian 並べて比較する差分プラグイン） · [Skill Switchboard](https://github.com/ouatis/obsidian-skill-switchboard)（Agent Skills 同期・配布プラグイン） · [SIGIL](https://github.com/ouatis/hugo-theme-sigil)（ミニマルな Hugo ブログテーマ） · [プロジェクト一覧](https://ouatis.com/ja/projects/)
