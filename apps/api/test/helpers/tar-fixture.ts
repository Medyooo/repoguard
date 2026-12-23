import { gzipSync } from 'node:zlib';

export type TarType = 'file' | 'dir' | 'symlink' | 'hardlink' | 'pax';
const TYPEFLAG: Record<TarType, string> = {
  file: '0',
  dir: '5',
  symlink: '2',
  hardlink: '1',
  pax: 'x',
};

function field(value: string, length: number): Buffer {
  const buf = Buffer.alloc(length);
  buf.write(value, 0, 'utf8');
  return buf;
}
const octal = (n: number, length: number): string =>
  n.toString(8).padStart(length - 1, '0') + '\0';

/** Construit une entrée tar brute (en-tête 512 o + contenu aligné sur 512 o). */
export function tarEntry(
  name: string,
  content = '',
  type: TarType = 'file',
  linkname = '',
): Buffer {
  const body =
    type === 'file' || type === 'pax' ? Buffer.from(content) : Buffer.alloc(0);
  const header = Buffer.alloc(512);
  field(name, 100).copy(header, 0);
  field(octal(type === 'dir' ? 0o755 : 0o644, 8), 8).copy(header, 100);
  field(octal(0, 8), 8).copy(header, 108);
  field(octal(0, 8), 8).copy(header, 116);
  field(octal(body.length, 12), 12).copy(header, 124);
  field(octal(0, 12), 12).copy(header, 136);
  header.fill(0x20, 148, 156); // le checksum se calcule avec des espaces
  header.write(TYPEFLAG[type], 156, 'ascii');
  field(linkname, 100).copy(header, 157);
  header.write('ustar\0', 257, 'ascii');
  header.write('00', 263, 'ascii');
  const sum = header.reduce((acc, byte) => acc + byte, 0);
  header.write(octal(sum, 7) + ' ', 148, 'ascii');
  const padding = Buffer.alloc((512 - (body.length % 512)) % 512);
  return Buffer.concat([header, body, padding]);
}

export function tgz(...entries: Buffer[]): Buffer {
  return gzipSync(Buffer.concat([...entries, Buffer.alloc(1024)]));
}
