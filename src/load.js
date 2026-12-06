// Finds and reads the files to check. Every input becomes a "project":
// a single JSON file, a folder, or a ZIP archive. Projects keep their files
// together so kit-level checks (such as a manifest pointing at a missing
// template) can see the whole kit.

import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { readZip } from './zip.js';

const SKIP_DIRS = new Set(['node_modules', '.git', 'vendor', '__MACOSX']);

/**
 * @typedef {object} RawFile
 * @property {string} display  Name shown in reports.
 * @property {string} rel      Path inside the project, with forward slashes.
 * @property {string} text     File contents.
 * @property {boolean} explicit  True when the user named this file directly.
 *
 * @typedef {object} Project
 * @property {string} display
 * @property {'file'|'folder'|'zip'|'stdin'} kind
 * @property {RawFile[]} files   JSON files to check.
 * @property {Set<string>} paths Every path in the project (any file type).
 * @property {string[]} errors  Problems reading the project itself.
 */

/**
 * @param {string[]} inputs  Paths, or "-" for standard input.
 * @param {{ cwd?: string, stdin?: () => Promise<string> }} [opts]
 * @returns {Promise<Project[]>}
 */
export async function loadInputs(inputs, opts = {}) {
  const cwd = opts.cwd ?? process.cwd();
  const projects = [];
  for (const input of inputs) {
    if (input === '-') {
      const text = await (opts.stdin ?? readStdin)();
      projects.push(single('stdin', 'stdin', text));
      continue;
    }
    const abs = path.resolve(cwd, input);
    const display = toDisplay(cwd, abs);
    let info;
    try {
      info = await stat(abs);
    } catch {
      projects.push(failed(display, 'file', `Cannot read ${display}: no such file or folder`));
      continue;
    }
    if (info.isDirectory()) {
      projects.push(await loadFolder(abs, display));
    } else if (abs.toLowerCase().endsWith('.zip')) {
      projects.push(await loadZipFile(abs, display));
    } else {
      const text = await readFile(abs, 'utf8');
      projects.push(single(display, 'file', text));
    }
  }
  return projects;
}

function single(display, kind, text) {
  const rel = path.posix.basename(display.replaceAll('\\', '/'));
  return {
    display,
    kind,
    files: [{ display, rel, text: stripBom(text), explicit: true }],
    paths: new Set([rel]),
    errors: [],
  };
}

function failed(display, kind, message) {
  return { display, kind, files: [], paths: new Set(), errors: [message] };
}

async function loadFolder(abs, display) {
  const project = { display, kind: 'folder', files: [], paths: new Set(), errors: [] };
  const nestedZips = [];
  async function walk(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) await walk(full);
        continue;
      }
      const rel = path.relative(abs, full).split(path.sep).join('/');
      project.paths.add(rel);
      const lower = entry.name.toLowerCase();
      if (lower.endsWith('.json')) {
        const text = await readFile(full, 'utf8');
        project.files.push({ display: joinDisplay(display, rel), rel, text, explicit: false });
      } else if (lower.endsWith('.zip')) {
        nestedZips.push([full, joinDisplay(display, rel)]);
      }
    }
  }
  await walk(abs);
  // A folder of kits (for example a ThemeForest upload folder) is common,
  // so ZIP files inside a folder are checked as their own projects.
  const zipProjects = [];
  for (const [full, zipDisplay] of nestedZips) {
    zipProjects.push(await loadZipFile(full, zipDisplay));
  }
  project.children = zipProjects;
  return project;
}

async function loadZipFile(abs, display) {
  const project = { display, kind: 'zip', files: [], paths: new Set(), errors: [] };
  let entries;
  try {
    entries = readZip(await readFile(abs));
  } catch (err) {
    project.errors.push(`Cannot open ${display}: ${err.message}`);
    return project;
  }
  for (const entry of entries) {
    const rel = entry.name.replaceAll('\\', '/');
    if (rel.split('/').some((part) => SKIP_DIRS.has(part))) continue;
    project.paths.add(rel);
    if (!rel.toLowerCase().endsWith('.json')) continue;
    try {
      const text = stripBom(entry.read().toString('utf8'));
      project.files.push({ display: `${display}:${rel}`, rel, text, explicit: false });
    } catch (err) {
      project.errors.push(`Cannot read ${display}:${rel}: ${err.message}`);
    }
  }
  return project;
}

function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function toDisplay(cwd, abs) {
  const rel = path.relative(cwd, abs);
  const shown = rel && !rel.startsWith('..') ? rel : abs;
  return shown.split(path.sep).join('/');
}

function joinDisplay(base, rel) {
  return base === '.' ? rel : `${base}/${rel}`;
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}
