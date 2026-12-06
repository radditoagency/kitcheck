// The rules kitcheck runs. Each rule has an id, a default severity, a short
// description, and one or more hooks:
//
//   document(doc, ctx)          runs once per Elementor file
//   element(el, info, doc, ctx) runs for every element in a file
//   project(project, docs, ctx) runs once per folder, ZIP or file
//
// Hooks call ctx.report({ message, pointer?, element?, file? }).

import path from 'node:path';
import {
  canHaveChildren,
  CLASSIC_EL_TYPES,
  classifyWidget,
  isAtomicType,
  MIN_VERSIONS,
  TEMPLATE_TYPES,
} from './data/elementor.js';
import { isObject } from './document.js';
import { compareVersions } from './version.js';

const ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
const URL_PATTERN = /\bhttps?:\/\/[^\s"'<>()\\]+/gi;
const MEDIA_PATTERN =
  /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?|mp4|webm|mov|ogv|mp3|wav|m4a|ogg|woff2?|ttf|otf|eot|json|lottie|pdf)([?#]|$)/i;
const PLACEHOLDER_PATTERN = /\/elementor\/assets\/images\/placeholder/i;
const DEV_TLDS = ['localhost', 'local', 'test', 'lan', 'internal', 'invalid'];
const DEV_LABELS = new Set(['staging', 'stage']);

export const rules = [
  {
    id: 'structure/empty',
    severity: 'warning',
    description: 'The file has no elements, so importing it creates an empty template.',
    document(doc, ctx) {
      if (doc.usage.elements === 0 && doc.format !== 'kit-manifest') {
        ctx.report({ message: 'This file has no elements. Importing it creates an empty template.' });
      }
    },
  },
  {
    id: 'structure/element',
    severity: 'error',
    description: 'Every element must be an object with an elType, and "elements" must be an array.',
    element(el, info, doc, ctx) {
      if (!isObject(el)) {
        ctx.report({ pointer: info.pointer, message: `Expected an element object but found ${describe(el)}.` });
        return;
      }
      if (typeof el.elType !== 'string' || el.elType === '') {
        ctx.report({ pointer: info.pointer, element: el, message: 'This element has no "elType", so Elementor cannot render it.' });
      }
      if ('elements' in el && !Array.isArray(el.elements)) {
        ctx.report({
          pointer: `${info.pointer}/elements`,
          element: el,
          message: `"elements" must be an array but is ${describe(el.elements)}.`,
        });
      }
    },
  },
  {
    id: 'structure/unknown-type',
    severity: 'warning',
    description: 'The element type is not one Elementor uses.',
    element(el, info, doc, ctx) {
      if (!isObject(el) || typeof el.elType !== 'string' || el.elType === '') return;
      if (CLASSIC_EL_TYPES.has(el.elType) || isAtomicType(el.elType)) return;
      ctx.report({
        pointer: info.pointer,
        element: el,
        message: `"${el.elType}" is not an Elementor element type. Expected section, column, container, widget or an atomic "e-" type.`,
      });
    },
  },
  {
    id: 'structure/widget-type',
    severity: 'error',
    description: 'Widgets must say which widget they are.',
    element(el, info, doc, ctx) {
      if (!isObject(el) || el.elType !== 'widget') return;
      if (typeof el.widgetType !== 'string' || el.widgetType === '') {
        ctx.report({ pointer: info.pointer, element: el, message: 'This widget has no "widgetType", so Elementor cannot render it.' });
      }
    },
  },
  {
    id: 'structure/nesting',
    severity: 'error',
    description: 'Sections hold columns, columns sit inside sections, and pages start with sections or containers.',
    element(el, info, doc, ctx) {
      if (!isObject(el)) return;
      const parentType = isObject(info.parent) ? info.parent.elType : null;
      if (el.elType === 'column' && parentType !== 'section') {
        ctx.report({
          pointer: info.pointer,
          element: el,
          message: parentType
            ? `A column is inside a ${parentType}. Columns can only sit inside sections.`
            : 'A column is at the top level. Columns can only sit inside sections.',
        });
      }
      if (parentType === 'section' && el.elType !== 'column') {
        ctx.report({
          pointer: info.pointer,
          element: el,
          message: `A section contains a ${el.elType ?? 'element without an elType'}. Sections can only contain columns.`,
        });
      }
      if (
        info.parent === null &&
        el.elType === 'widget' &&
        doc.format !== 'clipboard' &&
        !(doc.format === 'template' && doc.data.type === 'widget')
      ) {
        ctx.report({
          pointer: info.pointer,
          element: el,
          message: 'A widget is at the top level. Put it inside a section or container.',
        });
      }
    },
  },
  {
    id: 'structure/widget-children',
    severity: 'warning',
    description: 'Only nested widgets (such as nested tabs) can contain other elements.',
    element(el, info, doc, ctx) {
      if (!isObject(el) || el.elType !== 'widget' || typeof el.widgetType !== 'string') return;
      if (!Array.isArray(el.elements) || el.elements.length === 0) return;
      if (canHaveChildren(el.widgetType) || classifyWidget(el.widgetType) === 'addon') return;
      ctx.report({
        pointer: `${info.pointer}/elements`,
        element: el,
        message: `The "${el.widgetType}" widget has ${el.elements.length} child element(s). Elementor ignores children of this widget.`,
      });
    },
  },
  {
    id: 'structure/settings',
    severity: 'error',
    description: '"settings" must be an object.',
    element(el, info, doc, ctx) {
      if (!isObject(el) || !('settings' in el)) return;
      const s = el.settings;
      // PHP exports an empty settings object as an empty array.
      if (isObject(s) || (Array.isArray(s) && s.length === 0)) return;
      ctx.report({
        pointer: `${info.pointer}/settings`,
        element: el,
        message: `"settings" must be an object but is ${describe(s)}.`,
      });
    },
  },
  {
    id: 'ids/missing',
    severity: 'error',
    description: 'Every element needs an id.',
    element(el, info, doc, ctx) {
      if (!isObject(el)) return;
      if (el.id === undefined || el.id === null || el.id === '') {
        ctx.report({ pointer: info.pointer, element: el, message: 'This element has no "id". Elementor needs one to edit and style it.' });
      }
    },
  },
  {
    id: 'ids/duplicate',
    severity: 'error',
    description: 'Element ids must be unique within a file.',
    element(el, info, doc, ctx) {
      if (!isObject(el) || typeof el.id !== 'string' || el.id === '') return;
      const seen = (doc.state.ids ??= new Map());
      if (seen.has(el.id)) {
        ctx.report({
          pointer: info.pointer,
          element: el,
          message: `The id "${el.id}" is also used ${where(ctx, seen.get(el.id))}. Duplicate ids make styles and edits apply to the wrong element.`,
        });
      } else {
        seen.set(el.id, info.pointer);
      }
    },
  },
  {
    id: 'ids/format',
    severity: 'warning',
    description: 'Element ids should be short strings of letters and numbers, like the ones Elementor creates.',
    element(el, info, doc, ctx) {
      if (!isObject(el) || el.id === undefined || el.id === null || el.id === '') return;
      if (typeof el.id === 'string' && ID_PATTERN.test(el.id)) return;
      ctx.report({
        pointer: `${info.pointer}/id`,
        element: el,
        message: `The id ${JSON.stringify(el.id)} does not look like an Elementor id. Elementor uses short strings such as "3f2a9c1", and odd ids can break CSS selectors.`,
      });
    },
  },
  {
    id: 'deps/pro',
    severity: 'warning',
    description: 'The file uses Elementor Pro features. Turn this rule off with --pro when the site has Pro.',
    document(doc, ctx) {
      if (ctx.options.pro) return;
      for (const use of doc.usage.pro) {
        ctx.report({
          pointer: use.pointer,
          element: use.element,
          message: `Needs Elementor Pro: uses ${use.reason}. Without Pro this part will not work. Pass --pro if the site has Pro.`,
        });
      }
    },
  },
  {
    id: 'deps/addon',
    severity: 'warning',
    description: 'The file uses widgets from other plugins, which must be installed on the site.',
    document(doc, ctx) {
      for (const [type, entry] of doc.usage.addons) {
        if (ctx.options.knownWidgets.has(type)) continue;
        if (ctx.options.knownPrefixes.some((p) => type.startsWith(p))) continue;
        const source = entry.plugin ? `It probably comes from ${entry.plugin}` : 'It probably comes from an addon plugin';
        const times = entry.count > 1 ? ` (used ${entry.count} times)` : '';
        ctx.report({
          pointer: entry.pointer,
          message: `"${type}" is not an Elementor or Elementor Pro widget${times}. ${source}, which must be active on the site or the widget will not render.`,
        });
      }
    },
  },
  {
    id: 'compat/target',
    severity: 'error',
    description: 'The file uses features newer than the Elementor version given with --target.',
    document(doc, ctx) {
      const target = ctx.options.target;
      if (!target) return;
      const checks = [
        [doc.usage.firstContainer, MIN_VERSIONS.container, 'Flexbox containers'],
        [doc.usage.firstAtomic, MIN_VERSIONS.atomic, 'Atomic (Elementor 4) elements'],
      ];
      for (const [pointer, min, feature] of checks) {
        if (pointer && compareVersions(target, min) < 0) {
          ctx.report({ pointer, message: `${feature} need Elementor ${min} or newer, but the target is ${target}.` });
        }
      }
    },
  },
  {
    id: 'assets/external',
    severity: 'warning',
    description: 'Images and other media load from a site that is not in the allowed hosts.',
    element(el, info, doc, ctx) {
      for (const hit of urlsIn(el, info.pointer)) {
        if (!hit.media || hit.placeholder || hit.devHost) continue;
        if (hostAllowed(hit.host, ctx.options.allowHosts)) continue;
        ctx.report({
          pointer: hit.pointer,
          element: el,
          message: `Media loads from ${hit.host} (${shorten(hit.url)}). Elementor downloads it during import, so it will be missing if that site goes offline or blocks the request. Bundle the file or add the host with --allow-host.`,
        });
      }
    },
  },
  {
    id: 'assets/insecure',
    severity: 'warning',
    description: 'A URL uses http:// instead of https://.',
    element(el, info, doc, ctx) {
      for (const hit of urlsIn(el, info.pointer)) {
        if (!hit.url.toLowerCase().startsWith('http://') || hit.devHost) continue;
        ctx.report({
          pointer: hit.pointer,
          element: el,
          message: `${shorten(hit.url)} uses http://. Browsers block or warn about insecure content on https sites.`,
        });
      }
    },
  },
  {
    id: 'links/dev-host',
    severity: 'warning',
    description: 'A URL points at a local or staging site.',
    element(el, info, doc, ctx) {
      for (const hit of urlsIn(el, info.pointer)) {
        if (!hit.devHost) continue;
        ctx.report({
          pointer: hit.pointer,
          element: el,
          message: `${shorten(hit.url)} points at a local or staging site (${hit.host}), which will not work for anyone else.`,
        });
      }
    },
  },
  {
    id: 'security/script',
    severity: 'warning',
    description: 'Settings contain JavaScript (script tags, inline event handlers or javascript: links).',
    element(el, info, doc, ctx) {
      if (!isObject(el)) return;
      const found = new Map();
      forEachString(el.settings, `${info.pointer}/settings`, (value, pointer) => {
        if (/<script\b/i.test(value) && !found.has('a <script> tag')) found.set('a <script> tag', pointer);
        if (/<[a-z][^>]*\son[a-z]+\s*=/i.test(value) && !found.has('an inline event handler')) found.set('an inline event handler', pointer);
        if (/^\s*javascript:/i.test(value) || /=\s*["']?\s*javascript:/i.test(value)) {
          if (!found.has('a javascript: link')) found.set('a javascript: link', pointer);
        }
      });
      for (const [what, pointer] of found) {
        ctx.report({
          pointer,
          element: el,
          message: `Contains ${what}. Check that it is meant to be there: scripts in templates run for every visitor.`,
        });
      }
    },
  },
  {
    id: 'meta/title',
    severity: 'warning',
    description: 'Library templates should have a title.',
    document(doc, ctx) {
      if (doc.format !== 'template' || !('version' in doc.data)) return;
      if (typeof doc.data.title !== 'string' || doc.data.title.trim() === '') {
        ctx.report({ pointer: '/title', message: 'The template has no title, so it imports as "(no title)".' });
      }
    },
  },
  {
    id: 'meta/type',
    severity: 'warning',
    description: 'Library templates should have a template type Elementor knows.',
    document(doc, ctx) {
      if (doc.format !== 'template' || !('version' in doc.data)) return;
      const type = doc.data.type;
      if (typeof type !== 'string' || type === '') {
        ctx.report({ pointer: '/type', message: 'The template has no "type". Elementor uses it to decide where the template can be used.' });
      } else if (!TEMPLATE_TYPES.has(type)) {
        ctx.report({ pointer: '/type', message: `"${type}" is not a template type Elementor knows. Elementor may reject the import.` });
      }
    },
  },
  {
    id: 'kit/missing-file',
    severity: 'error',
    description: 'A kit manifest lists a template file that is not in the kit.',
    project(project, docs, ctx) {
      for (const manifest of docs.filter((d) => d.format === 'kit-manifest')) {
        eachManifestTemplate(manifest, (entry, index, dir) => {
          if (typeof entry.source !== 'string' || entry.source === '') return;
          const target = path.posix.normalize(path.posix.join(dir, entry.source));
          if (!project.paths.has(target)) {
            ctx.report({
              file: manifest.file.display,
              pointer: `/templates/${index}/source`,
              message: `The manifest lists "${entry.source}", but that file is not in the kit.`,
            });
          }
        });
      }
    },
  },
  {
    id: 'kit/screenshot',
    severity: 'warning',
    description: 'A kit manifest lists a screenshot that is not in the kit.',
    project(project, docs, ctx) {
      for (const manifest of docs.filter((d) => d.format === 'kit-manifest')) {
        eachManifestTemplate(manifest, (entry, index, dir) => {
          if (typeof entry.screenshot !== 'string' || entry.screenshot === '') return;
          if (/^https?:\/\//i.test(entry.screenshot)) return;
          const target = path.posix.normalize(path.posix.join(dir, entry.screenshot));
          if (!project.paths.has(target)) {
            ctx.report({
              file: manifest.file.display,
              pointer: `/templates/${index}/screenshot`,
              message: `The manifest lists the screenshot "${entry.screenshot}", but that file is not in the kit.`,
            });
          }
        });
      }
    },
  },
  {
    id: 'kit/plugins',
    severity: 'warning',
    description: "A kit manifest's plugin list leaves out plugins its templates need.",
    project(project, docs, ctx) {
      const manifest = docs.find((d) => d.format === 'kit-manifest' && pluginList(d.data));
      if (!manifest) return;
      const plugins = pluginList(manifest.data);
      const pointer = Array.isArray(manifest.data.required_plugins) ? '/required_plugins' : '/plugins';
      const text = JSON.stringify(plugins).toLowerCase();
      const templates = docs.filter((d) => d.format !== 'kit-manifest');

      const proUsers = templates.filter((d) => d.usage.pro.length > 0);
      if (proUsers.length > 0 && !/elementor[\s_-]*pro/.test(text)) {
        ctx.report({
          file: manifest.file.display,
          pointer,
          message: `${proUsers.length} template(s) use Elementor Pro features, but the manifest does not list Elementor Pro as a required plugin.`,
        });
      }

      const addonTypes = new Set(templates.flatMap((d) => [...d.usage.addons.keys()]));
      const others = plugins.filter((p) => !/elementor/i.test(JSON.stringify(p)) || /addon|kit|jet|essential|premium|happy|plus/i.test(JSON.stringify(p)));
      if (addonTypes.size > 0 && others.length === 0) {
        ctx.report({
          file: manifest.file.display,
          pointer,
          message: `Templates use widgets from other plugins (${[...addonTypes].slice(0, 5).join(', ')}${addonTypes.size > 5 ? ', ...' : ''}), but the manifest lists no plugins besides Elementor.`,
        });
      }
    },
  },
];

/** Rules that do not come from a hook, reported by the engine itself. */
export const engineRules = [
  { id: 'json/invalid', severity: 'error', description: 'The file is not valid JSON.' },
  {
    id: 'format/unknown',
    severity: 'error',
    description: 'A file named on the command line is not an Elementor template, copied elements, element data or kit manifest.',
  },
  { id: 'input/unreadable', severity: 'error', description: 'A file, folder or ZIP could not be read.' },
];

export const allRules = [...engineRules, ...rules];

// ---------------------------------------------------------------------------
// Helpers

function where(ctx, pointer) {
  const pos = ctx.locate?.(pointer);
  return pos ? `on line ${pos.line}` : `at ${pointer}`;
}

function eachManifestTemplate(manifest, fn) {
  const list = manifest.data.templates;
  if (!Array.isArray(list)) return; // Elementor's own kits key templates by id; nothing to check.
  const dir = path.posix.dirname(manifest.file.rel);
  list.forEach((entry, index) => {
    if (isObject(entry)) fn(entry, index, dir === '.' ? '' : dir);
  });
}

function pluginList(data) {
  if (Array.isArray(data.required_plugins)) return data.required_plugins;
  if (Array.isArray(data.plugins)) return data.plugins;
  return null;
}

function urlsIn(el, pointer) {
  if (!isObject(el)) return [];
  const hits = [];
  forEachString(el.settings, `${pointer}/settings`, (value, ptr) => {
    for (const match of value.matchAll(URL_PATTERN)) {
      const url = match[0].replace(/[.,;:!?]+$/, '');
      let host;
      try {
        host = new URL(url).hostname.toLowerCase();
      } catch {
        continue;
      }
      hits.push({
        url,
        host,
        pointer: ptr,
        media: MEDIA_PATTERN.test(new URL(url).pathname) || /\/wp-content\/uploads\//i.test(url),
        placeholder: PLACEHOLDER_PATTERN.test(url),
        devHost: isDevHost(host),
      });
    }
  });
  return hits;
}

function forEachString(value, pointer, fn) {
  if (typeof value === 'string') {
    fn(value, pointer);
  } else if (Array.isArray(value)) {
    value.forEach((item, i) => forEachString(item, `${pointer}/${i}`, fn));
  } else if (isObject(value)) {
    for (const [key, item] of Object.entries(value)) {
      forEachString(item, `${pointer}/${escapePointer(key)}`, fn);
    }
  }
}

function escapePointer(key) {
  return key.replaceAll('~', '~0').replaceAll('/', '~1');
}

export function isDevHost(host) {
  const h = host.replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '0.0.0.0' || h === '::1') return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  const labels = h.split('.');
  if (labels.length > 1 && DEV_TLDS.includes(labels[labels.length - 1])) return true;
  if (labels.length > 2 && DEV_LABELS.has(labels[0])) return true;
  return false;
}

function hostAllowed(host, allowHosts) {
  for (const allowed of allowHosts) {
    if (host === allowed || host.endsWith(`.${allowed}`)) return true;
  }
  return false;
}

function shorten(url) {
  return url.length > 80 ? `${url.slice(0, 77)}...` : url;
}

function describe(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  if (typeof value === 'object') return 'an object';
  return `a ${typeof value} (${JSON.stringify(value).slice(0, 40)})`;
}
