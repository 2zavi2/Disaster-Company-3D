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

// Diese Namen werden auf JEDER Ebene übersprungen (nicht nur im Projektstamm).
const EXCLUDE_DIR = new Set(['.git', 'node_modules', 'dist', '.test-data', '.pgdata']);
const EXCLUDE_FILE = [/\.log$/, /^\.env(\..+)?$/, /^\.DS_Store$/, /\.tsbuildinfo$/];

function copyDir(src, dst, rel = '') {
  mkdirSync(dst, { recursive: true });
  for (const name of readdirSync(src)) {
    const relPath = rel ? `${rel}/${name}` : name;
    const abs = path.join(src, name);
    if (name.toLowerCase().endsWith('.zip')) continue;
    if (EXCLUDE_DIR.has(name)) continue; // gilt für Ordner und Dateien (z. B. .git als Gitfile)
    if (name === '.env.example') { cpSync(abs, path.join(dst, name)); continue; }
    const st = statSync(abs);
    if (st.isDirectory()) {
      copyDir(abs, path.join(dst, name), relPath);
    } else if (st.isFile()) {
      if (EXCLUDE_FILE.some((re) => re.test(name))) continue;
      cpSync(abs, path.join(dst, name));
    }
  }
}

// Sicherheitscheck: keine verbotenen Inhalte im Staging (rekursiv).
function findForbidden(dir, rel = '') {
  const found = [];
  for (const name of readdirSync(dir)) {
    const relPath = rel ? `${rel}/${name}` : name;
    const abs = path.join(dir, name);
    if (name.toLowerCase().endsWith('.zip')) { found.push(relPath); continue; }
    if (EXCLUDE_DIR.has(name)) { found.push(relPath); continue; }
    if (name === '.env.example') continue;
    const st = statSync(abs);
    if (st.isDirectory()) {
      found.push(...findForbidden(abs, relPath));
    } else if (EXCLUDE_FILE.some((re) => re.test(name))) {
      found.push(relPath);
    }
  }
  return found;
}

if (existsSync(stageRoot)) rmSync(stageRoot, { recursive: true, force: true });
copyDir(root, stageDir);

const forbidden = findForbidden(stageDir);
if (forbidden.length > 0) {
  console.error(`[ZIP] Abbruch: verbotene Inhalte im ZIP: ${forbidden.slice(0, 10).join(', ')}`);
  rmSync(stageRoot, { recursive: true, force: true });
  process.exit(1);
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
