/* Automatic path is primary. Manual tracing/calibration remain optional advanced tools. */
(()=>{'use strict';
const host=document.getElementById('model3d'),jobs=window.ConstructionScanJobs,pipeline=window.ConstructionAutomaticPipeline;
if(!host||!pipeline)return;
const panel=document.createElement('section');panel.id='automaticRoom';panel.className='geometry-preview';
panel.innerHTML='<h2>Automatic drawing model</h2><p>Saved floor plans and elevations are analyzed locally. No routine tracing, scale entry or room-dimension entry is required.</p><p id="automaticRoomStatus" role="status" aria-live="polite">Upload the floor plan and matching elevations to start.</p><button id="automaticRoomRetry" type="button">Analyze saved drawings again</button> <button id="automaticRoomCancel" type="button" hidden>Cancel analysis</button><svg id="automaticRoomScene" viewBox="0 0 700 450" role="img" aria-label="Preliminary wall shell reconstructed from drawing evidence" hidden></svg><label id="automaticRoomRotation" hidden>Rotate preview<input id="automaticRoomYaw" type="range" min="0" max="360" value="35"></label><p id="automaticRoomDimensions"></p><ul id="automaticRoomIssues"></ul><details><summary>Current automatic support</summary><p>First supported case: one clearly labeled rectangular room, two agreeing inside dimensions, and an explicit matching room/ceiling height. One page per file. Openings and architectural details remain unresolved. Complex layouts and cross-view interpretation still need engine development.</p></details>';
host.querySelector('.model-topbar').insertAdjacentElement('afterend',panel);
const advanced=document.createElement('details');advanced.id='manualModelTools';advanced.className='geometry-preview';
const summary=document.createElement('summary');summary.textContent='Optional manual tools and conceptual demo';advanced.append(summary);host.append(advanced);
for(const selector of ['.drawing-setup','#wallCandidatePanel','#geometryPreview','.model-workspace']){const item=host.querySelector(selector);if(item)advanced.append(item)}
host.querySelector('.section-head p').textContent='Automatic analysis builds supported preliminary geometry and lists unresolved information. Generated geometry is not yet verified for construction.';
host.querySelector('.model-source-note').textContent='Drawings stay on this device · automatic results remain preliminary';
const $=id=>document.getElementById(id),status=$('automaticRoomStatus'),key=room=>'construction-ai-automatic-room-v1:'+room.projectId+':'+room.roomId;
const compare=document.createElement('section'),dialog=$('modelUploadDialog');
compare.id='planCompare';compare.hidden=true;
compare.innerHTML=`<h3>Proposed floor plan</h3><p id="planSummary" role="status"></p>
<div id="planControls"><button type="button" data-layer="both">Overlay</button><button type="button" data-layer="source">Original</button><button type="button" data-layer="plan">Proposal</button>
<label>Zoom <input id="planZoom" type="range" min="1" max="5" step=".25" value="1"></label></div>
<div style="overflow:auto;max-height:55vh;background:white;border:1px solid #cddbea;border-radius:10px"><div id="planStage" style="position:relative;width:100%">
<img id="planImage" alt="Saved floor plan" style="display:block;width:100%;height:auto">
<svg id="planDrawing" role="img" aria-label="Automatically inferred boundaries and possible walls" style="position:absolute;inset:0;width:100%;height:100%"></svg></div></div>
<p id="planKey"></p>`;
function place(){
 if(dialog.open)dialog.append(compare);else panel.before(compare);
}
new MutationObserver(place).observe(dialog,{attributes:true,attributeFilter:['open']});place();
let imageURL;
function discardPlan(){
 compare.hidden=true;$('planDrawing').replaceChildren();$('planImage').removeAttribute('src');
 if(imageURL)URL.revokeObjectURL(imageURL);imageURL=null;
}
function layer(value){
 $('planImage').style.opacity=value==='plan'?'0':value==='both'?'.65':'1';
 $('planDrawing').style.display=value==='source'?'none':'block';
 for(const b of compare.querySelectorAll('[data-layer]'))b.setAttribute('aria-pressed',String(b.dataset.layer===value));
}
for(const b of compare.querySelectorAll('[data-layer]'))b.onclick=()=>layer(b.dataset.layer);
$('planZoom').oninput=()=>{$('planStage').style.width=100*Number($('planZoom').value)+'%'};
function drawPlan(svg,plan,report){
 const source=plan.source;
 svg.replaceChildren();svg.setAttribute('viewBox',[0,0,source.width_px,source.height_px].join(' '));
 const draw=(tag,attrs)=>{
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v]of Object.entries(attrs))el.setAttribute(k,v);
  svg.append(el);
 };
 const {loops,segments}=window.proposeBoundaries(plan.candidates);
 const stroke=Math.max(source.width_px,source.height_px)/450;
 for(const path of loops)draw('polygon',{points:path.join(' '),fill:'#0b9c91','fill-opacity':.12});
 for(const s of segments)draw('polyline',{points:s.points.join(' '),stroke:s.closed?'#007e78':'#ba5700',
  'stroke-width':Math.max(stroke,s.width*.65),'stroke-opacity':.78,'stroke-dasharray':s.closed?'none':[stroke*3,stroke*2].join(' ')});
 if(plan.cadRoom){
  svg.replaceChildren();
  const {loop,walls}=plan.cadRoom;
  draw('polygon',{points:loop.join(' '),fill:'#24b5a5','fill-opacity':.19});
  for(const w of walls)draw('polyline',{points:[w.a,w.b].join(' '),stroke:w.door?'#dc7500':'#007a76','stroke-width':stroke*.48});
 }
 const shell=report?.status==='preliminary';
 if(shell)for(const wall of report.walls){
  const [x,y,,right,bottom]=wall.bounds_m.map(n=>n/report.scale.metres_per_pixel);
  draw('rect',{x,y,width:right-x,height:bottom-y,fill:'#205bed','fill-opacity':.6,stroke:'#163bac','stroke-width':stroke});
 }
 return {segments,loops,shell};
}
function showPlan(plan,blob,report){
 const svg=$('planDrawing'),source=plan.source;
 if(blob){
  discardPlan();imageURL=URL.createObjectURL(blob);$('planImage').src=imageURL;
  $('planZoom').value='1';$('planZoom').oninput();layer('both');
 }
 const {segments,loops,shell}=drawPlan(svg,plan,report);
 $('planSummary').textContent=source.filename+' · '+(plan.limited?'Partial result · ':'')+(segments.length?
  loops.length+' closed area(s) · '+plan.candidates.length+' possible wall runs. Unverified.':'No paired wall lines detected. No outline inferred.');
 $('planKey').textContent='Teal: closed boundaries. Dashed orange: open linework.'+(shell?' Blue: walls used in the 3D preview.':'')+' Review is optional.';
 if(plan.cadRoom&&!shell){
  $('planSummary').textContent=plan.cadRoom.label+(plan.cadRoom.inferred?' · Inferred from unlayered linework':' · Preliminary outline from PDF wall layers');
  $('planKey').textContent=plan.cadRoom.inferred?'Teal: possible walls. Orange: possible openings. No layer confirmation.':'Teal: inferred inside faces. Orange: door leaf used as a boundary, left open in 3D.';
 }
 compare.hidden=false;
}

