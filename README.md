<p align="center">
  <img src="docs/logo.svg" width="88" alt="Comparo logo">
</p>

<h1 align="center">Comparo</h1>

<p align="center">
  <b>See exactly what changed between two drafts — and keep every version.</b><br>
  A side-by-side compare app for writing: paste two versions, get word-level highlights,<br>
  edit either side, and save your edits as numbered versions in one Markdown file.
</p>

<p align="center">
  <img src="docs/screenshot-compare.png" alt="Comparo comparing two drafts side by side" width="100%">
</p>

---

## Why

When you iterate on writing with ChatGPT or Claude, every new draft quietly changes things you liked.
Comparo puts the old and new draft side by side, lines up the paragraphs, and colours only what changed —
so you can keep the good parts, fix the rest, and never lose a version.

## Features

- **Paragraph-matched diff** — paragraphs are paired by meaning, not position. An extra paragraph on one side stands alone and everything after it still lines up.
- **Word-level highlights** — removed words in red, new words in green. Switch to *Paragraphs* mode for calm, big-rewrite view.
- **Edit both sides** — like VS Code's diff. Copy an old paragraph across with one click (→).
- **Three or more columns** — ＋ Column (Alt+N) puts `v1 | v2 | v3 | …` side by side. Each column shows what's new compared with the one on its left, and matching paragraphs stay on the same row in every column.
- **Versions that never get lost**
  - Pasted drafts are main versions: `v1`, `v2`, `v3` (＋ New version in the dropdown)
  - Edit any version freely (typing, select all + paste…) — it's kept as unsaved edits (✎) and the version itself doesn't change
  - Each side has its own **Save as v2.3** button (or **Ctrl+S**); edits stay as a draft until then — even if you close the app — and numbers stay flat: `v2` → `v2.1` → `v2.2`
  - Every saved version remembers what it was made from — the dropdown shows `v2.2 ← v2.1`, `v2.3 ← v2` — so two variations of the same version are easy to tell apart
  - Each side's **☰** menu: save, overwrite with edits, discard, mark **★ final**, copy, rename, delete — the same on left and right
- **Autosave** — every compare is one `.md` file in `files/`, saved as you type. Plain Markdown with a small header (title, created, updated, versions, final), readable anywhere — Obsidian shows it as properties.
- **Side-by-side or inline**, hide unchanged paragraphs, word wrap, line numbers, text size, find and replace.
- **Overview ruler** — change marks on the right edge; click to jump.
- **Resizable sidebar** — drag its edge (double-click to reset); works down to small windows.
- **7 themes** — Auto, Light, Dark, Forest, Plum, Sage, Lilac.
- **Keyboard first** — every action has a shortcut (**Ctrl+/** shows them all).
- **Malayalam and other scripts** work out of the box.

<p align="center">
  <img src="docs/screenshot-columns.png" alt="Three versions side by side in columns" width="100%">
</p>

<p align="center">
  <img src="docs/screenshot-versions.png" alt="Version tree: v2, v2.1, v2.1.1 and New version" width="49%">
  <img src="docs/screenshot-themes.png" alt="Theme picker" width="49%">
</p>

## Run it

Needs [Node.js](https://nodejs.org) 18+.

```bash
git clone https://github.com/cyberianzed/comparo.git
cd comparo
npm install
npm start
```

Open **http://127.0.0.1:5179**. Your compares are saved in `files/` (ignored by git).

**Windows one-click:** double-click `launch.vbs` — it starts the save helper hidden and opens Comparo in its own window. Make a Desktop shortcut to it if you like. The helper stops by itself a few minutes after you close the window.

After changing anything in `src/`, rebuild with `npm run build`.

## Keyboard shortcuts

| Action | Keys |
|---|---|
| Save edits as the next version (v2 → v2.1) | `Ctrl+S` |
| Discard edits | `Ctrl+Shift+Backspace` |
| Add a column (v1 \| v2 \| v3) | `Alt+N` |
| Paste clipboard as new version | `Alt+V` |
| Next / previous change | `Alt+↓` / `Alt+↑` |
| Right side: next / previous version | `Ctrl+]` / `Ctrl+[` |
| Words ⇄ paragraphs | `Alt+W` |
| Side by side ⇄ inline | `Alt+I` |
| Hide unchanged | `Alt+U` |
| Mark final | `Alt+M` |
| Theme | `Alt+T` |
| Files sidebar / search | `Ctrl+B` / `Ctrl+K` |
| All shortcuts | `Ctrl+/` |

## File format

```markdown
---
title: my-post
created: 2026-12-01 22:10
updated: 2026-12-01 22:45
versions: v1, v2, v2.1
final: v2.1
showing: v1 | v2.1
---

<!-- version: v1 | created: 2026-12-01 22:10 -->
First draft…

<!-- version: v2 | created: 2026-12-01 22:12 -->
Second draft…

<!-- version: v2.1 | created: 2026-12-01 22:40 | from: v2 -->
Your edited version…
```

## How it works

- Editor and side-by-side view: [CodeMirror 6](https://codemirror.net) with [`@codemirror/merge`](https://github.com/codemirror/merge).
- `src/paradiff.js` — a prose diff: paragraphs are matched by word similarity (order-preserving), then diffed word by word. `build.mjs` patches the merge view so each matched paragraph is its own chunk and lines up with its partner.
- `server.js` — a tiny dependency-free Node server bound to `127.0.0.1` that serves the app and reads/writes `files/`.

## License

MIT
