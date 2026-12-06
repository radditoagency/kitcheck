// Parses a JSON file and works out what kind of Elementor file it is.

import path from 'node:path';
import {
  classifyWidget,
  guessAddon,
  isAtomicType,
  PRO_TEMPLATE_TYPES,
} from './data/elementor.js';

/**
 * Formats kitcheck understands:
 *  - template:     a template exported from Elementor's library ({ content: [...] })
 *  - clipboard:    elements copied with Elementor's copy/paste ({ type: "elementor", elements: [...] })
 *  - element-data: the raw _elementor_data post meta (an array of elements)
 *  - kit-manifest: manifest.json from a template kit
 *  - other:        any other JSON file (site settings, package.json and so on)
 */
export function detectFormat(data, rel) {
  if (isObject(data) && Array.isArray(data.content)) return 'template';
  if (isObject(data) && data.type === 'elementor' && Array.isArray(data.elements)) return 'clipboard';
  if (Array.isArray(data) && data.length > 0 && data.every((item) => isObject(item) && 'elType' in item)) {
    return 'element-data';
  }
  if (isObject(data) && path.posix.basename(rel).toLowerCase() === 'manifest.json') return 'kit-manifest';
  return 'other';
}

export function rootsOf(doc) {
  switch (doc.format) {
    case 'template':
      return { elements: doc.data.content, pointer: '/content' };
    case 'clipboard':
      return { elements: doc.data.elements, pointer: '/elements' };
    case 'element-data':
      return { elements: doc.data, pointer: '' };
    default:
      return { elements: [], pointer: '' };
  }
}

/**
 * Visit every element depth first. Malformed values are passed to the
 * visitor too, so rules can report them.
 */
export function walk(doc, visit) {
  const { elements, pointer } = rootsOf(doc);
  const visitList = (list, base, parent, depth) => {
    list.forEach((el, index) => {
      const ptr = `${base}/${index}`;
      visit(el, { pointer: ptr, parent, depth, index });
      if (isObject(el) && Array.isArray(el.elements)) {
        visitList(el.elements, `${ptr}/elements`, el, depth + 1);
      }
    });
  };
  visitList(elements, pointer, null, 0);
}

/**
 * Collect what a document depends on. Used by the dependency, version and
 * kit rules, and included in JSON output.
 */
export function analyze(doc) {
  const usage = {
    elements: 0,
    widgets: new Map(), // widgetType -> count
    pro: [], // { pointer, reason }
    addons: new Map(), // widgetType -> { count, plugin, pointer }
    firstContainer: null,
    firstAtomic: null,
  };

  if (doc.format === 'template' && PRO_TEMPLATE_TYPES.has(doc.data.type)) {
    usage.pro.push({ pointer: '/type', reason: `the "${doc.data.type}" template type (Theme Builder)` });
  }

  walk(doc, (el, info) => {
    if (!isObject(el)) return;
    usage.elements++;
    if (el.elType === 'container' && !usage.firstContainer) usage.firstContainer = info.pointer;
    if ((isAtomicType(el.elType) || isAtomicType(el.widgetType)) && !usage.firstAtomic) {
      usage.firstAtomic = info.pointer;
    }
    if (el.elType === 'widget' && typeof el.widgetType === 'string') {
      const type = el.widgetType;
      usage.widgets.set(type, (usage.widgets.get(type) ?? 0) + 1);
      const kind = classifyWidget(type);
      if (kind === 'pro') usage.pro.push({ pointer: info.pointer, reason: `the "${type}" widget`, element: el });
      if (kind === 'addon') {
        const entry = usage.addons.get(type) ?? { count: 0, plugin: guessAddon(type), pointer: info.pointer };
        entry.count++;
        usage.addons.set(type, entry);
      }
    }
    for (const reason of proSettings(el.settings)) {
      usage.pro.push({ pointer: info.pointer, reason, element: el });
    }
  });
  return usage;
}

function proSettings(settings) {
  const reasons = [];
  if (!isObject(settings)) return reasons;
  if (isObject(settings.__dynamic__) && Object.keys(settings.__dynamic__).length > 0) {
    reasons.push(`dynamic tags (${Object.keys(settings.__dynamic__).join(', ')})`);
  }
  if (typeof settings.sticky === 'string' && settings.sticky !== '') {
    reasons.push('sticky positioning');
  }
  if (settings.motion_fx_motion_fx_scrolling === 'yes' || settings.motion_fx_motion_fx_mouse === 'yes') {
    reasons.push('motion effects');
  }
  return reasons;
}

export function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Short label for an element, such as "heading abc1234". */
export function labelOf(el) {
  if (!isObject(el)) return '';
  const type = el.elType === 'widget' ? el.widgetType : el.elType;
  return [type, el.id].filter((v) => typeof v === 'string' && v !== '').join(' ');
}
