// Minimal ZIP reader with no dependencies. Supports the "stored" and
// "deflate" methods, which covers ZIP files made by Elementor, Envato kit
// tools, macOS, Windows and the zip command. ZIP64 archives are not supported.

import { inflateRawSync } from 'node:zlib';

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

/**
 * Read every file entry in a ZIP archive.
 * @param {Buffer} buffer
 * @returns {{ name: string, read: () => Buffer }[]}
 */
export function readZip(buffer) {
  const eocd = findEndOfCentralDirectory(buffer);
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);

  if (count === 0xffff || offset === 0xffffffff) {
    throw new Error('ZIP64 archives are not supported');
  }

  const entries = [];
  for (let i = 0; i < count; i++) {
    if (buffer.readUInt32LE(offset) !== CENTRAL_SIGNATURE) {
      throw new Error('Corrupt ZIP central directory');
    }
    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const nameBytes = buffer.subarray(offset + 46, offset + 46 + nameLength);
    // Bit 11 means the name is UTF-8. Older tools use CP437, which matches
    // ASCII for the file names templates use.
    const name = nameBytes.toString(flags & 0x800 ? 'utf8' : 'latin1');
    offset += 46 + nameLength + extraLength + commentLength;

    if (name.endsWith('/')) continue; // directory entry

    entries.push({
      name,
      read: () => readEntry(buffer, localOffset, method, compressedSize, flags, name),
    });
  }
  return entries;
}

function findEndOfCentralDirectory(buffer) {
  // The EOCD record is at least 22 bytes and may be followed by a comment
  // of up to 65535 bytes.
  const min = Math.max(0, buffer.length - 22 - 0xffff);
  for (let i = buffer.length - 22; i >= min; i--) {
    if (buffer.readUInt32LE(i) === EOCD_SIGNATURE) return i;
  }
  throw new Error('Not a ZIP file (no end of central directory record)');
}

function readEntry(buffer, localOffset, method, compressedSize, flags, name) {
  if (flags & 0x1) throw new Error(`${name} is encrypted`);
  if (buffer.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) {
    throw new Error(`Corrupt ZIP entry: ${name}`);
  }
  const nameLength = buffer.readUInt16LE(localOffset + 26);
  const extraLength = buffer.readUInt16LE(localOffset + 28);
  const start = localOffset + 30 + nameLength + extraLength;
  const data = buffer.subarray(start, start + compressedSize);

  if (method === 0) return Buffer.from(data);
  if (method === 8) return inflateRawSync(data);
  throw new Error(`${name} uses unsupported compression method ${method}`);
}
