import { readFile } from 'node:fs/promises';
const dishes=JSON.parse(await readFile(new URL('../../data/twiggy_genie_v1/dishes.json',import.meta.url),'utf8'));
const catalog=JSON.parse(await readFile(new URL('../src/foodCatalog.json',import.meta.url),'utf8'));
const keys=new Set(catalog.map(x=>x.name.toLowerCase()));
const normalize=s=>s.trim().replace(/\s*\((regular|large|special|combo|small|medium)\)\s*$/i,'').trim().toLowerCase();
const missing=dishes.filter(d=>!keys.has(normalize(d.name)));
console.log(JSON.stringify({dishes:dishes.length,photoSubjects:catalog.length,unmatched:missing.length},null,2));
if(missing.length)process.exitCode=1;
