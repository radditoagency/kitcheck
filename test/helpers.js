import { deflateRawSync } from 'node:zlib';

let counter = 0;
const nextId = () => (0x1000000 + ++counter).toString(16).slice(1);

export function widget(widgetType, settings = {}, extra = {}) {
  return { id: nextId(), elType: 'widget', widgetType, settings, elements: [], ...extra };
}

export function container(elements = [], settings = {}, extra = {}) {
  return { id: nextId(), elType: 'container', settings, elements, ...extra };
}

export function section(columns, extra = {}) {
  return { id: nextId(), elType: 'section', settings: {}, elements: columns, ...extra };
}

export function column(elements = [], extra = {}) {
  return { id: nextId(), elType: 'column', settings: { _column_size: 100 }, elements, ...extra };
}

export function template(content, extra = {}) {
  return JSON.stringify({ version: '0.4', title: 'Test', type: 'page', page_settings: [], content, ...extra }, null, 2);
}

export function ruleIds(result) {
  return result.files.flatMap((f) => f.findings.map((x) => x.ruleId));
}

/** Build a ZIP file in memory. Entries ending in ".deflate" are compressed. */
export function makeZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const raw = Buffer.from(content);
    const deflate = raw.length > 64;
    const data = deflate ? deflateRawSync(raw) : raw;
    const nameBuf = Buffer.from(name, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(0, 14); // CRC is not checked by the reader
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt16LE(deflate ? 8 : 0, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, end]);
}
