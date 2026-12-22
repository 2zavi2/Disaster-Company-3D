#!/usr/bin/env node
// Erstellt das Auslieferungs-ZIP (DisasterCompany3D_V3.1.zip) ohne node_modules, dist, Tests-Artefakte oder Geheimnisse.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const fullVersion = (JSON.parse((await import('node:fs')).readFileSync(path.join(root, 'package.json'), 'utf8')).version || '0.0.0');
// ZIP-Name in Kurzform (Major.Minor), z. B. 3.1.0 → DisasterCompany3D_V3.1.zip
const version = fullVersion.split('.').slice(0, 2).join('.');
const zipName = `DisasterCompany3D_V${version}.zip`;
const folderName = `DisasterCompany3D_V${version}`;
const stageRoot = path.join(root, '.test-data', 'zip-stage');
const stageDir = path.join(stageRoot, folderName);
const zipPath = path.join(root, zipName);

const EXCLUDE_TOP = new Set(['.git', 'node_modules', 'dist', '.test-data', '.pgdata', '.env']);
const EXCLUDE_FILE = [/\.log$/, /^\.env(\..+)?$/, /^\.DS_Store$/, /\.tsbuildinfo$/];

function copyDir(src, dst, rel = '') {
  mkdirSync(dst, { recursive: true });
  for (const name of readdirSync(src)) {
    const relPath = rel ? `${rel}/${name}` : name;
    const abs = path.join(src, name);
    if (!rel && (EXCLUDE_TOP.has(name) || name.toLowerCase().endsWith('.zip'))) continue;
    if (relPath === '.env.example') { cpSync(abs, path.join(dst, name)); continue; }
    if (EXCLUDE_FILE.some((re) => re.test(name))) continue;
    const st = statSync(abs);
    if (st.isDirectory()) copyDir(abs, path.join(dst, name), relPath);
    else if (st.isFile()) cpSync(abs, path.join(dst, name));
  }
}

if (existsSync(stageRoot)) rmSync(stageRoot, { recursive: true, force: true });
copyDir(root, stageDir);

// Sicherheitscheck: keine verbotenen Inhalte im Staging
for (const forbidden of ['node_modules', 'dist', '.env', '.test-data', '.git']) {
  if (existsSync(path.join(stageDir, forbidden))) {
    console.error(`[ZIP] Abbruch: ${forbidden} darf nicht im ZIP enthalten sein.`);
    process.exit(1);
  }
}
for (const name of readdirSync(stageDir)) {
  if (name.toLowerCase().endsWith('.zip')) {
    console.error(`[ZIP] Abbruch: ${name} darf nicht im ZIP enthalten sein.`);
    process.exit(1);
  }
}

if (existsSync(zipPath)) rmSync(zipPath, { force: true });
const res = spawnSync('zip', ['-r', '-q', '-9', zipPath, folderName], { cwd: stageRoot, stdio: 'inherit' });
if (res.status !== 0) {
  console.error('[ZIP] Das Programm "zip" ist nicht verfügbar oder ist fehlgeschlagen. Bitte "zip" installieren (Linux/macOS/Git Bash) und erneut "npm run zip" ausführen.');
  process.exit(res.status || 1);
}
rmSync(stageRoot, { recursive: true, force: true });
const size = statSync(zipPath).size;
console.log(`[ZIP] ${zipName} erstellt (${(size / 1024).toFixed(1)} KB).`);