// The drawing library can contain different pages than the 3D workspace.
const sheet=$('sheet'),bar=document.createElement('div');
bar.id='sheetPlanBar';bar.hidden=true;
bar.innerHTML='<label>Floor plan <select id="sheetPlanMode"><option value="both">Overlay</option><option value="source">Original</option><option value="plan">Proposal</option></select></label> <span id="sheetPlanStatus" role="status"></span>';
$('viewport').before(bar);
const drawing=document.createElementNS('http://www.w3.org/2000/svg','svg');
drawing.id='sheetPlanOverlay';drawing.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:none';
drawing.setAttribute('preserveAspectRatio','none');sheet.after(drawing);
let controller,delay;
function resetSheet(){
 clearTimeout(delay);controller?.abort();bar.hidden=true;
 drawing.replaceChildren();drawing.style.display='none';sheet.style.opacity='';
}
$('sheetPlanMode').onchange=()=>{
 const mode=$('sheetPlanMode').value;
 drawing.style.display=mode==='source'?'none':'block';
 sheet.style.opacity=mode==='plan'?'0':mode==='both'?'.65':'';
 drawing.style.background=mode==='plan'?'white':'transparent';
};
function scheduleSheet(){
 resetSheet();
 if(sheet.hidden||!sheet.src.startsWith('blob:')||$('selectedDrawingType')?.value!=='floor-plan')return;
 const src=sheet.src;
 controller=new AbortController();const {signal}=controller;
 bar.hidden=false;$('sheetPlanMode').disabled=true;$('sheetPlanStatus').textContent='Finding boundaries…';
 delay=setTimeout(async()=>{
  try{
   const blob=await (await fetch(src,{signal})).blob();
   if(signal.aborted||sheet.src!==src)return;
   await sheet.decode();
   if(signal.aborted||sheet.src!==src)return;
   const plan=await pipeline.planOnly(blob,{width_px:sheet.naturalWidth,height_px:sheet.naturalHeight},signal);
   if(signal.aborted||sheet.src!==src)return;
   const {loops,segments}=drawPlan(drawing,plan);
   $('sheetPlanStatus').textContent=(plan.limited?'Partial · ':'')+(segments.length?
    loops.length+' closed area(s) in teal · open lines dashed · unverified':'No paired wall lines found.');
   if(segments.length){
    $('sheetPlanMode').disabled=false;$('sheetPlanMode').value='both';$('sheetPlanMode').onchange();
   }
  }catch(err){if(!signal.aborted&&src===sheet.src)$('sheetPlanStatus').textContent='Boundary analysis unavailable. Original drawing shown.'}
 },400);
}
window.addEventListener('construction-drawing-selected',scheduleSheet);
window.addEventListener('construction-room-change',resetSheet);
$('selectedDrawingType')?.addEventListener('change',scheduleSheet);
new MutationObserver(scheduleSheet).observe(sheet,{attributes:true,attributeFilter:['src','hidden']});
scheduleSheet();
let active=null,starting=false,cycle=0,last='',result=null,scheduled;
const checks=document.createElement('section');checks.id='elevationChecks';
$('automaticRoomIssues').before(checks);
function showChecks(report){
 if(!report.links)return;
 const heading=document.createElement('h3');heading.textContent='Plan and elevation checks';checks.append(heading);
 const list=document.createElement('ul');checks.append(list);
 for(const view of report.links.views){
  const row=document.createElement('li'),name=document.createElement('strong');
  name.textContent=[view.name,view.roomNumber,view.direction,view.number&&'View '+view.number,view.sheet||view.source.filename].filter(Boolean).join(' · ');
  row.append(name,document.createElement('br'),view.reason);
  if(view.planSpan)row.append(' Plan: '+(view.planSpan/.3048).toFixed(2)+' ft · Elevation: '+(view.elevationSpan/.3048).toFixed(2)+' ft.');
  list.append(row);
 }
 if(!report.links.views.length)checks.append('No directional wall references matched. Any preliminary height is room-level only.');
}
const sketch=document.createElement('section');sketch.hidden=true;
sketch.innerHTML='<h3>3D wall study</h3><p></p><canvas width="1100" height="680" style="width:100%;border-radius:12px;touch-action:pan-y" aria-label="Preliminary PDF wall surfaces"></canvas><label>Rotate <input type="range" min="0" max="360" value="335"></label> <label><input type="checkbox" checked> Cut away near walls</label>';
panel.querySelector('h2').after(sketch);
const log=document.createElement('details');sketch.append(log);
function reportFaces(room){
 log.replaceChildren();const summary=document.createElement('summary');summary.textContent='Wall reading rules · '+room.policy;log.append(summary);
 for(const rule of window.WallReading.policy.rules){const line=document.createElement('p');line.textContent=rule;log.append(line)}
}
const canvas=sketch.querySelector('canvas'),[yaw,cut]=sketch.querySelectorAll('input');
function repaint(){
 if(sketch.hidden)return;
 window.CadRoom.draw(canvas.getContext('2d'),result.plan.cadRoom,yaw.value*Math.PI/180,.66,cut.checked);
}
yaw.oninput=cut.onchange=repaint;
let drag;
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,+yaw.value]};
canvas.onpointermove=e=>{if(drag){yaw.value=(drag[1]+(e.clientX-drag[0])*.6+3600)%360;repaint()}};
canvas.onlostpointercapture=()=>{drag=null};
const register=document.createElement('section');
register.hidden=true;
register.innerHTML=`<h3>Walls and openings</h3>
<p id="elementCount"></p>
<div id="elementCard">
<label>Drawing element <select id="elementPicker"></select></label>
<button type="button" id="locateElement">Show on plan</button>
<p id="elementEvidence" style="white-space:pre-line"></p>
<details id="elementReview"><summary>Optional review</summary>
<p>Reviews stay in this browser. The drawing and 3D preview show the original proposal.</p>
<label>Decision <select id="elementDecision"><option value="pending">Unreviewed</option><option value="keep">Keep proposal</option><option value="question">Needs checking</option><option value="reject">Reject proposal</option></select></label>
<label>Note <textarea id="elementNote" maxlength="500"></textarea></label>
<button type="button" id="saveElementReview">Save review</button>
<button type="button" id="resetElementReview">Clear review</button>
<p id="elementMessage" role="status"></p></details></div>
<details id="pastElements" hidden><summary>Earlier reviews · not applied</summary><ul></ul></details>`;
panel.append(register);
function showElements(book){
 if(!book)return;
 const api=window.BuildingElements,{records,source}=book,picker=$('elementPicker'),fmt=api.format;
 const past=$('pastElements'),list=past.querySelector('ul');
 list.replaceChildren();past.hidden=true;
 try{
  for(const old of api.previous(localStorage,book)){
   const row=document.createElement('li');
   row.textContent=[old.original.filename,old.original.name,old.original.kind,old.decision,old.note].filter(Boolean).join(' · ');
   list.append(row);past.hidden=false;
  }
 }catch{past.hidden=true}
 register.hidden=!records.length&&past.hidden;
 $('elementCard').hidden=!records.length;
 const problems=records.filter(r=>['conflict','ambiguous dimension'].includes(r.status)).length;
 $('elementCount').textContent=records.length+' proposed elements · '+records.filter(r=>r.kind?.includes('opening')).length+' openings · '+problems+' measurement conflicts or ambiguities. Unverified.';
 picker.replaceChildren();
 if(!records.length)return;
 const selected=()=>records[picker.selectedIndex];
 function label(r,i){
  const option=picker.options[i];
  let review;
  try{review=api.read(localStorage,book,r)}catch{}
  option.textContent=[r.name,r.kind,fmt(r.feet),r.status,review?.decision!=='pending'&&review?.decision].filter(Boolean).join(' · ');
  return review;
 }
 records.forEach((r,i)=>{picker.add(new Option('',String(i)));label(r,i)});
 picker.selectedIndex=0;
 function display(){
  $('elementHighlight')?.remove();
  const r=selected(),review=label(r,picker.selectedIndex);
  $('elementEvidence').textContent=[
   source.filename+' · page '+source.page+' · '+r.basis,
   'Scale estimate: '+fmt(r.estimate)+' · '+r.status,
   ...(r.scaleEvidence||[]).map(d=>'Inside dimension used for scale: '+d.text+' ('+d.origin+')'),
   ...r.dimensions.map(d=>'Dimension: '+d.text+' ('+d.origin+')'),
   r.height&&'Assumed height: '+fmt(r.height)+' · thickness: '+fmt(r.thickness),
   r.elevation?'Elevation: '+r.elevation.reason:'No wall-specific elevation match.'
  ].filter(Boolean).join('\n');
  $('elementDecision').value=review?.decision||'pending';
  $('elementNote').value=review?.note||'';
  $('elementMessage').textContent=review?'':'Unable to read this review.';
 }
 picker.onchange=display;display();
 $('locateElement').onclick=()=>{
  $('elementHighlight')?.remove();layer('both');
  const [[x1,y1],[x2,y2]]=selected().points,line=document.createElementNS('http://www.w3.org/2000/svg','line');
  for(const [k,v] of Object.entries({id:'elementHighlight',x1,y1,x2,y2,stroke:'#d41467','stroke-width':6,'stroke-linecap':'round','vector-effect':'non-scaling-stroke'}))line.setAttribute(k,v);
  $('planDrawing').append(line);line.scrollIntoView({block:'center',inline:'center'});
 };
 function save(reset){
  try{
   api.write(localStorage,book,selected(),reset?'pending':$('elementDecision').value,reset?'':$('elementNote').value);
   display();$('elementMessage').textContent=reset?'Review cleared.':'Review saved on this device.';
  }catch{$('elementMessage').textContent='Review could not be saved.'}
 }
 $('saveElementReview').onclick=()=>save(false);
 $('resetElementReview').onclick=()=>save(true);
}
function clear(){register.hidden=true;$('elementHighlight')?.remove();sketch.hidden=true;checks.replaceChildren();result=null;$('automaticRoomScene').replaceChildren();$('automaticRoomScene').hidden=true;$('automaticRoomRotation').hidden=true;$('automaticRoomDimensions').textContent='';$('automaticRoomIssues').replaceChildren()}
function render(report){
 clear();result=report;showChecks(report);showElements(report.elements);
 for(const issue of report.issues||[]){const li=document.createElement('li');li.textContent=issue.message;$('automaticRoomIssues').append(li)}
 if(report.status!=='preliminary'&&report.plan?.cadRoom){
  const room=report.plan.cadRoom;
  reportFaces(room);sketch.hidden=false;sketch.querySelector('p').textContent=room.label+' · Unverified wall surfaces. '+(room.pxPerFoot?'Printed plan scale assumed; illustrative 9 ft height.':'Unscaled; illustrative height.')+(room.inferred?' Possible openings shown as gaps. Drag to rotate.':' Door leaves shown as open gaps. Drag to rotate.');
  repaint();status.textContent='Preliminary outline only. Measured 3D is unresolved.';return;
 }
 if(report.status!=='preliminary'){status.textContent='Automatic analysis finished with unresolved information. No 3D geometry was generated.';return}
 status.textContent='Preliminary wall shell generated automatically from the saved drawings. Unverified and incomplete.';
 const d=report.clear_dimensions_m;$('automaticRoomDimensions').textContent='Drawing-derived clear dimensions: '+[d.length,d.width,d.height].map(n=>(n/.3048).toFixed(2)+' ft').join(' × ')+' (length × width × height).';
 $('automaticRoomScene').hidden=false;$('automaticRoomRotation').hidden=false;paint();
}
function paint(){
 if(result?.status!=='preliminary')return;
 const svg=$('automaticRoomScene'),ns='http://www.w3.org/2000/svg',faces=[],angle=Number($('automaticRoomYaw').value)*Math.PI/180;
 svg.replaceChildren();
 const boxes=result.walls.map(w=>w.bounds_m),cx=(Math.min(...boxes.map(b=>b[0]))+Math.max(...boxes.map(b=>b[3])))/2,cy=(Math.min(...boxes.map(b=>b[1]))+Math.max(...boxes.map(b=>b[4])))/2;
 const project=([x,y,z])=>{x-=cx;y-=cy;return [(x*Math.cos(angle)-y*Math.sin(angle)),(x*Math.sin(angle)+y*Math.cos(angle))*.4-z*.85]};
 for(const b of boxes){const [x0,y0,z0,x1,y1,z1]=b,c=[[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]];
  for(const ids of [[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7],[4,5,6,7]])faces.push(ids.map(i=>project(c[i])));
 }
 const points=faces.flat(),x0=Math.min(...points.map(p=>p[0])),x1=Math.max(...points.map(p=>p[0])),y0=Math.min(...points.map(p=>p[1])),y1=Math.max(...points.map(p=>p[1])),scale=Math.min(620/(x1-x0),370/(y1-y0));
 for(const points of faces){const polygon=document.createElementNS(ns,'polygon');polygon.setAttribute('points',points.map(([x,y])=>[350+(x-(x0+x1)/2)*scale,225+(y-(y0+y1)/2)*scale].join(',')).join(' '));polygon.setAttribute('fill','#7aa7cf');polygon.setAttribute('fill-opacity','.25');polygon.setAttribute('stroke','#315c82');svg.append(polygon)}
}
$('automaticRoomYaw').oninput=paint;
async function start(force=false){
 if(starting)return;
 starting=true;
 const ticket=cycle;let job;
 $('automaticRoomRetry').disabled=true;status.textContent='Checking saved drawing sources…';
 try{
  const input=await pipeline.capture();if(ticket!==cycle)return;
  const floor=input.sources.find(s=>s.kind==='floor');
  if(!floor){discardPlan();clear();status.textContent='Save a floor plan to see proposed boundaries.';return}
  if(!force&&input.fingerprint===last){if(result)render(result);return}
  if(!force){
   let saved;try{saved=JSON.parse(localStorage.getItem(key(input.room))||'null')}catch{}
   if(saved?.fingerprint===input.fingerprint&&saved.report?.version===window.ConstructionAutomaticRoom.version&&saved.report?.elements?.version===1&&saved.report.elements.records?.length>0&&saved.report.plan){
    const prepared=await window.ConstructionDrawingImageSource.prepare(floor.file);
    if(ticket!==cycle)return;
    showPlan(saved.report.plan,prepared.blob,saved.report);last=input.fingerprint;render(saved.report);return}
  }
  const accepted=await jobs.exclusive(async()=>{
   if(ticket!==cycle)return;
   job=jobs.create({...input.room,project_id:input.room.projectId,room_id:input.room.roomId,sheet_id:'__automatic_model__'});active=job;
   clear();discardPlan();last='';$('automaticRoomCancel').hidden=false;
   try{
    const report=await job.wait(()=>pipeline.run(input,job,message=>{if(ticket===cycle)status.textContent=message},async(plan,blob)=>{
     job.assert();if(ticket!==cycle)return;
     const now=await job.wait(()=>pipeline.capture());
     job.assert();if(ticket!==cycle||now.fingerprint!==input.fingerprint)throw Error('The floor plan changed.');
     showPlan(plan,blob);
    }));
    const now=await job.wait(()=>pipeline.capture());
    if(ticket!==cycle||now.fingerprint!==input.fingerprint)throw Error('Drawing sources changed during analysis; the outdated result was discarded.');
    job.assert();if(ticket!==cycle)return;report.elements=window.BuildingElements.assemble(report);showPlan(report.plan,null,report);render(report);last=input.fingerprint;
    try{localStorage.setItem(key(input.room),JSON.stringify({fingerprint:input.fingerprint,report}))}catch{status.textContent+=' This result could not be saved locally.'}
    job.finish('complete');
   }catch(error){
    job.finish(job.signal.aborted?'cancelled':'failed');
    if(ticket===cycle){if(job.signal.aborted||error.message?.includes('changed'))discardPlan();clear();status.textContent=job.signal.aborted?'Automatic analysis stopped. Saved corrections remain unchanged.':'Automatic analysis could not complete: '+(error.message||'unknown error');last=''}
   }
  });
  if(accepted===false&&ticket===cycle)status.textContent='Another drawing analysis is running. Automatic room analysis can be retried when it finishes.';
 }catch(e){if(ticket===cycle){clear();status.textContent='Automatic analysis could not start: '+e.message}}
 finally{starting=false;if(active===job)active=null;if(ticket!==cycle){clearTimeout(scheduled);scheduled=setTimeout(()=>void start(),0)}if(ticket===cycle){$('automaticRoomRetry').disabled=false;$('automaticRoomCancel').hidden=true}}
}
$('automaticRoomRetry').onclick=()=>void start(true);
$('automaticRoomCancel').onclick=()=>active?.abort('cancelled','Analysis cancelled');
function changed(){
 ++cycle;last='';discardPlan();clear();active?.abort('stale_source','Drawing sources changed');
 status.textContent='Saved drawings changed. Checking the current room…';$('automaticRoomRetry').disabled=false;$('automaticRoomCancel').hidden=true;
 clearTimeout(scheduled);scheduled=setTimeout(()=>{if(!active)void start()},300);
}
window.addEventListener('construction-3d-enter',()=>void start());
window.addEventListener('construction-model-sources-changed',changed);
window.addEventListener('construction-wall-corrections-changed',changed);
window.addEventListener('storage',event=>{if(event.key?.startsWith('construction-ai-model-workspace-v1')||event.key?.startsWith('construction-ai-wall-candidate-review-v1:')||event.key?.startsWith('construction-ai-traced-walls-v1:')||event.key==='construction-ai-sheet-findings-v1')changed()});
window.addEventListener('construction-room-change',()=>{changed()});
window.addEventListener('construction-scale-source-changed',()=>{++cycle;last='';discardPlan();clear();active?.abort('stale_source','Floor plan changed')});
window.addEventListener('pagehide',()=>active?.abort('interrupted','Page closed'));
new MutationObserver(()=>{if(dialog.open&&!starting&&!imageURL)void start()}).observe(dialog,{attributes:true,attributeFilter:['open']});
if(host.classList.contains('active')||dialog.open)void start();
})();
