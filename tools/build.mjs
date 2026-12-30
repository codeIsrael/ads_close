// Monta dist/ads_close.zip e dist/SHA256SUMS.txt.
// Uso: node tools/build.mjs [versão]   (sem versão, usa a do manifest.json)
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

const NAME = 'ads_close';
const FILES = ['manifest.json', 'src', 'icons', 'LICENSE'];
const root = fileURLToPath(new URL('..', import.meta.url));
const dist = path.join(root, 'dist');
const folder = path.join(dist, NAME);

const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
const version = process.argv[2] ?? manifest.version;
// O Chromium aceita no máximo 65535 em cada parte.
if (!/^(0|[1-9]\d*)(\.(0|[1-9]\d*)){2}$/.test(version) ||
    version.split('.').some((part) => Number(part) > 65535)) {
  throw new Error(`Versão inválida: ${JSON.stringify(version)} (use X.Y.Z)`);
}

await rm(dist, { recursive: true, force: true });
await mkdir(folder, { recursive: true });
for (const file of FILES) {
  await cp(path.join(root, file), path.join(folder, file), { recursive: true });
}
manifest.version = version;
await writeFile(path.join(folder, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

/** Zip com data fixa e ordem estável: o mesmo código gera sempre os mesmos bytes. */
function zip(entries) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBytes = Buffer.from(name);
    const packed = deflateRawSync(data, { level: 9 });
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0); // versão necessária
    common.writeUInt16LE(0x0800, 2); // nomes em UTF-8
    common.writeUInt16LE(8, 4); // deflate
    common.writeUInt16LE(0x21, 8); // 1980-01-01
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(nameBytes.length, 22);
    locals.push(Buffer.from('PK\x03\x04', 'latin1'), common, nameBytes, packed);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, tail, nameBytes);
    offset += 30 + nameBytes.length + packed.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const files = (await readdir(folder, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => path.join(entry.parentPath, entry.name))
  .sort();
const archive = zip(await Promise.all(files.map(async (file) => ({
  name: path.relative(dist, file).replaceAll(path.sep, '/'),
  data: await readFile(file),
}))));

await writeFile(path.join(dist, `${NAME}.zip`), archive);
const hash = createHash('sha256').update(archive).digest('hex');
await writeFile(path.join(dist, 'SHA256SUMS.txt'), `${hash}  ${NAME}.zip\n`);
console.log(`${NAME}.zip ${version}: ${files.length} arquivos, ${archive.length} bytes, ${hash}`);
