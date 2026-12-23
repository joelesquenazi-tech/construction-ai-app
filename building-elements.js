// A room snapshot is committed atomically with the source-checked model report.
// Reviews live separately so replacing a report never overwrites human input.
(function(root){
'use strict';
const prefix='construction-ai-element-review-v1:';
function scope(source){
 if(!source?.project_id||!source.room_id||!source.sha256||!source.sheet_id||!source.page)throw Error('Incomplete floor source');
 return JSON.stringify([source.project_id,source.room_id]);
}
function identity(source,points){
 const endpoints=points.map(p=>p.slice()).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 return JSON.stringify([scope(source),source.sheet_id,source.page,source.sha256,source.revision??null,source.width_px,source.height_px,endpoints]);
}
function assemble(report){
 const {source,cadRoom}=report.plan;
 const records=[],byRef=new Map();
 function add(e){
  const id=identity(source,e.points);
  if(records.some(r=>r.id===id))throw Error('Duplicate element location');
  const record={...e,id,verification:'unverified'};
  records.push(record);
  for(const ref of e.dimensions){
   if(!ref.id)continue;
   if(!byRef.has(ref.id))byRef.set(ref.id,new Set());
   byRef.get(ref.id).add(record);
  }
 }
 if(report.status==='preliminary'){
  for(const [i,w] of report.walls.entries()){
   const [a,b]=w.evidence.points_px;
   const length=Math.hypot(a[0]-b[0],a[1]-b[1])*report.scale.metres_per_pixel/.3048;
   add({name:'W'+(i+1),kind:'wall centerline',points:[a,b],basis:'Paired lines and room scale',
    estimate:length,feet:length,height:w.bounds_m[5]/.3048,thickness:w.evidence.width_px*report.scale.metres_per_pixel/.3048,
    dimensions:[],scaleEvidence:w.evidence.scale,heightEvidence:w.evidence.height,
    elevation:w.evidence.elevation,status:'Scale estimate'});
  }
 }else if(cadRoom){
  for(const run of cadRoom.runs){
   add({name:run.id,kind:run.kind,points:[run.a,run.b],basis:run.layer,estimate:run.estimate??run.feet,
    feet:run.feet,height:null,thickness:null,dimensions:run.refs||[],elevation:null,
    status:run.status,scaleNote:cadRoom.scaleNote||null});
  }
 }
 for(const claimants of byRef.values())if(claimants.size>1)for(const record of claimants){
  record.feet=null;record.status='ambiguous dimension';
 }
 return {version:1,source,records};
}
function reviewKey(book,record){
 if(identity(book.source,record.points)!==record.id)throw Error('Drawing mismatch');
 return prefix+scope(book.source)+':'+record.id;
}
function read(storage,book,record){
 const value=JSON.parse(storage.getItem(reviewKey(book,record))||'null');
 return value||{decision:'pending',note:''};
}
function write(storage,book,record,decision,note){
 if(!['pending','keep','question','reject'].includes(decision)||typeof note!=='string'||note.length>500)throw Error('Invalid review');
 const key=reviewKey(book,record);
 if(decision==='pending'&&!note.trim()){storage.removeItem(key);return}
 storage.setItem(key,JSON.stringify({decision,note:note.trim(),updated:new Date().toISOString(),
  original:{name:record.name,kind:record.kind,filename:book.source.filename,points:record.points,estimate:record.estimate}}));
}
function previous(storage,book){
 const start=prefix+scope(book.source)+':',active=new Set(book.records.map(r=>reviewKey(book,r))),out=[];
 for(let i=0;i<storage.length;i++){
  const key=storage.key(i);
  if(key?.startsWith(start)&&!active.has(key))out.push(JSON.parse(storage.getItem(key)));
 }
 return out;
}
function format(ft){
 if(!Number.isFinite(ft))return 'Unresolved';
 const inches=Math.round(ft*12);
 return Math.floor(inches/12)+'′ '+inches%12+'″';
}
const api={assemble,identity,read,write,previous,format,prefix};
if(typeof module==='object')module.exports=api;else root.BuildingElements=api;
})(globalThis);
