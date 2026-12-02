import { defineConfig } from "vite";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";

// Keep Blender's stable source/export paths, while production URLs identify
// exact bytes and can be cached without revalidation across deployments.
const models = ["archive-cassette", "archive-assembly"].map(name => {
  const source = readFileSync(`public/assets/${name}.glb`);
  const hash = createHash("sha256").update(source).digest("hex").slice(0,16);
  return { key:`assets/${name}.glb`, fileName:`assets/${name}.${hash}.glb`, source };
});
const hasNovecento = ["Normal", "DemiBold", "Bold"].every(weight =>
  existsSync(`public/fonts/novecento/webFonts/NovecentoSansWide${weight}/font.woff2`),
);
// Static demo (GitHub Pages): `npm run build:demo` -> ../demo-dist, relative base
// so it works under https://<owner>.github.io/<repo>/ and any other subpath.
export default defineConfig(({ mode }) => ({
  build: {
    outDir: mode === "wallpaper" ? "release/wallpaper" : mode === "demo" ? "../demo-dist" : "../public",
    emptyOutDir: mode !== "wallpaper",
    assetsDir: "assets",
  },
  base: mode === "wallpaper" || mode === "demo" ? "./" : "/",
  define: {
    __RHINE_MODELS__: JSON.stringify(Object.fromEntries(models.map(model => [model.key,model.fileName]))),
    __RHINE_NOVECENTO__: JSON.stringify(hasNovecento),
  },
  plugins: [{
    name: "versioned-model-assets", apply: "build",
    buildStart() { for (const model of models) this.emitFile({type:"asset",fileName:model.fileName,source:model.source}); },
  }, ...(mode === "demo" ? [{
    name: "demo-title",
    transformIndexHtml(html: string) {
      return html.replace("<title>健康档案 · PERSONAL HEALTH DATABASE</title>", "<title>健康档案 · DEMO 演示数据</title>");
    },
  }] : []), ...(mode === "wallpaper" ? [{
    name: "wallpaper-host",
    transformIndexHtml(html: string) {
      return { html: html.replace(/\s*<link rel="manifest"[^>]*>/, ""), tags: [{
        tag: "script", children: readFileSync("wallpaper/host.js", "utf8"), injectTo: "head-prepend" as const,
      }] };
    },
  }] : [])],
}));
