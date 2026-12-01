// Multi-column view: v1 | v2 | v3 | … side by side.
// - each column highlights what's NEW compared with the column on its left (green);
//   the first column highlights what the second one REMOVED (red)
// - paragraphs are matched column to column and lined up with spacer blocks,
//   so the same paragraph sits on the same row in every column
import { EditorView, Decoration, WidgetType } from "@codemirror/view";
import { StateField, StateEffect } from "@codemirror/state";
import { proseDiff, pairLines, splitLines } from "./paradiff.js";

const setDeco = StateEffect.define();
const decoField = StateField.define({
  create: () => Decoration.none,
  update(value, tr) {
    value = value.map(tr.changes);
    for (const e of tr.effects) if (e.is(setDeco)) value = e.value;
    return value;
  },
  provide: (f) => EditorView.decorations.from(f),
});
export const columnsExtension = decoField;

class Gap extends WidgetType {
  constructor(h) { super(); this.h = h; }
  eq(o) { return o.h === this.h; }
  toDOM() { const d = document.createElement("div"); d.className = "cm-colgap"; d.style.height = this.h + "px"; return d; }
  get estimatedHeight() { return this.h; }
  ignoreEvent() { return true; }
}
const addMark = Decoration.mark({ class: "cm-col-add" });
const delMark = Decoration.mark({ class: "cm-col-del" });
const addLine = Decoration.line({ class: "cm-col-addline" });
const delLine = Decoration.line({ class: "cm-col-delline" });

// rows: one entry per "paragraph row"; row[c] = line index in column c, or null
function buildRows(texts) {
  let rows = splitLines(texts[0]).map((_, i) => [i]);
  for (let c = 1; c < texts.length; c++) {
    const { B, pairs } = pairLines(texts[c - 1], texts[c]);
    const map = new Map(pairs);
    const out = [];
    let next = 0;
    const fresh = (q) => { const r = new Array(c + 1).fill(null); r[c] = q; return r; };
    // rows since the last match whose paragraph wasn't matched: a rewritten paragraph in
    // column c goes on the same row as the one it replaced (like the two-column view)
    let open = [];
    const place = () => { if (open.length) open.shift()[c] = next++; else out.push(fresh(next++)); };
    for (const row of rows) {
      const p = row[c - 1];
      if (p != null && map.has(p)) {
        const q = map.get(p);
        while (next < q) place();
        row[c] = q;
        next = q + 1;
        open = [];
      } else {
        row[c] = null;
        if (p != null) open.push(row);
      }
      out.push(row);
    }
    while (next < B.length) place();
    rows = out;
  }
  return rows;
}

const lastSig = new WeakMap();
// spacer px we added around each line last time (CodeMirror counts them in the line's block height)
const appliedGaps = new WeakMap();
// recompute highlights + alignment for all column views
export function updateColumns(views, { words = true } = {}) {
  if (!views.length) return;
  const texts = views.map((v) => v.state.doc.toString());
  const n = views.length;

  // highlights
  const marks = texts.map(() => []);
  for (let c = 1; c < n; c++) {
    for (const ch of proseDiff(texts[c - 1], texts[c])) {
      if (ch.toB > ch.fromB) marks[c].push([ch.fromB, ch.toB, "add"]);
      if (c === 1 && ch.toA > ch.fromA) marks[0].push([ch.fromA, ch.toA, "del"]);
    }
  }

  // row heights
  const rows = buildRows(texts);
  const lineH = (c, li) => {
    const doc = views[c].state.doc;
    if (li + 1 > doc.lines) return 0;
    const own = (appliedGaps.get(views[c]) || new Map()).get(li + 1) || 0;
    return Math.max(0, views[c].lineBlockAt(doc.line(li + 1).from).height - own);
  };
  const H = rows.map((row) => Math.max(0, ...row.map((li, c) => (li == null ? 0 : lineH(c, li)))));

  views.forEach((view, c) => {
    const doc = view.state.doc;
    const decos = [];
    const lineMarked = new Set();
    for (const [from, to, kind] of marks[c]) {
      if (to > doc.length) continue;
      if (words) decos.push((kind === "add" ? addMark : delMark).range(from, to));
      for (let l = doc.lineAt(from).number; l <= doc.lineAt(Math.max(from, to - 1)).number; l++) lineMarked.add(l + ":" + kind);
    }
    for (const key of lineMarked) {
      const [l, kind] = key.split(":");
      const line = doc.line(+l);
      if (line.length) decos.push((kind === "add" ? addLine : delLine).range(line.from));
    }
    let pending = 0;
    const sig = [];
    const gaps = new Map();
    const addGap = (lineNo, px) => gaps.set(lineNo, (gaps.get(lineNo) || 0) + px);
    rows.forEach((row, r) => {
      const li = row[c];
      if (li == null || li + 1 > doc.lines) { pending += H[r]; return; }
      const line = doc.line(li + 1);
      if (pending > 0.5) { const px = Math.round(pending); decos.push(Decoration.widget({ widget: new Gap(px), block: true, side: -1 }).range(line.from)); addGap(li + 1, px); sig.push("b" + line.from + ":" + px); pending = 0; }
      const extra = H[r] - lineH(c, li);
      if (extra > 0.5) { const px = Math.round(extra); decos.push(Decoration.widget({ widget: new Gap(px), block: true, side: 1 }).range(line.to)); addGap(li + 1, px); sig.push("a" + line.to + ":" + px); }
    });
    if (pending > 0.5) { const px = Math.round(pending); decos.push(Decoration.widget({ widget: new Gap(px), block: true, side: 1 }).range(doc.length)); addGap(doc.lines, px); sig.push("e" + px); }
    appliedGaps.set(view, gaps);
    const key = sig.join("|") + "#" + marks[c].map((m) => m.join(",")).join(";") + "#" + words;
    if (lastSig.get(view) === key) return;   // nothing changed → no re-render (avoids measure loops)
    lastSig.set(view, key);
    view.dispatch({ effects: setDeco.of(Decoration.set(decos, true)) });
  });
}
