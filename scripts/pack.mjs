import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(
  fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')
);

const runtimeEntries = [
  'manifest.json',
  'background.js',
  'popup.html',
  'popup.css',
  'popup.js',
  'src',
  '_locales',
  'icons',
];

for (const entry of runtimeEntries) {
  if (!fs.existsSync(path.join(root, entry))) {
    throw new Error(`Missing runtime entry: ${entry}`);
  }
}

const distDir = path.join(root, 'dist');
fs.mkdirSync(distDir, { recursive: true });
const zipName = `redactscrub-extension-v${manifest.version}.zip`;
const zipPath = path.join(distDir, zipName);
fs.rmSync(zipPath, { force: true });

execFileSync('zip', ['-rq', zipPath, ...runtimeEntries, '-x', '*.DS_Store'], {
  cwd: root,
  stdio: 'inherit',
});

console.log(`[ok] Built ${path.relative(root, zipPath)} (manifest v${manifest.version})`);
