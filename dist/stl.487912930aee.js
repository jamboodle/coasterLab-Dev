function exportErrorMessage(message){const text=String(message||'3D export failed.');if(!/zero area|triangle collapsed/i.test(text))return text;return text.replace(/Try smoother tracing\.?/i,'').replace(/\.\s*\./g,'.').trim()+' Increase Maximum colors (for example, from 4 to 6 or 8), then retrace your artwork and rebuild the 3D model. Increasing colors can help separate merged details.';}
const layoutControls=['baseStyle','artScale','baseColor','backgroundColor','borderEnabled','borderWidth','borderColor'];
const paletteControls=['baseColor','backgroundColor','borderColor'];
let colorChoices={};
function stlSettings(){
 const widthMM=+$('modelWidth').value,baseMM=+$('baseHeight').value,topMM=+$('topHeight').value;
 if(!(widthMM>=1&&widthMM<=500&&baseMM>=.1&&baseMM<=20&&topMM>=.1&&topMM<=10))
  throw Error('Use a width of 1–500 mm, base of 0.1–20 mm and artwork face of 0.1–10 mm.');
 const borderWidth=$('borderEnabled').checked?+$('borderWidth').value:0;
 if($('borderEnabled').checked&&!(borderWidth>=.1&&borderWidth<=250))
  throw Error('Enter a border width of 0.1–250 mm.');
 return {includeSTL:false,widthMM,baseMM,topMM,borderWidth,baseStyle:$('baseStyle').value,
  artScale:+$('artScale').value/100,palette:tracedPalette(),
  ...Object.fromEntries(paletteControls.map(id=>[id,$(id).value]))};
}
function tracedPalette(){
 return [...new Set(items.filter(item=>item.svg&&!item.traceStale).flatMap(item=>item.tracePalette))];
}
function updateLayoutControls(){
 const palette=tracedPalette();
 for(const id of paletteControls){
  const select=$(id);
  if(select.options.length!==palette.length+1||palette.some((color,index)=>select.options[index+1].value!==color)){
   select.replaceChildren(new Option('Automatic',''),...palette.map(color=>{
    const hex='#'+color.match(/\d+/g).map(value=>(+value).toString(16).padStart(2,'0')).join('').toUpperCase();
    const option=new Option(hex,color);
    const [r,g,b]=color.match(/\d+/g).map(Number);
    option.style.backgroundColor=color;
    option.style.color=.299*r+.587*g+.114*b>145?'#000':'#fff';
    return option;
   }));
  }
  select.value=palette.includes(colorChoices[id])?colorChoices[id]:'';
  select.disabled=busy||!palette.length;
 }
 for(const id of ['baseStyle','artScale','borderEnabled','borderWidth'])$(id).disabled=busy;
 $('borderControls').hidden=!$('borderEnabled').checked;
 $('artScaleValue').textContent=$('artScale').value+'%';
 $('previewCoaster').disabled=busy||!items.length;
}
function setLayoutPreview(item,{width,height,parts}){
 const paths=parts.map(({fill,d})=>'<path fill="'+fill+'" d="'+d+'" fill-rule="evenodd"/>').join('');
 item.layoutUrl='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+height+'">'+paths+'</svg>');
 item.layoutError='';
}
let previewTimer,previewController;
function updateLayouts(reveal=false){
 clearTimeout(previewTimer);
 previewController?.abort();
 if(busy)return;
 const ready=items.filter(item=>item.svg&&!item.traceStale&&!item.layoutUrl);
 if(!ready.length){
  if(reveal)$('queue').scrollIntoView({block:'nearest'});
  return;
 }
 const controller=previewController=new AbortController();
 previewTimer=setTimeout(async()=>{
  for(const item of ready){
   try{
    const result=await makeSTL(item.svg,{...stlSettings(),previewOnly:true},{signal:controller.signal});
    controller.signal.throwIfAborted();
    setLayoutPreview(item,result.preview);
   }catch(error){
    if(controller.signal.aborted)return;
    item.layoutError=error.message;
   }
  }
  render();
  if(reveal)$('queue').scrollIntoView({block:'nearest'});
 },120);
}
function clearSTL(item){for(const key of ['stlUrl','partsUrl','threeMFUrl'])if(item[key])URL.revokeObjectURL(item[key]);item.threeMFUrl=null;item.threeMF=null;item.stlUrl=null;item.partsUrl=null;item.stl=null;item.stlError=null;}
function makeSTL(svg,settings,build){const doc=new DOMParser().parseFromString(svg,'image/svg+xml');const box=(doc.documentElement.getAttribute('viewBox')||'').split(/[ ,]+/).map(Number);const metadata=doc.querySelector('#coasterprint-trace') || doc.querySelector('#coasterlab-trace');let rimSealPx=0,edgeRemovedD='',perimeterD='',perimeterMaskD='',perimeterFill='',perimeterRimPx=0;if(metadata){try{const trace=JSON.parse(metadata.textContent);rimSealPx=Math.max(0,+trace.rimSealPx||0);edgeRemovedD=trace.edgeCleanup?.removedRegionsD||'';if(trace.perimeterPathID){perimeterD=doc.getElementById(trace.perimeterPathID)?.getAttribute('d')||'';perimeterMaskD=doc.getElementById(trace.perimeterMaskPathID)?.getAttribute('d')||'';perimeterFill=trace.perimeterFill;perimeterRimPx=+trace.perimeterRimPx||0;}}catch{}}const paths=[...doc.querySelectorAll('path')].filter(p=>!p.closest('defs')&&p.getAttribute('fill')!=='none'&&p.getAttribute('opacity')!=='0').map(p=>({d:p.getAttribute('d'),fill:p.getAttribute('fill')||'#000000',fillRule:p.getAttribute('fill-rule')||'nonzero'}));return window.runMakerWorker('stl-worker.089fe2e6d719.js',{type:'module'},
 {paths,rimSealPx,edgeRemovedD,perimeterD,perimeterMaskD,perimeterFill,perimeterRimPx,viewWidth:box[2],...settings},{
  signal:build.signal,onProgress:build.update,timeout:180000,
  timeoutMessage:'STL generation timed out. Try fewer colors or smoother tracing.',
  engineError:'Could not load the 3D engine. Serve the app over HTTP/HTTPS and allow WebAssembly.'
 });
}
async function generateItemSTL(item,settings,build){
 try{
  const result=await makeSTL(item.svg,settings,build);
  clearSTL(item);
  if(result.warnings)result.warnings=result.warnings.map(exportErrorMessage);
  setLayoutPreview(item,result.preview);
  delete result.preview;
  item.stl=result;
  item.threeMF=true;
 }catch(error){
  build.signal.throwIfAborted();
  clearSTL(item);
  item.stlError=exportErrorMessage(error.message);
 }
}
async function generateAllSTLs(){
 previewController?.abort();
 if(busy)return;
 const ready=items.filter(item=>item.svg&&!item.traceStale);
 if(!ready.length)return;
 busy=true;
 const build=window.startMakerBuild('Checking build settings…',$('notice'));
 render();
 try{
  if(!await checkProcessingAccess(ready.length,build.signal))return;
  build.signal.throwIfAborted();
  const settings=stlSettings();
  for(const [index,item] of ready.entries()){
   build.signal.throwIfAborted();
   build.update('Building 3D model '+(index+1)+' of '+ready.length+'…');
   await generateItemSTL(item,settings,build);
   render();
  }
  const failures=ready.filter(item=>item.stlError);
  $('notice').textContent=failures.length?failures.map(item=>item.file.name+': '+item.stlError).join(' | '):
   '3D models ready: '+settings.baseMM+' mm base + '+settings.topMM+' mm artwork face.';
 }catch(error){
  $('notice').textContent=error.message;
 }finally{
  const restoreFocus=build.finish();
  busy=false;
  render();
  updateLayouts();
  if(restoreFocus)$('buildSTL').focus({preventScroll:true});
 }
}
$('buildSTL').onclick=generateAllSTLs;
window.prepareFreeSTL=async(selected=items)=>{
 if(busy)throw Error('Wait for the current build to finish.');
 const ready=selected.filter(item=>item.stl&&!item.traceStale);
 if(!ready.length)throw Error('Build your coaster first, then download the free STL parts ZIP.');
 busy=true;render();$('notice').textContent='Packing free STL parts ZIP…';
 try{const bytes=await packInWorker('partsBatch',{items:ready.map(projectGeometry)});return {url:URL.createObjectURL(new Blob([bytes],{type:'application/zip'})),name:ready.length===1?ready[0].outname.replace(/\.svg$/,'-stl-parts.zip'):'coasterprint-stl-parts.zip'};}
 finally{busy=false;render();}
};
$('downloadSTL').onclick=()=>void window.freeSTLDownload();
for(const id of [...layoutControls,'modelWidth','baseHeight','topHeight'])$(id).addEventListener('input',()=>{
 if(paletteControls.includes(id))colorChoices[id]=$(id).value;
 for(const item of items){clearSTL(item);delete item.layoutUrl;delete item.layoutError;}
 render();
 updateLayouts();
 if(items.some(item=>item.svg&&!item.traceStale))$('notice').textContent='Coaster settings changed. Review the preview, then build.';
});

$('download3MF').onclick=()=>void downloadProject(items.filter(item=>item.stl&&!item.traceStale));
