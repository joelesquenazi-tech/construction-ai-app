const test=require('node:test'),assert=require('node:assert/strict'),{build}=require('../automatic-room.js');
const source={sha256:'original',raster_sha256:'raster',sheet_id:'floor',page:1};
const wall=(id,axis,points_px)=>({id,axis,points_px,apparent_width_px:10});
const measure=(id,text,axis,points_px)=>({id,text,dimension_evidence:{association_status:'candidate_unverified',axis,points_px,issues:[],endpoint_evidence:[{kinds:['witness_intersection']},{kinds:['witness_intersection']}]}});
function fixture(){return {floor:{source,candidates:[wall('t','h',[[145,65],[475,65]]),wall('b','h',[[145,331],[475,331]]),wall('l','v',[[145,65],[145,331]]),wall('r','v',[[475,65],[475,331]])],findings:[{id:'label',text:'TREATMENT',bbox:{x:240,y:160,width:60,height:12}},measure('length','10 FEET','h',[[150,350],[470,350]]),measure('width','8 FEET','v',[[110,70],[110,326]])]},elevations:[{source:{...source,sheet_id:'elevation'},findings:[{id:'e-label',text:'TREATMENT ELEVATION'},{id:'height',text:'CEILING HEIGHT 9 FEET'}]}]}}
test('automatically builds actual source-positioned shell without manual calibration or wall traces',()=>{
 const input=fixture(),r=build(input);assert.equal(r.status,'preliminary');assert.equal(r.walls.length,4);
 assert(Math.abs(r.clear_dimensions_m.length-3.048)<1e-9);assert(Math.abs(r.clear_dimensions_m.width-2.4384)<1e-9);assert(Math.abs(r.height.metres-2.7432)<1e-9);
 assert(r.walls.every(w=>w.origin==='automatic'&&w.verification==='unverified'&&w.evidence.source===source&&w.bounds_m.every(Number.isFinite)));
 assert.equal(r.scale.evidence.length,2);assert(r.issues.some(i=>i.code==='shell_only'));
});
test('parallel lines without a label or independent dimensions cannot become geometry',()=>{
 for(const missing of ['label','length','width']){const f=fixture();f.floor.findings=f.floor.findings.filter(x=>x.id!==missing);assert.equal(build(f).walls.length,0,missing)}
});
test('same-axis, ambiguous, unsupported or contradictory dimension evidence stays unresolved',()=>{
 for(const mutate of [f=>f.floor.findings[2].dimension_evidence.axis='h',f=>f.floor.findings[1].dimension_evidence.association_status='ambiguous',f=>f.floor.findings[1].dimension_evidence.issues=['compact_endpoint_marks_require_review'],f=>f.floor.findings[2].text='12 FEET']){
  const f=fixture();mutate(f);assert.equal(build(f).status,'unresolved');
 }
});
test('no guessed height, ceiling datum conversion, elevation ownership or conflict resolution',()=>{
 for(const notes of [[{text:'TREATMENT ELEVATION'}],[{text:'BEDROOM ELEVATION'},{text:'CEILING HEIGHT 9 FEET'}],[{text:'TREATMENT'},{text:'TOP OF WALL 109 FEET'}],[{text:'TREATMENT'},{text:'CEILING HEIGHT 9 FEET'},{text:'CEILING HEIGHT 10 FEET'}]]){
  const f=fixture();f.elevations[0].findings=notes;assert.equal(build(f).walls.length,0);
 }
});
test('broken walls, internal wall proposals and existing corrections block reconstruction',()=>{
 let f=fixture();f.floor.candidates[0].points_px[1][0]=360;assert.equal(build(f).walls.length,0);
 f=fixture();f.floor.candidates.push(wall('interior','h',[[200,220],[400,220]]));assert.equal(build(f).walls.length,0);
 f=fixture();f.hasCorrections=true;assert.equal(build(f).issues[0].code,'corrections');
});
test('two dimensioned rooms cannot be silently reduced to the first room',()=>{
 const f=fixture(),copy=fixture();
 for(const c of copy.floor.candidates){c.id+='2';c.points_px=c.points_px.map(p=>[p[0]+600,p[1]])}
 for(const n of copy.floor.findings){n.id+='2';if(n.bbox)n.bbox.x+=600;if(n.dimension_evidence)n.dimension_evidence.points_px=n.dimension_evidence.points_px.map(p=>[p[0]+600,p[1]])}
 f.floor.candidates.push(...copy.floor.candidates);f.floor.findings.push(...copy.floor.findings);
 assert.equal(build(f).issues[0].code,'multiple_rooms');
});

