// Untagged PDF strokes only. Keep this proposal separate from CAD classifications.
(function(root){
'use strict';
const cad=typeof module==='object'?require('./cad-room'):root.CadRoom;
function collect(ops,transform){
 const stack=[],groups=new Map();
 let width=1,m=transform,count=0;
 for(const [name,args] of ops){
  if(name==='save')stack.push([width,m]);
  if(name==='restore'&&stack.length)[width,m]=stack.pop();
  if(name==='setLineWidth')width=args[0];
  if(name==='transform')m=cad.mul(m,args);
  if(name!=='constructPath'||args[0]!==20)continue;
  const p=args[1]?.[0];
  if(!p||p.length<6||p.length>300)continue;
  const points=[];
  for(let i=0;i<p.length;){
   const k=p[i++];
   if(k===4&&i===p.length&&points.length){if(String(points.at(-1))!==String(points[0]))points.push(points[0]);break}
   if(k!==(points.length?1:0)||i+1>=p.length){points.length=0;break}
   const x=p[i++],y=p[i++];
   const a=[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]].map(v=>Math.round(v*100)/100);
   const prev=points.at(-1);
   if(prev&&prev[0]!==a[0]&&prev[1]!==a[1]){points.length=0;break}
   if(!prev||String(prev)!==String(a))points.push(a);
  }
  if(points.length<2)continue;
  const weight=Math.round(width*Math.hypot(m[0],m[1])*100);
  if(!groups.has(weight))groups.set(weight,[]);
  groups.get(weight).push(points);
  if((count+=points.length)>180000||groups.size>128)return [];
 }
 return [...groups.values()];
}
function propose(groups,findings,name){
 const key=s=>String(s||'').trim().toUpperCase().replace(/ ROOM$/,'');
 const tag=findings.find(f=>f.bbox&&key(f.text)===key(name));
 if(!tag)return;
 const size=tag.bbox.height,results=[];
 for(const group of groups){
  const lines=[],seen=new Set();
  for(const pts of group){
   if(!pts.some(p=>Math.abs(p[0]-tag.bbox.x)<size*54&&Math.abs(p[1]-tag.bbox.y)<size*54))continue;
   const span=[0,1].map(j=>Math.max(...pts.map(p=>p[j]))-Math.min(...pts.map(p=>p[j])));
   const long=Math.max(...span),short=Math.min(...span),closed=String(pts[0])===String(pts.at(-1));
   const narrow=closed&&pts.length===5&&long>=size*3&&long<=size*12&&short>0&&short<long*.12;
   if(closed&&!narrow&&short<size*6||!closed&&long<size*(pts.length===3?2:6))continue;
   for(let i=1;i<pts.length;i++){
    const a=pts[i-1],b=pts[i],k=[String(a),String(b)].sort().join(';');
    if((a[0]!==b[0]&&a[1]!==b[1])||seen.has(k)||String(a)===String(b))continue;
    if(narrow&&Math.hypot(a[0]-b[0],a[1]-b[1])<long)continue;
    seen.add(k);
    lines.push({axis:a[0]===b[0]?'v':'h',points_px:[a,b],apparent_width_px:0,layer:narrow?'possible opening':'unclassified stroke'});
   }
   if(lines.length>3000)break;
  }
  if(lines.length<4||lines.length>3000)continue;
  const room=cad.findRoom(lines,findings,name);
  if(!room)continue;
  // A face walk visits short dead ends twice. Keep the evidence, exclude the
  // cancelling pair from the perimeter. Longer possible partitions block it.
  const spurs=[];
  const wallStack=[];
  for(const edge of room.walls){
   const last=wallStack.at(-1);
   if(last&&String(last.a)===String(edge.b)&&
     Math.hypot(edge.a[0]-edge.b[0],edge.a[1]-edge.b[1])<=size*4){
    spurs.push(wallStack.pop());
   }else wallStack.push(edge);
  }
  room.spurs=spurs;room.walls=wallStack;room.loop=wallStack.map(w=>w.a);
  if(room.loop.length<4||new Set(room.loop.map(String)).size!==room.loop.length)continue;
  results.push(room);
  if(results.length>1)return;
 }
 if(results.length===1)return {...results[0],inferred:true};
}
const api={collect,propose};
if(typeof module==='object')module.exports=api;else root.VectorRoom=api;
})(globalThis);
