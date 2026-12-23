import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(root, 'public/food');
const photos = [
  ['thali','Indian Thali 2024.jpg','03Ani03','CC BY-SA 4.0'],
  ['dabeli','Dabeli.jpg','Noopur28','CC BY-SA 3.0'],
  ['pani-puri','PaaniPuri.jpg','Foody1989','CC BY-SA 4.0'],
  ['rasmalai','Ras-Malai.jpg','ramantalkin','CC BY-SA 4.0'],
  ['masala-dosa','Masala-dosa.jpg','Essh2981','CC BY-SA 4.0'],
];
await mkdir(output, { recursive: true });
let failed = 0;
for (const [id, file] of photos) {
  const dest = resolve(output, id + '.jpg');
  try {
    try {
      const cached = await readFile(dest);
      if (cached.length > 1024 && cached[0] === 255 && cached[1] === 216) { console.log('Cached', id); continue; }
    } catch {}
    const filename = file.replaceAll(' ', '_');
    const hash = createHash('md5').update(filename).digest('hex');
    const url = 'https://upload.wikimedia.org/wikipedia/commons/' + hash[0] + '/' + hash.slice(0,2) + '/' + encodeURIComponent(filename);
    const response = await fetch(url, { headers: { 'User-Agent': 'TwiggyGenieFoodAssets/1.0 (https://github.com/Madhuarvind/Twiggy-Genie)' }, signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes[0] !== 255 || bytes[1] !== 216 || bytes.length > 12000000) throw new Error('Unexpected image data');
    await writeFile(dest + '.tmp', bytes);
    await rename(dest + '.tmp', dest);
    console.log('Saved', id);
  } catch (e) { failed++; console.warn('Photo unavailable:', id, e.message); }
}
await writeFile(resolve(output, 'credits.json'), JSON.stringify(photos.map(([id,file,author,license])=>({id,file,author,license,source:'https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(file),licenseUrl:license.includes('3.0')?'https://creativecommons.org/licenses/by-sa/3.0/':'https://creativecommons.org/licenses/by-sa/4.0/'})),null,2));
if(failed) { console.warn(failed + ' photos could not be imported. Retry on a network-enabled machine.'); process.exitCode = 1; }
