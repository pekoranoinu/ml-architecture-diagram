/* Geometry and shading are illustrative. Shape labels and graph boundaries come from the model. */
const consumers=new Map(M.nodes.map(n=>[n.id,[]]));
for(const n of M.nodes)for(const id of n.parents)consumers.get(id).push(n.id);
const apiInputs=M.inputs??M.nodes.filter(n=>!n.parents.length).map(n=>n.id);
const apiOutputs=M.outputs??M.nodes.filter(n=>!consumers.get(n.id).length).map(n=>n.id);
const stagePorts=new Map();
let activePort=null;
function compareAxes(host,n,parents){
 if(!parents.length)return;
 const all=[...parents,n],names=[...new Set(all.flatMap(axes))];
 if(!names.length)return;
 const box=part(host,"details","axis-compare");
 ui("summary",box,"Axis Comparison（依座標軸比較輸入與輸出）");
 const wrap=ui("div",box),table=ui("table",wrap),head=ui("tr",ui("thead",table));
 for(const col of ["張量","軸順序",...names])ui("th",head,col).scope="col";
 const body=ui("tbody",table);
 all.forEach((node,i)=>{
  const row=ui("tr",body);
  ui("th",row,(i===parents.length?"Output":"Input "+(i+1))+" · #"+node.id).scope="row";
  ui("td",row,axes(node).join(" · ")||(node.scalar?"rank 0":"?"));
  for(const k of names){
   const extent=axisSize(node,k),cell=ui("td",row,extent??(node.shape.length||node.scalar?"—":"?"));
   if(i===parents.length&&parents.some(p=>axisSize(p,k)!==extent))cell.className="axis-change";
  }
 });
}
for(const g of M.groups){
 const local=M.nodes.filter(n=>n.group===g.id);
 const incoming=local.flatMap(n=>n.parents.filter(p=>nodes.get(p).group!==g.id));
 const outgoing=local.filter(n=>consumers.get(n.id).some(id=>nodes.get(id).group!==g.id)).map(n=>n.id);
 stagePorts.set(g.id,[[...new Set([...apiInputs.filter(id=>nodes.get(id).group===g.id),...incoming])],
                     [...new Set([...apiOutputs.filter(id=>nodes.get(id).group===g.id),...outgoing])]]);
}
function showSignature(n,g){
 activePort=null;$("clearTrace").classList.add("hid");
 let name,scope,input,output;
 if(mode==="all"){name="模型介面";scope=M.title;input=apiInputs;output=apiOutputs}
 else if(mode==="detail"){name=g.label;scope="區段介面";[input,output]=stagePorts.get(g.id)}
 else{name=n.label;scope="Operator（算子） · #"+n.id;input=n.parents.length?n.parents:apiInputs.includes(n.id)?[n.id]:[];output=[n.id]}
 putTerm($("scopeName"),name);putTerm($("scopeKind"),scope);
 function ports(host,ids,direction){
  host.replaceChildren();
  if(!ids.length){ui("small",host,"無外部張量");return}
  for(const id of ids){
   const part=nodes.get(id),button=ui("button",host);button.className="port";button.dataset.node=id;
   const sameLabel=ids.some(other=>other!==id&&nodes.get(other).label===part.label);
   const portLabel=sameLabel?groups.get(part.group).label:part.label;
   ui("strong",button,dim(part));ui("small",button,portLabel+" · "+(axes(part).join(" · ")||(part.scalar?"rank 0":"軸待確認")));
   button.title=direction+" · #"+id+" "+part.label+(mode==="operator"?" · 檢視形狀":direction==="Input"?" · 追蹤下游":" · 追蹤上游");
   button.setAttribute("aria-pressed","false");
   button.onclick=()=>{
    if(activePort===button){$("clearTrace").click();return}
    activePort?.setAttribute("aria-pressed","false");activePort=button;button.setAttribute("aria-pressed","true");
    $("clearTrace").classList.remove("hid");showScene(part,direction+" / "+portLabel);
    if(mode!=="operator")tracePort(id,direction==="Output");
   };
  }
 }
 ports($("inPorts"),input,"Input");ports($("outPorts"),output,"Output");
}
function tracePort(start,upstream){
 const seen=new Set([start]),pending=[start],edgeKeys=new Set(),overview=mode==="all";
 const plotted=id=>overview?nodes.get(id).group:id;
 while(pending.length){
  const id=pending.pop();
  for(const next of upstream?nodes.get(id).parents:consumers.get(id)){
   const pair=upstream?[next,id]:[id,next];edgeKeys.add(JSON.stringify(pair.map(plotted)));
   if(!seen.has(next)){pending.push(next);seen.add(next)}
  }
 }
 const visible=new Set([...seen].map(plotted));
 for(const glyph of svg.querySelectorAll(".glyph"))glyph.classList.toggle("trace-fade",!visible.has(glyph.dataset.id));
 for(const {edge,dot} of tracks){
  const dimmed=!edgeKeys.has(JSON.stringify([edge.dataset.from,edge.dataset.to]));
  edge.classList.toggle("trace-fade",dimmed);dot.classList.toggle("trace-fade",dimmed);
 }
 activePort.dataset.trace=(upstream?"上游相依":"下游流向")+" · 全模型共 "+seen.size+" 個節點（含所選張量）";
 $("hint").textContent=activePort.dataset.trace;
}
$("clearTrace").onclick=()=>{
 svg.querySelectorAll(".trace-fade").forEach(e=>e.classList.remove("trace-fade"));
 const n=nodes.get(nid),g=groups.get(gid);showSignature(n,g);showScene(n,mode==="operator"?n.label:g.label);chromeUI();
};
let nextPaint=0;
function gradient(defs,tag,attrs,stops){
 const id="paint"+(++nextPaint),g=el(tag,defs,{id,...attrs});
 for(const [offset,color,opacity=1] of stops)el("stop",g,{offset,"stop-color":color,"stop-opacity":opacity});
 return "url(#"+id+")";
}
function material(group,base,rim){
 const canvas=group.ownerSVGElement;
 let defs=canvas.querySelector("defs");
 if(!defs){defs=el("defs",canvas);canvas.prepend(defs)}
 const cache=defs.materials??=new Map(),key=base+rim;
 if(!cache.has(key))cache.set(key,gradient(defs,"linearGradient",{x2:".92",y2:"1"},[[0,hexMix(rim,.43)],[.22,rim],[.62,base],[1,color(base,.59)]]));
 return cache.get(key);
}
const scene=$("scene"),defaultView={yaw:.65,pitch:.35};
let camera={...defaultView},sceneNode,sceneFrame=0,gesture;
const sceneSignals=new WeakMap();
function setSceneSignal(n,v,data){
 sceneSignals.set(v,data);
 if(sceneNode===n)paintScene();
}
function showScene(n,title){
 $("sceneScope").textContent="立體檢視";putTerm($("sceneTitle"),title);
 $("sceneDims").textContent="Output · "+(axes(n).join(" · ")||(n.scalar?"rank 0":"軸待確認"))+"　"+dim(n);
 if(sceneNode?.id!==n.id){sceneNode=n;camera={...defaultView};paintScene()}
}
function paintScene(){
 const n=sceneNode;if(!n)return;
 scene.replaceChildren();scene.dataset.node=n.id;
 const ink=tint(n.group),a=axes(n),ext=k=>n.shape[a.indexOf(k)];
 const graph=M.graphs?.[n.graphGlyph||n.views?.find(v=>v.kind==="graph")?.graph];
 const lif=n.views?.find(v=>v.kind==="lif");
 const measured=n.views?.find(v=>v.kind==="quantization"||(v.kind==="attention"&&Array.isArray(v.weights)));
 const defs=el("defs",scene),layer=el("g",scene),labels=el("g",scene);
 const ramp=(x,y,t)=>"#"+[1,3,5].map(i=>Math.round(parseInt(x.slice(i,i+2),16)*(1-t)+parseInt(y.slice(i,i+2),16)*t).toString(16).padStart(2,"0")).join("");
 const cy=Math.cos(camera.yaw),sy=Math.sin(camera.yaw),cp=Math.cos(camera.pitch),sp=Math.sin(camera.pitch);
 function project([x,y,z]){const near=x*sy-z*cy;return [250+x*cy+z*sy,123+y*cp+near*sp,near*cp-y*sp]}
 const pstr=p=>p.slice(0,2).map(v=>v.toFixed(2)).join(",");
 const lines=(parent,points,attrs)=>el("polyline",parent,{points:points.map(p=>pstr(project(p))).join(" "),fill:"none",...attrs});
 const surfaces=[];
 function surface(points,fill,stroke,opacity=1){
  const pts=points.map(project);surfaces.push({z:pts.reduce((sum,p)=>sum+p[2],0)/pts.length,pts,fill,stroke,opacity});
 }
 function commit(){
  surfaces.sort((a,b)=>a.z-b.z);
  for(const s of surfaces)el("polygon",layer,{points:s.pts.map(pstr).join(" "),fill:s.fill,stroke:s.stroke,"fill-opacity":s.opacity,"stroke-width":.9,"stroke-linejoin":"round"});
 }
 const glow=gradient(defs,"radialGradient",{},[[0,ink,.24],[.56,"var(--lens-glow)",.14],[1,"var(--lens-glow)",0]]);
 el("ellipse",layer,{cx:251,cy:191,rx:150,ry:25,fill:glow});
 function label(x,y,msg,anchor="middle",tone="#f0e7fa"){
  return txt(labels,x,y,msg,10.5,tone,{"text-anchor":anchor,class:"mono",stroke:"#201a2c","stroke-width":2.8,"paint-order":"stroke"});
 }
 function axis(k,start,end,dx,dy,anchor="middle"){
  if(!k)return;
  const p=project(start),q=project(end),angle=Math.atan2(q[1]-p[1],q[0]-p[0]);
  lines(labels,[start,end],{stroke:"#e6d9f2","stroke-width":1,opacity:.82});
  const head=[-.5,.5].map(delta=>[q[0]-4.8*Math.cos(angle+delta),q[1]-4.8*Math.sin(angle+delta)]);
  el("polyline",labels,{points:[head[0],q,head[1]].map(pstr).join(" "),fill:"none",stroke:"#eadff1"});
  const caption=label((p[0]+q[0])/2+dx,(p[1]+q[1])/2+dy,k+" "+(ext(k)===k?"":ext(k)),anchor);
  clearAxisLabel(caption,p,q,[dx,dy]);
 }
 function solid(x1,x2,h,d,cols){
  const faces=[
   [[x1,-h,-d],[x2,-h,-d],[x2,-h,d],[x1,-h,d]],
   [[x1,h,-d],[x2,h,-d],[x2,h,d],[x1,h,d]],
   [[x1,-h,-d],[x2,-h,-d],[x2,h,-d],[x1,h,-d]],
   [[x1,-h,d],[x2,-h,d],[x2,h,d],[x1,h,d]],
   [[x1,-h,-d],[x1,-h,d],[x1,h,d],[x1,h,-d]],
   [[x2,-h,-d],[x2,-h,d],[x2,h,d],[x2,h,-d]]];
  for(let i=0;i<faces.length;i++)surface(faces[i],cols[i],cols[6],i<4?.93:.89);
 }
 const visible=a.filter(k=>k!=="B"),spatial=isSpatial(n);
 const key=spatial?["C","H","W"]:[visible.at(-1)||a.at(-1),visible.at(-2),visible.at(-3)];
 const size=(k,lo,hi)=>typeof ext(k)==="number"?lo+(hi-lo)*Math.min(1,Math.log2(ext(k)+1)/8):lo+(hi-lo)*.62;
 scene.setAttribute("aria-label",n.label+" · "+dim(n)+"。拖曳或使用方向鍵旋轉，Home 還原。");
 if(graph){
  scene.dataset.kind="graph";
  $("sceneEncoding").textContent=graph.labels.length+" 個節點 · "+graph.edges.length+" 條有向邊";
  const points=graph.positions.map(([x,y])=>project([(x-.5)*248,(y-.5)*126,0]));
  const directed=new Set(graph.edges.map(([i,j])=>i+","+j));
  const marker=el("marker",defs,{id:"studio-arr",viewBox:"0 0 7 7",refX:6,refY:3.5,markerWidth:5,markerHeight:5,orient:"auto"});
  el("path",marker,{d:"M0 0L7 3.5L0 7z",fill:hexMix(ink,.26)});
  for(const [i,j] of graph.edges){
   const p=points[i],q=points[j],dx=q[0]-p[0],dy=q[1]-p[1],len=Math.hypot(dx,dy)||1;
   if(i===j){el("path",layer,{d:"M"+pstr([p[0]-7,p[1]-7])+"c-24 -26 28 -33 16 -3",fill:"none",stroke:ink,"marker-end":"url(#studio-arr)"});continue}
   const bend=directed.has(j+","+i)?13:0;
   const m=[(p[0]+q[0])/2-bend*dy/len,(p[1]+q[1])/2+bend*dx/len];
   const end=[q[0]+(m[0]-q[0])*15/(Math.hypot(m[0]-q[0],m[1]-q[1])||1),q[1]+(m[1]-q[1])*15/(Math.hypot(m[0]-q[0],m[1]-q[1])||1)];
   el("path",layer,{d:"M"+pstr(p)+"Q"+pstr(m)+" "+pstr(end),fill:"none",stroke:ink,"stroke-width":2.15,"marker-end":"url(#studio-arr)"});
  }
  const bubble=gradient(defs,"radialGradient",{cx:".29",cy:".24",r:".84"},[[0,"#fff9ff"],[.22,hexMix(ink,.4)],[.54,ink],[.87,ramp(ink,"#552873",.68)],[1,"#372341"]]);
  const samples=[];
  for(const edge of layer.querySelectorAll("path[marker-end]")){
   const length=edge.getTotalLength();for(let t=0;t<length;t+=3)samples.push(edge.getPointAtLength(t));
   samples.push(edge.getPointAtLength(length));
  }
  const occupied=points.map(([x,y])=>({x:x-13,y:y-13,width:26,height:26}));
  for(const [i,p] of points.entries()){
   el("circle",layer,{cx:p[0],cy:p[1],r:12,fill:bubble,stroke:hexMix(ink,.47),"stroke-width":1.1});
   const caption=label(p[0],p[1],graph.labels[i]),base=caption.getBBox();let best;
   for(const radius of [19,29,43])for(let k=0;k<8;k++){
    const angle=(k-1)*Math.PI/4,dx=Math.cos(angle)*(radius+base.width/2),dy=Math.sin(angle)*(radius+base.height/2);
    const x=p[0]+dx-base.width/2,y=p[1]+dy-base.height/2,r=x+base.width,b=y+base.height;
    const collisions=samples.some(p=>p.x>=x-5&&p.x<=r+5&&p.y>=y-5&&p.y<=b+5)||
      occupied.some(o=>x<o.x+o.width+2&&r>o.x-2&&y<o.y+o.height+2&&b>o.y-2);
    const score=(collisions?1000:0)+(x<5||r>495||y<8||b>238?1000:0)+radius+k/10;
    if(!best||score<best.score)best={x,y,width:base.width,height:base.height,score};
   }
   caption.setAttribute("x",p[0]+best.x-base.x);caption.setAttribute("y",p[1]+best.y-base.y);occupied.push(best);
  }
 }else if(lif){
  scene.dataset.kind="time";
  $("sceneEncoding").textContent="放電前膜電位 · 金色點為放電事件";
  const trace=lifTrace(lif),lo=Math.min(0,...trace.map(r=>r[0])),hi=Math.max(lif.threshold,...trace.map(r=>r[0]),lo+1);
  const pos=(i,v)=>[-133+i*266/Math.max(1,trace.length-1),49-94*(v-lo)/(hi-lo),0];
  const base=pos(0,0)[1],points=trace.map((r,i)=>pos(i,r[0]));
  lines(layer,[pos(0,lif.threshold),pos(trace.length-1,lif.threshold)],{stroke:"#ffbd89","stroke-dasharray":"4 4"});
  for(let i=1;i<points.length;i++){const p=points[i-1],q=points[i];surface([p,q,[q[0],base,0],[p[0],base,0]],ink,ink,.16)}
  commit();lines(layer,points,{stroke:hexMix(ink,.3),"stroke-width":3});
  trace.forEach((r,i)=>{const p=project(points[i]);el("circle",layer,{cx:p[0],cy:p[1],r:r[1]?5:2.7,fill:r[1]?"#ffcd94":ink,stroke:"#fff6ed"})});
  const peak=project(pos(0,lif.threshold));label(peak[0]-7,peak[1]+3,"θ "+lif.threshold,"end","#ffcf9e");
  axis(key[0],[-133,base+13,0],[133,base+13,0],0,16);
 }else if(measured){
  const quant=measured.kind==="quantization",signal=sceneSignals.get(measured)||{},head=signal.head??0;
  const w=quant?measured.weights:measured.weights[head],rows=Math.min(8,w.length),cols=Math.min(8,w[0].length);
  if(quant&&!signal.result){
   signal.scheme=measured.scheme;signal.result=quantizeMatrix(w,measured.scheme,measured.groupSize,measured);
   sceneSignals.set(measured,signal);
  }
  const samples=signal.result?.cells;
  const value=(r,c)=>quant?samples[r*w[0].length+c].error:w[r][c];
  let peak=0;
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++)peak=Math.max(peak,Math.abs(value(r,c)));
  scene.dataset.kind=quant?"quantization-error":"attention-probability";
  putTerm($("sceneEncoding"),quant?quantSchemes[signal.scheme].split("（")[0]+" · |ŵ − w|（絕對誤差）":"Attention Probability（注意力機率） · Head "+head);
  const bottom=28,dx=176/cols,dz=96/rows;
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
   const v=value(r,c),fraction=peak?Math.abs(v)/peak:0,top=bottom-2-69*fraction;
   const x=-88+c*dx,X=x+dx*.83,z=-48+r*dz,Z=z+dz*.83;
   const hue=quant?(v<0?"#ef91c0":"#5ee8d2"):"#69c8ff";
   const color=ramp("#51576e",hue,Math.sqrt(fraction));
   surface([[x,top,z],[X,top,z],[X,bottom,z],[x,bottom,z]],ramp(color,"#26304c",.44),ramp(color,"#394357",.35));
   surface([[X,top,z],[X,top,Z],[X,bottom,Z],[X,bottom,z]],ramp(color,"#303960",.25),ramp(color,"#394357",.35));
   surface([[x,top,z],[X,top,z],[X,top,Z],[x,top,Z]],color,hexMix(color,.18));
  }
  commit();
  const col=project([0,bottom+5,-61]),row=project([99,bottom+8,0]);
  label(col[0],col[1]+12,(quant?"I":"K")+" [0–"+(cols-1)+"]");
  label(row[0]+5,row[1]+8,(quant?"O":"Q")+" [0–"+(rows-1)+"]","start");
 }else if(key[0]){
  const x=size(key[0],54,103),h=key[1]?size(key[1],30,55):10,d=key[2]?size(key[2],29,58):2.5;
  scene.dataset.kind=spatial?"volume":key[2]?"tensor":key[1]?"matrix":"vector";
  const outer=a.filter(k=>!key.includes(k));
  $("sceneEncoding").textContent=(outer.length?outer.join(" · ")+" 取單一切片　":"")+(key[2]?"切面抽樣":key[1]?"矩陣格線抽樣":"向量格線抽樣");
  const extent=ext(key[0]),num=key[2]?Math.min(11,typeof extent==="number"?extent:8):1;
  const step=2*x/num,gap=num>1?step*.42:0;
  for(let i=0;i<num;i++){
   const t=num===1?.5:i/(num-1),chroma=ramp(ramp("#18c7ff",ink,.23),ramp(ink,"#ff69ba",.8),t);
   const glass=gradient(defs,"linearGradient",{x1:"0",y1:"0",x2:".75",y2:"1"},[[0,"var(--lens-specular)"],[.12,hexMix(chroma,.24)],[.4,chroma],[.8,ramp(chroma,"#30255a",.69)],[1,ramp(chroma,"#8865af",.42)]]);
   const left=-x+i*step+gap/2,right=left+step-gap,shade=ramp(chroma,"#43225b",.39);
   solid(left,right,h,d,[hexMix(chroma,.45),shade,glass,shade,glass,glass,hexMix(chroma,.38)]);
  }
  commit();
  const grid={stroke:"#e9faff","stroke-width":.65,opacity:.35};
  const sample=(k,cap)=>Math.min(cap,typeof ext(k)==="number"?ext(k):cap);
  if(key[2]){
   const end=x-gap/2;
   for(let i=1;i<sample(key[1],8);i++){const y=-h+2*h*i/sample(key[1],8);lines(layer,[[end,y,-d],[end,y,d]],grid)}
   for(let i=1;i<sample(key[2],8);i++){const z=-d+2*d*i/sample(key[2],8);lines(layer,[[end,-h,z],[end,h,z]],grid)}
  }else{
   for(let i=1;i<sample(key[0],16);i++){const xx=-x+2*x*i/sample(key[0],16);lines(layer,[[xx,-h,-d],[xx,h,-d]],grid)}
   for(let i=1;i<(key[1]?sample(key[1],8):1);i++){const yy=-h+2*h*i/sample(key[1],8);lines(layer,[[-x,yy,-d],[x,yy,-d]],grid)}
  }
  axis(key[0],[-x,h+10,-d],[x,h+10,-d],0,14);
  axis(key[1],[-x-9,-h,-d],[-x-9,h,-d],-5,3,"end");
  axis(key[2],[-x,-h-8,-d],[-x,-h-8,d],0,-5);
 }else{scene.dataset.kind=n.scalar?"scalar":"unknown";$("sceneEncoding").textContent="";label(250,124,n.scalar?"純量 · rank 0":"形狀待確認")}
}
function turnScene(yaw,pitch){
 camera.yaw=Math.max(.12,Math.min(1.24,camera.yaw+yaw));camera.pitch=Math.max(.1,Math.min(.7,camera.pitch+pitch));
 if(!sceneFrame)sceneFrame=requestAnimationFrame(()=>{sceneFrame=0;paintScene()});
}
$("cameraReset").onclick=()=>{camera={...defaultView};paintScene()};
scene.onpointerdown=e=>{if(gesture||e.button!==0)return;gesture={id:e.pointerId,x:e.clientX,y:e.clientY};scene.setPointerCapture(e.pointerId)};
scene.onpointermove=e=>{if(gesture?.id!==e.pointerId)return;turnScene((e.clientX-gesture.x)*.009,(gesture.y-e.clientY)*.007);gesture.x=e.clientX;gesture.y=e.clientY};
scene.onlostpointercapture=()=>{gesture=null};
scene.onkeydown=e=>{
 const deltas={ArrowLeft:[-.1,0],ArrowRight:[.1,0],ArrowDown:[0,-.08],ArrowUp:[0,.08]};
 if(deltas[e.key]){e.preventDefault();turnScene(...deltas[e.key])}
 if(e.key==="Home"){e.preventDefault();$("cameraReset").click()}
};
