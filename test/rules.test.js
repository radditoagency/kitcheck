import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lintText, rules } from '../src/index.js';
import { isDevHost } from '../src/rules.js';
import { column, container, ruleIds, section, template, widget } from './helpers.js';

test('a clean template has no findings', () => {
  const text = template([container([widget('heading', { title: 'Hello' }), widget('button', { text: 'Go' })])]);
  const result = lintText(text);
  assert.deepEqual(ruleIds(result), []);
  assert.equal(result.files[0].format, 'template');
  assert.equal(result.files[0].stats.elements, 3);
});

test('reports invalid JSON with a line number', () => {
  const result = lintText('{\n  "content": [\n    {"id": "a",}\n  ]\n}');
  const [finding] = result.files[0].findings;
  assert.equal(finding.ruleId, 'json/invalid');
  assert.equal(finding.line, 3);
});

test('reports files that are not Elementor files', () => {
  assert.deepEqual(ruleIds(lintText('{"name": "my-package"}')), ['format/unknown']);
});

test('detects clipboard and element data formats', () => {
  const clip = JSON.stringify({ type: 'elementor', siteurl: 'https://example.com/', elements: [widget('heading')] });
  const clipResult = lintText(clip);
  assert.equal(clipResult.files[0].format, 'clipboard');
  assert.deepEqual(ruleIds(clipResult), [], 'a copied widget may sit at the top level');

  const data = JSON.stringify([container([widget('heading')])]);
  assert.equal(lintText(data).files[0].format, 'element-data');
});

test('structure/empty', () => {
  assert.deepEqual(ruleIds(lintText(template([]))), ['structure/empty']);
});

test('structure/element and structure/widget-type', () => {
  const text = template([container(['oops', { id: 'abc1234', settings: {} }, { id: 'abc1235', elType: 'widget', settings: {} }])]);
  const ids = ruleIds(lintText(text));
  assert.ok(ids.includes('structure/element'));
  assert.equal(ids.filter((id) => id === 'structure/element').length, 2);
  assert.ok(ids.includes('structure/widget-type'));
});

test('structure/unknown-type ignores atomic types', () => {
  const text = template([container([{ id: 'abc1234', elType: 'e-div-block', settings: {}, elements: [] }, { id: 'abc1235', elType: 'slider', settings: {}, elements: [] }])]);
  const findings = lintText(text).files[0].findings.filter((f) => f.ruleId === 'structure/unknown-type');
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /"slider"/);
});

test('structure/nesting', () => {
  const text = template([
    section([column([widget('heading')]), widget('spacer')]),
    column([]),
    widget('divider'),
    container([column([])]),
  ]);
  const findings = lintText(text).files[0].findings.filter((f) => f.ruleId === 'structure/nesting');
  // spacer in section, top-level column, top-level widget, column in container
  assert.equal(findings.length, 4);
});

test('structure/nesting allows a top-level widget in a global widget template', () => {
  const text = template([widget('heading')], { type: 'widget' });
  assert.ok(!ruleIds(lintText(text, { pro: true })).includes('structure/nesting'));
});

test('structure/widget-children allows nested widgets', () => {
  const text = template([
    container([
      widget('nested-tabs', {}, { elements: [container([])] }),
      widget('heading', {}, { elements: [widget('button')] }),
    ]),
  ]);
  const findings = lintText(text).files[0].findings.filter((f) => f.ruleId === 'structure/widget-children');
  assert.equal(findings.length, 1);
  assert.equal(findings[0].element.split(' ')[0], 'heading');
});

test('structure/settings accepts an empty array', () => {
  const text = template([container([widget('heading', []), widget('heading', 'title')])]);
  assert.equal(ruleIds(lintText(text)).filter((id) => id === 'structure/settings').length, 1);
});

test('ids rules', () => {
  const a = widget('heading');
  const b = { ...widget('heading'), id: a.id };
  const c = { ...widget('heading'), id: '' };
  const d = { ...widget('heading'), id: 'has spaces!' };
  const result = lintText(template([container([a, b, c, d])]));
  const ids = ruleIds(result);
  assert.ok(ids.includes('ids/duplicate'));
  assert.ok(ids.includes('ids/missing'));
  assert.ok(ids.includes('ids/format'));
  const dup = result.files[0].findings.find((f) => f.ruleId === 'ids/duplicate');
  assert.match(dup.message, /on line \d+/);
});

test('deps/pro finds Pro widgets, template types and features, and --pro turns it off', () => {
  const text = template(
    [
      container([
        widget('form'),
        widget('woocommerce-product-title'),
        widget('heading', { __dynamic__: { title: '[elementor-tag]' } }),
        widget('image', { motion_fx_motion_fx_scrolling: 'yes' }),
        widget('heading', { sticky: 'top' }),
        widget('heading', { __dynamic__: [] }),
      ]),
    ],
    { type: 'header' },
  );
  assert.equal(ruleIds(lintText(text)).filter((id) => id === 'deps/pro').length, 6);
  assert.ok(!ruleIds(lintText(text, { pro: true })).includes('deps/pro'));
});

