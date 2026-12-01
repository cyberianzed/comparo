// Paragraph-aware diff for prose.
// 1) Match lines (paragraphs) between old and new by word similarity, keeping order.
//    Unmatched lines become whole-line inserts/deletes, so an extra paragraph on one
//    side stays on its own and the following paragraphs still line up.
// 2) Inside each matched pair, diff word by word.
import { Change, diff as builtinDiff } from "@codemirror/merge";

const MATCH_AT = 0.25;     // min similarity (0..1) to treat two paragraphs as "the same paragraph"
const BLANK_WEIGHT = 0.2;  // blank lines may pair with blank lines, but never outweigh real text
const MAX_LINES = 1500;    // beyond this, fall back to the built-in diff

function splitLines(s) {
  const lines = [];
  let start = 0;
  for (;;) {
    const nl = s.indexOf("\n", start);
    if (nl < 0) { lines.push({ from: start, to: s.length, text: s.slice(start) }); break; }
    lines.push({ from: start, to: nl, text: s.slice(start, nl) });
    start = nl + 1;
  }
  return lines;
}

const WORD = /[\p{L}\p{M}\p{N}]+/gu;
function wordSet(text) {
  const m = text.toLowerCase().match(WORD);
  return m ? new Set(m) : null;
}
const SAME_WEIGHT = 3;      // an unchanged paragraph is a strong anchor: never traded for several loose matches
function similarity(a, b) {
  if (a.text === b.text) return a.text.trim() ? SAME_WEIGHT : BLANK_WEIGHT;
  if (!a.words || !b.words) return 0;
  let common = 0;
  const [small, big] = a.words.size < b.words.size ? [a.words, b.words] : [b.words, a.words];
  for (const w of small) if (big.has(w)) common++;
  return (2 * common) / (a.words.size + b.words.size);
}

// order-preserving best matching of lines (weighted LCS)
function alignLines(A, B) {
  const n = A.length, m = B.length;
  const W = n + 1;
  const score = new Float64Array((n + 1) * (m + 1));
  const sims = new Float64Array(n * m);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) sims[i * m + j] = similarity(A[i], B[j]);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      let best = Math.max(score[(i + 1) * (m + 1) + j], score[i * (m + 1) + j + 1]);
      const s = sims[i * m + j];
      if (s >= MATCH_AT || (s === BLANK_WEIGHT && !A[i].text.trim() && !B[j].text.trim())) {
        best = Math.max(best, score[(i + 1) * (m + 1) + j + 1] + s);
      }
      score[i * (m + 1) + j] = best;
    }
  }
  const pairs = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    const here = score[i * (m + 1) + j];
    const s = sims[i * m + j];
    const pairable = s >= MATCH_AT || (s === BLANK_WEIGHT && !A[i].text.trim() && !B[j].text.trim());
    if (pairable && Math.abs(here - (score[(i + 1) * (m + 1) + j + 1] + s)) < 1e-9) { pairs.push([i, j]); i++; j++; }
    else if (score[(i + 1) * (m + 1) + j] >= score[i * (m + 1) + j + 1]) i++;
    else j++;
  }
  return pairs;
}

// ---- word diff inside one paragraph ----
const TOKEN = /[\p{L}\p{M}\p{N}]+|\s+|[^\s\p{L}\p{M}\p{N}]/gu;
function tokens(text, base) {
  const out = [];
  let m;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(text))) out.push({ t: m[0], from: base + m.index, to: base + m.index + m[0].length });
  return out;
}

