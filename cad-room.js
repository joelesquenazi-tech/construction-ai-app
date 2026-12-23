(function(root){
'use strict';
const rules=typeof module==='object'?require('./wall-reading-rules.js'):root.WallReading;
const faces=typeof module==='object'?require('./boundary-plan.js'):root.proposeBoundaries;
function mul([a,b,c,d,e,f],[u,v,w,z,x,y]){return [a*u+c*v,b*u+d*v,a*w+c*z,b*w+d*z,a*x+c*y+e,b*x+d*y+f]}
function extract(ops,transform,layerName){
 let m=transform,stack=[],layers=[],lines=[];
 for(const [n,a] of ops){
  if(n==='transform')m=mul(m,a);
  if(n==='save')stack.push(m);
  if(n==='restore')m=stack.pop();
  if(n==='beginMarkedContentProps'||n==='beginMarkedContent')layers.push(layerName(a[1]?.id)?.split('|').pop()?.toUpperCase());
  if(n==='endMarkedContent')layers.pop();
  const layer=layers.at(-1);
  if(n!=='constructPath'||!Object.hasOwn(rules.policy.layers,layer))continue;
  const p=a[1]?.[0];if(!p)continue;
  let last,start;
  for(let i=0;i<p.length;){
   const k=p[i++];if(k!==0&&k!==1&&k!==4)break;
   let pt=start;
   if(k!==4){
    const x=p[i++],y=p[i++];
    pt=[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]].map(n=>Math.round(n*100)/100);
   }
   if(k===0)start=pt;
   else if(last&&pt&&(last[0]===pt[0])!==(last[1]===pt[1])){
    lines.push({layer,axis:last[0]===pt[0]?'v':'h',points_px:[last,pt],apparent_width_px:0});
    if(lines.length>50000)return [];
   }
   last=pt;
  }
 }
 return lines;
}
function contains(path,[x,y]){
 let odd=false;
 for(let i=0;i<path.length;i++){
  const [a,b]=path[i],[c,d]=path[(i+1)%path.length];
  if((b>y)!==(d>y)&&x<a+(y-b)*(c-a)/(d-b))odd=!odd;
 }
 return odd;
}
function locate(lines,seed,size){
 for(const factor of [18,32,54]){
  const radius=size*factor;
  const nearby=lines.filter(l=>[0,1].every(i=>Math.min(...l.points_px.map(p=>p[i]))<=seed[i]+radius&&Math.max(...l.points_px.map(p=>p[i]))>=seed[i]-radius));
  if(nearby.length>400)break;
  // Join small jamb clearances only to a documented perpendicular door leaf.
  const leaves=nearby.filter(l=>['A-DOOR-LEAF','possible opening'].includes(l.layer));
  for(let i=0;i<nearby.length;i++){
   const l=nearby[i];if(!l.layer.startsWith('A-WALL')&&l.layer!=='unclassified stroke')continue;
   const j=l.axis==='h'?0:1;
   const points_px=l.points_px.map((p,k)=>{
    const q=l.points_px[1-k],dir=Math.sign(p[j]-q[j]);
    const hits=leaves.filter(d=>d.axis!==l.axis&&d.points_px.every(a=>Math.abs(a[j]-p[j])<=size*rules.policy.jambTolerance&&(a[j]-p[j])*dir>0)&&
      (d.points_px[0][1-j]-p[1-j])*(d.points_px[1][1-j]-p[1-j])<=0);
    if(!hits.length)return p;
    const r=p.slice();r[j]=hits.sort((a,b)=>dir*(a.points_px[0][j]-b.points_px[0][j]))[0].points_px[0][j];return r;
   });
   nearby[i]={...l,points_px};
  }
  const loops=faces(nearby,true).loops.filter(l=>contains(l,seed));
  if(!loops.length)continue;
  const area=l=>Math.abs(l.reduce((sum,[x,y],i)=>{const [u,v]=l[(i+1)%l.length];return sum+x*v-y*u},0))/2;
  const loop=loops.sort((a,b)=>area(a)-area(b))[0];
  if(loop.length>160||area(loop)<size*size*rules.policy.minArea||loop.some(p=>p.some((v,i)=>Math.abs(v-seed[i])>=radius)))continue;
  const walls=loop.map((a,i)=>{
   const b=loop[(i+1)%loop.length],j=a[0]===b[0]?1:0;
   const support=nearby.filter(l=>l.points_px.every(p=>p[1-j]===a[1-j])&&Math.min(...l.points_px.map(p=>p[j]))<=Math.min(a[j],b[j])&&Math.max(...l.points_px.map(p=>p[j]))>=Math.max(a[j],b[j]));
   return {a,b,door:support.some(l=>['A-DOOR-LEAF','possible opening'].includes(l.layer)),layer:support[0]?.layer};
  });
  if(walls.some(w=>!w.layer))continue;
  return {loop,walls};
 }
}
function findRoom(lines,findings,name){
 const key=t=>String(t||'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim().replace(/ ROOM$/,'');
 if(!key(name)||key(name)==='GENERAL EXISTING DRAWINGS')return;
 const matches=findings.filter(f=>f.bbox&&key(f.text)===key(name));
 if(!matches.length)return;
 const b=matches[0].bbox;
 if(matches.some(f=>Math.hypot(f.bbox.x-b.x,f.bbox.y-b.y)>b.height*.5))return;
 const center=[b.x+b.width/2,b.y+b.height/2];
 const room=locate(lines,center,b.height);
 if(!room||![[b.x,b.y],[b.x+b.width,b.y+b.height]].every(p=>contains(room.loop,p)))return;
 if(findings.some(f=>f.bbox&&key(f.text)!==key(name)&&/\b(ROOM|BEDROOM|KITCHEN|BATHROOM|OFFICE|CLOSET|CORRIDOR|LOBBY)\b/i.test(f.text)&&contains(room.loop,[f.bbox.x,f.bbox.y])))return;
 return {...room,label:matches[0].text};
}
function fromPdf(raw,findings,name){
 const room=raw.strokes?root.VectorRoom.propose(raw.strokes,findings,name):
  raw.cad&&findRoom(raw.cad,findings,name);
 if(!room)return;
 if(room.inferred&&raw.width&&raw.height){
  const {x,y,w,d}=dimensions(room);
  if(w>=.9*raw.width||d>=.9*raw.height||x<=0||y<=0||x+w>=raw.width||y+d>=raw.height)return;
 }
 Object.assign(room,rules.readScale(findings,raw.paperScale));
 room.policy=rules.policy.version;
 room.runs=rules.measure(room,findings);
 return room;
}
function dimensions(room){
 const xs=room.loop.map(p=>p[0]),ys=room.loop.map(p=>p[1]);
 const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,d=Math.max(...ys)-y;
 return {x,y,w,d,h:room.pxPerFoot?(room.heightFt||9)*room.pxPerFoot:.48*Math.max(w,d)};
}
function draw(ctx,room,yaw,tilt,cut=true){
 const {x,y,w,d,h}=dimensions(room),c=Math.cos(yaw),s=Math.sin(yaw);
 const view=([u,v],z=0)=>{
  u-=x+w/2;v-=y+d/2;
  return [u*c-v*s,(u*s+v*c)*Math.sin(tilt)-(z-h/2)*Math.cos(tilt),u*s+v*c];
 };
 const W=ctx.canvas.width,H=ctx.canvas.height,k=.85*Math.min(W/Math.hypot(w,d),H/(Math.hypot(w,d)*Math.sin(tilt)+h*Math.cos(tilt)));
 ctx.fillStyle='#102638';ctx.fillRect(0,0,W,H);
 function path(points,fill,stroke,width=1.4){
  ctx.beginPath();points.forEach(([u,v],i)=>ctx[i?'lineTo':'moveTo'](W/2+k*u,H/2+k*v));
  if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill()}
  ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();
 }
 path(room.loop.map(p=>view(p)),'#365669','#85aec0');
 const panels=room.walls.map(e=>({...e,depth:(view(e.a)[2]+view(e.b)[2])/2})).sort((a,b)=>a.depth-b.depth);
 for(const {a,b,door} of panels){
  if(door){path([view(a),view(b)],null,'#ffbb54',5);continue}
  const front=(b[0]-a[0])*c-(b[1]-a[1])*s<0;
  const short=Math.hypot(a[0]-b[0],a[1]-b[1])<.05*Math.max(w,d);
  const z=cut&&(short?(view(a)[2]+view(b)[2]>0):front)?h*.13:h;
  path([view(a),view(b),view(b,z),view(a,z)],front?'#6495ab':'#a0c7d6','#254c63');
  path([view(a,z),view(b,z)],null,'#d4f6fc',3);
 }
}
const api={mul,extract,locate,contains,fromPdf,findRoom,dimensions,draw};
if(typeof module==='object')module.exports=api;else root.CadRoom=api;
})(globalThis);
