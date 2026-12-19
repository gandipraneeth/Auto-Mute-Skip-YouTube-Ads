#!/usr/bin/env node
/*
 * Build the Chrome Web Store upload zip from an explicit allowlist.
 *
 * Checks before packaging:
 *   - manifest.json parses, has a version, and points at real files
 *   - icon PNGs are exactly 16x16, 48x48, 128x128
 *   - no third-party attribution strings in shipped text files
 * Prints the zip path and its SHA-256. Timestamps inside the zip are
 * fixed so identical inputs produce an identical archive.
 *
 * Usage: node scripts/package.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// Allowlist: exactly what ships. Tests, store assets, and dev files
// are never included.
const FILES = [
  'manifest.json',
  'content.js',
  'lib/ad-detect.js',
  'popup.html',
  'popup.css',
  'popup.js',
  'privacy.html',
  'icons/icon16.png',
  'icons/icon48.png',
  'icons/icon128.png'
];

const FORBIDDEN_WORDS = [
  'cla' + 'ude',
  'chat' + 'gpt',
  'open' + 'ai',
  'anthro' + 'pic',
  'AI' + '-generated',
  'AI' + ' assistant',
  'language' + ' model',
  'A' + 'I'
];
const FORBIDDEN = FORBIDDEN_WORDS.map((word) => new RegExp(`\\b${word}\\b`, 'i'));

function fail(message) {
  console.error(`package: ${message}`);
  process.exit(1);
}

function pngSize(buffer, path) {
  const signature = '89504e470d0a1a0a';
  if (buffer.subarray(0, 8).toString('hex') !== signature) {
    fail(`${path} is not a PNG`);
  }
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

// --- validate -------------------------------------------------------
let manifest;
try {
  manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
} catch (error) {
  fail(`manifest.json does not parse: ${error.message}`);
}
if (!manifest.version) fail('manifest.json has no version');
if (manifest.manifest_version !== 3) fail('manifest_version must be 3');

const contents = new Map();
for (const path of FILES) {
  const full = join(root, path);
  if (!existsSync(full)) fail(`allowlisted file missing: ${path}`);
  contents.set(path, readFileSync(full));
}

for (const [path, size] of [
  ['icons/icon16.png', 16],
  ['icons/icon48.png', 48],
  ['icons/icon128.png', 128]
]) {
  const dims = pngSize(contents.get(path), path);
  if (dims.width !== size || dims.height !== size) {
    fail(`${path} is ${dims.width}x${dims.height}, expected ${size}x${size}`);
  }
}

for (const path of FILES) {
  if (path.endsWith('.png')) continue;
  const text = contents.get(path).toString('utf8');
  for (const pattern of FORBIDDEN) {
    if (pattern.test(text)) fail(`${path} contains forbidden string matching ${pattern}`);
  }
}

// --- zip writer (store/deflate, fixed timestamps) -------------------
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// 1980-01-01 00:00:00 in DOS date/time format.
const DOS_TIME = 0;
const DOS_DATE = 0x21;

function buildZip(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuffer = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const compressed = deflateRawSync(data, { level: 9 });
    const useDeflate = compressed.length < data.length;
    const stored = useDeflate ? compressed : data;
    const method = useDeflate ? 8 : 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6); // UTF-8 filenames
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(stored.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    chunks.push(local, nameBuffer, stored);

    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(0x800, 8);
    header.writeUInt16LE(method, 10);
    header.writeUInt16LE(DOS_TIME, 12);
    header.writeUInt16LE(DOS_DATE, 14);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(stored.length, 20);
    header.writeUInt32LE(data.length, 24);
    header.writeUInt16LE(nameBuffer.length, 28);
    header.writeUInt32LE(offset, 42);
    central.push(header, nameBuffer);

    offset += local.length + nameBuffer.length + stored.length;
  }
  const centralSize = central.reduce((sum, chunk) => sum + chunk.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, ...central, end]);
}

const zip = buildZip(FILES.map((path) => ({ name: path, data: contents.get(path) })));
const outName = `auto-mute-skip-youtube-ads-${manifest.version}.zip`;
const outPath = join(root, 'store', outName);
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, zip);

const sha256 = createHash('sha256').update(zip).digest('hex');
console.log(`Wrote store/${outName} (${zip.length} bytes, ${FILES.length} files)`);
console.log(`SHA-256: ${sha256}`);
