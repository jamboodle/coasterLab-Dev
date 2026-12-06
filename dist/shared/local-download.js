'use strict';

window.downloadLocalProject = async function downloadLocalProject(payload) {
  const response = await fetch('/api/export', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:payload, signal:AbortSignal.timeout(90000)
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw Error(detail.error || 'The local server could not prepare the export.');
  }
  const filename = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') || '')?.[1] || 'coasterprint.3mf';
  const url = URL.createObjectURL(await response.blob());
  window.saveLocalDownload(url,filename);
};

window.saveLocalDownload = function saveLocalDownload(url,filename) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),30000);
};
