// kitcheck: checks Elementor templates, copied elements and template kits
// for problems before they are imported.

import { analyze, detectFormat, labelOf, walk } from './document.js';
import { loadInputs } from './load.js';
import { buildLocator, offsetToPosition } from './locate.js';
import { allRules, rules } from './rules.js';
import { resolveOptions } from './config.js';

export { allRules as rules } from './rules.js';
export { findConfig, resolveOptions, UsageError } from './config.js';

/**
 * Check files, folders and ZIP archives.
 * @param {string[]} inputs  Paths to .json files, folders or .zip files ("-" reads stdin).
 * @param {object} [options] See README: pro, target, allowHosts, knownWidgets, knownWidgetPrefixes, rules, cwd.
 */
export async function lint(inputs, options = {}) {
  const resolved = options.severities ? options : resolveOptions(options);
  const projects = await loadInputs(inputs, { cwd: options.cwd, stdin: options.stdin });
  return lintProjects(projects, resolved);
}

/**
 * Check one JSON string. Handy for editors, build scripts and tests.
 * @param {string} text
 * @param {object} [options]  Same as lint(), plus `filename`.
 */
export function lintText(text, options = {}) {
  const resolved = options.severities ? options : resolveOptions(options);
  const display = options.filename ?? 'input.json';
  const project = {
    display,
    kind: 'file',
    files: [{ display, rel: display, text, explicit: true }],
    paths: new Set([display]),
    errors: [],
  };
  return lintProjects([project], resolved);
}

function lintProjects(projects, options) {
  const files = [];
  const queue = [...projects];
  while (queue.length > 0) {
    const project = queue.shift();
    files.push(...lintProject(project, options));
    if (project.children) queue.push(...project.children);
  }
  const count = (sev) => files.reduce((n, f) => n + f.findings.filter((x) => x.severity === sev).length, 0);
  return {
    files,
    errorCount: count('error'),
    warningCount: count('warning'),
    infoCount: count('info'),
  };
}

function lintProject(project, options) {
  const results = new Map();
  const entryFor = (display, format = null) => {
    if (!results.has(display)) results.set(display, { file: display, format, findings: [], stats: null });
    return results.get(display);
  };

  const severityOf = (rule) => options.severities[rule.id] ?? rule.severity;
  const engineRule = (id) => allRules.find((r) => r.id === id);
  const push = (entry, rule, finding, locate) => {
    const severity = severityOf(rule);
    if (severity === 'off') return;
    const pos = finding.line ? { line: finding.line, column: finding.column } : locate?.(finding.pointer) ?? null;
    entry.findings.push({
      ruleId: rule.id,
      severity,
      message: finding.message,
      pointer: finding.pointer ?? '',
      element: finding.element ? labelOf(finding.element) : undefined,
      line: pos?.line,
      column: pos?.column,
    });
  };

  for (const message of project.errors) {
    push(entryFor(project.display), engineRule('input/unreadable'), { message });
  }

  const docs = [];
  for (const file of project.files) {
    let data;
    try {
      data = JSON.parse(file.text);
    } catch (err) {
      const where = parseErrorPosition(err, file.text);
      push(entryFor(file.display), engineRule('json/invalid'), {
        message: `Not valid JSON: ${cleanJsonError(err.message)}`,
        ...where,
      });
      continue;
    }
    const format = detectFormat(data, file.rel);
    if (format === 'other') {
      if (file.explicit) {
        push(entryFor(file.display, format), engineRule('format/unknown'), {
          message:
            'This is not an Elementor template, copied elements, element data or a kit manifest. Expected a "content" array, a "type": "elementor" clipboard object, or an array of elements.',
        });
      }
      continue;
    }
    const doc = { file, data, format, state: {}, locate: null };
    doc.usage = analyze(doc);
    docs.push(doc);
    entryFor(file.display, format).stats = statsOf(doc);
  }

  for (const doc of docs) {
    const entry = entryFor(doc.file.display, doc.format);
    const locate = (pointer) => (doc.locate ??= buildLocator(doc.file.text))(pointer);
    for (const rule of rules) {
      if (severityOf(rule) === 'off') continue;
      const ctx = { options, locate, report: (f) => push(entry, rule, f, locate) };
      if (rule.document) rule.document(doc, ctx);
      if (rule.element) walk(doc, (el, info) => rule.element(el, info, doc, ctx));
    }
  }

  for (const rule of rules) {
    if (!rule.project || severityOf(rule) === 'off') continue;
    const ctx = {
      options,
      report: (f) => {
        const doc = docs.find((d) => d.file.display === f.file);
        const locate = doc ? (p) => (doc.locate ??= buildLocator(doc.file.text))(p) : null;
        push(entryFor(f.file ?? project.display), rule, f, locate);
      },
    };
    rule.project(project, docs, ctx);
  }

  const order = new Map(allRules.map((r, i) => [r.id, i]));
  for (const entry of results.values()) {
    entry.findings.sort(
      (a, b) => (a.line ?? 0) - (b.line ?? 0) || (a.column ?? 0) - (b.column ?? 0) || order.get(a.ruleId) - order.get(b.ruleId),
    );
  }
  return [...results.values()];
}

function statsOf(doc) {
  return {
    elements: doc.usage.elements,
    widgets: Object.fromEntries(doc.usage.widgets),
    needsPro: doc.usage.pro.length > 0,
    addonWidgets: [...doc.usage.addons.keys()],
  };
}

function parseErrorPosition(err, text) {
  const match = /position (\d+)/.exec(err.message);
  if (match) return offsetToPosition(text, Number(match[1]));
  if (text.trim() === '') return { line: 1, column: 1 };
  return {};
}

function cleanJsonError(message) {
  return message.replace(/\s*\(line \d+ column \d+\)/, '').replace(/ in JSON at position \d+/, '');
}
