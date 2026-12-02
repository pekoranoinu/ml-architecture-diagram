// Each frame is one actual scalar pair in the captured reduction order.
function drawMac(host,n){
 const spec=n.mac,conv=spec.kind==="conv2d",parent=nodes.get(n.parents[0]);
 const k=conv?n.views.find(v=>v.kind==="kernel"&&v.weight):null;
 const kh=k?.kernel[0]||1,kw=k?.kernel[1]||1,plane=kh*kw;
 const box=part(host,"section","mac-panel");box.setAttribute("aria-label","Activation × Weight 逐項乘加");box.tabIndex=-1;
 const make=(parent,tag,cls,text)=>{const e=document.createElement(tag);e.className=cls;if(text!==undefined)e.textContent=text;parent.append(e);return e};
 const label=(parent,tag,cls,en,zh)=>{const e=make(parent,tag,cls,en+" ");make(e,"small","", "（"+zh+"）");return e};
 const header=make(box,"header","mac-head"),caption=make(header,"div","mac-title");
 label(caption,"h3","",conv?"Convolution":"Fully Connected",conv?"卷積逐項乘加":"全連接逐項乘加");
 make(caption,"div","mac-source",spec.source);
 const shapeLine=make(box,"div","mac-shapes");
 const tensorShape=node=>"["+axes(node).join(", ")+"]  "+dim(node);
 for(const [name,shape] of [["Input",tensorShape(parent)],["Weight",conv?"[O, I, H, W]  "+k.weight.join(" × "):"[O, I]  "+axisSize(n,spec.outputAxis)+" × "+axisSize(parent,spec.inputAxis)],["Output",tensorShape(n)]]){
  const item=make(shapeLine,"span","");make(item,"b","",name+" ");make(item,"span","",shape);
 }
 const target=make(header,"label","mac-target","Output（輸出座標） ");
 const select=make(target,"select","mac-trace");
 for(const [i,t] of spec.traces.entries()){
  const name=conv?"o = "+t.out+"   ·   y = "+t.at[0]+", x = "+t.at[1]:"Neuron "+t.out;
  make(select,"option","",name).value=i;
 }
 let locate=null;
 if(conv){
  const region=make(box,"section","mac-location"),plot=make(region,"div","mac-map"),canvas=make(plot,"canvas","");
  const H=axisSize(parent,"H"),W=axisSize(parent,"W");canvas.width=W;canvas.height=H;plot.style.aspectRatio=W+" / "+H;
  const overlay=el("svg",plot,{viewBox:"0 0 "+W+" "+H,preserveAspectRatio:"none","aria-hidden":"true"});
  const rect=(ink)=>el("rect",overlay,{fill:"none",stroke:ink,"stroke-width":2,"vector-effect":"non-scaling-stroke"});
  const footprint=rect("#75efca"),tap=rect("white");
  const note=make(region,"div",""),full=!!n.walk?.x;
  label(note,"h4","","Input Activation",full?"完整輸入切片":"座標示意，僅取樣窗有記錄值");
  make(note,"p","","#"+parent.id+" "+parent.label+"　·　H ↓ 0–"+(H-1)+"，W → 0–"+(W-1));
  const index=make(note,"b","mac-map-index"),detail=make(note,"p","");
  const jump=n.walk?.spike?make(note,"a","mac-spike-link","以此位置查看放電門檻 →"):null;
  const pic={canvas};let values,loading=null;
  const place=(rect,top,left,height,width)=>{for(const [key,v] of Object.entries({x:left,y:top,height,width}))rect.setAttribute(key,v)};
  locate=(t,c,r,s)=>{
   const [y,x]=t.at,top=y*k.stride[0]-k.pad[0],left=x*k.stride[1]-k.pad[1];
   const iy=top+r*k.dilation[0],ix=left+s*k.dilation[1];
   if(values)paintActivationSlice(pic,values,c,H,W,[96,223,199]);
   place(footprint,top,left,1+(kh-1)*k.dilation[0],1+(kw-1)*k.dilation[1]);place(tap,iy,ix,1,1);
   index.textContent="X["+c+", "+iy+", "+ix+"]　→　Y["+t.out+", "+y+", "+x+"]";
   detail.textContent="綠框標出卷積範圍，白框標出下方乘積的取樣位置。"+(iy<0||iy>=H||ix<0||ix>=W?"此位置位於圖外，讀取補零。":"");
   if(jump)jump.href="#"+new URLSearchParams({layer:n.id,view:"spike",out:t.out,y,x,in:c,tap:r*kw+s});
  };
  box.prepareLocation=()=>{if(full&&!loading)loading=walkValues(n.walk.x).then(v=>{values=v;if(box.isConnected)paint(false)}).catch(e=>detail.textContent="無法載入完整切片。"+e.message)};
 }
 const stage=make(box,"div","mac-stage");
 function operand(side,en,zh){
  const pane=make(stage,"div","mac-operand "+side);
  label(pane,"h4","",en,zh);
  const grid=make(pane,"div","mac-grid"),coord=make(pane,"div","mac-coord");
  return {grid,coord};
 }
 const left=operand("mac-input","Activation",conv?"輸入取樣窗":"輸入向量");
 make(stage,"span","mac-times","×").setAttribute("aria-hidden","true");
 const right=operand("mac-weight","Weight",conv?"濾波器切片":"神經元權重列");
 make(stage,"span","mac-arrow","→").setAttribute("aria-hidden","true");
 const calc=make(stage,"div","mac-calc");
 label(calc,"h4","","Product","本幀乘積");const product=make(calc,"div","mac-product");
 label(calc,"h4","","Accumulator","累加值");const equation=make(calc,"div","mac-equation"),sum=make(calc,"strong","mac-sum");
 const ledger=make(box,"div","mac-ledger"),origin=make(ledger,"span","mac-bias"),out=make(ledger,"b","mac-out");
 const strip=make(box,"div","mac-toolbar");
 const button=(cls,txt)=>{const b=make(strip,"button",cls,txt);b.type="button";return b};
 const play=button("mac-play","▶ Play（播放）"),prev=button("mac-prev","‹"),next=button("mac-next","›");
 prev.setAttribute("aria-label","上一個乘積");next.setAttribute("aria-label","下一個乘積");
 const slider=make(strip,"input","mac-step");slider.type="range";slider.min=1;slider.step=1;slider.setAttribute("aria-label","乘加項次");
 const counter=make(strip,"output","mac-counter"),rate=make(strip,"select","mac-rate");rate.setAttribute("aria-label","播放速度");
 for(const speed of [0.5,1,2,4]){const opt=make(rate,"option","",speed+"×");opt.value=speed;opt.selected=speed===1}
 const end=button("mac-last","Σ Result（結果）");
 let trace,prefix=[],frame=0,timer=null,activeTiles=[];
 const fmt=v=>Number.isInteger(v)?String(v):String(Number(v.toPrecision(7)));
 function padText(index){
  if(!conv)return "";
  const y=trace.at[0]*k.stride[0]-k.pad[0]+Math.floor(index%plane/kw)*k.dilation[0];
  const x=trace.at[1]*k.stride[1]-k.pad[1]+index%kw*k.dilation[1];
  return y<0||x<0||y>=axisSize(parent,"H")||x>=axisSize(parent,"W")?" · pad":"";
 }
 function paint(animate){
  const num=trace.weight.length,ch=Math.floor(frame/plane),ky=Math.floor(frame%plane/kw),kx=frame%kw;
  const offset=conv?Math.floor(trace.out/(k.weight[0]/k.groups))*k.weight[1]:0;
  let indices=[],columns;
  if(conv&&plane>1){
   const top=Math.floor(ky/5)*5,lx=Math.floor(kx/5)*5;
   columns=Math.min(5,kw-lx);
   for(let y=top;y<Math.min(kh,top+5);y++)for(let x=lx;x<lx+columns;x++)indices.push(ch*plane+y*kw+x);
  }else{
   const start=Math.floor(frame/8)*8;
   for(let i=start;i<Math.min(start+8,num);i++)indices.push(i);
   columns=Math.min(4,indices.length);
  }
  activeTiles=[];
  for(const [side,values] of [[left,trace.activation],[right,trace.weight]]){
   side.grid.replaceChildren();side.grid.style.setProperty("--mc",columns);
   for(const i of indices){
    const cell=make(side.grid,"div","mac-cell",fmt(values[i]));cell.dataset.term=i;
    if(i===frame){cell.dataset.state="current";activeTiles.push(cell)}
    else if(i<frame)cell.dataset.state="done";
   }
  }
  if(conv){
   locate(trace,ch+offset,ky,kx);
   const iy=trace.at[0]*k.stride[0]-k.pad[0]+ky*k.dilation[0],ix=trace.at[1]*k.stride[1]-k.pad[1]+kx*k.dilation[1];
   left.coord.textContent="X[c, y, x] = X["+[ch+offset,iy,ix].join(", ")+"]"+padText(frame);
   right.coord.textContent="W[o, i, ky, kx] = W["+[trace.out,ch,ky,kx].join(", ")+"]";
  }else{
   left.coord.textContent="X[i] = X["+frame+"]";right.coord.textContent="W[o, i] = W["+trace.out+", "+frame+"]";
  }
  const a=trace.activation[frame],w=trace.weight[frame],p=a*w,previous=prefix[frame],current=prefix[frame+1];
  product.textContent=fmt(a)+" × "+(w<0?"("+fmt(w)+")":fmt(w))+" = "+fmt(p);
  equation.textContent=fmt(previous)+(p<0?" − ":" + ")+fmt(Math.abs(p))+" =";
  sum.textContent=fmt(current);counter.textContent=(frame+1)+" / "+num;slider.value=frame+1;
  slider.setAttribute("aria-valuetext",counter.textContent+" · sum "+fmt(current));
  origin.textContent="Bias（起始偏置） "+fmt(trace.bias);
  out.textContent=frame===num-1?"Σ = "+fmt(current)+(trace.after?"　→　"+trace.after:""):"Partial Sum（部分和）";
  box.dataset.complete=String(frame===num-1);prev.disabled=frame===0;next.disabled=end.disabled=frame===num-1;
  if(animate&&!reduced.matches){
   const bounds=stage.getBoundingClientRect(),to=product.getBoundingClientRect();
   for(const [i,cell] of activeTiles.entries()){
    const from=cell.getBoundingClientRect(),dot=make(stage,"i","mac-packet "+(i?"weight-packet":""));
    const x=from.right-bounds.left,y=from.top+from.height/2-bounds.top;
    dot.style.left=x+"px";dot.style.top=y+"px";
    const flight=dot.animate([{transform:"translate(0,0)",opacity:0},{offset:.18,opacity:.95},
     {transform:"translate("+(to.left-bounds.left-x)+"px,"+(to.top+to.height/2-bounds.top-y)+"px)",opacity:0}],
     {duration:Math.min(380,580/Number(rate.value)),easing:"ease-in-out"});
    flight.onfinish=()=>dot.remove();
   }
  }
 }
 function stop(){clearTimeout(timer);timer=null;play.textContent="▶ Play（播放）";play.setAttribute("aria-pressed","false")}
 function schedule(){
  timer=setTimeout(()=>{
   if(!box.isConnected||!box.getClientRects().length||document.hidden){stop();return}
   frame++;paint(true);if(frame===trace.weight.length-1)stop();else schedule();
  },720/Number(rate.value));
 }
 function start(){
  stop();if(frame===trace.weight.length-1){frame=0;paint(true)}
  if(trace.weight.length===1)return;
  play.textContent="Ⅱ Pause（暫停）";play.setAttribute("aria-pressed","true");schedule();
 }
 function seek(i){stop();frame=i;paint(true)}
 function reset(){
  stop();trace=spec.traces[Number(select.value)];prefix=[trace.bias];
  for(let i=0;i<trace.weight.length;i++)prefix.push(prefix[i]+trace.activation[i]*trace.weight[i]);
  frame=0;slider.max=trace.weight.length;paint(false);
 }
 select.onchange=reset;play.onclick=()=>timer===null?start():stop();
 slider.oninput=()=>seek(Number(slider.value)-1);prev.onclick=()=>seek(frame-1);next.onclick=()=>seek(frame+1);
 end.onclick=()=>seek(trace.weight.length-1);rate.onchange=()=>{if(timer!==null){clearTimeout(timer);schedule()}};
 reset();return box;
}
