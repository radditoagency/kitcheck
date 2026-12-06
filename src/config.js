// Loads .kitcheckrc.json (or the "kitcheck" key in package.json) and merges
// it with options passed in code or on the command line.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { allRules } from './rules.js';
import { isVersion } from './version.js';

export const CONFIG_FILES = ['.kitcheckrc.json', '.kitcheckrc', 'kitcheck.config.json'];
const SEVERITIES = new Set(['off', 'info', 'warning', 'error']);

/**
 * Look for a config file in `cwd` and its parent folders.
 * @returns {Promise<{ path: string, config: object } | null>}
 */
export async function findConfig(cwd) {
  let dir = path.resolve(cwd);
  for (;;) {
    for (const name of CONFIG_FILES) {
      const file = path.join(dir, name);
      const text = await readFile(file, 'utf8').catch(() => null);
      if (text !== null) return { path: file, config: parseConfig(text, file) };
    }
    const pkgText = await readFile(path.join(dir, 'package.json'), 'utf8').catch(() => null);
    if (pkgText !== null) {
      try {
        const pkg = JSON.parse(pkgText);
        if (pkg && typeof pkg.kitcheck === 'object') {
          return { path: path.join(dir, 'package.json'), config: pkg.kitcheck };
        }
      } catch {
        // Not our file to complain about.
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export async function loadConfigFile(file) {
  const text = await readFile(file, 'utf8');
  return parseConfig(text, file);
}

function parseConfig(text, file) {
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new UsageError(`Cannot parse ${file}: ${err.message}`);
  }
}

/**
 * Turn user options into the shape the engine uses.
 * Later sources win: defaults, then config file, then explicit options.
 */
export function resolveOptions(...sources) {
  const merged = { pro: false, target: null, allowHosts: [], knownWidgets: [], knownWidgetPrefixes: [], rules: {} };
  for (const src of sources) {
    if (!src) continue;
    if (src.pro !== undefined) merged.pro = Boolean(src.pro);
    if (src.target !== undefined && src.target !== null) merged.target = String(src.target);
    for (const key of ['allowHosts', 'knownWidgets', 'knownWidgetPrefixes']) {
      if (src[key] !== undefined) {
        if (!Array.isArray(src[key])) throw new UsageError(`"${key}" must be an array of strings`);
        merged[key].push(...src[key].map(String));
      }
    }
    if (src.rules !== undefined) {
      if (typeof src.rules !== 'object' || src.rules === null) throw new UsageError('"rules" must be an object');
      Object.assign(merged.rules, src.rules);
    }
  }

  if (merged.target !== null && !isVersion(merged.target)) {
    throw new UsageError(`"${merged.target}" is not a version number. Use something like 3.21 or 3.21.4.`);
  }

  const known = new Set(allRules.map((r) => r.id));
  const severities = {};
  for (const [id, value] of Object.entries(merged.rules)) {
    const severity = value === 'warn' ? 'warning' : value;
    if (!known.has(id)) throw new UsageError(`Unknown rule "${id}". Run kitcheck --list-rules to see them all.`);
    if (!SEVERITIES.has(severity)) {
      throw new UsageError(`Rule "${id}" has severity "${value}". Use off, info, warning or error.`);
    }
    severities[id] = severity;
  }

  return {
    pro: merged.pro,
    target: merged.target,
    allowHosts: new Set(merged.allowHosts.map((h) => h.toLowerCase().replace(/^\*\./, ''))),
    knownWidgets: new Set(merged.knownWidgets),
    knownPrefixes: merged.knownWidgetPrefixes,
    severities,
  };
}

export class UsageError extends Error {}
