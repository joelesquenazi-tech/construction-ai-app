const test=require('node:test'),assert=require('node:assert/strict');
const elements=require('../building-elements'),rules=require('../wall-reading-rules');
globalThis.ConstructionDimensionEvidence=require('../dimension-evidence');
const source={project_id:'p',room_id:'r',sheet_id:'floor',sha256:'first',page:1,width_px:900,height_px:600,filename:'floor.pdf'};
const wall=y=>({a:[0,y],b:[90,y],layer:'A-WALL-NEW'});
function book(walls,notes=[],change={}){
 const runs=rules.measure({walls,pxPerFoot:10},notes);
 return elements.assemble({plan:{source:{...source,...change},cadRoom:{runs}}});
}
test('review follows endpoints, not detection order, and is isolated across drawing revisions and rooms',()=>{
 const data=new Map(),store={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k),get length(){return data.size},key:i=>[...data.keys()][i]};
 const b=book([wall(0),wall(20)]);
 elements.write(store,b,b.records[0],'question','Return?');
 const next=book([wall(20),{...wall(0),a:[90,0],b:[0,0]}]);
 assert.equal(elements.read(store,next,next.records[1]).note,'Return?');
 assert.equal(elements.read(store,next,next.records[0]).decision,'pending');
 const changed=book([wall(0)],[],{sha256:'second'});
 assert.equal(elements.read(store,changed,changed.records[0]).decision,'pending');
 assert.equal(elements.previous(store,changed)[0].note,'Return?');
 assert.deepEqual(elements.previous(store,book([wall(0)],[],{room_id:'other'})),[]);
 assert.throws(()=>elements.write(store,changed,b.records[0],'keep',''));
 elements.write(store,next,next.records[1],'pending','');
 assert.equal(data.size,0);
});
test('9 feet is evidence only with matching endpoints; preserve conflicting readings without assigning a length',()=>{
 const note={id:'n',text:'9 FEET',source_kind:'raster_ocr'};
 assert.equal(book([wall(0)],[note]).records[0].dimensions.length,0);
 note.dimension_evidence={axis:'h',points_px:[[0,8],[90,8]],endpoint_evidence:[{},{}],association_status:'candidate_unverified'};
 const [r]=book([wall(0)],[note]).records;
 assert.equal(r.dimensions[0].origin,'raster_ocr');
 assert.equal(r.feet,9);assert.equal(r.verification,'unverified');
 const [conflict]=book([wall(0)],[{...note,text:'12 FEET'}]).records;
 assert.equal(conflict.status,'conflict');assert.equal(conflict.estimate,9);
 assert.equal(conflict.feet,null);assert.equal(conflict.dimensions[0].text,'12 FEET');
 const ambiguous=book([wall(0),wall(16)],[note]);
 assert.equal(ambiguous.records.length,2);
 for(const a of ambiguous.records){assert.equal(a.status,'ambiguous dimension');assert.equal(a.feet,null)}
});
