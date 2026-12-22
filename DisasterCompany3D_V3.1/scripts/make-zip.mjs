#!/usr/bin/env node
// Erstellt das Auslieferungs-ZIP (DisasterCompany3D_V3.1.zip) ohne node_modules, dist, Tests-Artefakte oder Geheimnisse.
// Die Projektdateien liegen direkt im ZIP-Stamm (kein übergeordneter Ordner): In einen neuen, leeren Ordner entpackt
// entsteht genau ein Projektordner mit package.json – die doppelte Verschachtelung
// DisasterCompany3D_V3.1/DisasterCompany3D_V3.1/ (ENOENT auf Render) wird so vermieden.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const fullVersion = (JSON.parse((await import('node:fs')).readFileSync(path.join(root, 'package.json'), 'utf8')).version || '0.0.0');
// ZIP-Name in Kurzform (Major.Minor), z. B. 3.1.0 → DisasterCompany3D_V3.1.zip
const version = fullVersion.split('.').slice(0, 2).join('.');
const zipName = `DisasterCompany3D_V${version}.zip`;
const stageDir = path.join(root, '.test-data', 'zip-stage');
const zipPath = path.join(root, zipName);

// Diese Namen werden auf JEDER Ebene übersprungen (nicht nur im Projektstamm).
const EXCLUDE_DIR = new Set(['.git', 'node_modules', 'dist', '.test-data', '.pgdata']);
const EXCLUDE_FILE = [/\.log$/, /^\.env(\..+)?$/, /^\.DS_Store$/, /\.tsbuildinfo$/];

// Gemeinsame Regel für Kopieren und Sicherheitscheck: true = gehört nicht ins ZIP.
function skipEntry(name) {
  if (name.toLowerCase().endsWith('.zip')) return true;
  if (EXCLUDE_DIR.has(name)) return true; // gilt für Ordner und Dateien (z. B. .git als Gitfile)
  if (name === '.env.example') return false; // Vorlage darf mit, sonst keine .env-Dateien
  return EXCLUDE_FILE.some((re) => re.test(name));
}

function copyDir(src, dst) {
  mkdirSync(dst, { recursive: true });
  for (const name of readdirSync(src)) {
    if (skipEntry(name)) continue;
    const abs = path.join(src, name);
    const target = path.join(dst, name);
    const st = statSync(abs);
    if (st.isDirectory()) copyDir(abs, target);
    else if (st.isFile()) cpSync(abs, target);
  }
}

// Sicherheitscheck: keine verbotenen Inhalte im Staging (rekursiv).
function findForbidden(dir, rel = '') {
  const found = [];
  for (const name of readdirSync(dir)) {
    const relPath = rel ? `${rel}/${name}` : name;
    const abs = path.join(dir, name);
    if (skipEntry(name)) { found.push(relPath); continue; }
    if (statSync(abs).isDirectory()) found.push(...findForbidden(abs, relPath));
  }
  return found;
}

function abort(message) {
  console.error(`[ZIP] Abbruch: ${message}`);
  rmSync(stageDir, { recursive: true, force: true });
  process.exit(1);
}

if (existsSync(stageDir)) rmSync(stageDir, { recursive: true, force: true });
copyDir(root, stageDir);

// Grundvoraussetzung für den Deploy: package.json muss direkt im ZIP-Stamm liegen (kein Wrapper-Ordner).
if (!existsSync(path.join(stageDir, 'package.json'))) abort('package.json fehlt im ZIP-Stamm.');

const forbidden = findForbidden(stageDir);
if (forbidden.length > 0) abort(`verbotene Inhalte im ZIP: ${forbidden.slice(0, 10).join(', ')}`);

// Alle Einträge im Stamm explizit übergeben, damit auch Punktdateien (.gitignore, .env.example) im ZIP landen.
const entries = readdirSync(stageDir).sort();
if (existsSync(zipPath)) rmSync(zipPath, { force: true });
const res = spawnSync('zip', ['-r', '-q', '-9', zipPath, ...entries], { cwd: stageDir, stdio: 'inherit' });
if (res.status !== 0) {
  abort('Das Programm "zip" ist nicht verfügbar oder ist fehlgeschlagen. Bitte "zip" installieren (Linux/macOS/Git Bash) und erneut "npm run zip" ausführen.');
}
rmSync(stageDir, { recursive: true, force: true });
const size = statSync(zipPath).size;
console.log(`[ZIP] ${zipName} erstellt (${(size / 1024).toFixed(1)} KB, ${entries.length} Einträge im ZIP-Stamm)`);
