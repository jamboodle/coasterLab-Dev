import {createServer} from 'node:http';
import {Worker} from 'node:worker_threads';
import {fileURLToPath} from 'node:url';
import {withStatic} from './static.mjs';

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 8080);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Set PORT to a valid TCP port.');
const origins = new Set(process.env.APP_ORIGIN ? [new URL(process.env.APP_ORIGIN).origin] :
  ['http://127.0.0.1:' + port, 'http://localhost:' + port]);
const authorities = new Set([...origins].map(origin => new URL(origin).host));
const root = fileURLToPath(new URL('../dist/', import.meta.url));
let active = 0;

function json(res, status, value) {
  res.writeHead(status, {'Content-Type':'application/json', 'Cache-Control':'no-store'});
  res.end(JSON.stringify(value));
}

function buildArchive(payload) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./export-worker.mjs', import.meta.url), {
      workerData: payload, resourceLimits: {maxOldGenerationSizeMb: 256}
    });
    const timeout = setTimeout(() => finish(Error('Export took too long. Try a smaller batch.')), 60000);
    function finish(error, result) {
      clearTimeout(timeout);
      void worker.terminate();
      if (error) reject(error);
      else resolve(result);
    }
    worker.once('message', result => finish(result.error ? Error(result.error) : null, result));
    worker.once('error', () => finish(Error('The file packer failed. Try a smaller batch.')));
    worker.once('exit', () => finish(Error('The file packer closed before producing an archive.')));
  });
}

const staticHandler = withStatic(async (req, res) => {
  const {pathname} = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && pathname === '/health') return json(res, 200, {ok:true});
  if (pathname !== '/api/export') return json(res, 404, {error:'Not found'});
  if (req.method !== 'POST') return json(res, 405, {error:'Method not allowed'});
  if (!origins.has(req.headers.origin)) return json(res, 403, {error:'Origin rejected. Check APP_ORIGIN.'});
  if (req.headers['content-type'] !== 'application/json') return json(res, 415, {error:'Expected JSON.'});
  if (Number(req.headers['content-length']) > 32000000) return json(res, 413, {error:'Model upload is too large.'});
  if (active >= 2) return json(res, 503, {error:'The file packer is busy. Retry shortly.'});
  active++;
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 32000000) return json(res, 413, {error:'Model upload is too large.'});
      chunks.push(chunk);
    }
    const payload = JSON.parse(Buffer.concat(chunks));
    const {bytes, format} = await buildArchive(payload);
    const filename = format === 'plaque' ? 'coasterprint-plaque.3mf' :
      format === 'individual' ? 'coasterprint-coasters.zip' : 'coasterprint-coaster.3mf';
    res.writeHead(200, {'Content-Type':format === 'individual' ? 'application/zip' : 'model/3mf',
      'Content-Disposition':'attachment; filename="'+filename+'"', 'Cache-Control':'no-store'});
    return res.end(Buffer.from(bytes));
  } catch (error) {
    if (!res.destroyed) return json(res, 400, {error:error instanceof SyntaxError ? 'Invalid model upload.' : error.message});
  } finally {
    active--;
  }
}, root, {indexable:false});

const server = createServer({requestTimeout:90000}, (req,res) => {
  if (!authorities.has(req.headers.host)) return json(res, 421, {error:'Use the configured app address (APP_ORIGIN).'});
  return staticHandler(req,res);
});
server.listen(port,host,()=>console.log('CoasterPrint Homelab · '+[...origins].join(' or ')));