function wordDiff(la, lb, out) {
  const ta = tokens(la.text, la.from), tb = tokens(lb.text, lb.from);
  const n = ta.length, m = tb.length;
  if (n * m > 250000) { out.push(new Change(la.from, la.to, lb.from, lb.to)); return; }
  const L = new Uint16Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      L[i * (m + 1) + j] = ta[i].t === tb[j].t ? L[(i + 1) * (m + 1) + j + 1] + 1 : Math.max(L[(i + 1) * (m + 1) + j], L[i * (m + 1) + j + 1]);
  // walk; collect equal token pairs
  const eq = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (ta[i].t === tb[j].t) { eq.push([i, j]); i++; j++; }
    else if (L[(i + 1) * (m + 1) + j] >= L[i * (m + 1) + j + 1]) i++;
    else j++;
  }
  // drop "equal" islands that are only whitespace/punctuation between changes (keeps highlights calm)
  const solid = eq.filter(([a], k) => /[\p{L}\p{M}\p{N}]/u.test(ta[a].t) || k === 0 || k === eq.length - 1 || !isGap(eq, k));
  function isGap(list, k) {
    const [a0, b0] = list[k - 1], [a1, b1] = list[k], [a2, b2] = list[k + 1];
    return a1 - a0 > 1 || b1 - b0 > 1 || a2 - a1 > 1 || b2 - b1 > 1;
  }
  let pa = 0, pb = 0;
  const posA = (k) => (k < n ? ta[k].from : la.to), posB = (k) => (k < m ? tb[k].from : lb.to);
  for (const [a, b] of [...solid, [n, m]]) {
    if (a > pa || b > pb) out.push(new Change(posA(pa), posA(a), posB(pb), posB(b)));
    pa = a + 1; pb = b + 1;
  }
}

export function proseDiff(a, b) {
  const A = splitLines(a), B = splitLines(b);
  if (A.length > MAX_LINES || B.length > MAX_LINES) return builtinDiff(a, b, { scanLimit: 20000 });
  for (const l of A) l.words = wordSet(l.text);
  for (const l of B) l.words = wordSet(l.text);
  const pairs = alignLines(A, B);
  const out = [];
  // a block of unmatched lines between matched ones -> one change.
  // Before a matched line: "line\n" form (whole lines, keeps the extra blank line inside the block
  // so the next matched paragraph lines up). At the very end: "\nline" form, which also works
  // when the text has no final newline.
  function gap(i0, i1, j0, j1) {
    if (i0 === i1 && j0 === j1) return;
    if (i1 < A.length && j1 < B.length) {
      out.push(new Change(i0 < i1 ? A[i0].from : A[i1].from, A[i1].from, j0 < j1 ? B[j0].from : B[j1].from, B[j1].from));
    } else if (i0 === 0 && j0 === 0) {
      out.push(new Change(0, a.length, 0, b.length));
    } else {
      const aFrom = A[i0 - 1].to, bFrom = B[j0 - 1].to;
      const aTo = i1 > i0 ? A[i1 - 1].to : aFrom;
      const bTo = j1 > j0 ? B[j1 - 1].to : bFrom;
      out.push(new Change(aFrom, aTo, bFrom, bTo));
    }
  }
  let pi = 0, pj = 0;
  for (const [i, j] of pairs) {
    gap(pi, i, pj, j);
    if (A[i].text !== B[j].text) wordDiff(A[i], B[j], out);
    pi = i + 1; pj = j + 1;
  }
  gap(pi, A.length, pj, B.length);
  return out;
}

// for the multi-column view: which line of `a` matches which line of `b`
export function pairLines(a, b) {
  const A = splitLines(a), B = splitLines(b);
  if (A.length > MAX_LINES || B.length > MAX_LINES) return { A, B, pairs: [] };
  for (const l of A) l.words = wordSet(l.text);
  for (const l of B) l.words = wordSet(l.text);
  return { A, B, pairs: alignLines(A, B) };
}
export { splitLines };

// self-check used in testing: unchanged stretches must be identical
export function checkDiff(a, b, changes) {
  let pa = 0, pb = 0;
  for (const c of changes) {
    if (c.fromA < pa || c.fromB < pb) return "overlap";
    if (a.slice(pa, c.fromA) !== b.slice(pb, c.fromB)) return "mismatch at A" + pa;
    pa = c.toA; pb = c.toB;
  }
  return a.slice(pa) === b.slice(pb) ? "ok" : "mismatch at end";
}
