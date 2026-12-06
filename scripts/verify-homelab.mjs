import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
const require = createRequire(import.meta.url);
const {chromium} = require('playwright');
const {unzipSync} = require('../dist/vendor/fflate.js');
const origin = process.env.SITE_URL || 'http://localhost:18081';
const app = process.env.SITE_URL ? null : spawn(process.execPath,['server/index.mjs'],{
  env:{...process.env,HOST:'127.0.0.1',PORT:'18081',APP_ORIGIN:origin},stdio:['ignore','pipe','inherit']
});
let browser;
try {
  if (app) await Promise.race([once(app.stdout,'data'),once(app,'exit').then(()=>{throw Error('Server failed to start');})]);
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page = await browser.newPage({acceptDownloads:true});
  const errors = [];
  const external = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {if(/^https?:/.test(request.url()) && new URL(request.url()).origin!==origin)external.push(request.url());});
  await page.goto(origin);
  const png = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), {width:160,height:160});
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#26457f';ctx.fillRect(20,20,120,120);
    ctx.fillStyle = '#ffb934';ctx.fillRect(45,45,70,70);
    ctx.clearRect(70,70,20,20);
    return canvas.toDataURL().split(',')[1];
  });
  const file={name:'test.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')};
  async function download(selector) {
    const waiting = page.waitForEvent('download');
    await page.locator(selector).click();
    const result = await waiting;
    return unzipSync(new Uint8Array(await readFile(await result.path())));
  }
  await page.locator('#files').setInputFiles([file,{...file,name:'second.png'}]);
  await page.waitForFunction(()=>document.querySelectorAll('#queue .card').length===2);
  await page.locator('#trace').click();
  await page.waitForFunction(()=>!document.querySelector('#download3MF').disabled);
  assert.ok((await download('#download3MF'))['3D/3dmodel.model']);
  assert.ok(Object.keys(await download('#downloadSTL')).some(name=>name.endsWith('.stl')));

  await page.goto(origin+'/plaque/');
  await page.locator('#color-count').fill('2');
  await page.locator('#file').setInputFiles(file);
  await page.locator('#build').click();
  await page.waitForFunction(()=>!document.querySelector('#project').disabled);
  assert.match(await page.locator('#model-status').textContent(),/transparent opening/);
  assert.ok((await download('#project'))['3D/3dmodel.model']);
  assert.ok(Object.keys(await download('#stls')).some(name=>name.endsWith('.stl')));
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  console.log('PASS coaster batch and plaque builds, local 3MF and STL downloads, and no external requests');
} finally {
  await browser?.close();
  if (app && app.exitCode===null) {app.kill('SIGTERM');await once(app,'exit');}
}