test('deps/addon names the likely plugin and respects known widgets', () => {
  const text = template([container([widget('eael-fancy-text'), widget('eael-fancy-text'), widget('acme-slider')])]);
  const findings = lintText(text).files[0].findings.filter((f) => f.ruleId === 'deps/addon');
  assert.equal(findings.length, 2);
  assert.match(findings[0].message, /Essential Addons/);
  assert.match(findings[0].message, /used 2 times/);
  assert.equal(
    lintText(text, { knownWidgets: ['eael-fancy-text'], knownWidgetPrefixes: ['acme-'] }).files[0].findings.length,
    0,
  );
});

test('core widgets are not reported as addons', () => {
  const text = template([container([widget('wp-widget-calendar'), widget('e-heading'), widget('text-editor')])]);
  assert.deepEqual(ruleIds(lintText(text)), []);
});

test('compat/target', () => {
  const text = template([container([widget('e-heading')])]);
  assert.deepEqual(ruleIds(lintText(text, { target: '3.5' })), ['compat/target', 'compat/target']);
  assert.deepEqual(ruleIds(lintText(text, { target: '3.30' })), ['compat/target']);
  assert.deepEqual(ruleIds(lintText(text, { target: '4.0' })), []);
  assert.deepEqual(ruleIds(lintText(text)), []);
});

test('assets/external honours allowed hosts and skips the Elementor placeholder', () => {
  const text = template([
    container([
      widget('image', { image: { id: 1, url: 'https://demo.example.com/wp-content/uploads/a.jpg' } }),
      widget('image', { image: { id: 2, url: 'https://cdn.example.net/b.webp?v=2' } }),
      widget('image', { image: { url: 'https://site.com/wp-content/plugins/elementor/assets/images/placeholder.png' } }),
      widget('button', { link: { url: 'https://example.com/contact' } }),
    ]),
  ]);
  assert.equal(ruleIds(lintText(text)).filter((id) => id === 'assets/external').length, 2);
  assert.equal(
    ruleIds(lintText(text, { allowHosts: ['example.com', 'cdn.example.net'] })).filter((id) => id === 'assets/external').length,
    0,
  );
});

test('assets/insecure and links/dev-host', () => {
  const text = template([
    container([
      widget('button', { link: { url: 'http://example.com/' } }),
      widget('button', { link: { url: 'http://localhost:8080/page' } }),
      widget('text-editor', { editor: '<p>See <a href="https://staging.client.com/x">this</a>.</p>' }),
    ]),
  ]);
  const ids = ruleIds(lintText(text));
  assert.equal(ids.filter((id) => id === 'assets/insecure').length, 1, 'dev hosts are reported once, as dev hosts');
  assert.equal(ids.filter((id) => id === 'links/dev-host').length, 2);
});

test('isDevHost', () => {
  for (const host of ['localhost', '127.0.0.1', '192.168.1.20', '10.0.0.5', '172.20.1.1', 'mysite.local', 'mysite.test', 'staging.client.com']) {
    assert.ok(isDevHost(host), host);
  }
  for (const host of ['example.com', 'staging.com', '172.40.1.1', 'testing.com', 'local.example.com']) {
    assert.ok(!isDevHost(host), host);
  }
});

test('security/script', () => {
  const text = template([
    container([
      widget('html', { html: '<script>alert(1)</script><img src=x onerror="steal()">' }),
      widget('button', { link: { url: 'javascript:void(0)' } }),
      widget('text-editor', { editor: '<p>Our online store</p>' }),
    ]),
  ]);
  assert.equal(ruleIds(lintText(text)).filter((id) => id === 'security/script').length, 3);
});

test('meta rules only apply to library exports', () => {
  assert.deepEqual(ruleIds(lintText(template([container([widget('heading')])], { title: '', type: 'banana' }))), ['meta/title', 'meta/type']);
  const noVersion = JSON.stringify({ content: [container([widget('heading')])] });
  assert.deepEqual(ruleIds(lintText(noVersion)), []);
});

test('rule severities can be changed or turned off', () => {
  const text = template([container([widget('heading', { title: 'http://example.com/a' })])]);
  const warn = lintText(text).files[0].findings.find((f) => f.ruleId === 'assets/insecure');
  assert.equal(warn.severity, 'warning');
  const err = lintText(text, { rules: { 'assets/insecure': 'error' } });
  assert.equal(err.errorCount, 1);
  assert.equal(lintText(text, { rules: { 'assets/insecure': 'off' } }).files[0].findings.length, 0);
  assert.throws(() => lintText(text, { rules: { 'no/such-rule': 'off' } }), /Unknown rule/);
  assert.throws(() => lintText(text, { rules: { 'assets/insecure': 'loud' } }), /severity/);
});

test('findings carry line numbers and are sorted by position', () => {
  const text = template([container([widget('form'), widget('eael-x'), { ...widget('heading'), id: '' }])]);
  const lines = lintText(text).files[0].findings.map((f) => f.line);
  assert.ok(lines.every((n) => Number.isInteger(n)));
  assert.deepEqual(lines, [...lines].sort((a, b) => a - b));
});

test('every rule has an id, severity and description', () => {
  const seen = new Set();
  for (const rule of rules) {
    assert.match(rule.id, /^[a-z]+\/[a-z-]+$/);
    assert.ok(['error', 'warning', 'info'].includes(rule.severity));
    assert.ok(rule.description.length > 10);
    assert.ok(!seen.has(rule.id), `duplicate rule ${rule.id}`);
    seen.add(rule.id);
  }
});
