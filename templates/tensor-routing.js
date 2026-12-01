// Keep the complete text box on the intended side of a projected dimension arrow.
function clearAxisLabel(text,a,b,offset){
 const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);if(!len)return;
 const side=(-dy*offset[0]+dx*offset[1])>=0?1:-1,nx=-dy/len*side,ny=dx/len*side;
 const box=text.getBBox(),x=nx>=0?box.x:box.x+box.width,y=ny>=0?box.y:box.y+box.height;
 const shift=Math.max(0,4-(x-a[0])*nx-(y-a[1])*ny);
 text.setAttribute("x",Number(text.getAttribute("x"))+nx*shift);
 text.setAttribute("y",Number(text.getAttribute("y"))+ny*shift);
}

/* Measure in the root SVG's coordinates so zoom and font metrics match what is drawn. */
function spacePlot(svg,plot,ranks){
 const boxes=[...svg.querySelectorAll(".glyph")].map(g=>g.getBBox());
 const left=Math.max(...boxes.map(b=>-b.x)),right=Math.max(...boxes.map(b=>b.x+b.width));
 const top=Math.max(...boxes.map(b=>-b.y)),bottom=Math.max(...boxes.map(b=>b.y+b.height));
 const columns=new Map();
 for(const item of plot.items){const k=ranks.get(item.id);if(!columns.has(k))columns.set(k,[]);columns.get(k).push(item)}
 const dx=left+right+90,dy=top+bottom+85,nRows=Math.max(...[...columns.values()].map(c=>c.length));
 const width=Math.max(plot.width,columns.size*dx),height=Math.max(plot.height,nRows*dy);
 const items=plot.items.map(item=>{
  const col=ranks.get(item.id),row=columns.get(col);
  return {...item,x:(width-columns.size*dx)/2+45+left+col*dx,y:(height-row.length*dy)/2+42+top+row.indexOf(item)*dy};
 });
 return {...plot,items,width,height};
}

