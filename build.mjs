// Build: bundle src/main.js -> app.js
// Patches @codemirror/merge so changes separated by a blank line become separate chunks.
// That makes the merge view line up each paragraph with its partner (prose is split by blank lines).
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PATCHES = [
  // split chunks at a blank line
  // (a change that starts on a new line becomes a new chunk, so an extra paragraph never swallows the next matched one)
  ["if (nextA > toA + 1 && nextB > toB + 1)", "if (nextA >= toA && nextB >= toB)"],
  // also line the sides up where two changes touch (an extra paragraph right before a changed one),
  // so the changed paragraph still sits opposite its partner
  ["if (posA < endA) {", "if (posA < endA || (chunk && chunkI > 0 && posA == endA && posB == endB)) {"],
  // our own diff (config.override) is already "presentable": don't let the cleanup glue paragraphs together
  ["return makePresentable(diff(a, b, config), a, b);", "return config && config.override ? diff(a, b, config) : makePresentable(diff(a, b, config), a, b);"],
];

const patchMerge = {
  name: "patch-merge-chunks",
  setup(build) {
    build.onLoad({ filter: /@codemirror[\\/]merge[\\/]dist[\\/]index\.js$/ }, (args) => {
      let src = fs.readFileSync(args.path, "utf8");
      for (const [from, to] of PATCHES) {
        if (!src.includes(from)) throw new Error("merge patch target not found — check @codemirror/merge version: " + from);
        src = src.replace(from, to);
      }
      return { contents: src, loader: "js" };
    });
  },
};

await esbuild.build({
  absWorkingDir: path.dirname(fileURLToPath(import.meta.url)),
  entryPoints: ["src/main.js"],
  bundle: true,
  minify: true,
  format: "iife",
  outfile: "app.js",
  plugins: [patchMerge],
  logLevel: "info",
});
