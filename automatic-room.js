/* Narrow automatic room reconstruction. Paired lines alone never establish walls.
 * Requires one labeled, closed orthogonal room, matching clear-inside dimensions
 * in two axes, and a consistent explicit room/ceiling height on named elevations.
 * Produces an UNVERIFIED shell, not complete architectural geometry. */
(function(root,factory){
 const api=factory(typeof module==='object'&&module.exports?require('./dimension-evidence.js'):root.ConstructionDimensionEvidence);
 if(typeof module==='object'&&module.exports)module.exports=api;else root.ConstructionAutomaticRoom=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(dim){
 'use strict';
 const version=6,normal=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
 const finite=Number.isFinite,near=(a,b,t=3)=>Math.abs(a-b)<=t;
 const unresolved=(code,message)=>({version,status:'unresolved',walls:[],issues:[{code,message}]});
 function validLine(c){return ['h','v'].includes(c?.axis)&&c.points_px?.length===2&&c.points_px.every(p=>Array.isArray(p)&&p.length===2&&p.every(finite))&&near(c.points_px[0][c.axis==='h'?1:0],c.points_px[1][c.axis==='h'?1:0],.01)&&finite(c.apparent_width_px)&&c.apparent_width_px>=3&&c.apparent_width_px<=100}
 function line(c){const [a,b]=c.points_px;return {...c,fixed:c.axis==='h'?a[1]:a[0],lo:Math.min(...[a,b].map(p=>p[c.axis==='h'?0:1])),hi:Math.max(...[a,b].map(p=>p[c.axis==='h'?0:1]))}}
 function rectangles(candidates){
  const all=candidates.filter(validLine).map(line),h=all.filter(c=>c.axis==='h'),v=all.filter(c=>c.axis==='v'),out=[];
  for(let i=0;i<h.length;i++)for(let j=i+1;j<h.length;j++)for(let k=0;k<v.length;k++)for(let l=k+1;l<v.length;l++){
   const [top,bottom]=[h[i],h[j]].sort((a,b)=>a.fixed-b.fixed),[left,right]=[v[k],v[l]].sort((a,b)=>a.fixed-b.fixed);
   if(right.fixed-left.fixed<60||bottom.fixed-top.fixed<60)continue;
   if(![top,bottom].every(w=>near(w.lo,left.fixed,left.apparent_width_px+3)&&near(w.hi,right.fixed,right.apparent_width_px+3))||
      ![left,right].every(w=>near(w.lo,top.fixed,top.apparent_width_px+3)&&near(w.hi,bottom.fixed,bottom.apparent_width_px+3)))continue;
   const inner=[left.fixed+left.apparent_width_px/2,top.fixed+top.apparent_width_px/2,right.fixed-right.apparent_width_px/2,bottom.fixed-bottom.apparent_width_px/2];
   const selected=[top,right,bottom,left];
   if(all.some(c=>!selected.includes(c)&&(c.axis==='h'
    ? c.fixed>inner[1]+3&&c.fixed<inner[3]-3&&c.hi>inner[0]+3&&c.lo<inner[2]-3
    : c.fixed>inner[0]+3&&c.fixed<inner[2]-3&&c.hi>inner[1]+3&&c.lo<inner[3]-3)))continue;
   out.push({top,bottom,left,right,inner,selected});
  }
  return out;
 }
 function inside(box,r){return box&&[box.x,box.y,box.width,box.height].every(finite)&&box.width>0&&box.height>0&&box.x>r[0]&&box.y>r[1]&&box.x+box.width<r[2]&&box.y+box.height<r[3]}
 function scaleFor(rect,findings){
  const [x0,y0,x1,y1]=rect.inner,scales=[];
  for(const f of findings){
   const e=f.dimension_evidence,m=dim.parseMeasurement(f.text);
   if(!m||e?.association_status!=='candidate_unverified'||e.issues?.length||e.points_px?.length!==2||e.endpoint_evidence?.length!==2)continue;
   const [a,b]=e.points_px;if(![a,b].every(p=>Array.isArray(p)&&p.length===2&&p.every(finite)))continue;
   const axis=e.axis,index=axis==='h'?0:1,low=Math.min(a[index],b[index]),high=Math.max(a[index],b[index]);
   let accepted=false;
   if(axis==='h')accepted=near(low,x0)&&near(high,x1)&&near(a[1],b[1])&&Math.min(Math.abs(a[1]-y0),Math.abs(a[1]-y1))<.35*(y1-y0);
   if(axis==='v')accepted=near(low,y0)&&near(high,y1)&&near(a[0],b[0])&&Math.min(Math.abs(a[0]-x0),Math.abs(a[0]-x1))<.35*(x1-x0);
   if(accepted)scales.push({axis,metres_per_pixel:m.metres/(high-low),finding_id:f.id,text:f.text,origin:f.source_kind||"drawing",points_px:e.points_px,metres:m.metres});
  }
  if(!['h','v'].every(axis=>scales.some(s=>s.axis===axis)))return null;
  const mean=scales.reduce((n,s)=>n+s.metres_per_pixel,0)/scales.length;
  if(!(mean>.00002&&mean<.1)||scales.some(s=>Math.abs(s.metres_per_pixel/mean-1)>.02))return {conflict:true};
  return {metres_per_pixel:mean,evidence:scales,verification:'unverified',check:'orthogonal_dimension_agreement',tolerance:.02};
 }
 // Never infer plan north from page orientation. A direction is a view title,
 // not a wall ID. A wall link also needs a unique local reference and span.
 function unique(items){
  const byPlace=new Map();
  for(const f of items){
   const b=f.bbox;
   byPlace.set(JSON.stringify([normal(f.text),b?Math.round(b.x):f.id,b?Math.round(b.y):f.id]),f);
  }
  return [...byPlace.values()];
 }
 function crossReference(floor,elevations,roomName='',geometry=null){
  const plan=unique(floor.findings),views=[],roomKey=s=>normal(s).replace(/ ROOM$/,'');
  const wanted=roomKey(roomName),specific=wanted&&wanted!=='GENERAL EXISTING DRAWINGS';
  const evidence=f=>({id:f.id,text:f.text,bbox:f.bbox});
  for(const page of elevations){
   const rows=unique(page.findings);
   const sheets=rows.filter(f=>/^[A-Z]{1,4}-?\d{2,4}(?:\.\d{1,3})?$/i.test(f.text.trim()));
   const block=sheets.filter(f=>f.bbox&&f.bbox.x>page.source?.width_px*.75&&f.bbox.y>page.source?.height_px*.75);
   const sheet=block.length===1?block[0].text.trim().toUpperCase():null;
   const titles=rows.filter(f=>/\b(NORTH|SOUTH|EAST|WEST) ELEVATION$/.test(normal(f.text)));
   for(const title of titles.slice(0,64)){
    const match=normal(title.text).match(/^(?:(\d{1,2}) )?(.+?) (NORTH|SOUTH|EAST|WEST) ELEVATION$/);
    if(!match)continue;
    const [,prefix,name,direction]=match,b=title.bbox;
    const nearby=b?rows.filter(f=>/^\d{1,2}$/.test(f.text.trim())&&f.bbox&&
     Math.abs(f.bbox.y-b.y)<b.height&&f.bbox.x<b.x&&b.x-f.bbox.x<4*b.height):[];
    const number=prefix||(nearby.length===1?nearby[0].text.trim():null);
    const labels=plan.filter(f=>roomKey(f.text)===roomKey(name));
    const label=labels.length===1?labels[0]:null,box=label?.bbox;
    const numbers=box?plan.filter(f=>/^\d{2,4}[A-Z]?$/.test(f.text.trim())&&f.bbox&&
     Math.abs(f.bbox.x+f.bbox.width/2-box.x-box.width/2)<Math.max(box.width/2,box.height)&&
     f.bbox.y>=box.y&&f.bbox.y-box.y<3*box.height):[];
    const view={name,direction,number,sheet,source:page.source,title:evidence(title),
     roomNumber:numbers.length===1?numbers[0].text.trim():null,planLabel:label&&evidence(label),
     status:'unresolved',reason:'No unique matching room label on plan.'};
    views.push(view);
    if(!label||numbers.length>1)continue;
    if(specific&&roomKey(name)!==wanted){view.reason='Different selected room.';continue}
    view.status='room_only';view.reason='Room name matches; wall not located.';
    if(!geometry||!box||!inside(box,geometry.rect.inner)||!sheet||!number)continue;
    const refs=plan.filter(f=>f.text.toUpperCase().replace(/\s/g,'')===number+'/'+sheet&&inside(f.bbox,geometry.rect.inner));
    if(refs.length!==1){view.reason='Missing or ambiguous plan callout.';continue}
    const ref=refs[0],r=ref.bbox,x=r.x+r.width/2,y=r.y+r.height/2;
    const [l,t,right,bottom]=geometry.rect.inner;
    const nearEdges=[y-t,right-x,bottom-y,x-l].map((d,i)=>({d,i})).filter(a=>a.d<.15*Math.min(right-l,bottom-t));
    if(nearEdges.length!==1){view.reason='Callout does not identify a single nearby wall.';continue}
    const index=nearEdges[0].i;
    const widths=rows.filter(f=>/^\s*(?:CLEAR|WALL) WIDTH\s*[:=]/i.test(f.text));
    if(titles.length!==1||widths.length!==1||rows.filter(f=>/\bELEVATION$/.test(normal(f.text))).length!==1){
     view.reason='No isolated view with one explicit width.';continue
    }
    const width=dim.parseMeasurement(widths[0].text.replace(/^[^:=]*[:=]/,'').trim());
    if(!width)continue;
    view.planSpan=(index%2?bottom-t:right-l)*geometry.scale.metres_per_pixel;
    view.elevationSpan=width.metres;view.callout=evidence(ref);view.width=evidence(widths[0]);
    if(Math.abs(view.planSpan-width.metres)>.003){view.status='conflict';view.reason='Plan and elevation widths disagree.';continue}
    view.rotation=(index-['NORTH','EAST','SOUTH','WEST'].indexOf(direction)+4)%4;
    view.wall='auto-wall-'+index;view.status='candidate';view.reason='Callout and span agree; orientation unverified.';
   }
  }
  const duplicates=views.filter(v=>views.some(w=>w!==v&&((v.wall&&v.wall===w.wall)||
   (v.sheet&&v.number&&v.sheet===w.sheet&&v.number===w.number))));
  for(const v of duplicates){delete v.wall;v.status='conflict';v.reason='Duplicate reference or competing wall links.'}
  if(new Set(views.filter(v=>v.wall).map(v=>v.rotation)).size>1){
   for(const v of views.filter(v=>v.wall)){delete v.wall;v.status='conflict';v.reason='View directions disagree with the wall order.'}
  }
  return {planSource:floor.source,views};
 }
 function heightFor(label,elevations,links){
  const notes=[];
  for(const page of elevations){
   const linked=links.views.filter(v=>v.source===page.source&&v.status==='candidate');
   const matches=t=>t===label||t===label+' ELEVATION'||linked.some(v=>normal(v.title.text)===t);
   const namedViews=page.findings.map(f=>normal(f.text)).filter(t=>!t.startsWith('CEILING HEIGHT')&&!t.startsWith('ROOM HEIGHT')&&/\b(?:ELEVATION|BEDROOM|BATHROOM|BATH|KITCHEN|OFFICE|TREATMENT|GYM|LOBBY|DINING|LIVING|CLOSET|GARAGE|LAUNDRY)\b/.test(t));
   if(namedViews.some(t=>!matches(t)))return {error:'More than one room/view may be present on an elevation. Height ownership is unresolved.'};
   if(!page.findings.some(f=>matches(normal(f.text))))return {error:'Elevation room labels do not uniquely match the floor-plan room.'};
   for(const f of page.findings){
    const match=String(f.text).trim().match(/^(?:CEILING HEIGHT|ROOM HEIGHT)\s*[:=]?\s*(.+?)(?:\s+AFF)?$/i);
    if(!match)continue;
    if(linked.length&&/^CEILING HEIGHT/i.test(f.text.trim())&&new Set(links.views.map(v=>v.wall)).size!==4)
     return {error:'A single directional ceiling note cannot establish a uniform height for all walls.'};
    const m=dim.parseMeasurement(match[1]);
    if(!m||m.metres<1.8||m.metres>8)return {error:'An explicit height note is outside this first supported range or cannot be read.'};
    notes.push({roomWide:/^ROOM HEIGHT/i.test(f.text.trim()),metres:m.metres,finding_id:f.id,source:page.source,box_px:f.bbox});
   }
  }
  if(links.views.length&&!notes.some(n=>n.roomWide)&&
   links.views.some(v=>!notes.some(n=>n.source===v.source)))return {error:'Directional height evidence is incomplete.'};
  if(!notes.length)return {error:'No explicit room or ceiling-height note was found on the matching elevations.'};
  if(notes.some(n=>Math.abs(n.metres-notes[0].metres)>.003))return {error:'The elevation height notes disagree. No uniform-height shell was generated.'};
  return {metres:notes[0].metres,evidence:notes,verification:'unverified'};
 }
 function build(input){
  const {floor,elevations,roomName}=input;
  if(!Array.isArray(floor?.findings)||!Array.isArray(elevations)||!elevations.every(p=>Array.isArray(p?.findings)))return unresolved('sources','Missing drawing evidence.');
  const links=crossReference(floor,elevations,roomName);
  const report=assemble(input,links);
  return {...report,links};
 }
 function assemble({floor,elevations,roomName='',hasCorrections=false},links){
  if(hasCorrections)return unresolved('corrections','Saved wall corrections require reconciliation before automatic geometry can be regenerated. They have been kept.');
  if(!floor?.source||!Array.isArray(floor.findings)||!Array.isArray(floor.candidates)||!elevations?.length)return unresolved('sources','A floor plan and matching elevations are needed for automatic reconstruction.');
  if(floor.candidates.length>36||floor.findings.length>2500||elevations.length>8)return unresolved('scope_limit','This drawing set exceeds the first automatic room-analysis limits.');
  const labels=floor.findings.filter(f=>normal(f.text)===normal(roomName)||/\b(?:ROOM|BEDROOM|BATHROOM|BATH|KITCHEN|OFFICE|TREATMENT|GYM|LOBBY|DINING|LIVING|CLOSET|GARAGE|LAUNDRY)\b/.test(normal(f.text)));
  const rooms=[];let conflicts=false;
  for(const rect of rectangles(floor.candidates)){
   const names=labels.filter(f=>inside(f.bbox,rect.inner));if(names.length!==1)continue;
   const scale=scaleFor(rect,floor.findings);if(scale?.conflict){conflicts=true;continue}if(!scale)continue;
   rooms.push({rect,scale,label:normal(names[0].text),labelEvidence:names[0].id});
  }
  if(conflicts)return unresolved('scale_conflict','Dimensions associated with the room disagree in scale. No geometry was generated.');
  if(rooms.length!==1)return unresolved(rooms.length?'multiple_rooms':'unsupported_footprint',rooms.length?'More than one dimensioned room fits this sheet. Room/view ownership is unresolved.':'The engine could not establish one closed rectangular room with matching inside dimensions in both directions. Automatic support for this layout is still incomplete.');
  const {rect,scale,label,labelEvidence}=rooms[0];
  Object.assign(links,crossReference(floor,elevations,roomName,{rect,scale}));
  if(links.views.some(v=>v.status!=='candidate'))return unresolved('view_links','Elevation-to-wall evidence is incomplete or conflicting. No directional height has been applied.');
  const height=heightFor(label,elevations,links);
  const selected=normal(roomName).replace(/ ROOM$/,'');
  if(selected&&selected!=='GENERAL EXISTING DRAWINGS'&&selected!==label.replace(/ ROOM$/,''))return unresolved('room_mismatch','The detected room label differs from the selected room. Only the sheet proposal is shown.');
  if(height.error)return unresolved('height',height.error);
  const m=scale.metres_per_pixel,[ix,iy,ax,ay]=rect.inner;
  const thicknesses=rect.selected.map(w=>w.apparent_width_px*m);
  if(thicknesses.some(t=>t<.06||t>.65))return unresolved('wall_width','Detected parallel-line spacing is outside the supported wall-width range.');
  const walls=rect.selected.map((w,i)=>{
   const [p,q]=w.points_px,t=w.apparent_width_px/2;
   const bounds=w.axis==='h'?[rect.left.fixed, w.fixed-t,0,rect.right.fixed,w.fixed+t,height.metres/m]:[w.fixed-t,rect.top.fixed,0,w.fixed+t,rect.bottom.fixed,height.metres/m];
   return {id:'auto-wall-'+i,origin:'automatic',verification:'unverified',bounds_m:bounds.map(n=>n*m),
    evidence:{source:floor.source,points_px:[p,q],width_px:w.apparent_width_px,elevation:links.views.find(v=>v.wall==='auto-wall-'+i)||null,room_label:labelEvidence,scale:scale.evidence,height:height.evidence}};
  });
  return {version,status:'preliminary',room:label,source:floor.source,scale,height,walls,
   clear_dimensions_m:{length:(ax-ix)*m,width:(ay-iy)*m,height:height.metres},
   issues:[{code:'shell_only',message:'Preliminary wall shell only. Doors, windows, ceiling details and finishes have not been reconstructed.'},
    {code:'assumption',message:'Wall identity and continuation to the stated room/ceiling height are provisional interpretations. This model is not verified for construction.'}]};
 }
 return {version,build,crossReference};
});