function wireLayout(svg,plot){
 const origin=svg.getCTM().inverse(),obstacles=[],bodies=new Map();
 function reserve(node,pad){
  const b=node.getBBox(),m=origin.multiply(node.getCTM());
  const lo=new DOMPoint(b.x,b.y).matrixTransform(m),hi=new DOMPoint(b.x+b.width,b.y+b.height).matrixTransform(m);
  const box={l:Math.floor(lo.x-pad),r:Math.ceil(hi.x+pad),t:Math.floor(lo.y-pad),b:Math.ceil(hi.y+pad)};
  obstacles.push(box);return box;
 }
 for(const g of svg.querySelectorAll(".glyph")){
  bodies.set(g.dataset.id,reserve(g.querySelector(".tensor-art"),10));
  for(const t of g.querySelectorAll(":scope > text"))reserve(t,7);
 }
 for(const t of svg.querySelectorAll(":scope > text, #inset > rect"))reserve(t,7);

 // A segment on a padded box's boundary is clear. Endpoints and arrow tips have their own clearance.
 function intersects(p,q,b){
  let enter=0,leave=1;
  for(const [i,low,high] of [[0,b.l,b.r],[1,b.t,b.b]]){
   const delta=q[i]-p[i];if(!delta){if(p[i]<=low||p[i]>=high)return false;continue}
   const a=(low-p[i])/delta,z=(high-p[i])/delta;
   enter=Math.max(enter,Math.min(a,z));leave=Math.min(leave,Math.max(a,z));
   if(leave<=enter)return false;
  }
  return true;
 }
 const clear=(p,q)=>!obstacles.some(b=>intersects(p,q,b));
 const inside=(p,b)=>p[0]>b.l&&p[0]<b.r&&p[1]>b.t&&p[1]<b.b;
 const center=b=>[(b.l+b.r)/2,(b.t+b.b)/2];
 function ports(b){
  const [x,y]=center(b);
  const ports=[[[b.l,y],[b.l-11,y]],[[b.r,y],[b.r+11,y]],[[x,b.t],[x,b.t-11]],[[x,b.b],[x,b.b+11]]];
  return ports.filter(([p,q])=>!obstacles.some(o=>inside(p,o))&&clear(p,q));
 }
 function dock(box,toward){
  const [x,y]=center(box),dx=toward[0]-x,dy=toward[1]-y;
  const scale=Math.max(Math.abs(dx)*2/(box.r-box.l),Math.abs(dy)*2/(box.b-box.t));
  return scale>1?[x+dx/scale,y+dy/scale]:null;
 }
 const unique=values=>[...new Set(values)].sort((a,b)=>a-b);
 let grid;
 function buildGrid(){
  const xs=[4,plot.width-4],ys=[4,plot.height-4];
  for(const b of obstacles){xs.push(b.l,b.r);ys.push(b.t,b.b)}
  for(const b of bodies.values())for(const [,q] of ports(b)){xs.push(q[0]);ys.push(q[1])}
  const x=unique(xs.filter(n=>n>=2&&n<=plot.width-2)),y=unique(ys.filter(n=>n>=2&&n<=plot.height-2));
  const w=x.length,h=y.length,links=Array.from({length:w*h},()=>[]);
  const id=p=>{const i=x.indexOf(p[0]),j=y.indexOf(p[1]);return i<0||j<0?-1:j*w+i};
  const point=i=>[x[i%w],y[Math.floor(i/w)]];
  function join(a,b,axis){
   const p=point(a),q=point(b);if(!clear(p,q))return;
   const d=Math.abs(q[axis]-p[axis]);links[a].push([b,d,axis]);links[b].push([a,d,axis]);
  }
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){const k=j*w+i;if(i)join(k-1,k,0);if(j)join(k-w,k,1)}
  return {links,id,point};
 }
 function detour(source,target){
  grid??=buildGrid();
  const {links,id,point}=grid,goals=new Map(ports(target).map(([p,q])=>[id(q),p])),starts=new Map(),open=[],best=new Map(),prev=new Map();
  // The heap orders by path length including a turn penalty, favouring a few legible bends.
  function enqueue(state,cost,parent){
   if(cost>=(best.get(state)??Infinity))return;
   best.set(state,cost);prev.set(state,parent);let i=open.length;
   while(i>0){const up=(i-1)>>1;if(open[up][0]<=cost)break;open[i]=open[up];i=up}
   open[i]=[cost,state];
  }
  function pop(){
   const first=open[0],last=open.pop();if(!open.length)return first;
   let i=0;while(2*i+1<open.length){let c=2*i+1;if(c+1<open.length&&open[c+1][0]<open[c][0])c++;
    if(open[c][0]>=last[0])break;open[i]=open[c];i=c}
   open[i]=last;return first;
  }
  for(const [p,q] of ports(source)){
   const k=id(q),axis=p[0]===q[0]?1:0;
   if(k>=0){starts.set(k,p);enqueue(k*2+axis,0,-1)}
  }
  while(open.length){
   const [cost,state]=pop();if(best.get(state)!==cost)continue;
   const k=Math.floor(state/2);
   if(goals.has(k)){
    const path=[];for(let cur=state;cur!==-1;cur=prev.get(cur))path.push(point(Math.floor(cur/2)));
    path.reverse();return [starts.get(id(path[0])),...path,goals.get(k)];
   }
   for(const [next,d,axis] of links[k])enqueue(next*2+axis,cost+d+(state%2===axis?0:18),state);
  }
  return null;
 }
 function serialize(path){
  const turns=path.filter((p,i)=>{if(!i||i===path.length-1)return true;
   const a=path[i-1],b=path[i+1];return !(a[0]===p[0]&&p[0]===b[0]&&(p[1]-a[1])*(b[1]-p[1])>=0||a[1]===p[1]&&p[1]===b[1]&&(p[0]-a[0])*(b[0]-p[0])>=0)});
  return turns.map((p,i)=>(i?"L":"M")+p.join(" ")).join(" ");
 }
 return (from,to,bends)=>{
  const a=bodies.get(from),b=bodies.get(to),start=dock(a,bends[0]||center(b)),end=dock(b,bends.at(-1)||center(a));
  if(start&&end){
   const line=[start,...bends,end];if(line.slice(1).every((q,i)=>clear(line[i],q)))return serialize(line);
  }
  const path=detour(a,b);return path?.length>1?serialize(path):null;
 };
}