test('diagonal mislabeled boundaries and multiple elevation room labels are refused',()=>{
 let f=fixture();f.floor.candidates[0].points_px[1][1]+=20;assert.equal(build(f).status,'unresolved');
 f=fixture();f.elevations[0].findings.push({text:'BEDROOM ELEVATION'});assert.equal(build(f).status,'unresolved');
});
const propose=require('../boundary-plan.js');
test('closed L-shaped boundary, doorway break, and full-width partition',()=>{
 const path=[[0,0],[300,0],[300,150],[150,150],[150,300],[0,300]];
 const walls=path.map((p,i)=>wall(i,i%2?'v':'h',[p,path[(i+1)%6]]));
 assert.equal(propose(walls).loops[0].length,6);
 assert.equal(propose([...walls.slice(1),wall('a','h',[[0,0],[100,0]]),wall('b','h',[[195,0],[300,0]])]).loops.length,0);
 const f=fixture();f.floor.candidates.push(wall('divider','h',[[145,200],[475,200]]));
 assert.equal(propose(f.floor.candidates).loops.length,2);
 assert.equal(build(f).walls.length,0);
});
test('a different named room cannot inherit this shell',()=>{
 const f=fixture();f.roomName='Kitchen';assert.equal(build(f).issues[0].code,'room_mismatch');
});
function referenced(){
 const f=fixture(),page=f.elevations[0];
 page.source.width_px=600;page.source.height_px=400;
 page.findings=[{id:'view',text:'1 TREATMENT EAST ELEVATION'},
  {id:'sheet',text:'ID-200.10',bbox:{x:500,y:360,width:70,height:10}},
  {id:'finish',text:'PT-01',bbox:{x:100,y:100,width:30,height:10}},
  {id:'span',text:'CLEAR WIDTH: 8 FEET'},{id:'height',text:'ROOM HEIGHT 9 FEET'}];
 f.floor.findings.push({id:'callout',text:'1/ID-200.10',bbox:{x:438,y:155,width:29,height:10}});
 return f;
}
test('view needs a matching callout and measured span; a title is not a compass',()=>{
 const f=referenced(),r=build(f);
 assert.equal(r.status,'preliminary');assert.equal(r.walls[1].evidence.elevation.callout.id,'callout');
 assert.equal(r.walls[0].evidence.elevation,null);
 f.floor.findings.pop();assert.equal(build(f).walls.length,0);
});
test('competing references, incompatible spans and local ceiling heights block the shell',()=>{
 for(const change of [f=>f.elevations.push(structuredClone(f.elevations[0])),f=>f.elevations[0].findings[3].text='CLEAR WIDTH: 12 FEET',f=>f.elevations[0].findings[4].text='CEILING HEIGHT 9 FEET']){
  const f=referenced();change(f);assert.equal(build(f).walls.length,0);
 }
});
test('multi-view title matches survive dense linework, without assigning a shared width',()=>{
 const f=referenced();f.elevations[0].findings.push({id:'north',text:'2 TREATMENT NORTH ELEVATION'});
 const r=build(f);assert.equal(r.walls.length,0);assert.deepEqual(r.links.views.map(v=>v.status),['room_only','room_only']);
});
test('the same compass direction cannot be assigned to opposite walls',()=>{
 const f=referenced(),other=structuredClone(f.elevations[0]);
 other.findings[0].text='2 TREATMENT EAST ELEVATION';
 f.elevations.push(other);
 f.floor.findings.push({id:'other',text:'2/ID-200.10',bbox:{x:152,y:155,width:29,height:10}});
 const r=build(f);assert.equal(r.walls.length,0);assert.ok(r.links.views.every(v=>v.status==='conflict'));
});
