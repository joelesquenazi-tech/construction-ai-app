const test=require('node:test'),assert=require('node:assert/strict');
const cad=require('../cad-room'),rules=require('../wall-reading-rules');
globalThis.ConstructionDimensionEvidence=require('../dimension-evidence');
function fixture(){
 const path=[[0,0],[80,0],[80,20],[140,20],[140,100],[0,100],[0,70],[0,40],[0,0]];
 const ops=path.slice(1).flatMap((b,i)=>[['beginMarkedContentProps',['OC',{id:i===6?'A-DOOR-LEAF':'A-WALL-NEW'}]],['constructPath',[20,[[0,...path[i],1,...b]]]],['endMarkedContent',null]]);
 const lines=cad.extract(ops,[1,0,0,1,0,0],id=>id);
 const notes=[{text:'OFFICE',bbox:{x:30,y:30,width:12,height:5}},{text:'SCALE: 1/8" = 1\' - 0"'}];
 return {lines,notes};
}
test('CAD closure preserves return and door; removing door does not invent the missing wall',()=>{
 const {lines,notes}=fixture(),room=cad.fromPdf({cad:lines,paperScale:1},notes,'Office');
 assert.equal(room.runs.length,8);assert.equal(room.runs.filter(w=>w.door).length,1);
 assert.equal(room.runs[0].feet,80/9);
 assert.equal(cad.findRoom(lines.filter(l=>l.layer!=='A-DOOR-LEAF'),notes,'Office'),undefined);
 assert.equal(cad.findRoom(lines,notes,'Lobby'),undefined);
 assert.equal(rules.readScale([...notes,{text:'SCALE: NTS'}],1),undefined);
});
test('only associated dimensions can challenge or support printed scale',()=>{
 const room={walls:[{a:[0,0],b:[90,0],layer:'A-WALL-NEW'}],pxPerFoot:9};
 const note={text:'12 FEET',dimension_evidence:{axis:'h',points_px:[[0,8],[90,8]],endpoint_evidence:[{},{}],association_status:'candidate_unverified'}};
 assert.equal(rules.measure(room,[note])[0].feet,null);
 note.text='10 FEET';assert.match(rules.measure(room,[note])[0].status,/agrees/);
 note.dimension_evidence.points_px=[[25,8],[115,8]];assert.equal(rules.measure(room,[note])[0].refs.length,0);
});
const vector=globalThis.VectorRoom=require('../vector-room');
function strokes(weight=1,offset=0){
 const x=offset;
 return [['setLineWidth',[weight]],['constructPath',[20,[[0,x,0,1,120,0,1,120,90,1,x,90]]]],
 ['constructPath',[20,[[0,x,90,1,x,0]]]]];
}
test('unlayered PDF line weights: ignore text clutter and keep a unique candidate unverified',()=>{
 const notes=[{text:'OFFICE',bbox:{x:35,y:44,width:25,height:4}}];
 const raw={strokes:vector.collect([...strokes(),['setLineWidth',[.3]],['constructPath',[20,[[0,10,45,1,105,45]]]]],[1,0,0,1,0,0])};
 const room=cad.fromPdf(raw,notes,'Office');
 assert.equal(room.inferred,true);assert.equal(room.runs.length,4);
 assert.ok(room.runs.every(w=>w.kind==='possible wall'&&w.feet===null));
 assert.equal(vector.propose(raw.strokes,[],'Office'),undefined);
 const competing=vector.collect([...strokes(),...strokes(2,10)],[1,0,0,1,0,0]);
 assert.equal(vector.propose(competing,notes,'Office'),undefined);
});
test('open or clipped-only paths do not qualify as a vector room',()=>{
 const notes=[{text:'OFFICE',bbox:{x:35,y:44,width:25,height:4}}];
 for(const ops of [strokes().slice(0,2),strokes().map(([name,args])=>[name,name==='constructPath'?[28,args[1]]:args])]){
  assert.equal(vector.propose(vector.collect(ops,[1,0,0,1,0,0]),notes,'Office'),undefined);
 }
});
test('a single closed stroke is eligible, but not a page frame',()=>{
 const notes=[{text:'OFFICE',bbox:{x:35,y:44,width:25,height:4}}];
 const paths=vector.collect([['constructPath',[20,[[0,5,5,1,120,5,1,120,90,1,5,90,4]]]]],[1,0,0,1,0,0]);
 assert.equal(cad.fromPdf({strokes:paths,width:125,height:95},notes,'Office'),undefined);
 assert.equal(cad.fromPdf({strokes:paths,width:400,height:400},notes,'Office').runs.length,4);
});
