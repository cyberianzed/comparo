import { EditorView, placeholder, lineNumbers, keymap } from "@codemirror/view";
import { proseDiff, checkDiff } from "./paradiff.js";
import { columnsExtension, updateColumns } from "./columns.js";
import { minimalSetup } from "codemirror";
import { MergeView, unifiedMergeView, getChunks, goToNextChunk, goToPreviousChunk } from "@codemirror/merge";
import { search, searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import { markdown } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};

// ---------- icons (lucide-style, inline) ----------
const I = {
  panel: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 3v18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  folder: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/>',
  more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
  auto: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9Z"/>',
  layers: '<path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  dot: '<circle cx="12" cy="12" r="4"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><circle cx="12" cy="12" r="9"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  columns: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  palette: '<path d="M12 3a9 9 0 0 0 0 18c1.1 0 1.7-.8 1.7-1.7 0-.5-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.8-1.7 1.7-1.7H16a5 5 0 0 0 5-5c0-4-4-7.4-9-7.4Z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="14.5" cy="7" r="1.2"/><circle cx="17" cy="11" r="1.2"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
};
const icon = (n, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${I[n]}</svg>`;
document.querySelectorAll("[data-icon]").forEach((el) => el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon, +el.dataset.size || 18)));

// ---------- api ----------
const enc = encodeURIComponent;
async function ok(r) { if (!r.ok) throw new Error((await r.text()) || r.statusText); return r; }
const api = {
  list: () => fetch("/api/files").then(ok).then((r) => r.json()),
  read: (n) => fetch("/api/file?name=" + enc(n)).then(ok).then((r) => r.text()),
  write: (n, text, create) => fetch("/api/file?name=" + enc(n) + (create ? "&create=1" : ""), { method: "PUT", body: text }).then(ok).then((r) => r.json()),
  rename: (from, to) => fetch("/api/rename", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from, to }) }).then(ok).then((r) => r.json()),
  trash: (n) => fetch("/api/file?name=" + enc(n), { method: "DELETE" }).then(ok),
  reveal: (n) => fetch("/api/reveal?name=" + enc(n || ""), { method: "POST" }),
};

// ---------- state ----------
let S = blank("Untitled");
let cur = null;          // file name on disk (null = not saved yet)
let files = [];
let mv = null;
let dirty = false;
let wordMode = store.get("vc-words", "1") === "1";

function stamp(d = new Date()) {
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function blank(title) {
  const now = stamp();
  return {
    title, created: now, updated: now,
    versions: [{ name: "v1", created: now, text: "" }, { name: "v2", created: now, text: "" }],
    drafts: {}, left: 0, right: 1, final: null,
  };
}
const rightV = () => S.versions[S.right];
const leftV = () => S.versions[S.left];
const sideV = (side) => (side === "left" ? leftV() : rightV());
const draftOf = (v) => (Object.prototype.hasOwnProperty.call(S.drafts, v.name) ? S.drafts[v.name] : null);
// the left side shows the saved text (read-only) when both sides show the same version
const sideHasDraft = (side) => !(side === "left" && S.left === S.right) && draftOf(sideV(side)) != null;
const hasDraft = () => sideHasDraft("right");

// ---- version numbers ----
// main versions: v1, v2, v3 … (what you paste in)
// your saved edits become children: editing v2 → v2.1, v2.2 …; editing v2.1 → v2.1.1 …
const parts = (name) => (/^v\d+(\.\d+)*$/.test(name) ? name.slice(1).split(".").map(Number) : null);
function compareNames(a, b) {
  const pa = parts(a), pb = parts(b);
  if (!pa || !pb) return pa ? -1 : pb ? 1 : a.localeCompare(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if (pa[i] === undefined) return -1;
    if (pb[i] === undefined) return 1;
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}
function sortVersions() {
  const ln = leftV().name, rn = rightV().name;
  S.versions.sort((x, y) => compareNames(x.name, y.name));
  S.left = S.versions.findIndex((v) => v.name === ln);
  S.right = S.versions.findIndex((v) => v.name === rn);
}
function nextVersionName() {
  let n = 0;
  for (const v of S.versions) { const p = parts(v.name); if (p && p.length === 1) n = Math.max(n, p[0]); }
  return "v" + (n + 1);
}
// saving edits of v2 or of any v2.x gives the next v2.x — numbers stay flat (v2.1, v2.2, v2.3 …)
function nextChildName(parent) {
  const p = parts(parent);
  const root = p ? "v" + p[0] : parent;
  let k = 0;
  for (const v of S.versions) {
    const q = parts(v.name);
    if (p && q && q[0] === p[0] && q.length >= 2) k = Math.max(k, q[1]);
    else if (!p && v.name.startsWith(root + ".") && /^\d+$/.test(v.name.slice(root.length + 1))) k = Math.max(k, +v.name.slice(root.length + 1));
  }
  return root + "." + (k + 1);
}
const depthOf = (name) => { const p = parts(name); return p ? p.length - 1 : 0; };
// which version this one was made from: saved with it ("from"), or implied by an old nested name (v2.1.1 → v2.1)
function parentOf(v) {
  if (v.from) return v.from;
  const p = parts(v.name);
  return p && p.length > 2 ? "v" + p.slice(0, -1).join(".") : "";
}
// dropdown label, e.g. "v2.2  ← v2.1  ★  ✎"   (← = made from)
function versionLabel(v) {
  const from = parentOf(v);
  return v.name + (from ? `  ← ${from}` : "") + (S.final === v.name ? "  ★" : "") + (S.drafts[v.name] != null ? "  ✎" : "");
}

// ---------- editor ----------
const mdStyle = HighlightStyle.define([
  { tag: t.heading1, fontWeight: "700", fontSize: "1.35em" },
  { tag: t.heading2, fontWeight: "700", fontSize: "1.2em" },
  { tag: [t.heading3, t.heading4, t.heading5, t.heading6], fontWeight: "700" },
  { tag: t.strong, fontWeight: "700" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strikethrough, textDecoration: "line-through" },
  { tag: t.link, color: "var(--accent)", textDecoration: "underline" },
  { tag: [t.processingInstruction, t.meta], color: "var(--muted)" },
  { tag: t.quote, color: "var(--muted)", fontStyle: "italic" },
  { tag: t.monospace, fontFamily: "Consolas, monospace" },
]);

// Both sides are editable (like VS Code's diff), and a saved version only changes when YOU save:
// - an EMPTY version is being filled: text goes straight into it. Filling ends with the first
//   paste (the paste IS that version) or when you click away from that side.
// - after that, edit freely (typing, select all + paste …): it's kept as unsaved edits (✎).
//   Press Save (top bar) / Ctrl+S / Ctrl+Enter and THEN it becomes the next version: v2 → v2.1.
function editListener(v, startFilling, after) {
  let filling = startFilling;
  const finish = () => { if (filling && v.text.trim()) { filling = false; renderBar(); } };
  return [
    EditorView.updateListener.of((u) => {
      if (!u.docChanged) return;
      const doc = u.state.doc.toString();
      if (filling) {
        v.text = doc;
        if (u.transactions.some((tr) => tr.isUserEvent("input.paste") || tr.isUserEvent("input.drop"))) finish();
      } else if (trimEnd(doc) === trimEnd(v.text)) delete S.drafts[v.name];
      else S.drafts[v.name] = doc;
      markDirty();
      if (after) after();
    }),
    EditorView.domEventHandlers({ blur: () => { finish(); } }),
  ];
}
let origText = "";   // left text, used in inline mode
const trimEnd = (s) => s.replace(/\s+$/, "");
// both sides always end with one newline, so a paragraph added at the very end
// doesn't make the last unchanged paragraph look changed
const withEol = (s) => (s ? trimEnd(s) + "\n" : "");
const rightText = () => (hasDraft() ? S.drafts[rightV().name] : rightV().text);

// ---------- view settings (like VS Code's diff options) ----------
const VIEW_DEFAULT = { layout: "split", collapse: false, wrap: true, numbers: false, revert: true, font: 16 };
let V = { ...VIEW_DEFAULT };
try { Object.assign(V, JSON.parse(store.get("vc-view", "{}"))); } catch {}
function setView(patch, msg) {
  Object.assign(V, patch);
  V.font = Math.min(26, Math.max(12, V.font));
  store.set("vc-view", JSON.stringify(V));
  applyFont();
  mount();
  renderViewPop();
  if (msg) toast(msg);
}
function applyFont() { $("merge").style.setProperty("--edfont", V.font + "px"); }

function baseExt(side) {
  return [
    minimalSetup,
    V.wrap ? EditorView.lineWrapping : [],
    V.numbers ? lineNumbers() : [],
    search({ top: true }),
    keymap.of(searchKeymap),
    highlightSelectionMatches(),
    markdown(),
    syntaxHighlighting(mdStyle),
    placeholder(side === "a" ? "Paste the old version here…" : "Paste the new version here…"),
    EditorView.updateListener.of((u) => {
      if (u.selectionSet && u.view.hasFocus) lastPos[side] = u.state.selection.main.head;
      if (u.docChanged || u.selectionSet || u.geometryChanged) scheduleUi();
    }),
  ];
}

// ---------- multi-column mode (3+ versions side by side) ----------
// S.cols = ["v1", "v2", "v3"] when 3 or more columns are shown; null = normal old/new view
const colsOn = () => Array.isArray(S.cols) && S.cols.length > 2;
const vByName = (n) => S.versions.find((v) => v.name === n);
let colTimer;
function scheduleCols() {
  clearTimeout(colTimer);
  colTimer = setTimeout(() => { if (mv && mv.views) updateColumns(mv.views, { words: wordMode }); }, 120);
}
function versionOptions(current) {
  return S.versions.map((v) => {
    const d = depthOf(v.name);
    const label = versionLabel(v);
    return `<option value="${esc(v.name)}"${v.name === current ? " selected" : ""}>${esc(label)}</option>`;
  }).join("") + `<option value="new">＋ New version (${nextVersionName()})</option>`;
}
function mountColumns(host) {
  S.cols = S.cols.filter((n) => vByName(n));
  // keep the old/new helpers pointing at the first and last column
  S.left = S.versions.indexOf(vByName(S.cols[0]));
  S.right = S.versions.indexOf(vByName(S.cols[S.cols.length - 1]));
  const wrap = document.createElement("div");
  wrap.className = "cols";
  host.appendChild(wrap);
  const views = S.cols.map((name, i) => {
    const v = vByName(name);
    const col = document.createElement("div");
    col.className = "col";
    const edited = draftOf(v) != null;
    col.innerHTML = `<div class="col-head">
        <span class="col-n">${i === 0 ? "Oldest" : i === S.cols.length - 1 ? "Newest" : "Then"}</span>
        <select class="vsel" data-i="${i}" title="Version in this column">${versionOptions(name)}</select>
        <span class="spacer"></span>
        ${edited ? `<button class="btn primary col-save" data-i="${i}" title="Keep ${esc(name)} and save your edits as ${nextChildName(name)} (Ctrl+Enter)">${icon("save", 14)}<span>Save as ${nextChildName(name)}</span></button>
        <button class="ib sm col-discard" data-i="${i}" title="Discard edits">✕</button>` : ""}
        <button class="ib sm col-close" data-i="${i}" title="Remove this column">${icon("x", 15)}</button>
      </div><div class="col-ed"></div>`;
    wrap.appendChild(col);
    return new EditorView({
      parent: col.querySelector(".col-ed"),
      doc: withEol(edited ? draftOf(v) : v.text),
      extensions: [baseExt("b"), columnsExtension,
        EditorView.updateListener.of((u) => { if (u.geometryChanged && !u.docChanged) scheduleCols(); }),
        editListener(v, v.text === "" && !edited, () => { scheduleCols(); refreshColHeads(); })],
    });
  });
  const add = document.createElement("button");
  add.className = "col-add";
  add.title = "Add a column (next version)";
  add.innerHTML = icon("plus", 18) + "<span>Column</span>";
  wrap.appendChild(add);
  wrap.addEventListener("scroll", scheduleCols, { passive: true });
  mv = { a: null, b: views[views.length - 1], dom: wrap, views, chunks: [], destroy() { views.forEach((x) => x.destroy()); } };
  // first pass after layout, second once off-screen heights are measured
  requestAnimationFrame(() => { updateColumns(views, { words: wordMode }); setTimeout(() => updateColumns(views, { words: wordMode }), 250); });
}
// save/discard buttons appear without rebuilding the editors
function refreshColHeads() {
  if (!colsOn() || !mv || !mv.views) return;
  document.querySelectorAll(".col").forEach((col, i) => {
    const name = S.cols[i], has = draftOf(vByName(name)) != null, btn = col.querySelector(".col-save");
    if (has === !!btn) return;
    const head = col.querySelector(".col-head"), close = col.querySelector(".col-close");
    if (has) {
      close.insertAdjacentHTML("beforebegin", `<button class="btn primary col-save" data-i="${i}" title="Keep ${esc(name)} and save your edits as ${nextChildName(name)} (Ctrl+Enter)">${icon("save", 14)}<span>Save as ${nextChildName(name)}</span></button><button class="ib sm col-discard" data-i="${i}" title="Discard edits">✕</button>`);
    } else {
      head.querySelectorAll(".col-save, .col-discard").forEach((b) => b.remove());
    }
  });
}
function focusedCol() {
  if (!mv || !mv.views) return -1;
  return mv.views.findIndex((v) => v.hasFocus);
}
function addColumn() {
  const names = S.versions.map((v) => v.name);
  const cols = colsOn() ? S.cols.slice() : [leftV().name, rightV().name];
  // next version after the last column that isn't shown yet; otherwise a new empty one
  const last = names.indexOf(cols[cols.length - 1]);
  let next = names.slice(last + 1).find((n) => !cols.includes(n)) || names.find((n) => !cols.includes(n));
  if (!next) {
    next = nextVersionName();
    S.versions.push({ name: next, created: stamp(), text: "" });
    sortVersions();
  }
  cols.push(next);
  S.cols = cols;
  mount();
  markDirty();
  toast(`${S.cols.length} columns`);
  requestAnimationFrame(() => { if (mv && mv.dom) mv.dom.scrollLeft = mv.dom.scrollWidth; });
}
function removeColumn(i) {
  S.cols.splice(i, 1);
  if (S.cols.length <= 2) {
    const [l, r] = S.cols;
    S.left = S.versions.indexOf(vByName(l));
    S.right = S.versions.indexOf(vByName(r || l));
    S.cols = null;
  }
  mount();
  markDirty();
}
function saveColumn(i) {
  const v = vByName(S.cols[i]);
  if (draftOf(v) == null) return toast("Edit this column first");
  const name = nextChildName(v.name);
  S.versions.push({ name, created: stamp(), from: v.name, text: S.drafts[v.name] });
  delete S.drafts[v.name];
  S.cols[i] = name;
  sortVersions();
  const pos = mv && mv.views && mv.views[i] ? mv.views[i].state.selection.main.head : 0;
  mount();
  keepTyping(mv.views && mv.views[i], pos);
  markDirty();
  toast(`Saved as ${name} (from ${v.name}) — ${v.name} kept as it was`);
}

function mount() {
  const host = $("merge");
  const scrollTop = mv ? (mv.dom ? mv.dom.scrollTop : mv.b.scrollDOM.scrollTop) : 0;
  if (mv) mv.destroy();
  host.innerHTML = "";
  document.body.classList.toggle("cols-mode", colsOn());
  if (colsOn()) {
    mountColumns(host);
    mv.dom.scrollTop = scrollTop;
    renderBar();
    scheduleUi();
    return;
  }
  S.cols = null;
  const lv = leftV(), rv = rightV();
  const sameBoth = S.left === S.right;
  // an empty version is filled directly; edits to a filled version are unsaved edits until you Save
  const aListener = sameBoth ? EditorView.editable.of(false) : editListener(lv, lv.text === "" && !sideHasDraft("left"));
  const bListener = editListener(rv, rv.text === "" && !hasDraft());
  const aDoc = withEol(sideHasDraft("left") ? draftOf(lv) : lv.text), bDoc = withEol(rightText());
  origText = aDoc;
  const diffConfig = { override: proseDiff };
  const collapseUnchanged = V.collapse ? { margin: 1, minSize: 3 } : undefined;

  if (V.layout === "inline") {
    const view = new EditorView({
      parent: host,
      doc: bDoc,
      extensions: [baseExt("b"), bListener, unifiedMergeView({
        original: aDoc, highlightChanges: wordMode, gutter: true, mergeControls: false, diffConfig, collapseUnchanged,
      })],
    });
    mv = { a: null, b: view, dom: null, get chunks() { return (getChunks(view.state) || { chunks: [] }).chunks; }, destroy() { view.destroy(); } };
    view.scrollDOM.scrollTop = scrollTop;
  } else {
    mv = new MergeView({
      a: { doc: aDoc, extensions: [baseExt("a"), aListener] },
      b: { doc: bDoc, extensions: [baseExt("b"), bListener] },
      parent: host,
      gutter: true,
      highlightChanges: wordMode,
      diffConfig,
      collapseUnchanged,
      revertControls: V.revert ? "a-to-b" : undefined,
      renderRevertControl: () => {
        const b = document.createElement("button");
        b.className = "cm-revert";
        b.title = "Copy this old text over to the new side";
        b.textContent = "→";
        return b;
      },
    });
    mv.dom.scrollTop = scrollTop;
  }
  document.body.classList.toggle("inline-mode", V.layout === "inline");
  renderBar();
  scheduleUi();
}

// ---------- top bar ----------
// version dropdown: a tree (v2 → └ v2.1 → └ v2.1.1) with "＋ New version" at the bottom
function fillSelect(sel, current) {
  sel.innerHTML = "";
  S.versions.forEach((v, i) => {
    const o = document.createElement("option");
    o.value = i;
    const d = depthOf(v.name);
    o.textContent = versionLabel(v);
    if (i === current) o.selected = true;
    sel.appendChild(o);
  });
  const add = document.createElement("option");
  add.value = "new";
  add.textContent = `＋ New version (${nextVersionName()})`;
  sel.appendChild(add);
}
function renderBar() {
  fillSelect($("leftSel"), S.left);
  fillSelect($("rightSel"), S.right);
  if (document.activeElement !== $("title")) $("title").value = S.title;
  // each side: same rule — edits are a draft (✎); "Save as v2.3" turns them into the next version
  for (const [side, bar, what, btn] of [["left", "draftBarL", "draftWhatL", "saveVerBtnL"], ["right", "draftBar", "draftWhat", "saveVerBtn"]]) {
    const d = sideHasDraft(side), v = sideV(side), nv = nextChildName(v.name);
    $(bar).hidden = !d;
    $(what).textContent = `Edited ${v.name}`;
    $(btn).querySelector("span").textContent = `Save as ${nv}`;
    $(btn).title = `Save your edits as ${nv} — ${v.name} stays as it was (Ctrl+S)`;
  }
  document.title = S.title + " — Comparo";
}

function setStatus(kind) {
  const el = $("saveState");
  el.dataset.kind = kind;
  const map = {
    saved: ["check", !cur ? "Not saved yet" : Object.keys(S.drafts || {}).length ? "Edits kept" : "Saved"],
    editing: ["dot", "Editing…"],
    saving: ["dot", "Saving…"],
    error: ["alert", "Not saved — retrying"],
    offline: ["alert", "Helper not running"],
  };
  const [ic, txt] = map[kind];
  el.innerHTML = icon(ic, 14) + "<span>" + txt + "</span>";
}

// ---------- change counter, word stats, overview ruler ----------
let uiPending = false;
function scheduleUi() {
  if (uiPending) return;
  uiPending = true;
  requestAnimationFrame(() => { uiPending = false; updateUi(); });
}
const scheduleCount = scheduleUi;
function updateUi() {
  if (!mv || !mv.b) return;
  let chunks = [];
  try { chunks = mv.chunks || []; } catch {}
  drawRuler(chunks);
}
function drawRuler(chunks) {
  const r = $("ruler"), view = mv.b;
  // positions measured inside the scrolling box (both sides scroll together)
  const scroller = mv.dom || view.scrollDOM;
  const off = view.documentTop - scroller.getBoundingClientRect().top + scroller.scrollTop;
  const total = scroller.scrollHeight || 1;
  r.innerHTML = chunks.map((c, i) => {
    const top = view.lineBlockAt(c.fromB).top + off, end = view.lineBlockAt(Math.max(c.fromB, c.toB - 1)).bottom + off;
    const kind = c.fromA === c.toA ? "add" : c.fromB === c.toB ? "del" : "mod";
    return `<i class="${kind}" data-i="${i}" style="top:${(top / total) * 100}%;height:max(4px,${((end - top) / total) * 100}%)"></i>`;
  }).join("");
}
function goToChunk(i) {
  const c = mv.chunks[i];
  if (!c) return;
  mv.b.dispatch({ selection: { anchor: c.fromB }, effects: EditorView.scrollIntoView(c.fromB, { y: "center" }) });
  mv.b.focus();
}

// ---------- autosave ----------
let saveTimer, saving = false, again = false, retryTimer, backupTimer;
// safety net: unsaved work is also kept in the window's own storage until the save succeeds,
// so it comes back even if the window is closed while the helper is down
const BACKUP_KEY = "vc-unsaved";
function writeBackup() {
  clearTimeout(backupTimer);
  backupTimer = setTimeout(() => store.set(BACKUP_KEY, JSON.stringify({ cur, S, at: Date.now() })), 300);
}
function clearBackup() { clearTimeout(backupTimer); try { localStorage.removeItem(BACKUP_KEY); } catch {} }
function markDirty() {
  dirty = true;
  renderBar();
  scheduleCount();
  setStatus("editing");
  writeBackup();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 700);
}
// switching files is only allowed once the current one is safely saved
async function ensureSaved() {
  await saveNow();
  if (dirty) {
    toast("Your changes aren't saved yet — so I'm keeping this file open. Open Comparo from the Desktop shortcut to restart saving.");
    return false;
  }
  return true;
}

function cleanBase(s) {
  return (s || "").replace(/\.md$/i, "").replace(/[\\/:*?"<>|\x00-\x1f]/g, "-").replace(/^\.+/, "").trim().slice(0, 120) || "Untitled";
}
function uniqueName(base, except) {
  base = cleanBase(base);
  const taken = new Set(files.map((f) => f.name.toLowerCase()).filter((n) => n !== (except || "").toLowerCase()));
  let name = base + ".md", i = 2;
  while (taken.has(name.toLowerCase())) name = `${base} ${i++}.md`;
  return name;
}

async function saveNow() {
  clearTimeout(saveTimer);
  if (!dirty) return;
  if (saving) { again = true; return; }
  saving = true;
  setStatus("saving");
  const creating = !cur;
  if (creating) { cur = uniqueName(S.title); S.title = cur.replace(/\.md$/i, ""); }
  S.updated = stamp();
  const text = toMd();
  dirty = false;
  try {
    const m = await api.write(cur, text, creating);
    upsertFile(m);
    if (!dirty) clearBackup();
    setStatus(dirty ? "editing" : "saved");
    renderBar();
  } catch (e) {
    if (creating) cur = null;
    dirty = true;
    setStatus("error");
    clearTimeout(retryTimer);
    retryTimer = setTimeout(saveNow, 3000);
  }
  saving = false;
  if (again) { again = false; saveNow(); }
}

function upsertFile(m) {
  files = files.filter((f) => f.name !== m.name);
  files.unshift(m);
  renderList();
}

// ---------- file format: all versions in one .md ----------
// ---
// title: egg-script
// created: 2026-12-01 22:10
// updated: 2026-12-01 22:45
// versions: v1, v2, v3
// final: v3
// showing: v1 | v3
// ---
// <!-- version: v1 | created: 2026-12-01 22:10 -->
// ...text...
// <!-- draft: v2 | edited: 2026-12-01 22:40 -->   (unsaved edits on a version, if any)
function toMd() {
  const fm = [
    "---",
    `title: ${S.title}`,
    `created: ${S.created || ""}`,
    `updated: ${S.updated || ""}`,
    `versions: ${S.versions.map((v) => v.name).join(", ")}`,
    `final: ${S.final || ""}`,
    `showing: ${colsOn() ? S.cols.join(" | ") : S.versions[S.left].name + " | " + rightV().name}`,
    "---",
    "",
  ].join("\n");
  let out = fm;
  for (const v of S.versions) {
    out += `\n<!-- version: ${v.name} | created: ${v.created || ""}${v.from ? ` | from: ${v.from}` : ""} -->\n${v.text.replace(/\s+$/, "")}\n`;
    if (S.drafts[v.name] != null) out += `\n<!-- draft: ${v.name} | edited: ${S.updated || ""} -->\n${S.drafts[v.name].replace(/\s+$/, "")}\n`;
  }
  return out;
}
function fromMd(text, filename) {
  const st = blank(cleanBase(filename));
  text = text.replace(/\r\n/g, "\n");
  const fmMatch = text.match(/^---\n([\s\S]*?)\n---\n?/);
  const fm = {};
  if (fmMatch) for (const line of fmMatch[1].split("\n")) {
    const k = line.indexOf(":");
    if (k > 0) fm[line.slice(0, k).trim()] = line.slice(k + 1).trim();
  }
  const hits = [...text.matchAll(/^<!-- (version|draft): ([^|>]+?)((?: \| [\w-]+: [^|>]*?)*) -->[ \t]*\n?/gm)];
  const body = fmMatch ? text.slice(fmMatch[0].length) : text;
  if (!hits.length) {
    st.versions[0].text = body.replace(/^\s+|\s+$/g, "");
    return st;
  }
  st.versions = [];
  hits.forEach((m, i) => {
    const t = text.slice(m.index + m[0].length, i + 1 < hits.length ? hits[i + 1].index : text.length).replace(/\s+$/, "");
    const name = m[2].trim();
    // "| created: … | from: v2.1" → { created, from }
    const attrs = Object.fromEntries([...(m[3] || "").matchAll(/\| ([\w-]+): ([^|]*)/g)].map((x) => [x[1], x[2].trim()]));
    if (m[1] === "version") st.versions.push({ name, created: attrs.created || "", ...(attrs.from ? { from: attrs.from } : {}), text: t });
    else st.drafts[name] = t;
  });
  for (const k of Object.keys(st.drafts)) if (!st.versions.some((v) => v.name === k)) delete st.drafts[k];
  if (st.versions.length === 1) st.versions.push({ name: "v2", created: stamp(), text: "" });
  st.created = fm.created || "";
  st.updated = fm.updated || "";
  const idx = (n) => st.versions.findIndex((v) => v.name === n);
  const [ln, rn] = (fm.showing || "").split("|").map((s) => s.trim());
  const li = idx(ln), ri = idx(rn);
  st.left = li >= 0 ? li : st.versions.length - 2;
  st.right = ri >= 0 ? ri : st.versions.length - 1;
  st.final = fm.final && idx(fm.final) >= 0 ? fm.final : null;
  const shown = (fm.showing || "").split("|").map((s) => s.trim()).filter((n) => idx(n) >= 0);
  st.cols = shown.length > 2 ? shown : null;
  return st;
}

// ---------- sidebar ----------
function ago(ms) {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + "m ago";
  if (s < 86400) return Math.floor(s / 3600) + "h ago";
  if (s < 86400 * 7) return Math.floor(s / 86400) + "d ago";
  return new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
function esc(s) { return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

function renderList() {
  const q = $("search").value.trim().toLowerCase();
  const shown = files.filter((f) => !q || f.name.toLowerCase().includes(q));
  const list = $("list");
  if (!files.length) {
    list.innerHTML = `<div class="empty">${icon("file", 22)}<p>No files yet</p><span>Paste two versions — it saves here by itself.</span></div>`;
    return;
  }
  if (!shown.length) { list.innerHTML = `<div class="empty"><p>No match</p></div>`; return; }
  list.innerHTML = shown.map((f) => `
    <button class="file${f.name === cur ? " active" : ""}" data-name="${esc(f.name)}">
      <span class="fname">${esc(f.name.replace(/\.md$/i, ""))}</span>
      <span class="fmeta">${f.versions} version${f.versions === 1 ? "" : "s"}${f.final ? ` · <b>★ ${esc(f.final)}</b>` : ""} · ${ago(f.mtime)}</span>
    </button>`).join("");
}

async function refreshList() {
  try {
    files = await api.list();
    renderList();
    return true;
  } catch {
    setStatus("offline");
    return false;
  }
}

// ---------- open / new / rename / delete ----------
async function openFile(name) {
  if (name === cur) return;
  if (!(await ensureSaved())) return;
  try {
    const text = await api.read(name);
    S = fromMd(text, name);
    cur = name;
    dirty = false;
    store.set("vc-last", name);
    mount();
    renderList();
    setStatus("saved");
    if (matchMedia("(max-width: 860px)").matches) setSidebar(false);
  } catch (e) {
    toast(/fetch/i.test(e.message) ? "Can't reach the save helper — open Comparo from the Desktop shortcut to restart it" : "Could not open: " + e.message);
    refreshList();
  }
}

async function newFile() {
  if (!(await ensureSaved())) return;
  S = blank(uniqueName("Untitled").replace(/\.md$/i, ""));
  cur = null;
  dirty = false;
  mount();
  renderList();
  setStatus("saved");
  mv.a.focus();
}

async function commitTitle() {
  const want = cleanBase($("title").value);
  if (!cur) { S.title = want; renderBar(); return; }
  const target = want + ".md";
  if (target === cur) { $("title").value = S.title; return; }
  await saveNow();
  try {
    const m = await api.rename(cur, target);
    files = files.filter((f) => f.name !== cur);
    cur = m.name;
    S.title = want;
    store.set("vc-last", cur);
    upsertFile(m);
    markDirty();   // rewrite the header's title
    toast("Renamed to " + want);
  } catch (e) {
    toast(e.message);
    $("title").value = S.title;
  }
}

async function deleteFile() {
  if (!cur) { await newFile(); return; }
  if (!confirm(`Move "${S.title}" to the trash folder (files\\.trash)?`)) return;
  clearTimeout(saveTimer);
  dirty = false;
  try {
    await api.trash(cur);
    files = files.filter((f) => f.name !== cur);
    cur = null;
    toast("Moved to files\\.trash");
    if (files.length) { const n = files[0].name; cur = null; await openFile(n); } else await newFile();
  } catch (e) { toast("Could not delete: " + e.message); }
}

async function importFile(f) {
  const text = await f.text();
  await refreshList();
  const name = uniqueName(f.name);
  try {
    const m = await api.write(name, text, true);
    upsertFile(m);
    await openFile(name);
    toast("Imported " + name);
  } catch (e) { toast("Could not import: " + e.message); }
}

// ---------- versions ----------
// each side changes only when you change it (same version on both sides is allowed:
// then the left shows the saved text and the right shows your edits)
function pickSide(side, idx) {
  if (idx === "new") return addMainVersion(side);
  if (side === "left") S.left = +idx; else S.right = +idx;
  mount();
  markDirty();
}
// "＋ New version": an empty v3 (paste the next ChatGPT output into it)
function addMainVersion(side = "right", text = "") {
  const name = nextVersionName();
  S.versions.push({ name, created: stamp(), text });
  const idx = S.versions.length - 1;
  if (side === "left") S.left = idx; else S.right = idx;
  sortVersions();
  mount();
  markDirty();
  toast(text ? `Pasted as ${name}` : `${name} added — paste it in`);
  if (!text) (side === "left" ? mv.a || mv.b : mv.b).focus();
}
// where your cursor last was on each side ("a" = left, "b" = right), so Save can put it back
const lastPos = { a: 0, b: 0 };
// after saving a version the editor is rebuilt: put the cursor back where it was
function keepTyping(view, pos) {
  if (!view) return;
  view.focus();
  view.dispatch({ selection: { anchor: Math.min(pos, view.state.doc.length) }, scrollIntoView: true });
}
// which unsaved edits the top-bar Save button will save (focused side first)
function pendingSave() {
  if (colsOn()) {
    let i = focusedCol();
    if (i < 0 || draftOf(vByName(S.cols[i])) == null) i = S.cols.findIndex((n) => draftOf(vByName(n)) != null);
    return i < 0 ? null : { from: S.cols[i], next: nextChildName(S.cols[i]), run: () => saveColumn(i) };
  }
  const leftFocused = mv && mv.a && mv.a.hasFocus;
  for (const side of leftFocused ? ["left", "right"] : ["right", "left"]) {
    if (sideHasDraft(side)) { const n = sideV(side).name; return { from: n, next: nextChildName(n), run: () => saveAsNewVersion(side) }; }
  }
  return null;
}
// Save (top bar / Ctrl+S / Ctrl+Enter): your edits on a version become its next sub-version
// (v2 → v2.1); v2 stays as it was and the other side doesn't move
function saveAsNewVersion(side) {
  if (!Object.keys(S.drafts || {}).length) { saveNow(); return toast("Nothing new to save — edit a version first"); }
  if (colsOn()) {
    let i = focusedCol();
    if (i < 0 || draftOf(vByName(S.cols[i])) == null) i = S.cols.findIndex((n) => draftOf(vByName(n)) != null);
    return i < 0 ? toast("Edit a column first, then save it as a new version") : saveColumn(i);
  }
  if (!side) {
    const focusLeft = mv && mv.a && mv.a.hasFocus;
    side = focusLeft && sideHasDraft("left") ? "left" : sideHasDraft("right") ? "right" : sideHasDraft("left") ? "left" : null;
  }
  if (!side || !sideHasDraft(side)) return toast("Edit a side first, then save it as a new version");
  const from = sideV(side);
  const name = nextChildName(from.name);
  S.versions.push({ name, created: stamp(), from: from.name, text: S.drafts[from.name] });
  delete S.drafts[from.name];
  const idx = S.versions.length - 1;
  if (side === "left") S.left = idx; else S.right = idx;
  sortVersions();
  const pos = lastPos[side === "left" ? "a" : "b"];
  mount();
  keepTyping(side === "left" ? mv.a : mv.b, pos);
  markDirty();
  toast(`Saved as ${name} (from ${from.name}) — ${from.name} kept as it was`);
}
function discardDraft(side) {
  if (!side) side = sideHasDraft("right") ? "right" : "left";
  if (!sideHasDraft(side)) return;
  const v = sideV(side);
  if (!confirm(`Throw away your edits and go back to ${v.name} as it was saved?`)) return;
  delete S.drafts[v.name];
  mount();
  markDirty();
}
// these all work on one side's version ("left" or "right"; default = right)
function updateVersion(side = "right") {
  if (!sideHasDraft(side)) return toast("No edits to apply");
  const v = sideV(side);
  if (!confirm(`Overwrite ${v.name} with your edits? The old ${v.name} text will be gone.`)) return;
  v.text = S.drafts[v.name];
  delete S.drafts[v.name];
  mount();
  markDirty();
  toast(`${v.name} overwritten`);
}
function toggleFinal(side = "right") {
  const name = sideV(side).name;
  S.final = S.final === name ? null : name;
  markDirty();
  toast(S.final ? `${name} marked as final ★` : `${name} is no longer final`);
}
function renameVersion(side = "right") {
  const v = sideV(side);
  const n = (prompt("Rename version " + v.name + " to:", v.name) || "").replace(/[|<>]/g, "").replace(/\s+/g, "-").trim();
  if (!n || n === v.name) return;
  if (S.versions.some((x) => x !== v && x.name === n)) return toast("That name is taken");
  if (S.final === v.name) S.final = n;
  if (S.drafts[v.name] != null) { S.drafts[n] = S.drafts[v.name]; delete S.drafts[v.name]; }
  v.name = n;
  markDirty();
}
function deleteVersion(side = "right") {
  if (S.versions.length <= 2) return toast("A file needs at least two versions");
  const v = sideV(side);
  if (!confirm("Delete version " + v.name + " from this file?")) return;
  if (S.final === v.name) S.final = null;
  delete S.drafts[v.name];
  const otherName = sideV(side === "left" ? "right" : "left").name;
  const at = S.versions.indexOf(v);
  S.versions.splice(at, 1);
  const other = Math.max(0, S.versions.findIndex((x) => x.name === otherName));
  // this side moves to the version next to the deleted one (not the one on the other side if possible)
  let mine = Math.min(at, S.versions.length - 1);
  if (mine === other) mine = mine > 0 ? mine - 1 : Math.min(1, S.versions.length - 1);
  if (side === "left") { S.left = mine; S.right = other; } else { S.right = mine; S.left = other; }
  mount();
  markDirty();
  toast(`${v.name} deleted`);
}
function swapSides() { [S.left, S.right] = [S.right, S.left]; mount(); markDirty(); }

// ---------- details panel ----------
function renderDetails() {
  const row = (k, v) => `<div class="drow"><span>${k}</span><b>${v}</b></div>`;
  const vers = S.versions.map((v) => `
    <div class="dver">
      <b>${esc(v.name)}</b>
      <span>${parentOf(v) ? `<em class="from">← ${esc(parentOf(v))}</em>` : ""}${esc(v.created || "—")}</span>
      <span class="tags">${S.final === v.name ? '<i class="t-final">★ final</i>' : ""}${S.drafts[v.name] != null ? '<i class="t-draft">✎ edited</i>' : ""}</span>
    </div>`).join("");
  $("details").innerHTML = `
    <div class="dhead">File details</div>
    ${row("Created", esc(S.created || "—"))}
    ${row("Last saved", esc(S.updated || "—"))}
    ${row("File", cur ? `<code>files\\${esc(cur)}</code>` : "not saved yet")}
    <div class="dhead">Versions (${S.versions.length})</div>
    ${vers}
    ${cur ? '<button id="dReveal" class="btn small">Show in folder</button>' : ""}`;
  const r = $("dReveal");
  if (r) r.onclick = () => api.reveal(cur);
}

function setWordMode(on) {
  wordMode = on;
  store.set("vc-words", on ? "1" : "0");
  mount();
}

// ---------- copy / paste ----------
async function copySide(side) {
  const text = side === "left" ? (sideHasDraft("left") ? draftOf(leftV()) : leftV().text) : rightText();
  const name = side === "left" ? S.versions[S.left].name : rightV().name + (hasDraft() ? " (with your edits)" : "");
  if (await copyText(trimEnd(text))) { toast(`Copied ${name}`); return true; }
  toast("Could not copy — select the text and press Ctrl+C");
  return false;
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  // older way, works where the clipboard API is blocked
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
  const back = document.activeElement;
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch {}
  ta.remove();
  if (back && back.focus) back.focus({ preventScroll: true });
  return ok;
}
async function pasteAsNewVersion() {
  let text = "";
  try { text = await navigator.clipboard.readText(); }
  catch { return toast("Clipboard is blocked — allow it, or paste with Ctrl+V on the right"); }
  if (!text.trim()) return toast("Clipboard is empty");
  addMainVersion("right", trimEnd(text));   // left stays where you put it
}

// ---------- view menu ----------
const VIEW_ROWS = [
  ["layout", "Side by side ⇄ Inline", "Alt+I"],
  ["collapse", "Hide unchanged paragraphs", "Alt+U"],
  ["wrap", "Word wrap", "Alt+Z"],
  ["numbers", "Line numbers", "Alt+L"],
  ["revert", "→ arrows to copy old text across", "Alt+R"],
];
function toggleView(k) {
  if (k === "layout") return setView({ layout: V.layout === "inline" ? "split" : "inline" }, V.layout === "inline" ? "Side by side" : "Inline view");
  setView({ [k]: !V[k] }, (VIEW_ROWS.find((r) => r[0] === k) || [])[1] + (V[k] ? ": off" : ": on"));
}
function renderViewPop() {
  const on = (k) => (k === "layout" ? V.layout === "inline" : V[k]);
  $("viewPop").innerHTML = `<div class="dhead" style="margin-top:2px">Layout <span class="hk">Alt+I</span></div>
    <div class="vseg"><button data-lay="split" class="${V.layout !== "inline" ? "on" : ""}">Side by side</button><button data-lay="inline" class="${V.layout === "inline" ? "on" : ""}">Inline</button></div>
    <div class="dhead">Highlight <span class="hk">Alt+W</span></div>
    <div class="vseg"><button data-hl="words" class="${wordMode ? "on" : ""}">Words</button><button data-hl="paras" class="${!wordMode ? "on" : ""}">Paragraphs</button></div>
    <div class="dhead">Options</div>
    ${VIEW_ROWS.slice(1).map(([k, label, key]) => `<button class="vrow" data-k="${k}"><span class="sw${on(k) ? " on" : ""}"></span><span>${label}</span><kbd>${key}</kbd></button>`).join("")}
    <div class="vrow static"><span>Text size</span><span class="fsz"><button data-f="-1">−</button><b>${V.font}</b><button data-f="1">+</button></span><kbd>Alt+= / Alt+−</kbd></div>`;
}

// ---------- sidebar open/close ----------
function setSidebar(open) {
  document.body.classList.toggle("sb-closed", !open);
  if (!matchMedia("(max-width: 860px)").matches) store.set("vc-sidebar", open ? "1" : "0");
}

// ---------- sidebar width: drag the edge (200–520px), double-click to reset ----------
const SB_DEFAULT = 272, SB_MIN = 200, SB_MAX = 520;
function setSidebarWidth(w, save) {
  w = Math.round(Math.min(SB_MAX, Math.max(SB_MIN, w)));
  document.documentElement.style.setProperty("--sbw", w + "px");
  if (save) store.set("vc-sbw", String(w));
  scheduleUi();
}
setSidebarWidth(+store.get("vc-sbw", SB_DEFAULT) || SB_DEFAULT);
{
  const h = $("sbResize");
  h.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    h.setPointerCapture(e.pointerId);
    document.body.classList.add("sb-resizing");
    const move = (ev) => {
      // dragging far to the left closes the sidebar, like VS Code
      if (ev.clientX < SB_MIN / 2) { setSidebar(false); return; }
      if (document.body.classList.contains("sb-closed")) setSidebar(true);
      setSidebarWidth(ev.clientX);
    };
    const up = () => {
      document.body.classList.remove("sb-resizing");
      h.removeEventListener("pointermove", move);
      h.removeEventListener("pointerup", up);
      h.removeEventListener("pointercancel", up);
      setSidebarWidth(parseInt(getComputedStyle(document.documentElement).getPropertyValue("--sbw")) || SB_DEFAULT, true);
    };
    h.addEventListener("pointermove", move);
    h.addEventListener("pointerup", up);
    h.addEventListener("pointercancel", up);
  });
  h.addEventListener("dblclick", () => { setSidebarWidth(SB_DEFAULT, true); toast("Sidebar width reset"); });
}

// ---------- theme ----------
const darkMq = matchMedia("(prefers-color-scheme: dark)");
// [id, label, sidebar colour, page colour, accent, dark?]
const THEMES = [
  ["auto", "Auto", null, null, null],
  ["light", "Light", "#f7f8fa", "#ffffff", "#6d5efc", false],
  ["dark", "Dark", "#111317", "#16181d", "#7c6dff", true],
  ["forest", "Forest", "#0F2116", "#183222", "#9ED39A", true],
  ["plum", "Plum", "#18121F", "#241C2E", "#D58CFF", true],
  ["sage", "Sage", "#E2EADD", "#F6F9F3", "#2E6B47", false],
  ["lilac", "Lilac", "#E6E0F2", "#F9F7FC", "#6D55C8", false],
];
const themeById = (id) => THEMES.find((t) => t[0] === id) || THEMES[0];
function swatch(t) {
  if (t[0] === "auto") {
    return `<span class="tsw" style="grid-template-columns:1fr 1fr"><i style="background:#ffffff"><b style="background:#6d5efc"></b><b style="background:#ddd"></b></i><i style="background:#16181d"><b style="background:#7c6dff"></b><b style="background:#333"></b></i></span>`;
  }
  const [, , side, page, acc, dark] = t;
  const line = dark ? "rgba(255,255,255,.18)" : "rgba(0,0,0,.12)";
  return `<span class="tsw"><i style="background:${side}"><b style="background:${acc}"></b><b style="background:${line}"></b><b style="background:${line}"></b></i>` +
    `<i style="background:${page}"><b style="background:${line};width:80%"></b><b style="background:${acc};width:55%"></b><b style="background:${line};width:70%"></b></i></span>`;
}
function renderThemePop() {
  const pref = document.documentElement.dataset.pref || "auto";
  $("themePop").innerHTML = `<div class="dhead" style="margin-top:2px">Theme <span style="float:right;text-transform:none;letter-spacing:0;font-weight:500">Alt+T</span></div>
    <div class="tgrid">${THEMES.map((t) => `<button class="tcard${t[0] === pref ? " on" : ""}" data-theme="${t[0]}">${swatch(t)}<span class="tname">${t[1]}</span></button>`).join("")}</div>`;
}
function applyTheme(pref) {
  const root = document.documentElement;
  const t = themeById(pref);
  root.dataset.pref = t[0];
  root.dataset.theme = t[0] === "auto" ? (darkMq.matches ? "dark" : "light") : t[0];
  const isDark = ["dark", "forest", "plum"].includes(root.dataset.theme);
  const b = $("themeBtn");
  b.textContent = "Aa";
  b.title = `Theme: ${t[1]} — click to change (Alt+T)`;
  if ($("themePop").classList.contains("show")) renderThemePop();
}
function setTheme(id) {
  store.set("vc-theme", id);
  applyTheme(id);
}
function cycleTheme() {
  const ids = THEMES.map((t) => t[0]);
  const next = ids[(ids.indexOf(document.documentElement.dataset.pref || "auto") + 1) % ids.length];
  setTheme(next);
  toast("Theme: " + themeById(next)[1]);
}
darkMq.addEventListener("change", () => applyTheme(document.documentElement.dataset.pref || "auto"));

// ---------- toast ----------
let toastTimer;
function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

// ---------- wire up ----------
$("leftSel").onchange = (e) => pickSide("left", e.target.value);
$("rightSel").onchange = (e) => pickSide("right", e.target.value);
$("saveVerBtn").onclick = () => saveAsNewVersion("right");
$("saveVerBtnL").onclick = () => saveAsNewVersion("left");
// ☰ on each side: everything for THAT side's version (same menu left and right)
function renderSideMenu(side) {
  const v = sideV(side), d = sideHasDraft(side), nv = nextChildName(v.name), fin = S.final === v.name;
  const item = (act, label, key = "", cls = "") => `<button data-sact="${act}" class="${cls}"><span>${label}</span>${key ? `<kbd>${key}</kbd>` : ""}</button>`;
  $(side === "left" ? "sideMenuL" : "sideMenuR").innerHTML =
    `<div class="dhead">${esc(v.name)}${d ? " · edited" : ""}</div>` +
    (d ? item("save", `Save edits as ${nv}`, "Ctrl+S", "strong") + item("overwrite", `Overwrite ${esc(v.name)} with edits`) + item("discard", "Discard edits") + "<hr>" : "") +
    item("final", fin ? `Unmark final` : `Mark ${esc(v.name)} as final`) +
    item("copy", "Copy text") +
    item("rename", "Rename version") +
    "<hr>" + item("delete", `Delete ${esc(v.name)}`, "", "danger");
}
document.querySelectorAll(".copybtn").forEach((b) => {
  b.onclick = async (e) => {
    e.stopPropagation();
    closePanels();
    if (!(await copySide(b.dataset.side))) return;
    // brief ✓ so you can see it worked
    b.innerHTML = icon("check", 15);
    clearTimeout(b._t);
    b._t = setTimeout(() => { b.innerHTML = icon("copy", 15); }, 1200);
  };
});
document.querySelectorAll(".sidebtn:not(.copybtn)").forEach((b) => {
  b.onclick = (e) => {
    e.stopPropagation();
    const side = b.dataset.side, pop = $(side === "left" ? "sideMenuL" : "sideMenuR");
    const open = pop.classList.contains("show");
    closePanels();
    if (!open) { renderSideMenu(side); pop.classList.add("show"); }
  };
});
for (const [id, side] of [["sideMenuL", "left"], ["sideMenuR", "right"]]) {
  $(id).onclick = (e) => {
    e.stopPropagation();
    const act = e.target.closest("[data-sact]")?.dataset.sact;
    if (!act) return;
    $(id).classList.remove("show");
    ({
      save: () => saveAsNewVersion(side), overwrite: () => updateVersion(side), discard: () => discardDraft(side),
      final: () => toggleFinal(side), copy: () => copySide(side), rename: () => renameVersion(side), delete: () => deleteVersion(side),
    })[act]?.();
  };
}
document.addEventListener("click", () => { $("sideMenuL").classList.remove("show"); $("sideMenuR").classList.remove("show"); });
$("infoBtn").onclick = (e) => {
  e.stopPropagation();
  renderDetails();
  $("details").classList.toggle("show");
};
$("details").onclick = (e) => e.stopPropagation();
document.addEventListener("click", () => $("details").classList.remove("show"));
$("newBtn").onclick = newFile;
$("sbToggle").onclick = () => setSidebar(document.body.classList.contains("sb-closed"));
$("scrim").onclick = () => setSidebar(false);
$("themeBtn").onclick = (e) => {
  e.stopPropagation();
  renderThemePop();
  $("themePop").classList.toggle("show");
};
$("themePop").onclick = (e) => {
  e.stopPropagation();
  const c = e.target.closest(".tcard");
  if (c) setTheme(c.dataset.theme);
};
document.addEventListener("click", () => $("themePop").classList.remove("show"));
$("viewBtn").onclick = (e) => {
  e.stopPropagation();
  renderViewPop();
  $("viewPop").classList.toggle("show");
};
$("viewPop").onclick = (e) => {
  e.stopPropagation();
  const lay = e.target.closest("[data-lay]"), row = e.target.closest("[data-k]"), f = e.target.closest("[data-f]"), hl = e.target.closest("[data-hl]");
  if (hl) { setWordMode(hl.dataset.hl === "words"); renderViewPop(); }
  else if (lay && lay.dataset.lay !== (V.layout === "inline" ? "inline" : "split")) toggleView("layout");
  else if (row) toggleView(row.dataset.k);
  else if (f) setView({ font: V.font + +f.dataset.f });
};
document.addEventListener("click", () => $("viewPop").classList.remove("show"));
// column headers (they're rebuilt on every mount, so listen on the container)
$("merge").addEventListener("change", (e) => {
  const sel = e.target.closest(".col-head select");
  if (!sel) return;
  const i = +sel.dataset.i;
  if (sel.value === "new") {
    const name = nextVersionName();
    S.versions.push({ name, created: stamp(), text: "" });
    sortVersions();
    S.cols[i] = name;
  } else S.cols[i] = sel.value;
  mount();
  markDirty();
});
$("merge").addEventListener("click", (e) => {
  const b = e.target.closest(".col-save, .col-discard, .col-close, .col-add");
  if (!b) return;
  const i = +b.dataset.i;
  if (b.classList.contains("col-add")) return addColumn();
  if (b.classList.contains("col-close")) return removeColumn(i);
  if (b.classList.contains("col-save")) return saveColumn(i);
  const v = vByName(S.cols[i]);
  if (confirm(`Throw away your edits and go back to ${v.name} as it was saved?`)) { delete S.drafts[v.name]; mount(); markDirty(); }
});
$("ruler").onclick =(e) => { const m = e.target.closest("[data-i]"); if (m) goToChunk(+m.dataset.i); };
$("revealBtn").onclick = () => api.reveal(cur);
$("search").oninput = renderList;
$("list").onclick = (e) => { const b = e.target.closest(".file"); if (b) openFile(b.dataset.name); };
$("title").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } if (e.key === "Escape") { e.target.value = S.title; e.target.blur(); } };
$("title").onblur = commitTitle;
$("fileInput").onchange = (e) => { const f = e.target.files[0]; if (f) importFile(f); e.target.value = ""; };

const menu = $("menu");
$("moreBtn").onclick = (e) => { e.stopPropagation(); menu.classList.toggle("show"); };
document.addEventListener("click", () => menu.classList.remove("show"));
menu.onclick = (e) => {
  const act = e.target.closest("[data-act]")?.dataset.act;
  menu.classList.remove("show");
  ({
    swap: swapSides, delFile: deleteFile, addCol: addColumn, pasteNew: pasteAsNewVersion,
    import: () => $("fileInput").click(), reveal: () => api.reveal(cur), keys: toggleHelp,
  })[act]?.();
};

// ---------- keyboard shortcuts (one table drives both the keys and the help panel) ----------
function stepVersion(side, dir) {
  const key = side === "left" ? "left" : "right";
  S[key] = (S[key] + dir + S.versions.length) % S.versions.length;
  mount();
  markDirty();
}
function stepFile(dir) {
  const q = $("search").value.trim().toLowerCase();
  const list = files.filter((f) => !q || f.name.toLowerCase().includes(q));
  if (!list.length) return;
  const i = list.findIndex((f) => f.name === cur);
  openFile(list[(i + dir + list.length) % list.length].name);
}
function jumpChange(dir) {
  if (!mv) return;
  mv.b.focus();
  (dir > 0 ? goToNextChunk : goToPreviousChunk)(mv.b);
  scheduleUi();
}
const SHORTCUTS = [
  ["Files", [
    ["Ctrl+Alt+N", "New compare", () => newFile()],
    ["Ctrl+S", "Save your edits as the next version (v2 → v2.1)", () => { const ps = pendingSave(); if (ps) ps.run(); else { saveNow(); toast("Saved — edit a version, then Save makes the next one"); } }],
    ["Ctrl+B", "Show / hide the files sidebar", () => $("sbToggle").click()],
    ["Ctrl+K", "Search files", () => { setSidebar(true); $("search").focus(); $("search").select(); }],
    ["Ctrl+Alt+↓", "Next file", () => stepFile(1)],
    ["Ctrl+Alt+↑", "Previous file", () => stepFile(-1)],
    ["Ctrl+I", "File details (created, versions)", () => $("infoBtn").click()],
    ["Ctrl+E", "Show file in folder", () => api.reveal(cur)],
  ]],
  ["Versions", [
    ["Ctrl+Enter", "Same as Ctrl+S: save edits as the next version", () => { const ps = pendingSave(); if (ps) ps.run(); else toast("Edit a version first"); }],
    ["Ctrl+Shift+Backspace", "Discard edits", () => discardDraft(mv && mv.a && mv.a.hasFocus ? "left" : undefined)],
    ["Ctrl+Alt+V", "＋ New empty main version (v3) on the right", () => addMainVersion("right")],
    ["Ctrl+]", "Right side: next version", () => stepVersion("right", 1)],
    ["Ctrl+[", "Right side: previous version", () => stepVersion("right", -1)],
    ["Ctrl+Shift+]", "Left side: next version", () => stepVersion("left", 1)],
    ["Ctrl+Shift+[", "Left side: previous version", () => stepVersion("left", -1)],
    ["Alt+X", "Swap old ⇄ new", () => swapSides()],
    ["Alt+M", "Mark / unmark final", () => toggleFinal()],
    ["Alt+N", "Add a column (v1 | v2 | v3 …)", () => addColumn()],
    ["Alt+V", "Paste clipboard as a new version", () => pasteAsNewVersion()],
    ["Alt+C", "Copy the new (right) text", () => copySide("right")],
    ["Alt+Shift+C", "Copy the old (left) text", () => copySide("left")],
  ]],
  ["Editing", [
    ["Ctrl+A", "Select all (in the side you clicked)", null],
    ["Ctrl+Z / Ctrl+Y", "Undo / redo", null],
    ["Ctrl+F", "Find and replace", null],
    ["Ctrl+D", "Select next match of the word", null],
  ]],
  ["View", [
    ["Alt+↓", "Jump to next change", () => jumpChange(1)],
    ["Alt+↑", "Jump to previous change", () => jumpChange(-1)],
    ["Alt+W", "Highlight: words ⇄ paragraphs", () => setWordMode(!wordMode)],
    ["Alt+I", "Side by side ⇄ inline", () => toggleView("layout")],
    ["Alt+U", "Hide / show unchanged paragraphs", () => toggleView("collapse")],
    ["Alt+Z", "Word wrap on / off", () => toggleView("wrap")],
    ["Alt+L", "Line numbers on / off", () => toggleView("numbers")],
    ["Alt+R", "→ copy arrows on / off", () => toggleView("revert")],
    ["Alt+=", "Bigger text", () => setView({ font: V.font + 1 })],
    ["Alt+-", "Smaller text", () => setView({ font: V.font - 1 })],
    ["Alt+0", "Reset text size", () => setView({ font: 16 })],
    ["Alt+T", "Next theme (Auto, Light, Dark, Forest, Plum, Sage, Lilac)", () => cycleTheme()],
    ["Ctrl+/", "Show these shortcuts", () => toggleHelp()],
    ["Esc", "Close panels", () => closePanels()],
  ]],
];
function keyId(e) {
  const k = { ArrowDown: "↓", ArrowUp: "↑", Enter: "Enter", Backspace: "Backspace", Escape: "Esc", BracketRight: "]", BracketLeft: "[", Slash: "/" };
  let key = k[e.code] || k[e.key] || (e.code.startsWith("Key") ? e.code.slice(3) : e.key.length === 1 ? e.key.toUpperCase() : e.key);
  return [(e.ctrlKey || e.metaKey) && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", key].filter(Boolean).join("+");
}
const KEYMAP = new Map(SHORTCUTS.flatMap(([, rows]) => rows.filter((r) => r[2]).map(([k, , fn]) => [k, fn])));
// capture phase, so these win over the editor's own keys
window.addEventListener("keydown", (e) => {
  const fn = KEYMAP.get(keyId(e));
  if (!fn) return;
  if (keyId(e) === "Esc" && !document.querySelector(".pop.show, #menu.show, #help.show")) return;
  e.preventDefault();
  e.stopPropagation();
  fn();
}, true);

function closePanels() {
  $("details").classList.remove("show");
  $("sideMenuL").classList.remove("show");
  $("sideMenuR").classList.remove("show");
  $("themePop").classList.remove("show");
  $("viewPop").classList.remove("show");
  $("menu").classList.remove("show");
  $("help").classList.remove("show");
}
function toggleHelp() {
  const h = $("help");
  if (!h.innerHTML) {
    const kbd = (k) => k.split(" / ").map((one) => one.split("+").map((p) => `<kbd>${p}</kbd>`).join("<s>+</s>")).join("<s>/</s>");
    h.innerHTML = `<div class="help-card"><div class="help-top"><b>Keyboard shortcuts</b><button class="ib sm" id="helpClose">✕</button></div>
      <div class="help-cols">${SHORTCUTS.map(([g, rows]) => `<div><div class="dhead">${g}</div>${rows.map(([k, d]) =>
        `<div class="krow"><span>${d}</span><span class="keys">${kbd(k)}</span></div>`).join("")}</div>`).join("")}</div></div>`;
    $("helpClose").onclick = closePanels;
    h.onclick = (e) => { if (e.target === h) closePanels(); };
  }
  h.classList.toggle("show");
}

// last-chance save when the window closes
window.addEventListener("pagehide", () => {
  if (!dirty) return;
  if (!cur) cur = uniqueName(S.title);
  navigator.sendBeacon("/api/file?name=" + enc(cur), new Blob([toMd()], { type: "text/plain" }));
});

// drop a .md file anywhere to import it
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => {
  e.preventDefault();
  const f = e.dataTransfer.files[0];
  if (f && /\.(md|markdown|txt)$/i.test(f.name)) importFile(f);
});

// keep the helper alive while the app is open, and refresh the list now and then
setInterval(() => fetch("/api/ping").catch(() => setStatus("offline")), 60 * 1000);
setInterval(renderList, 60 * 1000);
window.addEventListener("focus", refreshList);

// ---------- start ----------
// links: ?file=name.md opens that file, ?theme=forest shows a theme (without saving it),
// #details / #themes opens that panel (handy for links and screenshots)
(async function start() {
  const q = new URLSearchParams(location.search);
  applyTheme(q.get("theme") || document.documentElement.dataset.pref || "auto");
  applyFont();
  setSidebar(store.get("vc-sidebar", "1") === "1" && !matchMedia("(max-width: 860px)").matches);
  mount();
  setStatus("saved");
  const online = await refreshList();
  // unsaved work left over from last time? bring it back first and save it
  let backup = null;
  try { backup = JSON.parse(store.get(BACKUP_KEY, "null")); } catch {}
  if (backup && backup.S && Array.isArray(backup.S.versions) && backup.S.versions.length >= 2) {
    S = backup.S;
    S.drafts = S.drafts || {};
    cur = backup.cur && (!online || files.some((f) => f.name === backup.cur)) ? backup.cur : null;
    mount();
    renderList();
    markDirty();
    toast("Recovered your unsaved changes" + (online ? "" : " — they'll save when the helper is running"));
  } else if (online) {
    const want = q.get("file") || store.get("vc-last", "");
    const pick = files.find((f) => f.name === want) || files[0];
    if (pick) await openFile(pick.name);
  }
  if (location.hash === "#details") { renderDetails(); $("details").classList.add("show"); }
  if (location.hash === "#themes") { renderThemePop(); $("themePop").classList.add("show"); }
  if (location.hash === "#view") { renderViewPop(); $("viewPop").classList.add("show"); }
})();

window.__vc = { get state() { return S; }, get cur() { return cur; }, get mv() { return mv; }, toMd, fromMd, saveNow, proseDiff, checkDiff, mount };
