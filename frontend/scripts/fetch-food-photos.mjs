import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(root, 'public/food');
const catalog = JSON.parse(await readFile(resolve(root, 'src/foodCatalog.json'), 'utf8'));
const headers = {'User-Agent':'TwiggyGenieFoodAssets/2.0 (https://github.com/Madhuarvind/Twiggy-Genie)'};
const strict = process.argv.includes('--strict');
const delay = ms => new Promise(r=>setTimeout(r,ms));
const clean = value => String(value || '').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
const esc = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function request(url) {
  for(let attempt=0;attempt<3;attempt++){
    const res=await fetch(url,{headers,signal:AbortSignal.timeout(20000)});
    if(res.ok)return res;
    if(res.status===429 || res.status>=500){await delay(1500*(attempt+1));continue;}
    throw new Error('HTTP '+res.status);
  }
  throw new Error('Remote service unavailable');
}
async function api(host, params) {
  const url=new URL('https://'+host+'/w/api.php');
  for(const [k,v] of Object.entries({format:'json',formatversion:'2',...params}))url.searchParams.set(k,v);
  return (await request(url)).json();
}
async function candidateFile(item) {
  if(item.file)return item.file;
  const data=await api('en.wikipedia.org',{action:'query',titles:item.article,redirects:'1',prop:'pageimages',piprop:'name',pilicense:'free'});
  const page=data.query?.pages?.[0];
  if(!page?.pageimage)throw new Error('No freely licensed lead image');
  return page.pageimage;
}
async function metadata(file) {
  const data=await api('commons.wikimedia.org',{action:'query',titles:'File:'+file,redirects:'1',prop:'imageinfo',iiprop:'url|size|mime|extmetadata',iiurlwidth:'960'});
  const info=data.query?.pages?.[0]?.imageinfo?.[0];
  if(!info)throw new Error('Commons file unavailable');
  const m=info.extmetadata||{};
  const license=clean(m.LicenseShortName?.value), author=clean(m.Artist?.value);
  const licenseUrl=clean(m.LicenseUrl?.value);
  if(!/^(CC BY(-SA)? [234]\.\d|CC0|Public domain)$/i.test(license)||!author)throw new Error('License or creator needs manual review');
  if(info.mime!=='image/jpeg'||Math.min(info.width,info.height)<400)throw new Error('JPEG resolution or format unsuitable');
  return {info,license,author,licenseUrl};
}
await mkdir(output,{recursive:true});
let previous=[];
try{previous=JSON.parse(await readFile(resolve(output,'credits.json'),'utf8'));}catch{}
const credits=[], failures=[];
for(const item of catalog){
  const dest=resolve(output,item.id+'.jpg');
  try{
    const cached=previous.find(x=>x.id===item.id&&x.version===2&&x.file&&x.author&&x.license&&x.source);
    if(cached){try{const b=await readFile(dest);if(b.length>1024&&b[0]===255&&b[1]===216){credits.push(cached);console.log('Cached',item.name);continue;}}catch{}}
    await unlink(dest).catch(()=>{});
    let file=await candidateFile(item), meta;
    try{meta=await metadata(file);}catch(e){if(!item.file)throw e;file=await candidateFile({...item,file:undefined});meta=await metadata(file);}
    const {info,license,author,licenseUrl}=meta;
    const bytes=Buffer.from(await (await request(info.thumburl||info.url)).arrayBuffer());
    if(bytes.length<1024||bytes.length>12000000||bytes[0]!==255||bytes[1]!==216)throw new Error('Invalid JPEG response');
    await writeFile(dest+'.tmp',bytes);await rename(dest+'.tmp',dest);
    credits.push({version:2,id:item.id,name:item.name,file,author,license,licenseUrl,source:info.descriptionurl,review:'candidate; visually review before submission'});
    console.log('Imported',item.name);
  }catch(e){failures.push({name:item.name,error:e.message});console.warn('Unavailable',item.name,e.message);}
  await delay(350);
}
await writeFile(resolve(output,'credits.json'),JSON.stringify(credits,null,2));
await writeFile(resolve(output,'report.json'),JSON.stringify({mapped:catalog.length,imported:credits.length,failures},null,2));
await writeFile(resolve(output,'credits.html'),'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Twiggy photo credits</title><style>body{font:16px system-ui;max-width:800px;margin:40px auto;padding:20px;background:#faf7f2;color:#28231e}li{margin:12px 0}a{color:#a84315}</style><h1>Food photography credits</h1><p>Illustrative dish photographs, not restaurant-specific. Displayed with CSS cropping. Candidate photographs require visual review.</p><ul>'+credits.map(x=>'<li>'+esc(x.name)+' — <a href="'+esc(x.source)+'">'+esc(x.file)+'</a> by '+esc(x.author)+' — '+(x.licenseUrl?'<a href="'+esc(x.licenseUrl)+'">'+esc(x.license)+'</a>':esc(x.license))+'</li>').join('')+'</ul></html>');
console.log('Imported '+credits.length+'/'+catalog.length+' photos; review report.json.');
if(strict && failures.length)process.exitCode=1;
