import { defineConfig } from 'vite';
import { build } from 'esbuild';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const formulaEngine = fileURLToPath(new URL(
  '../sangam-pathology-backend/sangam-pathology-backend/src/utils/formulaGraph.js', import.meta.url,
));
const formulaModule = 'virtual:sangam-formula-engine';

const sharedFormulaEngine = {
  name: 'sangam-formula-engine',
  resolveId(id) {
    if (id === formulaModule) return '\0' + id;
  },
  async load(id) {
    if (id !== '\0' + formulaModule) return;
    // Standalone frontend builds still use the server preview.
    if (!existsSync(formulaEngine)) return 'export default null';
    const result = await build({
      entryPoints: [formulaEngine], bundle: true, write: false,
      platform: 'browser', format: 'esm', metafile: true,
    });
    for (const file of Object.keys(result.metafile.inputs)) this.addWatchFile(resolve(file));
    return result.outputFiles[0].text;
  },
};

export default defineConfig({
  plugins: [sharedFormulaEngine],
  server: { port: 5173 },
  build: { outDir: 'dist', emptyOutDir: true },
});
