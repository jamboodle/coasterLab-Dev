import Module from './vendor/manifold.js';
import {pathContours,signedArea,binarySTL} from './stl-geometry.f8a893bdde00.js';
onmessage=async({data:{paths,rimSealPx,edgeRemovedD,perimeterD,perimeterMaskD,perimeterFill,perimeterRimPx,viewWidth,widthMM,baseMM,topMM,includeSTL=true,previewOnly=false,baseStyle,artScale,baseColor,backgroundColor,borderColor,borderWidth,palette}})=>{
 const owned=[];const keep=x=>{owned.push(x);return x;};const warnings=[];
 try{
 for(const n of [widthMM,baseMM,topMM])if(!Number.isFinite(n)||n<=0)throw Error('Width and layer thicknesses must be greater than zero.');
 if(!(viewWidth>0))throw Error('The SVG has no usable dimensions.');
 const module=await Module({locateFile:name=>new URL('vendor/'+name,import.meta.url).href});module.setup();const {CrossSection}=module;
 // The JS wrapper dereferences contours[0] even for an empty array.
 const cross=(contours,rule='NonZero')=>keep(contours.length?new CrossSection(contours,rule):CrossSection.union([]));
 const sharedPerimeter=perimeterD?cross(pathContours(perimeterD,widthMM/viewWidth)):null;
 const rawSections=paths.map(p=>({fill:p.fill,shape:cross(pathContours(p.d,widthMM/viewWidth),p.fillRule==='evenodd'?'EvenOdd':'NonZero')})).map(p=>sharedPerimeter?{fill:p.fill,shape:keep(p.shape.intersect(sharedPerimeter))}:p).filter(p=>!p.shape.isEmpty());
 const byColor=new Map();for(const p of rawSections){if(byColor.has(p.fill))byColor.set(p.fill,keep(byColor.get(p.fill).add(p.shape)));else byColor.set(p.fill,p.shape);}
 if(sharedPerimeter&&perimeterFill&&perimeterRimPx>0&&rawSections.length){const originalUnion=keep(CrossSection.union(rawSections.map(p=>p.shape)));const inset=keep(sharedPerimeter.offset(-perimeterRimPx*widthMM/viewWidth,'Round',2,24));let ring=keep(sharedPerimeter.subtract(inset));if(perimeterMaskD)ring=keep(ring.intersect(cross(pathContours(perimeterMaskD,widthMM/viewWidth))));let patch=keep(ring.subtract(originalUnion));const holes=originalUnion.toPolygons().filter(p=>signedArea(p)<0).map(p=>p.slice().reverse());if(holes.length)patch=keep(patch.subtract(cross(holes,'Positive')));if(!patch.isEmpty())byColor.set(perimeterFill,byColor.has(perimeterFill)?keep(byColor.get(perimeterFill).add(patch)):patch);}
 if(sharedPerimeter&&edgeRemovedD&&perimeterFill){let patch=cross(pathContours(edgeRemovedD,widthMM/viewWidth));patch=keep(patch.offset(.25*widthMM/viewWidth,'Round',2,16));patch=keep(patch.intersect(sharedPerimeter));if(perimeterMaskD)patch=keep(patch.intersect(cross(pathContours(perimeterMaskD,widthMM/viewWidth))));byColor.set(perimeterFill,byColor.has(perimeterFill)?keep(byColor.get(perimeterFill).add(patch)):patch);}
 // A visible final seal, unlike the missing-area underlay above, owns the rim.
 // Subtract it from every other color so long/connected slivers cannot win by paint order.
 if(sharedPerimeter&&rimSealPx>0&&perimeterFill){const inner=keep(sharedPerimeter.offset(-rimSealPx*widthMM/viewWidth,'Round',2,24));let seal=keep(sharedPerimeter.subtract(inner));if(perimeterMaskD)seal=keep(seal.intersect(cross(pathContours(perimeterMaskD,widthMM/viewWidth))));for(const [fill,shape]of byColor)if(fill!==perimeterFill)byColor.set(fill,keep(shape.subtract(seal)));byColor.set(perimeterFill,byColor.has(perimeterFill)?keep(byColor.get(perimeterFill).add(seal)):seal);}
 const sections=[...byColor].filter(([,shape])=>!shape.isEmpty()).map(([fill,shape])=>({fill,shape}));
 if(!sections.length)throw Error('No filled paths to convert.');
 const footprint=keep(CrossSection.union(sections.map(p=>p.shape)));
 const bounds=footprint.bounds();
 const artWidth=bounds.max[0]-bounds.min[0],artHeight=bounds.max[1]-bounds.min[1];
 if(!(artWidth>0&&artHeight>0))throw Error('The image outline is empty.');
 const follow=baseStyle==='follow', height=follow?widthMM*artHeight/artWidth:widthMM;
 if(height>500)throw Error('Coaster height exceeds 500 mm. Reduce the width.');
 palette=palette?.length?palette:[...byColor.keys()];
 const baseFill=palette.includes(baseColor)?baseColor:palette.includes(perimeterFill)?perimeterFill:sections[0].fill;
 const backgroundFill=palette.includes(backgroundColor)?backgroundColor:baseFill;
 const borderFill=palette.includes(borderColor)?borderColor:palette.find(fill=>fill!==backgroundFill)||backgroundFill;
 const factor=widthMM/(follow?artWidth:Math.max(artWidth,artHeight));
 const center=[widthMM/2,height/2];
 const translate=(shape,scale)=>keep(keep(keep(shape.translate(
  [-(bounds.min[0]+artWidth/2),-(bounds.min[1]+artHeight/2)])).scale(scale)).translate(center));
 const square=()=>cross([[[0,0],[widthMM,0],[widthMM,height],[0,height]]]);
 let baseShape;
 if(follow)baseShape=translate(cross(footprint.toPolygons().filter(p=>signedArea(p)>0),'Positive'),factor);
 else if(baseStyle==='circle'){
  const circle=Array.from({length:128},(_,i)=>{
   const angle=i*Math.PI/64;
   return [center[0]*(1+Math.cos(angle)),center[1]*(1+Math.sin(angle))];
  });
  baseShape=cross([circle]);
 }else if(baseStyle==='rounded'){
  const radius=widthMM*.12;
  baseShape=keep(keep(square().offset(-radius,'Miter')).offset(radius,'Round',2,96));
 }else baseShape=square();

 const inner=borderWidth>0?keep(baseShape.offset(-borderWidth,'Round',2,96)):baseShape;
 if(inner.isEmpty())throw Error('Border is too wide for this shape. Reduce its width in millimeters.');
 // Use the largest centered fit up to the standard base size. The slider scales
 // that fit without changing the footprint or the physical border width.
 let fit=factor;
 if(!follow&&!keep(translate(footprint,fit).subtract(inner)).isEmpty()){
  let low=0,high=fit;
  for(let i=0;i<12;i++){
   const mid=(low+high)/2;
   if(keep(translate(footprint,mid).subtract(inner)).isEmpty())low=mid;
   else high=mid;
  }
  fit=low;
  if(!fit)throw Error('The border leaves too little space for artwork. Reduce its width.');
 }
 const face=new Map();
 function addFace(fill,shape){
  if(shape.isEmpty())return;
  face.set(fill,face.has(fill)?keep(face.get(fill).add(shape)):shape);
 }
 let remaining=inner;
 for(const section of sections.toReversed()){
  const artwork=translate(section.shape,fit*artScale);
  const region=keep(artwork.intersect(remaining));
  addFace(section.fill,region);
  remaining=keep(remaining.subtract(region));
 }
 addFace(backgroundFill,remaining);
 const border=borderWidth>0?keep(baseShape.subtract(inner)):null;
 if(border)addFace(borderFill,border);

 const makePreview=partition=>({width:widthMM,height,parts:[...partition].map(([fill,shape])=>({fill,d:shape.toPolygons().map(poly=>
  'M'+poly.map(([x,y])=>x.toFixed(4)+','+(height-y).toFixed(4)).join('L')+'Z').join('')}))});
 if(previewOnly){postMessage({preview:makePreview(face)});return;}
 function solidAt(shape,z,thickness){
  return keep(keep(shape.extrude(thickness)).translate([0,0,z]));
 }
 function exportLayer(shape,z,thickness,label){
  const solid=solidAt(shape,z,thickness);
  let error;
  for(const tolerance of [0,1e-6,1e-5,.0001,.001]){
   try{
    const meshSolid=tolerance?keep(keep(solid.asOriginal()).setTolerance(tolerance)):solid;
    return binarySTL(meshSolid,label+'; units mm');
   }catch(failure){error=failure;}
  }
  throw Error(label+': '+error.message);
 }
 postMessage({progress:'Building solid base…'});
 const base=exportLayer(baseShape,0,baseMM,'Solid base');
 const meshes=new Map();
 function buildFace(partition){
  const parts=[];
  for(const [fill,shape] of partition){
   if(shape.isEmpty())continue;
   const index=parts.length+1;
   postMessage({progress:'Building face color '+index+' of '+partition.size+'…'});
   let mesh=meshes.get(shape);
   if(!mesh){
    try{mesh=exportLayer(shape,baseMM,topMM,'Face color '+index+' '+fill);}
    catch(error){return {fill,error};}
    meshes.set(shape,mesh);
   }
   parts.push({fill,index,...mesh});
  }
  return {parts};
 }
 // Point contacts can become shared vertical edges after STL coordinates are
 // welded. Repair the planar partition, giving any changed area to an existing
 // neighboring color so the full face is still covered.
 function repairFace(target,radius,close){
  const shape=face.get(target);
  const delta=close?radius:-radius;
  const shifted=keep(shape.offset(delta,'Round',2,16));
  if(shifted.isEmpty())return null;
  const rounded=keep(shifted.offset(-delta,'Round',2,16));
  const partition=new Map(face);
  if(close){
   const joined=keep(shape.add(rounded));
   const added=keep(keep(joined.intersect(baseShape)).subtract(shape));
   partition.set(target,keep(shape.add(added)));
   for(const [fill,section] of face){
    if(fill!==target)partition.set(fill,keep(section.subtract(added)));
   }
  }else{
   const trimmed=keep(shape.intersect(rounded));
   let scrap=keep(shape.subtract(trimmed));
   for(const [fill,section] of face){
    if(fill===target)continue;
    const nearby=keep(section.offset(radius*3,'Round',2,16));
    const patch=keep(scrap.intersect(nearby));
    if(patch.isEmpty())continue;
    partition.set(fill,keep(section.add(patch)));
    scrap=keep(scrap.subtract(patch));
    if(scrap.isEmpty())break;
   }
   partition.set(target,keep(trimmed.add(scrap)));
  }
  return partition;
 }
 function gridPartition(){
  // Rebuild the face on a shared grid when fine traced boundaries cannot
  // survive STL coordinate welding. Keep the original base outline.
  const step=Math.max(.1,Math.max(widthMM,height)/1200);
  const cols=Math.ceil(widthMM/step),rows=Math.ceil(height/step);
  const canvas=new OffscreenCanvas(cols,rows);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.setTransform(1/step,0,0,1/step,0,0);
  const colors=[...face.keys()];
  const labels=new Uint8Array(cols*rows).fill(Math.max(0,colors.indexOf(backgroundFill)));
  for(const [index,fill] of colors.entries()){
   ctx.clearRect(0,0,cols*step,rows*step);
   ctx.beginPath();
   for(const poly of keep(face.get(fill).intersect(inner)).toPolygons()){
    ctx.moveTo(...poly[0]);
    for(let i=1;i<poly.length;i++)ctx.lineTo(...poly[i]);
    ctx.closePath();
   }
   ctx.fill('evenodd');
   const pixels=ctx.getImageData(0,0,cols,rows).data;
   for(let i=0;i<labels.length;i++)if(pixels[4*i+3]>=128)labels[i]=index;
  }
  const runs=colors.map(()=>[]),junctions=colors.map(()=>[]);
  for(let y=0;y<rows;y++){
   for(let x=0;x<cols;){
    const index=labels[y*cols+x],start=x++;
    while(x<cols&&labels[y*cols+x]===index)x++;
    runs[index].push([[start,y],[x,y],[x,y+1],[start,y+1]]);
   }
  }
  // Give diagonal contacts a small shared junction, so two same-color
  // cells never meet only at a point. Other colors stop at its sides.
  for(let y=1;y<rows;y++)for(let x=1;x<cols;x++){
   const nw=labels[(y-1)*cols+x-1],ne=labels[(y-1)*cols+x];
   const sw=labels[y*cols+x-1],se=labels[y*cols+x];
   const color=nw===se&&nw!==ne&&nw!==sw?nw:ne===sw&&ne!==nw&&ne!==se?ne:-1;
   if(color>=0)junctions[color].push([[x-.25,y],[x,y-.25],[x+.25,y],[x,y+.25]]);
  }
  const allJunctions=cross(junctions.flat());
  return new Map(colors.map((fill,index)=>{
   const cells=keep(cross(runs[index]).subtract(allJunctions));
   const joined=keep(cells.add(cross(junctions[index])));
   const clipped=keep(keep(joined.scale(step)).intersect(inner));
   return [fill,border&&fill===borderFill?keep(clipped.add(border)):clipped];
  }));
 }
 let partition=face,result=buildFace(face);
 if(result.error&&/non-manifold edge|zero area|triangle collapsed at export precision/i.test(result.error.message)){
  // Existing vector repair remains preferable for small models. On dense
  // traces, use the shared grid first to avoid repeated whole-face offsets.
  function tryGrid(){
   if(typeof OffscreenCanvas!=='function')return;
   const candidate=gridPartition();
   const attempt=buildFace(candidate);
   if(attempt.error)return;
   partition=candidate;
   result=attempt;
   warnings.push('Rebuilt fine color boundaries on a shared grid. Inspect small details in the artwork preview.');
  }
  const dense=[...face.values()].reduce((total,shape)=>total+shape.numVert(),0)>1000;
  if(dense)tryGrid();
  repair:for(const radius of result.error?[.005,.02,.05]:[]){
   for(const close of [true,false]){
    const candidate=repairFace(result.fill,radius,close);
    if(!candidate)continue;
    const attempt=buildFace(candidate);
    if(attempt.error)continue;
    partition=candidate;
    result=attempt;
    warnings.push('Repaired a tiny face-color contact. Inspect the artwork preview before printing.');
    break repair;
   }
  }
  if(result.error&&!dense)tryGrid();
 }
 if(result.error)throw result.error;
 const preview=makePreview(partition),layers=result.parts;
 // Since the artwork face fills the entire footprint, the uncolored STL is one extrusion.
 const combined=includeSTL?exportLayer(baseShape,0,baseMM+topMM,'Coaster'):null;
 const b=baseShape.bounds();
 const dimensions={min:[...b.min,0],max:[...b.max,baseMM+topMM]};
 const output={preview,imprinted:false,baseFill,combined,base,parts:layers,dimensions,baseMM,topMM,widthMM,volume:baseShape.area()*(baseMM+topMM),warnings};
 const transfer=[output.base.buffer,...output.parts.map(p=>p.buffer)];if(combined)transfer.push(combined.buffer);postMessage(output,transfer);
 }catch(e){postMessage({error:e.message||String(e)});}finally{for(const object of owned.reverse())try{object.delete();}catch{}}
};
