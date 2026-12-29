import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ensureIcons } from './ensure-icons.mjs';
import { writeBuildMeta } from './write-build-meta.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'dist-electron');

if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

async function run() {
  // Ensure ISF app icons (build/icon.png & build/icon.ico) exist before packaging
  ensureIcons();

  // Embed version, GitHub repository, and commit SHA metadata for the in-app updater
  writeBuildMeta({ outDir });

  // Bundle Electron main process + Express/SQLite server into CommonJS
  await build({
    entryPoints: [path.join(rootDir, 'electron', 'main.ts')],
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    external: ['electron'],
    minify: true,
    define: { 'import.meta.url': '""' },
    outfile: path.join(outDir, 'main.cjs'),
    sourcemap: false,
  });

  // Bundle Electron preload script into CommonJS
  await build({
    entryPoints: [path.join(rootDir, 'electron', 'preload.ts')],
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    external: ['electron'],
    minify: true,
    outfile: path.join(outDir, 'preload.cjs'),
    sourcemap: false,
  });

  // Copy sql-wasm.wasm next to main.cjs for reliable loading in packaged ASAR
  const wasmSrc = path.join(rootDir, 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
  const wasmDest = path.join(outDir, 'sql-wasm.wasm');
  if (!fs.existsSync(wasmSrc)) {
    throw new Error(`Missing sql-wasm.wasm at ${wasmSrc}. Run npm install first.`);
  }
  fs.copyFileSync(wasmSrc, wasmDest);

  const mainSize = (fs.statSync(path.join(outDir, 'main.cjs')).size / 1024).toFixed(1);
  const preloadSize = (fs.statSync(path.join(outDir, 'preload.cjs')).size / 1024).toFixed(1);
  const wasmSize = (fs.statSync(wasmDest).size / 1024).toFixed(1);
  console.log(
    `[Electron Build] Built main.cjs (${mainSize} KB), preload.cjs (${preloadSize} KB), sql-wasm.wasm (${wasmSize} KB)`
  );
}

run().catch((err) => {
  console.error('[Electron Build] Failed:', err);
  process.exit(1);
});
