// The graph operates on shifted integers; the recorded convolution stays pinned while probing.
function drawSpikeTransfer(section, pauseSpatialScan){
 const formula=part(section,"div","sp-params");
 const figure=part(section,"div","sp-transfer");
 const chart=el("svg",figure,{class:"sp-curve",role:"img","aria-label":"橫軸為右移後的整數 u，縱軸為放電數。實心端點包含門檻。"});
 const read=part(figure,"div","sp-readout");
 const actual=part(read,"span","sp-recorded");
 const trial=part(read,"span","sp-probed");trial.setAttribute("aria-live","polite");
 const thresholdMath=part(figure,"div","sp-boundary-math");
 const bar=part(section,"div","sp-probe-controls");
 const play=part(bar,"button","sp-sweep","▶ 播放門檻示範");play.type="button";
 const label=part(bar,"label","sp-probe-label","試算輸入 u");
 const slider=part(label,"input","sp-probe");slider.type="range";slider.step=1;slider.setAttribute("aria-label","試算右移後的整數 u");
 const reset=part(bar,"button","sp-reset","回到實測點");reset.type="button";
 let state=null,probe=null,timer=null,axis=null;
 function stop(){
  clearInterval(timer);timer=null;play.textContent="▶ 播放門檻示範";play.setAttribute("aria-pressed","false");
 }
 function draw(){
  if(!state||section.closest("[hidden]"))return;
  const {ts,T,D,u,record,loc}=state,n=ts.length,lo=T-D,hi=ts[n-1]+D;
  const width=Math.max(272,Math.round(figure.getBoundingClientRect().width)-2);
  const left=40,right=width-18,top=width<500?71:57,bottom=top+Math.max(136,Math.min(n,8)*36);
  const value=probe??u,count=ts.filter(v=>value>=v).length;
  const px=v=>left+(Math.min(hi,Math.max(lo,v))-lo)*(right-left)/(hi-lo);
  const py=v=>bottom-v*(bottom-top)/n;
  axis={left,right,lo,hi,width};
  chart.setAttribute("viewBox","0 0 "+width+" "+(bottom+69));chart.style.height=(bottom+69)+"px";
  chart.replaceChildren();
  const mint="#70edc9",lilac="#bcaaff",amber="#ffce84",dim="#abbac8";
  function line(x1,y1,x2,y2,color,stroke=1,dash=""){
   el("line",chart,{x1,y1,x2,y2,stroke:color,"stroke-width":stroke,"stroke-dasharray":dash});
  }
  function textAt(x,y,message,anchor="middle",color=dim,size=13){
   return el("text",chart,{x,y,"text-anchor":anchor,fill:color,"font-size":size,"data-label":"true"},String(message));
  }
  textAt(8,19,"Y ↑   Spike Count（脈衝數）","start","#dce8ef",14);
  for(let j=0;j<=n;j++){
   const yy=py(j);line(left,yy,right,yy,"#32414e",1,"2 5");
   if(n<=8||j%Math.ceil(n/8)===0||j===n)textAt(left-10,yy+4,j,"end");
  }
  line(left,top-6,left,bottom+4,"#8ca3b0");line(left,bottom,right,bottom,"#8ca3b0");
  if(n>1){
   const a=px(ts[0]),b=px(ts[1]),h=top-21;
   line(a,h,b,h,lilac);line(a,h-4,a,h+4,lilac);line(b,h-4,b,h+4,lilac);
   textAt((a+b)/2,h-7,"D = "+D,"middle",lilac);
  }
  const spacing=(right-left)/(n+1),every=Math.max(1,Math.ceil(40/spacing));
  for(let j=0;j<n;j++){
   const x=px(ts[j]);
   line(x,top,x,bottom+5,"#61707d",1,"3 5");
   if(j%every===0||j===n-1&&spacing>=40){
    textAt(x,bottom+20,ts[j],"middle","#ebe5ff",15);
    textAt(x,bottom+38,j===0?"T":j===1?"T+D":"T+"+j+"D","middle",lilac,12);
   }
  }
  textAt(right,bottom+59,"X →   Shifted Input u（右移後的整數）","end","#dce8ef",14);
  for(let j=0;j<=n;j++){
   const start=j?ts[j-1]:lo,end=j<n?ts[j]:hi;
   line(px(start),py(j),px(end),py(j),j<=count?mint:lilac,3);
   if(j<n){
    const x=px(end),color=j<count?mint:lilac;
    line(x,py(j)-3,x,py(j+1)+3,color,1.5,"3 3");
    if(n<=8&&spacing>=40)textAt(x+7,(py(j)+py(j+1))/2+4,"+1","start",color,12);
    el("circle",chart,{cx:x,cy:py(j),r:4.2,fill:"#101a24",stroke:color,"stroke-width":1.7});
    el("circle",chart,{cx:x,cy:py(j+1),r:4.2,fill:color});
   }
  }
  const mx=px(u),my=py(record);
  const crowded=u>=lo&&u<=hi&&ts.some(v=>Math.abs(px(v)-mx)<13);
  const pinX=crowded?Math.max(left+6,mx-12):mx,pinY=crowded?my-15:my;
  if(crowded){
   line(pinX,pinY,mx,my,amber,1.4);el("circle",chart,{cx:mx,cy:my,r:2,fill:amber});
  }
  const diamond=u<lo?"M "+mx+" "+my+" l 10 -6 v 12 Z":u>hi?"M "+mx+" "+my+" l -10 -6 v 12 Z":
   "M "+pinX+" "+(pinY-6)+" l 6 6 -6 6 -6 -6 Z";
  el("path",chart,{d:diamond,fill:amber,stroke:"#241d13","stroke-width":1.3,class:"sp-measured-point"});
  if(probe!==null){
   const x=px(probe),y=py(count);line(x,y+7,x,bottom,mint,1.3,"4 4");
   el("circle",chart,{cx:x,cy:y,r:8.5,fill:"none",stroke:mint,"stroke-width":2.7,class:"sp-probe-point"});
  }
  actual.textContent="◆ 實測　u = "+u+" → "+record+" 脈衝"+(u<lo?"（在圖域左方）":u>hi?"（在圖域右方）":"");
  trial.textContent=probe===null?"":("○ 試算　u = "+probe+" → "+count+" 脈衝");
  const atBoundary=ts.indexOf(value),j=atBoundary>=0?atBoundary:Math.min(count,n-1);
  const expression="θ["+j+"] = "+T+" + "+j+" × "+D+" = "+ts[j];
  thresholdMath.textContent=atBoundary>=0?expression+"　·　u 剛好達標，脈衝數從 "+j+" 增為 "+(j+1)+"。":
   count<n?"下一個門檻　"+expression+"　·　u 再增加 "+(ts[j]-value)+" 就多發 1 個脈衝。":
   "最後一個門檻　"+expression+"　·　已達全部 "+n+" 個門檻。";
  formula.textContent="S["+loc.join(", ")+"]"+"　·　T = "+T+"（首個門檻）　　D = "+D+"（間距）　　θ[j] = T + j × D，j = 0…"+(n-1);
  chart.dataset.input=value;chart.dataset.count=count;chart.dataset.measured=u;chart.dataset.thresholds=ts.join(",");
  slider.min=lo;slider.max=hi;slider.value=Math.min(hi,Math.max(lo,value));
  slider.setAttribute("aria-valuetext","試算 "+slider.value+"，輸出 "+ts.filter(v=>Number(slider.value)>=v).length+" 個脈衝");
  reset.disabled=probe===null;
 }
 function setProbe(v){pauseSpatialScan();probe=v;draw()}
 slider.oninput=()=>{stop();setProbe(Number(slider.value))};
 reset.onclick=()=>{stop();probe=null;draw()};
 function pick(e){
  if(!axis)return;
  const r=chart.getBoundingClientRect(),p=(e.clientX-r.left)*axis.width/r.width;
  const fraction=Math.min(1,Math.max(0,(p-axis.left)/(axis.right-axis.left)));
  stop();setProbe(Math.round(axis.lo+fraction*(axis.hi-axis.lo)));
 }
 chart.onpointerdown=e=>{if(e.button!==0)return;chart.setPointerCapture(e.pointerId);pick(e)};
 chart.onpointermove=e=>{if(chart.hasPointerCapture(e.pointerId))pick(e)};
 play.onclick=()=>{
  if(!state)return;
  if(timer){stop();return}
  const frames=[...new Set(state.ts.flatMap(v=>[v-1,v]))];let i=0;
  setProbe(frames[0]);play.textContent="Ⅱ 暫停示範";play.setAttribute("aria-pressed","true");
  timer=setInterval(()=>{
   if(!section.isConnected||section.closest("[hidden]")||document.hidden){stop();return}
   setProbe(frames[++i]);if(i===frames.length-1)stop();
  },850);
 };
 stop();
 return {update(next){
  if(!state||next.loc.some((v,i)=>v!==state.loc[i])){stop();probe=null}
  state=next;draw();
 },stop,draw};
}
// A captured zero-padded integer convolution followed by equally spaced comparators.
function spikeInspector(host,n){
 const trace=n.walk.spike, parent=nodes.get(n.parents[0]), k=n.views.find(v=>v.kind==="kernel"&&v.weight);
 const [outputs,inputs,kh,kw]=k.weight,[height,width]=["H","W"].map(ax=>axisSize(parent,ax));
 const [oh,ow]=["H","W"].map(ax=>axisSize(n,ax)),[sh,sw]=k.stride,[ph,pw]=k.pad,[dh,dw]=k.dilation;
 const q=new URLSearchParams(location.hash.slice(1));
 function initial(key,fallback,max){
  const raw=q.get("layer")===n.id&&q.get("view")==="spike"?q.get(key):null;
  return raw!==null&&/^\d+$/.test(raw)?Math.min(max,Number(raw)):fallback;
 }
 let o=initial("out",0,outputs-1),y=initial("y",trace.pos[0],oh-1),x=initial("x",trace.pos[1],ow-1),c=null;
 let ky=0,kx=0,timer=null,buffers=null,pending=null;
 const box=part(host,"section","sp-inspector");box.setAttribute("aria-label","Spike Inspector");
 const make=(p,tag,cls,txt)=>part(p,tag,cls,txt);
 function title(p,en,zh){const h=make(p,"h4","",en+" ");make(h,"small","","（"+zh+"）");return h}
 const top=make(box,"header","sp-title");
 title(top,"Spike Inspector","卷積與脈衝門檻");make(top,"span","sp-source",n.walk.source);
 const summary=make(box,"p","sp-summary","載入此層的 Activation、Weight 與 Output…");
 const controls=make(box,"div","sp-controls");
 const layers=[...nodes.values()].filter(node=>node.walk?.spike);
 if(layers.length>1){
  const l=make(controls,"label","","Layer（層）"),sel=make(l,"select","sp-layer");
  for(const layer of layers){const option=make(sel,"option","","#"+layer.id+" · "+layer.label);option.value=layer.id}
  sel.value=n.id;sel.onchange=()=>{stop();location.hash=new URLSearchParams({layer:sel.value,view:"spike"})};
 }
 function number(label,cls,max,value,change){
  const l=make(controls,"label","",label),e=make(l,"input",cls);e.type="number";e.min=0;e.max=max;e.step=1;e.value=value;
  e.oninput=()=>{if(e.value!==""&&e.validity.valid&&buffers){stop();change(Number(e.value));render();save()}};
  e.onblur=()=>{if(e.value===""||!e.validity.valid)render()};return e;
 }
 const outControl=number("Output Channel（輸出通道）","sp-out",outputs-1,o,v=>{o=v;c=null});
 const yc=number("Row y（列）","sp-y",oh-1,y,v=>y=v),xc=number("Column x（欄）","sp-x",ow-1,x,v=>x=v);
 const play=make(controls,"button","sp-play","▶ 掃描下一個位置");play.type="button";play.setAttribute("aria-pressed","false");
 const board=make(box,"div","sp-board");
 function plane(label,zh,h,w,kind){
  const p=make(board,"section","sp-plane sp-"+kind);title(p,label,zh);
  const caption=make(p,"div","sp-caption"),wrap=make(p,"div","sp-axes");
  make(wrap,"span","sp-h","H ↓　0–"+(h-1));make(wrap,"span","sp-w","W →　0–"+(w-1));
  const surface=make(wrap,"div","sp-surface");surface.style.aspectRatio=w+" / "+h;
  const canvas=make(surface,"canvas","");canvas.width=w;canvas.height=h;
  const overlay=el("svg",surface,{viewBox:"0 0 "+w+" "+h,preserveAspectRatio:"none","aria-hidden":"true"});
  const foot=make(p,"div","sp-foot");return {surface,overlay,canvas,caption,foot};
 }
 const input=plane("Input Activation","完整輸入切片",height,width,"input");
 const ranges=parent.op==="concat"&&parent.concatAxis==="C"?concatRanges(parent,parent.parents.map(id=>nodes.get(id))):[];
 const origin=make(input.foot.parentNode,"div","sp-branch");
 const zoom=make(board,"section","sp-zoom");title(zoom,"Patch × Kernel","框內放大");
 const dims=make(zoom,"p","sp-caption");const taps=make(zoom,"div","sp-taps");
 const match=make(zoom,"div","sp-match"),sub=make(zoom,"div","sp-sub");
 const output=plane("Output Spikes","完整輸出切片",oh,ow,"output");
 const leaders=el("svg",board,{class:"sp-leaders","aria-hidden":"true"});
 function connect(){
  leaders.replaceChildren();if(box.hidden||!box.isConnected||board.clientWidth<=610)return;
  const origin=board.getBoundingClientRect(),rect=zoom.getBoundingClientRect(),middle=rect.top+rect.height/2-origin.top;
  for(const [p,row,col,h,w,left,ink] of [[input,y*sh-ph+ky*dh,x*sw-pw+kx*dw,height,width,true,"#76e9d1"],[output,y,x,oh,ow,false,"#ffc882"]]){
   if(row<0||col<0||row>=h||col>=w)continue;
   const plot=p.surface.getBoundingClientRect(),edge=(left?plot.right:plot.left)-origin.left;
   const cell=(left?col+1:col)/w*plot.width+plot.left-origin.left,cy=(row+.5)/h*plot.height+plot.top-origin.top;
   const end=(left?rect.left:rect.right)-origin.left,half=(edge+end)/2;
   el("path",leaders,{d:"M "+cell+" "+cy+" H "+edge+" C "+half+" "+cy+" "+half+" "+middle+" "+end+" "+middle,fill:"none",stroke:ink,"stroke-opacity":.88,"stroke-width":1.7});
   el("circle",leaders,{cx:end,cy:middle,r:2.5,fill:ink});
  }
 }
 box.connectSpike=connect;
 output.surface.tabIndex=0;output.surface.setAttribute("role","group");
 output.surface.setAttribute("aria-label","選擇輸出座標。可點選特徵圖或使用方向鍵。");
 const strip=make(box,"section","sp-channels");title(strip,"Input Channels","同一卷積窗的各通道貢獻");
 const stripLabel=make(strip,"label","sp-choose","Input Channel（選擇輸入通道） ");
 const channel=make(stripLabel,"select","sp-channel");
 const vector=make(strip,"canvas","sp-vector");vector.width=768;vector.height=34;
 const totals=make(strip,"p","sp-totals"),geom=make(strip,"p","sp-geometry");
 const threshold=make(box,"section","sp-threshold");title(threshold,"Spike Thresholds","放電門檻");
 const shifted=make(threshold,"div","sp-shift");
 const transfer=drawSpikeTransfer(threshold,stop);
 const rule=make(threshold,"p","sp-rule","每跨上一階，輸出加 1。空心端點不含該值，實心端點表示相等就放電。");
 const detail=make(threshold,"details","sp-comparisons");make(detail,"summary","","T、D 的來源與實測點的逐項比較");
 const parameters=make(detail,"p","sp-parameter-calc");
 if(trace.parameterSource)make(detail,"p","sp-parameter-source",trace.parameterSource);
 const cells=make(detail,"div","sp-cells");
 box.resizeTransfer=transfer.draw;
 if(trace.hist){
  const d=make(box,"details","sp-hist");make(d,"summary","","Spike Distribution（全層脈衝分布）");
  const all=trace.hist.reduce((a,b)=>a+b,0);
  make(d,"p","",trace.hist.map((v,i)=>i+(i===1?" spike · ":" spikes · ")+(100*v/all).toFixed(1)+"%").join("　 /　"));
 }
 function stop(){clearInterval(timer);timer=null;play.textContent="▶ 掃描下一個位置";play.setAttribute("aria-pressed","false")}
 function save(){
  if(!box.isConnected||box.hidden)return;
  const query=new URLSearchParams({layer:n.id,view:"spike",out:o,y,x,in:c,tap:ky*kw+kx});
  history.replaceState(history.state,"","#"+query);
 }
 function setPosition(row,col){stop();y=Math.max(0,Math.min(oh-1,row));x=Math.max(0,Math.min(ow-1,col));render();save()}
 output.surface.onclick=e=>{if(!buffers)return;const rect=output.surface.getBoundingClientRect();setPosition(Math.floor((e.clientY-rect.top)*oh/rect.height),Math.floor((e.clientX-rect.left)*ow/rect.width))};
 output.surface.onkeydown=e=>{const delta={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]}[e.key];if(delta&&buffers){e.preventDefault();setPosition(y+delta[0],x+delta[1])}};
 play.onclick=()=>{if(!buffers)return;transfer.stop();if(timer){stop();save();return}play.textContent="Ⅱ 暫停掃描";play.setAttribute("aria-pressed","true");timer=setInterval(()=>{
  if(!box.isConnected||box.hidden){stop();return}const next=(y*ow+x+1)%(oh*ow);y=Math.floor(next/ow);x=next%ow;render();save();
 },800)};
 channel.onchange=()=>{stop();c=Number(channel.value);render();save()};
 vector.onclick=e=>{if(!buffers)return;const rect=vector.getBoundingClientRect();c=groupStart()+Math.max(0,Math.min(inputs-1,Math.floor((e.clientX-rect.left)*inputs/rect.width)));stop();render();save()};
 const groupStart=()=>Math.floor(o/(outputs/k.groups))*inputs;
 function mark(p,row,col,h,w,tapY,tapX,ink){
  const svg=p.overlay;svg.replaceChildren();const [, ,fullW,fullH]=svg.getAttribute("viewBox").split(" ").map(Number);
  const cx=col+w/2,cy=row+h/2;
  const line=(x1,y1,x2,y2)=>el("line",svg,{x1,y1,x2,y2,stroke:ink,"stroke-dasharray":"3 4","stroke-width":1,"vector-effect":"non-scaling-stroke"});
  line(0,cy,col,cy);line(col+w,cy,fullW,cy);line(cx,0,cx,row);line(cx,row+h,cx,fullH);
  el("rect",svg,{x:col,y:row,width:w,height:h,stroke:ink,fill:"none","stroke-width":2.4,"vector-effect":"non-scaling-stroke"});
  if(p===input&&(dh>1||dw>1))for(let r=0;r<kh;r++)for(let j=0;j<kw;j++)el("rect",svg,{x:col+j*dw,y:row+r*dh,width:1,height:1,fill:"#71e9cb","fill-opacity":0.38,stroke:ink,"stroke-width":1,"vector-effect":"non-scaling-stroke"});
  el("rect",svg,{x:tapX,y:tapY,width:1,height:1,stroke:"#fff",fill:"none","stroke-width":1,"vector-effect":"non-scaling-stroke"});
 }
 function render(){
  if(!buffers)return;
  const [X,W,S]=buffers,base=groupStart(),y0=y*sh-ph,x0=x*sw-pw;
  const at=(ic,r,s)=>{const iy=y0+r*dh,ix=x0+s*dw;return iy<0||iy>=height||ix<0||ix>=width?0:X[(ic*height+iy)*width+ix]};
  const weight=(ic,r,s)=>W[((o*inputs+ic-base)*kh+r)*kw+s];
  const contributions=Array.from({length:inputs},(_,i)=>{let v=0;for(let r=0;r<kh;r++)for(let j=0;j<kw;j++)v+=at(base+i,r,j)*weight(base+i,r,j);return v});
  if(c===null||c<base||c>=base+inputs){
   let peak=0;for(let i=1;i<inputs;i++)if(Math.abs(contributions[i])>Math.abs(contributions[peak]))peak=i;
   c=base+peak;
  }
  if(channel.dataset.base!==String(base)){
   channel.dataset.base=base;channel.replaceChildren();for(let i=base;i<base+inputs;i++){const opt=make(channel,"option","","c = "+i);opt.value=i}
  }
  channel.value=c;outControl.value=o;yc.value=y;xc.value=x;
  const acc=contributions.reduce((a,b)=>a+b,0),u=Math.floor(acc/(2**trace.shift));
  const ts=Array.from({length:trace.levels},(_,j)=>trace.first[o]+j*trace.spacing[o]);
  const count=ts.filter(v=>u>=v).length,record=S[(o*oh+y)*ow+x];
  const loc="["+o+", "+y+", "+x+"]";
  summary.textContent="S"+loc+" = "+record+(record===1?" spike":" spikes")+"　·　"+inputs+" 個通道累加得到 "+acc+"，右移後以 "+u+" 比較 "+ts.length+" 個門檻。";
  paintActivationSlice(input,X,c,height,width,[96,223,199]);paintActivationSlice(output,S,o,oh,ow,[255,192,103],trace.levels);
  const iy=y0+ky*dh,ix=x0+kx*dw,fh=(kh-1)*dh+1,fw=(kw-1)*dw+1;
  mark(input,y0,x0,fh,fw,iy,ix,"#61ffe1");mark(output,y,x,1,1,y,x,"#ffcd7d");
  input.caption.textContent="#"+parent.id+" "+parent.label+" · X["+c+", :, :] · CHW "+[axisSize(parent,"C"),height,width].join(" × ");
  input.foot.textContent="框選 H "+y0+"…"+(y0+fh-1)+"，W "+x0+"…"+(x0+fw-1)+"　·　色階 "+input.scale;
  const branch=ranges.find(r=>r.start<=c&&c<r.stop);
  if(branch)origin.textContent="Concat 來源 · #"+branch.node.id+" "+branch.node.label+" 的 c = "+(c-branch.start)+" → #"+parent.id+" 的 c = "+c;
  output.caption.textContent="#"+n.id+" "+n.label+" · S["+o+", :, :] · CHW "+[outputs,oh,ow].join(" × ");
  output.foot.textContent="點圖換位置　·　S"+loc+" = "+record+"　·　色階 0–"+trace.levels;
  dims.textContent="W[out, in, ky, kx] · "+k.weight.join(" × ")+"　｜　點選 Kernel 格，查看輸入圖白框。";
  taps.replaceChildren();taps.style.gridTemplateColumns="repeat("+kw+",minmax(0,1fr))";
  for(let r=0;r<kh;r++)for(let j=0;j<kw;j++){
   const b=make(taps,"button","sp-tap");b.type="button";b.setAttribute("aria-pressed",String(ky===r&&kx===j));
   make(b,"small","","["+r+","+j+"]");make(b,"b","",at(c,r,j)+" × "+weight(c,r,j));
   b.onclick=()=>{stop();ky=r;kx=j;render();save();taps.children[r*kw+j].focus({preventScroll:true})};
  }
  const padded=iy<0||iy>=height||ix<0||ix>=width;
  match.replaceChildren();
  make(match,"span","sp-a",(padded?"Zero Padding（零填補）":"X")+"["+c+", "+iy+", "+ix+"] = "+at(c,ky,kx));
  make(match,"span","sp-b","W["+o+", "+(c-base)+", "+ky+", "+kx+"] = "+weight(c,ky,kx));
  make(match,"strong","","乘積　"+at(c,ky,kx)+" × "+weight(c,ky,kx)+" = "+(at(c,ky,kx)*weight(c,ky,kx)));
  sub.textContent="這個輸入通道的 "+(kh*kw)+" 個乘積合計 "+contributions[c-base]+"。";
  const ctx=vector.getContext("2d"),w=vector.width,h=vector.height,peak=Math.max(1,...contributions.map(Math.abs));
  ctx.clearRect(0,0,w,h);ctx.fillStyle="#65707e";ctx.fillRect(0,h/2,w,1);
  contributions.forEach((v,i)=>{const len=Math.abs(v)/peak*(h/2-2);ctx.fillStyle=v>=0?"#65d7bd":"#b4a1f1";ctx.fillRect(i*w/inputs,v>=0?h/2-len:h/2,Math.max(1,w/inputs-1),len)});
  ctx.strokeStyle="#ffca79";ctx.lineWidth=2;ctx.strokeRect((c-base)*w/inputs+1,1,Math.max(2,w/inputs-2),h-2);
  totals.textContent="c = "+base+"…"+(base+inputs-1)+"　·　上方為正、下方為負　·　所選 c = "+c+" 貢獻 "+contributions[c-base]+"，全部相加 a = "+acc+"。";
  geom.textContent="Stride "+sh+" × "+sw+"　·　Padding [上, 左, 下, 右] = ["+k.pad.join(", ")+"]　·　Dilation "+dh+" × "+dw+"　·　輸入列 = "+y+" × "+sh+" − "+ph+" + ky × "+dh+"，欄 = "+x+" × "+sw+" − "+pw+" + kx × "+dw+"。";
  shifted.textContent="u = ⌊"+acc+" / 2^"+trace.shift+"⌋ = "+u+"　→　"+count+" / "+ts.length+" spikes";
  parameters.textContent="首個門檻 T = t₁ = θ[0] = "+ts[0]+(ts.length>1?"。相鄰門檻的距離 D = d = θ[1] − θ[0] = "+ts[1]+" − ("+ts[0]+") = "+trace.spacing[o]+"。":"。");
  transfer.update({T:trace.first[o],D:trace.spacing[o],ts,u,record,loc:[o,y,x]});
  cells.replaceChildren();ts.forEach((v,j)=>{const hit=u>=v,card=make(cells,"div","sp-comparison"+(hit?" on":""));make(card,"small","","Threshold "+(j+1)+"（門檻）");make(card,"b","",u+(hit?" ≥ ":" < ")+v);make(card,"span","",hit?"✓ 達標 · +1":"未達 · +0")});
  connect();requestAnimationFrame(connect);
  box.dataset.match=String(count===record);if(count!==record)summary.textContent+="　重算 "+count+" 與記錄 "+record+" 不一致。";
 }
 box.prepare=()=>{
  if(buffers){render();return}
  if(!pending)pending=Promise.all([n.walk.x,trace.w,trace.out].map(walkValues)).then(values=>{
   buffers=values;c=initial("in",null,axisSize(parent,"C")-1);const tap=initial("tap",0,kh*kw-1);ky=Math.floor(tap/kw);kx=tap%kw;
   if(box.isConnected){render();if(q.get("focus")==="threshold"&&q.get("layer")===n.id&&q.get("view")==="spike")requestAnimationFrame(()=>{if(box.isConnected&&!box.hidden)threshold.scrollIntoView({block:"start"})})}
  }).catch(err=>{summary.textContent="無法載入此層張量。"+err.message});
 };
 box.stop=()=>{stop();transfer.stop()};return box;
}
addEventListener("resize",()=>{const box=document.querySelector(".sp-inspector:not([hidden])");box?.connectSpike();box?.resizeTransfer()});
