import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {Ledger} from '../server/ledger.mjs';
import {handler} from '../server/app.mjs';
import {withStatic} from '../server/static.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const {unzipSync}=require('../dist/vendor/fflate.js');
const ledger=new Ledger(':memory:');
const account=ledger.registerIdentity('shape@example.com','test-salt','test-digest','Shape fixture');
const session=ledger.createSession(account);
const startingBalance=ledger.balance(account);
let origin,browser;
const server=createServer(withStatic((req,res)=>handler({ledger,origin,developmentLogin:true,exportCreditTrial:true})(req,res),fileURLToPath(new URL('../dist/',import.meta.url))));
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
origin='http://127.0.0.1:'+server.address().port;
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 const context=await browser.newContext();
 await context.addCookies([{name:'cl_session',value:session,url:origin}]);
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(origin);
 // Two white regions meet only at a corner, creating a vertical edge
 // shared by four faces when extruded and welded at STL precision.
 const repaired=await page.evaluate(async()=>{
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'+
   '<path fill="rgb(0,0,0)" d="M0 0L100 0L100 100L0 100Z"/>'+
   '<path fill="rgb(255,255,255)" d="M25 25L50 25L50 50L25 50Z M50 50L75 50L75 75L50 75Z"/></svg>';
  return makeSTL(svg,stlSettings(),{});
 });
 assert.equal(repaired.parts.length,2);
 assert.ok(repaired.warnings.some(warning=>warning.includes('Repaired a tiny face-color contact')));
 const png=await page.evaluate(()=>{
  const canvas=document.createElement('canvas');
  canvas.width=192;
  canvas.height=160;
  const context=canvas.getContext('2d');
  context.fillStyle='#eab308';
  context.fillRect(20,25,150,105);
  context.clearRect(125,25,45,30);
  ['#111111','#22aa33','#0000ff','#ff2244','#9900cc','#ff8800','#cccccc','#884400','#22eedd','#9999ee'].forEach((fill,i)=>{
   context.fillStyle=fill;
   context.fillRect(27+i%5*26,59+Math.floor(i/5)*28,18,18);
  });
  return canvas.toDataURL().split(',')[1];
 });
 const file={name:'transparent.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')};
 await page.locator('#files').setInputFiles(file);
 assert.equal(await page.locator('#baseStyle').inputValue(),'square');
 await page.locator('#colors').fill('8');
 await page.locator('#previewCoaster').click();
 await page.waitForFunction(()=>items[0]?.layoutUrl&&!busy);
 assert.equal(await page.locator('#download3MF').isDisabled(),true);
 assert.equal(ledger.balance(account),startingBalance);
 const palette=await page.locator('#baseColor option:not([value=""])').evaluateAll(options=>options.map(option=>option.value));
 assert.ok(palette.length>=3&&palette.length<=8);
 const hex=rgb=>'#'+rgb.match(/\d+/g).map(n=>(+n).toString(16).padStart(2,'0')).join('').toUpperCase();
 await page.locator('#baseColor').selectOption(palette[0]);
 await page.locator('#backgroundColor').selectOption(palette[1]);
 await page.locator('#borderEnabled').check();
 await page.locator('#borderColor').selectOption(palette[2]);
 await page.locator('#borderWidth').fill('3');
 await page.locator('#artScale').fill('78');

 async function buildAndDownload(count,button='#download3MF'){
  const balance=ledger.balance(account);
  if(button==='#download3MF'){
   await page.locator('#trace').click();
   await page.waitForFunction(()=>!busy);
  }
  assert.equal(await page.locator('#download3MF').isEnabled(),true,await page.locator('#notice').textContent());
  assert.equal(ledger.balance(account),balance);
  await page.locator(button).click();
  await page.locator('[data-authorize]').click();
  await page.locator('[data-save]').waitFor();
  assert.equal(ledger.balance(account),balance-count);
  const pending=page.waitForEvent('download');
  await page.locator('[data-save]').click();
  const downloaded=await pending;
  const chunks=[];
  for await(const chunk of await downloaded.createReadStream())chunks.push(chunk);
  await page.keyboard.press('Escape');
  return unzipSync(Buffer.concat(chunks));
 }
 function inspect(archive,shape,count){
  const read=name=>Buffer.from(archive[name]).toString();
  const {colors,plates}=JSON.parse(read('Metadata/coasterprint-plates.json'));
  assert.equal(plates.length,count);
  assert.ok(colors.length<=8);
  assert.equal(new Set(colors.map(color=>color.hex)).size,colors.length);
  assert.deepEqual(JSON.parse(read('Metadata/project_settings.config')).filament_colour,colors.map(color=>color.hex));
  const meshes=[...read('3D/3dmodel.model').matchAll(/<object[^>]*name="([^"]+)"[^>]*pindex="(\d+)"[^>]*><mesh>(.*?)<\/mesh>/g)];
  let baseArea=0,faceArea=0,baseCount=0;
  const edgeColors=new Map();
  for(const [,name,material,mesh] of meshes){
   const base=name.startsWith('Base ');
   const points=[...mesh.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].map(match=>match.slice(1).map(Number));
   const top=base?2:2.5,bottom=base?0:2;
   const color=colors[+material].hex.toUpperCase();
   if(base&&shape!=='detail')assert.equal(color,hex(palette[0]));
   assert.ok(points.length>0);
   assert.ok(points.every(([, ,z])=>z===bottom||z===top));
   assert.deepEqual([...new Set(points.map(point=>point[2]))].sort(),[bottom,top]);
   let area=0;
   for(const match of mesh.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)){
    const [a,b,c]=match.slice(1).map(index=>points[index]);
    if(a[2]!==top||b[2]!==top||c[2]!==top)continue;
    const cross=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(r[0]-p[0])*(q[1]-p[1]);
    const winding=Math.sign(cross(a,b,c));
    area+=Math.abs(cross(a,b,c))/2;
    if(shape==='square'&&!base){
     for(const x of [2.95,3.05]){
      const point=[x,51.3];
      if([cross(a,b,point),cross(b,c,point),cross(c,a,point)].every(turn=>winding*turn>=0))
       edgeColors.set(x,color);
     }
    }
   }
   if(base){baseArea+=area;baseCount++;}
   else faceArea+=area;
  }
  assert.equal(baseCount,count);
  assert.ok(Math.abs(baseArea-faceArea)<.01,'The flush face covers the entire solid base');
  if(shape==='square'){
   assert.ok(Math.abs(baseArea-10000*count)<.01);
   assert.equal(edgeColors.get(2.95),hex(palette[2]));
   assert.equal(edgeColors.get(3.05),hex(palette[1]));
  }
  if(shape==='circle')assert.ok(Math.abs(baseArea-Math.PI*2500*count)<5);
  if(shape==='rounded')assert.ok(baseArea<10000*count&&baseArea>9800*count);
  if(shape==='follow')assert.ok(plates.every(plate=>plate.depthMM<80)&&baseArea<7000*count);
 }
 for(const shape of ['square','rounded','circle','follow']){
  await page.locator('#baseStyle').selectOption(shape);
  await page.waitForFunction(()=>items[0].layoutUrl);
  inspect(await buildAndDownload(1),shape,1);
 }
 await page.locator('#files').setInputFiles({...file,name:'second.png'});
 await page.waitForFunction(()=>items.length===2);
 inspect(await buildAndDownload(2),'follow',2);
 await page.locator('#batchOptions > summary').click();
 const individual=await buildAndDownload(2,'#downloadIndividualZIP');
 assert.equal(Object.keys(individual).length,2);
 for(const bytes of Object.values(individual))inspect(unzipSync(bytes),'follow',1);
 if(process.env.COASTER_DETAIL_PNG){
  await page.locator('#clear').click();
  await page.locator('#files').setInputFiles(process.env.COASTER_DETAIL_PNG);
  await page.locator('#baseStyle').selectOption('square');
  await page.locator('#borderEnabled').uncheck();
  await page.locator('#artScale').fill('100');
  await page.locator('#colors').fill('4');
  const archive=await buildAndDownload(1);
  const project=JSON.parse(Buffer.from(archive['Metadata/project_settings.config']).toString());
  assert.equal(project.filament_colour.length,4);
  inspect(archive,'detail',1);
  console.log('PASS detailed PNG through real four-color 3MF download');
 }
 assert.deepEqual(errors,[]);
 console.log('PASS transparent PNG, four footprints, live layout, border, solid underside, eight-filament cap and charged individual and batch 3MF exports');
}finally{
 await browser?.close();
 await new Promise(resolve=>server.close(resolve));
 ledger.close();
}
