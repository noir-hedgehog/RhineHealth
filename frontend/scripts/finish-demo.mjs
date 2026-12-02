// Post-process the static demo build (../demo-dist) for GitHub Pages.
import { cpSync, existsSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
const out = resolve("../demo-dist");
if (!existsSync(resolve(out, "index.html"))) throw Error("Run `vite build --mode demo` first.");
// Only the content-hashed models are referenced; drop the unhashed Blender exports.
for (const name of ["archive-cassette.glb", "archive-assembly.glb"]) rmSync(resolve(out, "assets", name), { force: true });
// The demo registers no Service Worker; the recovery page belongs to the self-hosted PWA.
for (const name of ["update.html", "update.js", "sw.js", "pwa-build.json"]) rmSync(resolve(out, name), { force: true });
// GitHub Pages: no Jekyll processing, SPA-ish 404 falls back to the app.
writeFileSync(resolve(out, ".nojekyll"), "");
cpSync(resolve(out, "index.html"), resolve(out, "404.html"));
const html = readFileSync(resolve(out, "index.html"), "utf8");
if (!html.includes("DEMO")) throw Error("demo title marker missing");
console.log("demo-dist ready");
