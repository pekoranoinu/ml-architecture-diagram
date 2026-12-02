// Each frame traces one output row, a selected filter position, or a flattened row.
async function walkValues(data){
 if(Array.isArray(data))return data;
 const bytes=Uint8Array.from(atob(data.gz),s=>s.charCodeAt(0));
 const raw=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
 return new ({uint8:Uint8Array,int8:Int8Array,"<i2":Int16Array}[data.dtype])(raw);
}
// Paint one full CHW plane at native resolution and cache it as the focus moves.
function paintActivationSlice(plane,data,index,h,w,color,fixedMax){
 if(plane.last===index)return;
 plane.last=index;
 const ctx=plane.canvas.getContext("2d"),img=ctx.createImageData(w,h),start=index*h*w;
 let lo=0,hi=fixedMax??0;
 if(fixedMax===undefined)for(let i=0;i<h*w;i++){hi=Math.max(hi,data[start+i]);lo=Math.min(lo,data[start+i])}
 const bg=[13,22,31],scale=color.map((v,i)=>(v-bg[i])/(hi-lo||1));
 for(let i=0;i<h*w;i++){
  const value=data[start+i]-lo;
  for(let j=0;j<3;j++)img.data[i*4+j]=bg[j]+value*scale[j];
  img.data[i*4+3]=255;
 }
 ctx.putImageData(img,0,0);plane.scale=lo+"–"+hi;
}
let walkSequenceTarget=null;
function drawWalk(host,node){
 const cfg=node.walk,kind=cfg.kind,src=nodes.get(node.parents[0]),svgNS="http://www.w3.org/2000/svg";
 const box=part(host,"section","walk");box.tabIndex=-1;box.setAttribute("aria-label","Operator animation");
 const el=(p,tag,cls,txt)=>{const e=document.createElement(tag);e.className=cls;if(txt!==undefined)e.textContent=txt;p.append(e);return e};
 const S=(p,tag,attrs={},txt)=>{const e=document.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);if(txt!==undefined)e.textContent=txt;p.append(e);return e};
 const titles={conv:["Filter Sweep","整張特徵圖掃描"],flatten:["Flatten","特徵圖展開"],linear:["Matrix Multiplication","整列輸出"]};
 const head=el(box,"header","walk-head"),cap=el(head,"div",""),title=el(cap,"h3","",titles[kind][0]+" ");
 el(title,"small","","（"+titles[kind][1]+"）");el(cap,"div","walk-source",cfg.source);
 const selectors=el(head,"div","walk-selectors");
 function select(label){const l=el(selectors,"label","",label);return el(l,"select","")}
 function opt(s,v,text){const o=el(s,"option","",text);o.value=v}
 const vp=el(box,"div","walk-viewport"),svg=S(vp,"svg",{viewBox:"0 0 1000 320",role:"img","aria-label":titles[kind].join(" · ")});
 const read=el(box,"div","walk-read"),name=el(read,"b","walk-frame"),eq=el(read,"span","walk-eq"),meta=el(read,"span","walk-meta");
 const bar=el(box,"div","walk-bar");
 function button(p,txt,cls="",label=txt){const b=el(p,"button",cls,txt);b.type="button";b.setAttribute("aria-label",label);return b}
 const play=button(bar,"▶ Play（播放）","walk-play"),prev=button(bar,"‹","walk-prev","上一幀"),next=button(bar,"›","walk-next","下一幀");
 const step=el(bar,"input","walk-step");step.type="range";step.min=0;step.step=1;step.setAttribute("aria-label","運算位置");
 const counter=el(bar,"output","walk-counter"),speed=el(bar,"select","walk-speed");speed.setAttribute("aria-label","動畫速度");
 for(const v of [.5,1,2,4])opt(speed,v,v+"×");speed.value=1;
 const links=el(bar,"div","walk-links");
 const children=M.nodes.filter(n=>n.parents.includes(node.id)&&n.walk);
 let sequence=walkSequenceTarget===node.id;walkSequenceTarget=null;
 const chain=children.length===1?children[0]:null;
 const seqButton=chain?button(links,"▷ Play sequence（連播）","walk-chain"):null;
 for(const id of [...node.parents,...children.map(n=>n.id)]){
  const follow=button(links,(children.some(n=>n.id===id)?"→ ":"← ")+(nodes.get(id).walk?titles[nodes.get(id).walk.kind][0]:nodes.get(id).label));
  follow.onclick=()=>{selectNode(id,"operator",true);const panel=$("micro").querySelector(".walk");panel?.showWalk?.();$("micro").scrollIntoView({block:"start"})};
 }
 const mint="#80efc9",violet="#c0a5ff",amber="#ffcb88",muted="#aac0c4";
 const txt=(p,x,y,str,color="#dfebed",size=15,bold=false,anchor="start")=>S(p,"text",{x,y,fill:color,"font-size":size,"font-weight":bold?700:500,"text-anchor":anchor},str);
 const rect=(p,x,y,w,h,fill,stroke="none",extra={})=>S(p,"rect",{x,y,width:w,height:h,fill,stroke,...extra});
 const path=(p,d,color,width=1,dash="")=>S(p,"path",{d,fill:"none",stroke:color,"stroke-width":width,"stroke-dasharray":dash});
 function label(x,main,sub,color){txt(svg,x,33,main,color,20,true);txt(svg,x,56,sub,muted,13)}
 function raster(values,h,w,color,rgb=false){
  const c=document.createElement("canvas");c.width=w;c.height=h;
  const g=c.getContext("2d"),pix=g.createImageData(w,h),ink=color.match(/\w\w/g).map(x=>parseInt(x,16));
  let lo=Infinity,hi=-Infinity;for(const v of values){if(v<lo)lo=v;if(v>hi)hi=v}
  for(let i=0;i<w*h;i++){const v=hi===lo?(hi===0?0:.7):(values[i]-lo)/(hi-lo);
   for(let j=0;j<3;j++)pix.data[4*i+j]=rgb?values[j*w*h+i]:Math.round(16+(ink[j]-16)*v);
   pix.data[4*i+3]=255}
  g.putImageData(pix,0,0);return c.toDataURL();
 }
 function plate(x,y,w,h,depth,tone){
  const layers=Math.min(4,depth-1);
  for(let i=layers;i>0;i--){const g=S(svg,"g",{transform:"matrix(1,-.12,.23,.95,"+(x+i*7)+","+(y-i*5)+")"});rect(g,0,0,w,h,"#17232f",tone,{opacity:.25+.12*(layers-i)})}
  const g=S(svg,"g",{transform:"matrix(1,-.12,.23,.95,"+x+","+y+")"});rect(g,0,0,w,h,"#15222b",tone);return g;
 }
 const image=(g,w,h,url)=>S(g,"image",{width:w,height:h,href:url,preserveAspectRatio:"none",style:"image-rendering:pixelated"});
 const value=v=>Number.isInteger(v)?String(v):String(+v.toPrecision(6));
 function cells(g,vals,rows,cols,w,h,color,active,mode){
  const cw=w/cols,ch=h/rows;
  const detailed=cols<=22&&rows<=18;
  if(!detailed){image(g,w,h,raster(vals,rows,cols,color.slice(1)));if(mode==="column")rect(g,active*cw,0,cw,h,"none",color,{"stroke-width":3});return}
  for(let i=0;i<vals.length;i++){
   const r=Math.floor(i/cols),c=i%cols,lit=mode==="all"||mode==="row"&&r===active||mode==="column"&&c===active||mode==="cell"&&i===active;
   rect(g,c*cw+1,r*ch+1,Math.max(0,cw-2),Math.max(0,ch-2),lit?color:"#263641",lit?color:"#48606a",{rx:Math.min(4,cw/8,ch/8)});
   if(cw>17&&ch>11)txt(g,(c+.5)*cw,(r+.5)*ch+4,value(vals[i]),lit?"#121d22":"#d4dfe2",Math.min(17,cw/2.5,ch*.65),true,"middle");
  }
 }
 const saved=returnWalk;
 let f=saved?.frame??0,total=1,timer=0,ready=false,pendingPlay=false,paint,version=0,nextFilter=null;
 box.captureWalk=()=>ready?{frame:f}:null;
 function stop(){clearTimeout(timer);timer=0;pendingPlay=false;play.textContent="▶ Play（播放）";play.setAttribute("aria-pressed","false")}
 function show(){svg.replaceChildren();paint();step.value=f;step.max=total-1;counter.textContent=(f+1)+" / "+total;prev.disabled=f===0;next.disabled=f===total-1;box.dataset.frame=f}
 function tick(){
  timer=setTimeout(()=>{
   if(!box.isConnected||!box.getClientRects().length||document.hidden){stop();return}
   if(f<total-1){f++;show();if(f<total-1||sequence)tick();else stop();return}
   stop();
   if(sequence&&nextFilter?.())return;
   if(sequence&&chain){walkSequenceTarget=chain.id;selectNode(chain.id,"operator");const panel=$("micro").querySelector(".walk");panel.showWalk?.();panel.scrollIntoView({block:"start"});panel.playWalk()}
   sequence=false;
  },(kind==="conv"?370:kind==="linear"?1800:1000)/Number(speed.value));
 }
 function start(){if(timer)return;if(!ready){pendingPlay=true;return}stop();if(kind==="linear"&&f!==total-1)show();if(total<2&&!sequence&&kind!=="linear")return;if(f===total-1){f=0;show()}play.textContent="Ⅱ Pause（暫停）";play.setAttribute("aria-pressed","true");tick()}
 box.playWalk=start;box.pauseWalk=stop;
 if(seqButton)seqButton.onclick=()=>{stop();sequence=true;f=0;if(ready)show();start()};
 const seek=i=>{stop();if(!ready)return;f=Math.max(0,Math.min(total-1,i));show()};
 play.onclick=()=>timer||pendingPlay?stop():start();prev.onclick=()=>seek(f-1);next.onclick=()=>seek(f+1);step.oninput=()=>seek(Number(step.value));
 speed.onchange=()=>{if(timer){clearTimeout(timer);tick()}};
 function loaded(){ready=true;box.dataset.ready="true";show();if(pendingPlay)start()}
 const suffix=(k)=>axisSize(src,k);
 function convolution(x){
  const k=node.views.find(v=>v.kind==="kernel"),[kh,kw]=k.kernel,H=suffix("H"),W=suffix("W"),C=suffix("C"),oh=axisSize(node,"H"),ow=axisSize(node,"W");
  const channel=select("Input channel（特徵通道）"),filter=select("Output filter（濾波器）");
  cfg.filters.forEach((v,i)=>opt(filter,i,"o = "+v.o));let ww,yy,inPic,outPic,slot,local,offset;
  filter.selectedIndex=saved?.filter??0;
  let restoreChannel=saved?.channel;
  const link=new URLSearchParams(location.hash.slice(1)),granularity=select("Frame（每幀範圍）");
  opt(granularity,"row","Output row（整列）");opt(granularity,"position","Filter position（單一視窗）");
  granularity.value=saved?.unit??(link.get("layer")===node.id&&["walk","mac"].includes(link.get("view"))?"position":"row");
  let byRow=granularity.value==="row";total=byRow?oh:oh*ow;
  box.captureWalk=()=>ready?{frame:f,filter:filter.selectedIndex,channel:channel.value,unit:granularity.value}:null;
  granularity.onchange=()=>{stop();byRow=granularity.value==="row";f=byRow?Math.floor(f/ow):f*ow;total=byRow?oh:oh*ow;if(ready)show()};
  const usedColumns=new Set();
  for(let ox=0;ox<ow;ox++)for(let dx=0;dx<kw;dx++){
   const col=ox*k.stride[1]-k.pad[1]+dx*k.dilation[1];if(col>=0&&col<W)usedColumns.add(col);
  }
  const runs=[];
  for(const col of [...usedColumns].sort((a,b)=>a-b)){const last=runs.at(-1);if(last&&last[1]===col)last[1]++;else runs.push([col,col+1])}
  function inputImage(){const ch=offset+local,plane=x.subarray?x.subarray(ch*H*W,(ch+1)*H*W):x.slice(ch*H*W,(ch+1)*H*W);
   inPic=cfg.rgb&&channel.value==="rgb"?raster(x,H,W,"80efc9",true):raster(plane,H,W,"80efc9")}
  async function change(){
   const token=++version;ready=false;const rec=cfg.filters[Number(filter.value)];
   const values=await Promise.all([walkValues(rec.w),walkValues(rec.out)]);if(token!==version)return;
   slot=rec;[ww,yy]=values;offset=Math.floor(slot.o/(k.weight[0]/k.groups))*k.weight[1];local=0;
   channel.replaceChildren();if(cfg.rgb&&C===3)opt(channel,"rgb","RGB · kernel c = 0");
   for(let c=0;c<k.weight[1];c++)opt(channel,c,"c = "+(offset+c));
   if(restoreChannel!=null){channel.value=restoreChannel;local=channel.value==="rgb"?0:Number(channel.value);restoreChannel=null}
   inputImage();outPic=raster(yy,oh,ow,"ffcb88");loaded();
  }
  channel.onchange=()=>{local=channel.value==="rgb"?0:Number(channel.value);inputImage();show()};
  filter.onchange=()=>{stop();change().catch(fail)};
  nextFilter=()=>{if(Number(filter.value)+1>=cfg.filters.length)return false;filter.selectedIndex++;f=0;pendingPlay=true;change().catch(fail);return true};
  function connect(x,y,ex,ey,ink){path(svg,"M"+x+" "+y+" C"+(x+48)+" "+y+" "+(ex-48)+" "+ey+" "+ex+" "+ey,ink,1.7,"6 4")}
  paint=()=>{
   const row=byRow?f:Math.floor(f/ow),col=byRow?0:f%ow,iy=row*k.stride[0]-k.pad[0],ix=col*k.stride[1]-k.pad[1],sy=kh+(kh-1)*(k.dilation[0]-1),sx=kw+(kw-1)*(k.dilation[1]-1);
   label(32,"Input Activation","[C, H, W]   "+C+" × "+H+" × "+W,mint);label(397,"Convolution Filter","[I, Kh, Kw]   "+k.weight[1]+" × "+kh+" × "+kw,violet);label(720,"Output Feature Map","[O, H, W]   "+axisSize(node,"C")+" × "+oh+" × "+ow,amber);
   const pw=208,ph=172,px=36,py=116,ox=722,oy=116;
   const srcPlane=plate(px,py,pw,ph,C,mint);image(srcPlane,pw,ph,inPic);
   if(H<=7&&W<=8)for(let y=0;y<H;y++)for(let x0=0;x0<W;x0++){
    const v=x[((offset+local)*H+y)*W+x0],cx=(x0+.5)*pw/W,cy=(y+.5)*ph/H;
    rect(srcPlane,x0*pw/W,y*ph/H,pw/W,ph/H,"#0a151e58","#86b7a844");
    txt(srcPlane,cx,cy+5,value(v),"#fff",16,true,"middle");
   }
   const a=Math.max(0,ix)*pw/W,b=Math.max(0,iy)*ph/H,w=(Math.min(W,ix+sx)-Math.max(0,ix))*pw/W,h=(Math.min(H,iy+sy)-Math.max(0,iy))*ph/H;
   const mx=a+w/2,my=b+h/2;
   if(!byRow&&w>=4&&h>=4){
    const dz=Math.min(6,w/4,h/4);
    S(srcPlane,"path",{d:"M"+a+" "+b+" l"+dz+" "+(-dz)+" h"+w+" l"+(-dz)+" "+dz+" Z",fill:"#c8a9ff99",stroke:violet,"stroke-width":1});
    S(srcPlane,"path",{d:"M"+(a+w)+" "+b+" l"+dz+" "+(-dz)+" v"+h+" l"+(-dz)+" "+dz+" Z",fill:"#886bcb88",stroke:violet,"stroke-width":1});
   }
   if(byRow){
    for(let dy=0;dy<kh;dy++){
     const y=iy+dy*k.dilation[0];if(y<0||y>=H)continue;
     for(const [left,right] of runs)rect(srcPlane,left*pw/W,y*ph/H,(right-left)*pw/W,ph/H,"#67ffc448",mint);
    }
   }else{
   path(srcPlane,"M0 "+my+" H"+pw+" M"+mx+" 0 V"+ph,"#dafff0",1,"3 4");rect(srcPlane,a,b,Math.max(1,w),Math.max(1,h),"#67ffc442","#fff",{"stroke-width":2});
   S(srcPlane,"circle",{cx:mx,cy:my,r:Math.max(6,Math.min(13,w/2)),stroke:mint,fill:"none","stroke-width":1});
   }
   connect(px+(byRow?pw/2:mx)+.23*my,py-.12*mx+.95*my,414,166,mint);
   const kernel=plate(402,137,142,96,k.weight[1],violet);
   cells(kernel,ww.slice(local*kh*kw,(local+1)*kh*kw),kh,kw,142,96,violet,0,"all");
   const target=plate(ox,oy,pw,ph,axisSize(node,"C"),amber);image(target,pw,ph,outPic);
   const cw=pw/ow,ch=ph/oh;
   rect(target,0,(row+1)*ch,pw,Math.max(0,ph-(row+1)*ch),"#101820aa");if(!byRow)rect(target,(col+1)*cw,row*ch,Math.max(0,pw-(col+1)*cw),ch,"#101820aa");
   if(oh<=7&&ow<=8)for(let y=0;y<oh;y++)for(let x0=0;x0<ow;x0++){
    rect(target,x0*cw,y*ch,cw,ch,"#11182166","#dab78366");txt(target,(x0+.5)*cw,(y+.5)*ch+5,value(yy[y*ow+x0]),"#fff",18,true,"middle");
   }
   const tx=byRow?pw/2:(col+.5)*cw,ty=(row+.5)*ch;
   path(target,"M0 "+ty+" H"+pw+" M"+tx+" 0 V"+ph,amber,1,"3 4");rect(target,col*cw,row*ch,byRow?pw:cw,ch,"#ffcb8870","#fff",{"stroke-width":2});
   connect(566,175,ox+tx+.23*ty,oy-.12*tx+.95*ty,amber);
   const picker=rect(target,0,0,pw,ph,"transparent","none",{"data-pick":"output"});
   picker.onclick=e=>{const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(target.getScreenCTM().inverse());const y=Math.max(0,Math.min(oh-1,Math.floor(p.y/ch)));seek(byRow?y:y*ow+Math.min(ow-1,Math.max(0,Math.floor(p.x/cw))))};
   txt(svg,34,300,"W →     H ↓     C ↗",muted,13);txt(svg,395,280,"W["+slot.o+", "+local+", :, :]",violet,15,true);txt(svg,720,300,byRow?("Y["+slot.o+", "+row+", :] · "+ow+" values"):"Y["+slot.o+", "+row+", "+col+"] = "+value(yy[f]),amber,15,true);
   if(byRow){
    const dest=Array.from(yy.slice(row*ow,(row+1)*ow));
    name.textContent="Output row · Y["+slot.o+", "+row+", :]";
    eq.textContent="Y["+slot.o+", "+row+", :] = ["+dest.map(value).join(", ")+"]";
    meta.textContent=ow+" 個輸出位置共用 W["+slot.o+", :, :, :]，每個位置累加 "+k.weight[1]*kh*kw+" 項乘積與偏置 "+slot.bias+(cfg.post?"，再經 "+cfg.post:"")+"。Stride "+k.stride.join(" × ")+" · Padding "+k.pad.join("/")+" · Dilation "+k.dilation.join(" × ");
    return;
   }
   let sum=slot.bias,part=0;const iv=[],wv=[];
   for(let c=0;c<k.weight[1];c++)for(let y=0;y<kh;y++)for(let j=0;j<kw;j++){
    const vY=iy+y*k.dilation[0],vX=ix+j*k.dilation[1],val=vY<0||vX<0||vY>=H||vX>=W?0:x[((offset+c)*H+vY)*W+vX],weight=ww[(c*kh+y)*kw+j];
    sum+=val*weight;if(c===local){part+=val*weight;iv.push(val);wv.push(weight)}
   }
   name.textContent="Output [y, x] = ["+row+", "+col+"]";
   eq.textContent="Bias "+slot.bias+" + Σ ("+k.weight[1]+" × "+kh+" × "+kw+" products) = "+value(sum)+(cfg.post?"　→　"+cfg.post+" "+value(yy[f]):"");
   meta.textContent="c = "+(offset+local)+"　["+iv.join(", ")+"] · ["+wv.join(", ")+"] = "+value(part)+"　｜　Stride "+k.stride.join(" × ")+" · Padding "+k.pad.join("/")+" · Dilation "+k.dilation.join(" × ");
  };return change();
 }
 function flatten(x){
  const C=suffix("C"),H=suffix("H"),W=suffix("W");total=C*H;
  paint=()=>{
   const c=Math.floor(f/H),r=f%H,start=f*W;
   label(36,"Feature Tensor","[C, H, W]   "+C+" × "+H+" × "+W,mint);label(404,"Selected Row","c = "+c+"   ·   h = "+r,violet);label(684,"Flattened Vector","[F]   "+x.length,amber);
   const g=plate(44,125,205,145,C,mint);cells(g,x.slice(c*H*W,(c+1)*H*W),H,W,205,145,mint,r,"row");
   const a=plate(397,162,162,48,1,violet);cells(a,x.slice(start,start+W),1,W,162,48,violet,0,"all");
   const dest=plate(683,161,252,48,1,amber);cells(dest,x,1,x.length,252,48,amber,-1,"none");
   rect(dest,start*252/x.length,0,W*252/x.length,48,"#ffcb883d",amber,{"stroke-width":3});
   path(svg,"M280 185 Q330 150 394 177",mint,2,"6 4");path(svg,"M570 178 Q620 123 "+(687+(start+W/2)*252/x.length)+" 166",amber,2,"6 4");
   if(!reduced.matches){
    const flying=S(svg,"g",{"pointer-events":"none"});rect(flying,0,0,64,23,"#88e7d1","none",{rx:5});
    txt(flying,32,16,x.slice(start,start+Math.min(W,3)).join("  "),"#102520",12,true,"middle");
    S(flying,"animateTransform",{attributeName:"transform",type:"translate",values:"242 "+(135+r*145/H)+";405 135;"+(682+start*252/x.length)+" 137",dur:(.75/Number(speed.value))+"s",fill:"freeze"});
    S(flying,"animate",{attributeName:"opacity",values:"0;1;1;0",dur:(.75/Number(speed.value))+"s",fill:"freeze"});
   }
   txt(svg,685,246,"F["+start+" … "+(start+W-1)+"]",amber,18,true);txt(svg,35,300,"W →     H ↓     C ↗",muted,13);
   name.textContent="X["+c+", "+r+", :]";eq.textContent="→  F["+start+" … "+(start+W-1)+"] = ["+x.slice(start,start+W).join(", ")+"]";
   meta.textContent="i = (c × H + h) × W + w　·　先走 W，再走 H，最後換 C。";
  };loaded();
 }
 function linear(){
  const traces=node.mac?.traces;
  const matrix=cfg.matrix||{x:[traces[0].activation],weight:traces.map(t=>t.weight),bias:traces.map(t=>t.bias),output:[traces.map(t=>t.expected)]};
  total=matrix.x.length;
  svg.hidden=true;svg.style.display="none";vp.classList.add("fc-viewport");box.classList.add("fc-walk");
  const render=drawFCMatrix(vp,matrix);
  paint=()=>{
   render(f);
   const scores=matrix.output[f];
   name.textContent="Activation Row · X["+f+", :]";
   eq.textContent="X["+f+", :] × Wᵀ + b = Y["+f+", :] = ["+scores.map(value).join(", ")+"]";
   meta.textContent="同一列的 "+matrix.weight[0].length+" 個特徵，同時與 "+scores.length+" 個輸出欄做內積。每欄加上自己的偏置後，寫入同一列輸出。";
  };loaded();
 }
 function fail(e){el(box,"p","walk-error","資料載入失敗 · "+e.message);play.disabled=true}
 stop();
 if(kind==="linear")linear();else walkValues(cfg.x).then(kind==="conv"?convolution:flatten).catch(fail);
 const link=new URLSearchParams(location.hash.slice(1));
 if(!reduced.matches&&link.get("layer")===node.id&&["walk","mac"].includes(link.get("view"))&&link.get("from")!=="case")requestAnimationFrame(()=>{if(box.isConnected&&box.getClientRects().length)start()});
 return box;
}
