// Build planar faces from paired strokes in original page coordinates.
// Snap perpendicular junctions within a wall half-width; never span a collinear gap.
(function(root){
 function propose(candidates,exact=false){
  const lines=candidates.slice(0,exact?400:100).map(c=>{
   const i=c.axis==='h'?0:1,[a,b]=c.points_px;
   return {i,f:a[1-i],lo:Math.min(a[i],b[i]),hi:Math.max(a[i],b[i]),width:c.apparent_width_px,cuts:new Set()};
  });
  const touches=(l,p,t)=>l.lo-t<=p&&p<=l.hi+t;
  for(const h of lines.filter(l=>!l.i))for(const v of lines.filter(l=>l.i)){
   if(touches(h,v.f,exact?0:v.width/2+3)&&touches(v,h.f,exact?0:h.width/2+3)){
    h.cuts.add(v.f);v.cuts.add(h.f);
   }
  }
  const vertices=new Map(),edges=new Map();
  function vertex(x,y){
   const key=x+','+y;
   if(!vertices.has(key))vertices.set(key,{key,x,y,out:[]});
   return vertices.get(key);
  }
  for(const l of lines){
   const point=p=>l.i?vertex(l.f,p):vertex(p,l.f);
   const cuts=[...new Set([l.lo,l.hi,...l.cuts])].sort((a,b)=>a-b);
   for(let i=1;i<cuts.length;i++){
    const a=point(cuts[i-1]),b=point(cuts[i]),key=a.key+';'+b.key;
    if(edges.has(key))continue;
    const edge={points:[[a.x,a.y],[b.x,b.y]],width:l.width,closed:false};
    edges.set(key,edge);
    a.out.push({to:b,edge});b.out.push({to:a,edge});
   }
  }
  for(const v of vertices.values()){
   const angle=e=>Math.atan2(e.to.y-v.y,e.to.x-v.x);
   v.out.sort((a,b)=>angle(a)-angle(b));
  }
  // Walk each directed half-edge once. Positive area is bounded in screen coordinates.
  const loops=[];
  for(const v of vertices.values())for(const first of v.out){
   if(first.seen)continue;
   let from=v,e=first,area=0;
   const path=[],used=new Set();
   while(!e.seen){
    e.seen=true;path.push([from.x,from.y]);
    if(used.has(e.edge))used.delete(e.edge);else used.add(e.edge);
    const next=e.to;
    area+=from.x*next.y-next.x*from.y;
    const k=next.out.findIndex(d=>d.to===from);
    e=next.out[(k+next.out.length-1)%next.out.length];from=next;
   }
   if(area>0&&used.size>=4){loops.push(path);for(const edge of used)edge.closed=true}
  }
  return {loops,segments:[...edges.values()]};
 }
 if(typeof module==='object')module.exports=propose;else root.proposeBoundaries=propose;
})(globalThis);
