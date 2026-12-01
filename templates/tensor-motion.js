// The transport follows real graph edges. Its clock is illustrative.
let motionView=null,returnMotion=null,returnWalk=null,animationFrame=0,rankLights=[],litRank=-1;
function focusOperator(){
 const heading=$("micro").querySelector("h2");heading.tabIndex=-1;heading.focus({preventScroll:true});
 const top=heading.getBoundingClientRect().top;if(top<0||top>innerHeight*.5)$("micro").scrollIntoView({block:"start"});
}
function focusGraphNode(id){
 const target=[...svg.querySelectorAll(".glyph")].find(g=>g.dataset.id===id);
 if(target){target.focus({preventScroll:true});target.scrollIntoView({block:"nearest",inline:"nearest"})}
}
function goUp(){
 if(mode==="operator"&&opTrail.length){
  const prev=opTrail.pop();nid=prev.id;gid=nodes.get(nid).group;selectedStep=prev.step;elementIndex=prev.idx;returnMotion=prev.motion;returnWalk=prev.walk;draw();returnWalk=null;focusOperator();
 }else if(mode==="operator"){setMode("detail");focusGraphNode(nid)}
 else if(mode==="detail"){setMode("all");focusGraphNode(gid)}
}
document.addEventListener("keydown",e=>{
 if(e.key==="Escape"&&mode!=="all"&&!editing&&e.target.tagName!=="SELECT"&&!e.defaultPrevented){e.preventDefault();goUp()}
});
function queueMotion(){
 if(!animationFrame&&!document.hidden&&((mode!=="operator"&&playing&&tracks.length)||motionView?.running))animationFrame=requestAnimationFrame(animate);
}
function graphSeek(value){
 playing=false;phase=Math.max(0,Math.min(Number($("graphTime").max),value));
 tickDots();chromeUI();
}
$("graphTime").oninput=e=>graphSeek(Number(e.target.value));
$("graphPrev").onclick=()=>graphSeek(Math.ceil(phase)-1);
$("graphNext").onclick=()=>graphSeek(Math.floor(phase)+1);
function graphClock(){
 const limit=Number($("graphTime").max),time=Math.min(phase,limit);
 $("graphTime").value=time;$("graphReadout").textContent=Math.floor(time)+" / "+limit;
 $("graphPrev").disabled=time<=0;$("graphNext").disabled=time>=limit;
}
function signalGlyph(g,n,c){
 const view=n.views?.[0],stroke={fill:"none",stroke:c,"stroke-width":2,"stroke-linecap":"round","stroke-linejoin":"round"};
 const path=d=>el("path",g,{d,...stroke});
 if(n.op==="concat"){
  const count=Math.min(3,n.parents.length);
  for(let i=0;i<count;i++)el("path",g,{d:"M"+((i-(count-1)/2)*8-5)+" -6 l10 -5 v19 l-10 5z",fill:branchPalette[i],stroke:"#eafaf6","stroke-width":.8});
 }else if(n.op==="add"){path("M-11 0H11 M0 -11V11")}
 else if(view?.kind==="attention"||view?.kind==="kernel"){
  const nr=view.kind==="kernel"?Math.min(5,view.kernel[0]):Math.min(5,view.weights?.[0]?.length||view.visible?.length||(Number.isInteger(view.tq)?view.tq:4));
  const nc=view.kind==="kernel"?Math.min(5,view.kernel[1]):Math.min(5,view.weights?.[0]?.[0]?.length||view.visible?.[0]?.length||(Number.isInteger(view.tk)?view.tk:4));
  const pitch=Math.min(26/nc,26/nr);
  for(let r=0;r<nr;r++)for(let j=0;j<nc;j++){
   const v=view.kind==="kernel"?1:view.weights?.[0]?.[r]?.[j]??(view.mask==="causal"?Number(j<=r):view.mask==="explicit"?Number(view.visible[r][j]):1);
   el("rect",g,{x:(j-nc/2)*pitch,y:(r-nr/2)*pitch,width:pitch-1.3,height:pitch-1.3,rx:.8,fill:c,opacity:.19+.81*Math.min(1,v)});
  }
 }else if(view?.kind==="quantization"){path("M-14 10h8V4h8v-7h7v-7h7")}
 else if(view?.kind==="lif"){
  const values=lifTrace(view).slice(0,16).map(row=>row[0]),lo=Math.min(...values),span=Math.max(...values)-lo||1;
  if(values.length>1)path(values.map((v,i)=>(i?"L":"M")+(-14+28*i/(values.length-1))+" "+(10-20*(v-lo)/span)).join(" "));
  else el("circle",g,{cx:0,cy:0,r:3,fill:c});
 }
 else if(view?.kind==="spike"){path("M-14 8h9v-7h8v-8h11")}
 else if(view?.kind==="graph"&&M.graphs?.[view.graph])graphGlyph(el("g",g,{transform:"scale(.42)"}),M.graphs[view.graph],c);
 else if(view?.kind==="kv_cache"){for(let i=-1;i<=1;i++)path("M-12 "+(i*7)+"h24")}
 else{path("M-14 0l14 -9 14 9-14 9z M-14 6l14 9 14-9")}
}
function createSignalView(host,n,parents,choose,bookmark,sizes,resultSize,ranges){
 const wrap=part(host,"div","signal-canvas"),canvas=el("svg",wrap,{viewBox:"0 0 540 185",class:"tensorFigure signal-figure",role:"group","aria-label":"資料來源、算子與輸出。選擇輸入可追蹤相應分支"});
 const captions=part(host,"div","signal-captions");const read=ui("span",captions);ui("span",captions,n.label);const out=ui("span",captions,"Output（輸出）");out.title=axes(n).join(" × ")+" = "+dim(n);
 if(resultSize)part(out,"b","signal-output-size",resultSize);
 const keys=[];
 if(ranges.length){
  const alloc=part(host,"section","allocation"),head=part(alloc,"div","allocation-head");
  putTerm(ui("strong",head),n.concatAxis==="C"?"Channel Allocation（通道分配）":"Axis Allocation（拼接軸分配）");
  ui("span",head,n.concatAxis+" = "+axisSize(n,n.concatAxis));
  const bar=part(alloc,"div","allocation-bar");bar.setAttribute("aria-hidden","true");
  const key=part(alloc,"div","allocation-key");
  for(const [i,r] of ranges.entries()){
   const band=ui("span",bar);band.style.flexGrow=r.stop-r.start;band.style.backgroundColor=r.color;
   const b=ui("button",key);b.type="button";b.style.setProperty("--band",r.color);
   part(b,"span","allocation-id","#"+r.node.id);part(b,"b","allocation-size",sizes[i]);
   part(b,"span","allocation-range",n.concatAxis+" "+r.start+"–"+(r.stop-1));
   b.onclick=()=>choose(i);keys.push(b);
  }
 }
 const controls=part(host,"div","signal-controls"),button=ui("button",controls);button.type="button";button.className="signal-play";
 const slider=ui("input",controls);slider.type="range";slider.min=0;slider.max=100;slider.step=1;slider.setAttribute("aria-label","算子資料流進度");slider.className="signal-time";
 const status=part(controls,"output","signal-status");status.setAttribute("aria-live","off");
 const state={branch:Math.min(Math.max(0,bookmark?.branch??0),Math.max(0,parents.length-1)),time:bookmark?.time??(reduced.matches ? .28 : 0),spread:bookmark?.spread??(n.op==="concat"),running:!bookmark&&!reduced.matches&&playing};
 const spread=ui("button",controls,"Explode（分解）");spread.className="signal-spread";spread.type="button";
 const sliceAxis=geometry(n).axis.x,canSpread=sliceAxis&&axisSize(n,sliceAxis)!==1;
 spread.hidden=!canSpread;spread.title="沿 "+(sliceAxis||"")+" 軸分開顯示取樣切片，維度保持原值";
 controls.title="播放順序為資料流示意。可拖動進度，或用方向鍵逐步查看";
 let routes=[],outputPath,outputLength=0,particle,coreRing,destination,coreGlow,writeGlow,beam,lastPhase=-1,outputOptions={};
 const tintAt=i=>branchPalette[i%branchPalette.length];
 function drawVolume(group,node,c,options,w,h){
  const a=el("g",group);block(a,node,c,1,options);
  const box=a.getBBox(),scale=Math.min(w/Math.max(1,box.width),h/Math.max(1,box.height));
  a.setAttribute("transform","scale("+scale+") translate("+(-box.x-box.width/2)+" "+(-box.y-box.height/2)+")");
  return box.width*scale/2;
 }
 function rebuild(options){
  outputOptions=options;spread.setAttribute("aria-pressed",String(state.spread&&Boolean(canSpread)));
  canvas.replaceChildren();const defs=el("defs",canvas),paths=el("g",canvas),art=el("g",canvas),overlay=el("g",canvas);
  const ink=parents.length?tintAt(state.branch):tint(n.group),x=259,y=91,ox=439;
  wrap.style.setProperty("--signal-ink",ink);
  const glow=gradient(defs,"radialGradient",{},[[0,ink,.42],[.45,ink,.14],[1,ink,0]]);
  const steel=gradient(defs,"linearGradient",{x2:".8",y2:"1"},[[0,"#4e5252"],[.25,"#222627"],[.72,"#0e1012"],[1,"#333739"]]);
  const half=el("g",art,{transform:"translate("+ox+" "+y+")"});destination=half;
  writeGlow=el("ellipse",paths,{cx:ox,cy:y+8,rx:88,ry:57,fill:glow,opacity:0});
  el("ellipse",art,{cx:ox,cy:158,rx:66,ry:7,fill:glow});
  const radius=drawVolume(half,n,tint(n.group),{...options,spread:canSpread&&state.spread,entryOnLeft:true},160,126),end=ox-radius-3;
  const lane=(d,c,dash)=>{
   const p=el("path",paths,{d,fill:"none",stroke:c,"stroke-width":1.6,"stroke-linecap":"round"});
   if(dash)p.setAttribute("stroke-dasharray","5 4");return p;
  };
  const count=Math.min(3,parents.length),start=Math.max(0,Math.min(parents.length-count,state.branch-1));
  routes=[];
  for(let j=0;j<count;j++){
   const i=start+j,source=parents[i],cy=y+(j-(count-1)/2)*56,col=tintAt(i),focused=i===state.branch;
   const socket=el("g",art,{transform:"translate(66 "+cy+")",class:"signal-source",role:"button",tabindex:0,"aria-label":"追蹤輸入 "+(i+1)+" "+source.label,"aria-pressed":String(focused),"data-slot":i});
   el("title",socket,{},["#"+source.id,dim(source),sizes[i]].filter(Boolean).join(" · "));
   el("rect",socket,{x:-41,y:-24,width:82,height:48,rx:9,fill:"transparent"});
   const r=drawVolume(socket,source,col,{},75,count===1?64:43),begin=66+r+5;
   const plinth=el("path",socket,{d:"M-30 17 l31 -7 31 7-31 7z",fill:col,"fill-opacity":.07,stroke:col,"stroke-width":.65,"stroke-opacity":.40,"pointer-events":"none"});socket.insertBefore(plinth,socket.children[2]);
   socket.setAttribute("opacity",focused?1:.6);
   socket.onclick=()=>choose(i,true);socket.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();choose(i,true)}};
   if(sizes[i]){
    const lx=148,ly=cy+(cy>y?30:-12);
    const id=el("text",art,{x:lx,y:ly-14,class:"signal-lane-id","text-anchor":"middle","pointer-events":"none"},"#"+source.id);
    if(id.getComputedTextLength()>110)id.textContent="Input "+(i+1);
    const label=el("text",art,{x:lx,y:ly,class:"signal-lane-size",fill:col,"text-anchor":"middle","pointer-events":"none"},sizes[i]);
    if(label.getComputedTextLength()>110){label.setAttribute("textLength",110);label.setAttribute("lengthAdjust","spacingAndGlyphs")}
   }
   // Keep the annotated part of a lane level before it curves toward the operator.
   const p=lane("M"+begin+" "+cy+" H172 C202 "+cy+" 194 "+y+" "+(x-33)+" "+y,col,n.skipParent===source.id);
   p.setAttribute("opacity",focused?.98:.38);p.dataset.input=String(i);
   if(focused)routes.push({path:p,len:p.getTotalLength()});
  }
  outputPath=lane("M"+(x+33)+" "+y+" H"+end,ink,false);outputLength=outputPath.getTotalLength();
  el("circle",paths,{cx:end-2,cy:y,r:3,fill:"#101211",stroke:ink,"stroke-width":1.3});
  coreGlow=el("ellipse",paths,{cx:x,cy:y,rx:54,ry:47,fill:glow});
  beam=el("path",paths,{class:"signal-beam",fill:"none",stroke:ink,"stroke-width":3.7,"stroke-linecap":"round","pointer-events":"none"});
  const core=el("g",art,{transform:"translate("+x+" "+y+")"});
  el("ellipse",core,{cx:0,cy:32,rx:39,ry:9,fill:glow});
  const plate="M-31 -14l12 -13h38l12 13v28l-12 13h-38l-12 -13z";
  el("path",core,{d:plate,transform:"translate(0 4)",fill:"#070809",stroke:"#50595a"});
  el("path",core,{d:plate,fill:steel,stroke:ink,"stroke-width":1.2});
  coreRing=el("path",core,{d:plate,fill:"none",stroke:ink,"stroke-width":2.4});signalGlyph(core,n,ink);
  particle=el("g",overlay,{class:"signal-packet","pointer-events":"none"});
  const shine=gradient(defs,"linearGradient",{x1:"0",x2:"1",y1:"0",y2:"0"},[[0,ink,0],[.74,ink,.81],[1,"#fff",1]]);
  el("ellipse",particle,{cx:-6,cy:0,rx:10,ry:2.4,fill:shine});el("circle",particle,{r:2.9,fill:"#edfff6"});
  putTerm(read,parents.length?"#"+parents[state.branch].id:"Source（來源）");
  if(parents.length>count)ui("small",read,"Inputs "+(start+1)+"–"+(start+count)+" / "+parents.length+"（可視輸入）").className="signal-window";
  read.style.color=ink;
  read.title=parents.length?parents[state.branch].label+" · "+dim(parents[state.branch]):n.label;
  keys.forEach((b,i)=>b.setAttribute("aria-pressed",String(i===state.branch)));
  canvas.dataset.branch=parents.length?String(state.branch):"";lastPhase=-1;paint();
 }
 function paint(){
  if(!particle)return;
  const t=state.time,incoming=parents.length&&t<.44,atCore=t<.56&&!incoming;
  const active=incoming?routes[0]:null,path=active?.path||outputPath,len=active?.len||outputLength;
  const f=incoming?t/.44:Math.max(0,(t-.56)/.44),d=f*len;
  const pt=path.getPointAtLength(d),p0=path.getPointAtLength(Math.max(0,d-1)),p1=path.getPointAtLength(Math.min(len,d+1));
  particle.setAttribute("transform","translate("+pt.x+" "+pt.y+") rotate("+Math.atan2(p1.y-p0.y,p1.x-p0.x)*180/Math.PI+")");
  particle.setAttribute("opacity",atCore||t>=1?0:1);
  const tail=Math.min(d,28);
  beam.setAttribute("d",path.getAttribute("d"));beam.setAttribute("stroke-dasharray",tail+" "+(len+48));beam.setAttribute("stroke-dashoffset",tail-d);
  beam.setAttribute("opacity",atCore||t>=1||tail<1?0:.68);
  const pulse=atCore?Math.sin(Math.PI*Math.max(0,(t-.44)/.12)):0;
  coreGlow.setAttribute("opacity",.26+.74*pulse);coreRing.setAttribute("opacity",atCore?.84:.25);
  writeGlow.setAttribute("opacity",t>=.56?Math.sin(Math.PI*(t-.56)/.44)*.8+.2:.08);
  destination.setAttribute("opacity",t>=.56?1:.8);
  const phase=incoming?0:atCore?1:2,word=["Read（讀取）",parents.length?"Compute（運算）":"Load（載入）","Write（輸出）"][phase];
  if(phase!==lastPhase){putTerm(status,word);lastPhase=phase;wrap.dataset.phase=String(phase)}
  slider.value=Math.round(t*100);slider.setAttribute("aria-valuetext",word+" "+slider.value+"%");
 }
 spread.onclick=()=>{
  state.spread=!state.spread;rebuild(outputOptions);
  if(!reduced.matches&&state.spread){
   const wafers=destination.querySelectorAll("[data-wafer]");wafers.forEach((g,i)=>g.animate([{transform:"translateX("+((wafers.length-1)/2-i)*1.8+"px)",opacity:.63},{transform:"translateX(0)",opacity:1}],{duration:220,easing:"ease-out"}));
  }
 };
 function sync(){
  putTerm(button,state.running?"Ⅱ Pause（暫停）":state.time>=1?"↻ Replay（重播）":"▷ Play（播放）");
  button.setAttribute("aria-pressed",String(state.running));paint();queueMotion();
 }
 button.onclick=()=>{if(!state.running&&state.time>=1)state.time=0;state.running=!state.running;sync()};
 slider.oninput=()=>{state.running=false;state.time=Number(slider.value)/100;sync()};
 state.paint=paint;state.build=rebuild;state.sync=sync;
 state.advance=ms=>{state.time=Math.min(1,state.time+ms/3200);if(state.time===1){state.running=false;sync()}else paint()};
 sync();return state;
}
