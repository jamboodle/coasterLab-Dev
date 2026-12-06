import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:net';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {modelPayload} from './export-fixture.mjs';
const {unzipSync} = createRequire(import.meta.url)('../dist/vendor/fflate.js');

test('homelab serves both makers and builds local 3MFs without account endpoints', async () => {
  const probe = createServer();
  await new Promise(resolve => probe.listen(0,'127.0.0.1',resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath,['server/index.mjs'],{
    env:{...process.env,HOST:'127.0.0.1',PORT:String(port),APP_ORIGIN:origin},stdio:['ignore','pipe','inherit']
  });
  try {
    await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Server failed to start');})]);
    for (const path of ['/', '/plaque/']) {
      const page = await fetch(origin+path);
      assert.equal(page.status,200);
      assert.equal(page.headers.get('x-robots-tag'),'noindex');
    }
    for (const path of ['/pricing/', '/admin/', '/api/account', '/api/checkout', '/cookie-cutter/']) {
      assert.equal((await fetch(origin+path)).status,404,path);
    }
    const send = (payload, from = origin) => fetch(origin+'/api/export',{
      method:'POST',headers:{Origin:from,'Content-Type':'application/json'},body:JSON.stringify(payload)
    });
    assert.equal((await send(modelPayload(),'https://other.example')).status,403);
    for (const payload of [modelPayload(2),modelPayload(2,'individual'),{
      format:'plaque',parts:[{source:'#ff0000',color:'#ff0000',top:2,buffer:modelPayload().items[0].stl.base.buffer}]
    }]) {
      const response = await send(payload);
      assert.equal(response.status,200);
      const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
      if(payload.format==='individual') assert.equal(Object.keys(files).filter(name=>name.endsWith('.3mf')).length,2);
      else assert.ok(files['3D/3dmodel.model']);
    }
  } finally {
    child.kill('SIGTERM');
    if (child.exitCode===null) await once(child,'exit');
  }
});
