// Executable PDF interpretation policy. These are drawing conventions, not code requirements.
(function(root){
const policy=Object.freeze({
 version:'1.1.0',
 layers:Object.freeze({'A-WALL-NEW':'wall face','A-WALL-COLS':'column face','A-DOOR-JAMB':'jamb','A-DOOR-LEAF':'opening'}),
 jambTolerance:0.1,
 minArea:20,
 rules:Object.freeze([
 'W01 · On layered plans, use listed visible CAD layers. Furniture, floor patterns, hatches and swing arcs cannot establish a wall.',
 'W02 · Require one labeled room inside a closed chain of horizontal and vertical faces. Never use the page border as a fallback.',
 'W03 · A door leaf closes the outline but stays open in 3D. Only bridge a jamb clearance up to one tenth of the room label height.',
 'W04 · Measure each face between turns. Keep offsets and returns separate. Never count an opening as wall length.',
 'W05 · Require a single recognized printed scale for approximate lengths. Suppress lengths for conflicting or unrecognized scale notes.',
 'W06 · Printed scale alone cannot verify a wall. Compare matching dimension endpoints separately; conflicts block a measured result.',
 'W07 · With no layers, compare connected strokes of similar printed weight. Reject competing enclosures. Thin rectangles may be openings; identity remains uncertain.'
 ])
});
function readScale(findings,paperScale){
 const notes=findings.filter(f=>/^\s*SCALE\s*:\s*\S/i.test(f.text));
 if(!notes.length||!(paperScale>0&&Number.isFinite(paperScale)))return;
 const values=new Set();
 for(const f of notes){
  const match=f.text.trim().match(/^SCALE\s*:\s*(\d+)\/(\d+)"\s*=\s*1'\s*-?\s*0"$/i);
  if(!match||!+match[1]||!+match[2])return;
  values.add(72*paperScale*match[1]/match[2]);
 }
 if(values.size===1)return {pxPerFoot:[...values][0],scaleNote:notes[0].text};
}
function measure(room,findings=[]){
 const runs=[];
 for(const w of room.walls){
  const prev=runs.at(-1),axis=w.a[0]===w.b[0]?1:0;
  if(prev&&prev.layer===w.layer&&prev.axis===axis&&prev.b.every((v,i)=>v===w.a[i])&&
    (w.b[axis]-w.a[axis])*(prev.b[axis]-prev.a[axis])>0)prev.b=w.b;
  else runs.push({...w,axis});
 }
 return runs.map((w,i)=>{
  const length=Math.abs(w.b[w.axis]-w.a[w.axis]),ft=room.pxPerFoot?length/room.pxPerFoot:null;
  const refs=[];
  for(const f of findings){
   const e=f.dimension_evidence;
   if(e?.association_status!=='candidate_unverified'||e.issues?.length||e.endpoint_evidence?.length!==2||e.points_px?.length!==2||e.axis!==(w.axis?'v':'h'))continue;
   const [a,b]=e.points_px,eps=Math.min(length*.015,2);
   if(Math.abs(a[1-w.axis]-w.a[1-w.axis])>length*.25||Math.abs(b[1-w.axis]-w.a[1-w.axis])>length*.25)continue;
   const ends=[a[w.axis],b[w.axis]].sort((x,y)=>x-y);
   if(Math.abs(ends[0]-Math.min(w.a[w.axis],w.b[w.axis]))>eps||Math.abs(ends[1]-Math.max(w.a[w.axis],w.b[w.axis]))>eps)continue;
   const m=root.ConstructionDimensionEvidence?.parseMeasurement(f.text);
   if(m)refs.push({id:f.id,text:f.text,feet:m.metres/.3048,points:e.points_px,box:f.bbox,origin:f.source_kind||'drawing'});
  }
  const conflict=refs.some(r=>Math.abs(r.feet-refs[0].feet)>.01||(ft&&Math.abs(r.feet-ft)>ft*.02));
  return {...w,id:'F'+(i+1),kind:room.inferred?(w.door?'possible opening':'possible wall'):w.door?'opening':policy.layers[w.layer],estimate:ft,feet:conflict?null:ft,refs,
   status:conflict?'conflict':!ft?'unscaled':refs.length?'dimension agrees · unverified':'scale estimate'};
 });
}
const api={policy,readScale,measure};
if(typeof module==='object')module.exports=api;else root.WallReading=api;
})(globalThis);
