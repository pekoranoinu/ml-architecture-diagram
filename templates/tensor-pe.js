// All three mappings execute the same output tile. One active PE issues one scalar MAC per step.
function peTile(op,filter,y,x){
 const height=Math.min(2,op.H-y),width=Math.min(6,op.W-x),prefix=[];
 for(let lane=0;lane<height;lane++)for(let j=0;j<width;j++){
  const pos=(y+lane)*op.W+x+j,sums=new Float64Array(op.K+1);sums[0]=filter.bias;
  for(let k=0;k<op.K;k++)sums[k+1]=sums[k]+op.at(filter,pos,k)*filter.w[k];
  prefix.push(sums);
 }
 return {y,x,height,width,prefix};
}
function peSteps(op,tile,mode){
 const [channels,kh,kw]=op.dims,w=tile.width;
 if(mode==="os")return Math.ceil(w/3)*op.K;
 const depth=mode==="ws"?op.K:kh,sweep=w*(mode==="ws"?1:kw),blocks=Math.ceil(depth/3);
 return (mode==="rs"?channels:1)*(blocks*sweep+depth-blocks);
}
function peEvent(op,filter,tile,mode,step,r,lane){
 const {width:w,height}=tile,[,kh,kw]=op.dims;
 if(lane>=height||step<0||step>=peSteps(op,tile,mode))return null;
 let col,k,last,local=0,up=0,feed,send,wHeld,xHeld=false;
 if(mode==="os"){
  col=Math.floor(step/op.K)*3+r;k=step%op.K;if(col>=w)return null;
  feed=k===0?"Bias":"本 PE 的 P";send=k===op.K-1?"Output buffer":"本 PE 的 P";wHeld=false;last=k===op.K-1;
 }else{
  const rs=mode==="rs",depth=rs?kh:op.K,perPixel=rs?kw:1,blocks=Math.ceil(depth/3),sweep=w*perPixel,pass=blocks*sweep+depth-blocks;
  const ch=rs?Math.floor(step/pass):0,t=step%pass,block=Math.floor(t/(sweep+2)),rows=Math.min(3,depth-block*3),clock=t-block*(sweep+2),u=clock-r;
  if(r>=rows||u<0||u>=sweep)return null;
  col=Math.floor(u/perPixel);const tap=u%perPixel,kr=block*3+r;
  k=rs?(ch*kh+kr)*kw+tap:kr;
  // Weight registers are loaded before the block's wavefront enters row zero.
  wHeld=clock!==0;
  xHeld=rs&&col>0&&Number.isInteger(op.kernel.stride[1]/op.kernel.dilation[1])&&tap+op.kernel.stride[1]/op.kernel.dilation[1]<kw;
  const upstream=r?"PE["+ (r-1)+","+lane+"]":(block===0&&ch===0?"Bias":"P buffer");
  const downstream=r+1<rows?"PE["+(r+1)+","+lane+"]":(k===op.K-1?"Output buffer":"P buffer");
  feed=rs&&tap<kw-1?(tap?"本 PE 的列內部分和":"0"):upstream;
  send=rs&&tap<kw-1?"本 PE 的列內部分和":downstream;
  last=k===op.K-1&&r===rows-1;
 }
 const oy=tile.y+lane,ox=tile.x+col,pos=oy*op.W+ox,psum=tile.prefix[lane*w+col];
 const c=Math.floor(k/(kh*kw)),ky=Math.floor(k/kw)%kh,kx=k%kw;
 const iy=oy*op.kernel.stride[0]-op.kernel.pad[0]+ky*op.kernel.dilation[0],ix=ox*op.kernel.stride[1]-op.kernel.pad[1]+kx*op.kernel.dilation[1];
 const a=op.at(filter,pos,k),weight=filter.w[k];
 if(mode==="rs"){local=psum[k]-psum[k-kx];if(kx===kw-1)up=psum[k-kx]}else local=psum[k];
 const sum=local+a*weight+up;
 return {r,lane,oy,ox,pos,k,c:filter.group*op.dims[0]+c,localC:c,ky,kx,iy,ix,padded:iy<0||ix<0||iy>=op.inH||ix>=op.inW,a,weight,local,up,sum,last,feed,send,wHeld,xHeld};
}
function wirePEGrid(grid,svg,events,playing,mode){
 const ns="http://www.w3.org/2000/svg",base=grid.getBoundingClientRect();if(!base.width)return;
 const colors={A:"#73edd3",W:"#c9a6ff",P:"#ffd189"};svg.replaceChildren();svg.setAttribute("viewBox","0 0 "+base.width+" "+base.height);
 function shape(name,props,parent=svg){const el=document.createElementNS(ns,name);for(const [k,v] of Object.entries(props))el.setAttribute(k,v);parent.append(el);return el}
 function wire(key,points){
  const path=points.map(([x,y],i)=>(i?"L":"M")+x+","+y).join(" "),[x,y]=points.at(-1),[px,py]=points.at(-2),angle=Math.atan2(y-py,x-px)*180/Math.PI;
  shape("path",{d:path,fill:"none",stroke:colors[key],"stroke-width":1.5,opacity:.72,"data-signal":key});
  shape("path",{d:"M-5,-3 L0,0 L-5,3",transform:"translate("+x+","+y+") rotate("+angle+")",fill:"none",stroke:colors[key],"stroke-width":1.7});
  if(playing&&!matchMedia("(prefers-reduced-motion: reduce)").matches){const dot=shape("circle",{r:2.4,fill:colors[key]});shape("animateMotion",{path,dur:".47s",fill:"freeze"},dot)}
 }
 const boxes=Array.from(grid.querySelectorAll("button"),b=>{const r=b.getBoundingClientRect();return {x:r.left-base.left,y:r.top-base.top,w:r.width,h:r.height}});
 const preload=mode!=="os"&&events.some(e=>e&&!e.wHeld);
 for(const [i,b] of boxes.entries()){const e=events[i],left=b.x-7,right=b.x+b.w+7,cy=b.y+b.h*.44,mid=b.x+b.w*.55;
  if(e&&!e.xHeld&&!e.padded)wire("A",[[left,4],[left,cy],[b.x,cy]]);
  if(preload||(e&&mode==="os"))wire("W",[[right,4],[right,cy-10],[b.x+b.w,cy-10]]);
  if(!e)continue;
  if(e.send.startsWith("PE["))wire("P",[[mid,b.y+b.h],[mid,boxes[i+2].y-1]]);
  else if(e.send.includes("buffer"))wire("P",[[mid,b.y+b.h],[mid,b.y+b.h+6],[right+4,b.y+b.h+6],[right+4,base.height-1]]);
 }
}
function drawPEArray(host,node){
 const panel=part(host,"section","df-panel pe-panel"),make=(p,t,cls,v)=>part(p,t,cls,v);
 function button(p,cls,label,fn){const b=make(p,"button",cls,label);b.type="button";b.onclick=fn;return b}
 const header=make(panel,"header","df-header"),title=make(header,"div","");make(title,"h3","","PE Array");make(title,"p","","三種資料流同步比較 · "+node.walk.source);
 const signature=make(header,"strong","df-shape");const bar=make(panel,"div","df-bar pe-controls");
 const play=button(bar,"pe-play","▶ Play（同步播放）",()=>playing?pause():start());
 button(bar,"pe-prev","‹ 上一步",()=>seek(step-1));button(bar,"pe-next","下一步 ›",()=>seek(step+1));
 const time=make(bar,"input","pe-time");time.type="range";time.min=0;time.value=0;time.setAttribute("aria-label","三陣列共同時間步");time.oninput=()=>seek(+time.value);
 const counter=make(bar,"output","pe-count"),settings=make(panel,"div","pe-settings");
 function control(label,tag,cls){return make(make(settings,"label","",label),tag,cls)}
 const filter=control("Output channel（輸出通道）","select","pe-o"),cy=control("Tile y（起始列）","input","pe-y"),cx=control("Tile x（起始欄）","input","pe-x");
 for(const e of [cy,cx]){e.type="number";e.min=0;e.step=1}
 const geometry=make(settings,"span","pe-geometry");
 const note=make(panel,"p","pe-sub","3 × 2 邏輯 PE 排程模擬。每個啟用的 PE 每步執行一次純量乘加；垂直相鄰 PE 於下一步接收部分和。三欄共用輸入、權重與輸出區域。");
 const wall=make(panel,"div","pe-wall"),modes=["os","ws","rs"];
 const titles=["Output Stationary","Weight Stationary","Row Stationary"],explain=[
  "P 留在 PE 累加到該輸出完成。每步讀取 A，並廣播目前 W。",
  "每列 PE 固定一個 W，A 依圖上位置讀入。P 沿陣列向下傳。",
  "每列 PE 保存一列 W。輸入窗沿寬度滑動，列內 P 加總後再向下傳。"];
 const units=modes.map((mode,m)=>{
  const card=make(wall,"section","pe-card pe-"+mode),head=make(card,"div","pe-cardhead");make(head,"h4","",titles[m]);const progress=make(head,"output","");
  make(card,"p","pe-desc",explain[m]);const grid=make(card,"div","pe-grid"),cells=[];
  for(let r=0;r<3;r++)for(let l=0;l<2;l++){
   const b=button(grid,"pe-chip","",()=>{if(!tile)return;pause();focus=m;slot=2*r+l;paint()});b.dataset.pe=r+","+l;
   const id=make(b,"span","pe-id","PE["+r+","+l+"]"),flag=make(id,"small","");
   const target=make(b,"b","pe-target"),operands=make(b,"span","pe-values"),p=make(b,"span","pe-sum");
   const ports=make(b,"span","pe-ports");const signals=["A","W","P"].map(key=>make(ports,"i","pe-port-"+key,key));
   cells.push({b,flag,target,operands,p,ports,signals});
  }
  const bus=document.createElementNS("http://www.w3.org/2000/svg","svg");bus.setAttribute("class","pe-bus");bus.setAttribute("aria-hidden","true");bus.setAttribute("preserveAspectRatio","none");grid.append(bus);
  const transfers=make(card,"div","pe-routes");
  return {card,grid,bus,progress,cells,transfers};
 });
 const legend=make(panel,"p","pe-legend","點選 PE 可定位完整特徵圖。A 為 Activation（輸入值），W 為 Weight（權重），P 為 Partial Sum（部分和）。完成的排程停留在最後一步。");
 const maps=make(panel,"div","pe-maps");
 function map(title){const fig=make(maps,"figure","df-plane");const caption=make(fig,"figcaption","");make(caption,"b","",title);const sub=make(caption,"small","");
  const canvas=make(fig,"canvas","");canvas.width=520;canvas.height=400;canvas.setAttribute("role","img");canvas.setAttribute("aria-label",title);const value=make(fig,"output","df-coord");return {fig,sub,canvas,value}}
 const input=map("Input Feature Map（完整輸入圖）"),out=map("Output Feature Map（完整輸出圖）");
 const detail=make(maps,"section","pe-inspect");make(detail,"small","","Selected PE（選取單元）");const who=make(detail,"h4",""),formula=make(detail,"strong","df-equation"),route=make(detail,"div","pe-paths"),index=make(detail,"p","pe-index");
 let op,row,tile,step=0,focus=0,slot=0,clock=0,playing=false,loading=false,wantPlay=false,inTex,outTex,bounds;
 const fmt=v=>Number.isInteger(v)?String(v):String(+v.toPrecision(6));
 function pause(){clearInterval(clock);playing=false;wantPlay=false;play.textContent="▶ Play（同步播放）";play.setAttribute("aria-pressed","false")}
 function start(){if(!tile){wantPlay=true;return}pause();if(step===+time.max){step=0;paint()}playing=true;play.textContent="Ⅱ Pause（暫停）";play.setAttribute("aria-pressed","true");clock=setInterval(()=>{if(!panel.isConnected||panel.hidden||document.hidden){pause();return}step++;paint();if(step===+time.max)pause()},550)}
 function seek(n){if(!tile)return;pause();step=Math.min(+time.max,Math.max(0,n));paint()}
 function setTile(y,x){pause();row=op.rows[+filter.value];cy.value=Math.max(0,Math.min(op.H-1,Math.trunc(y)||0));cx.value=Math.max(0,Math.min(op.W-1,Math.trunc(x)||0));
  tile=peTile(op,row,+cy.value,+cx.value);step=0;time.max=Math.max(...modes.map(m=>peSteps(op,tile,m)))-1;paint()}
 for(const e of [filter,cy,cx])e.onchange=()=>{if(op)setTile(+cy.value,+cx.value)};
 out.canvas.onclick=e=>{if(!bounds)return;const b=out.canvas.getBoundingClientRect(),x=Math.floor(((e.clientX-b.left)*520/b.width-bounds.ox)/bounds.sx),y=Math.floor(((e.clientY-b.top)*400/b.height-bounds.oy)/bounds.sx);if(y>=0&&x>=0&&y<op.H&&x<op.W)setTile(y,x)};
 function paint(){
  const events=[];time.value=step;counter.textContent="Step "+(step+1)+" / "+(+time.max+1);const [I,kh,kw]=op.dims;
  for(const [m,mode] of modes.entries()){
   const u=units[m],n=peSteps(op,tile,mode),ended=step>=n,t=Math.min(step,n-1),es=[];events.push(es);
   u.progress.textContent=ended?"完成 · "+n+" 步":(t+1)+" / "+n;
   u.card.classList.toggle("pe-finished",ended);u.card.dataset.step=t;
   u.card.classList.toggle("pe-focused",m===focus);
   for(let i=0;i<6;i++){const {b,flag,target,operands,p}=u.cells[i],e=peEvent(op,row,tile,mode,t,Math.floor(i/2),i%2);es.push(e);
    b.setAttribute("aria-pressed",String(m===focus&&i===slot));b.classList.toggle("pe-idle",!e);b.dataset.active=String(!!e&&!ended);
    flag.textContent=!e?"Idle":ended?"完成":e.last?"寫出":"MAC";
    target.textContent=e?"Y["+row.o+","+e.oy+","+e.ox+"]":"—";
    operands.textContent=e?"A "+fmt(e.a)+"  ×  W "+fmt(e.weight):"等待資料";
    p.textContent=e?"P "+(e.send.startsWith("PE[")?"↓ ":e.send.includes("buffer")?"→ ":"↺ ")+fmt(e.sum):"";
    const {ports,signals}=u.cells[i];ports.style.visibility=e?"visible":"hidden";
    if(e){const symbols=[e.xHeld?"↺":"→",e.wHeld?"↺":"→",e.send.startsWith("PE[")?"↓":e.send.includes("buffer")?"→":"↺"];
     for(let j=0;j<3;j++){signals[j].textContent=["A","W","P"][j]+" "+symbols[j];signals[j].dataset.flow=symbols[j]==="↺"?"held":"move"}}
    b.dataset.route=e?.send.startsWith("PE[")?"down":e?.send.includes("buffer")?"write":"hold";
   }
   wirePEGrid(u.grid,u.bus,es,playing&&!ended,mode);
   u.transfers.textContent=mode==="os"?"A → PE　 W → 各 PE　 P ↺ 本地":mode==="ws"?"A → PE　 W ↺ 本地　 P ↓ 下一列":"A → 滑窗　 W ↺ 整列　 P ↺ / ↓";
  }
  const e=events[focus][slot],mode=modes[focus],r=Math.floor(slot/2),lane=slot%2,ended=step>=peSteps(op,tile,mode);
  const baseY=tile.y,baseX=tile.x,pt=op.kernel.pad[0],pl=op.kernel.pad[1],[sh,sw]=op.kernel.stride,[dh,dw]=op.kernel.dilation;
  const channel=e?.c??row.group*I;
  if(inTex?.key!==channel)inTex={key:channel,img:featureTexture(op.x,channel*op.inH*op.inW,op.inH,op.inW,[100,231,207])};
  if(outTex?.key!==row.o)outTex={key:row.o,img:featureTexture(row.output,0,op.H,op.W,[193,162,250])};
  const windows=e?[[e.oy*sh-pt,e.ox*sw-pl,1+(kh-1)*dh,1+(kw-1)*dw]]:[];
  drawFeatureMap(input,inTex.img,op.inH,op.inW,op.kernel.pad,windows,e?[[e.iy,e.ix]]:[],"#68ffdc");
  bounds=drawFeatureMap(out,outTex.img,op.H,op.W,[0,0,0,0],[[baseY,baseX,tile.height,tile.width]],e?[[e.oy,e.ox]]:[],"#ffcb78");
  input.sub.textContent="C = "+channel+" · H × W = "+op.inH+" × "+op.inW;out.sub.textContent="O = "+row.o+" · H × W = "+op.H+" × "+op.W+" · 點圖移動運算區";
  who.textContent=titles[focus]+" · PE["+r+","+lane+"]";route.replaceChildren();
  Object.assign(panel.dataset,{step,mode,slot,active:String(!!e&&!ended),output:e?[row.o,e.oy,e.ox].join(","):"",input:e?[e.c,e.iy,e.ix].join(","):""});
  if(!e){input.value.textContent="本步無輸入";out.value.textContent="本步無輸出座標";formula.textContent="Idle（閒置）";index.textContent="此步等待資料或位於運算區邊界。";return}
  const padded=e.iy<0||e.ix<0||e.iy>=op.inH||e.ix>=op.inW;
  input.value.textContent="X["+e.c+","+e.iy+","+e.ix+"] = "+fmt(e.a)+(padded?" · Zero Padding":"");out.value.textContent="Y["+row.o+","+e.oy+","+e.ox+"] · 記錄值 "+fmt(row.output[e.pos]);
  const id="PE["+r+","+lane+"]",widx="W["+row.o+","+e.localC+","+e.ky+","+e.kx+"]";
  formula.textContent=fmt(e.local)+" + "+fmt(e.a)+" × "+fmt(e.weight)+(mode==="rs"&&e.kx===kw-1?" + "+fmt(e.up):"")+" = "+fmt(e.sum);
  const wRoute=mode==="os"?"Weight buffer → 各 PE":(e.wHeld?"本 PE 權重暫存器 → MAC":"Weight buffer → 此列 PE 權重暫存器 → MAC");
  for(const [key,v] of [["A",padded?"Zero Padding → MAC":e.xHeld?"本 PE 的輸入窗 → MAC":"Input buffer → "+id+" → MAC"],["W",widx+" = "+fmt(e.weight)+" · "+wRoute],["P",e.feed+" → "+id+" → "+e.send]]){const p=make(route,"p","pe-"+key);make(p,"b","",key);make(p,"span","",v)}
  index.textContent=(ended?"已完成 · 最後一步。 ":"")+"iy = "+e.oy+" × "+sh+" − "+pt+" + "+e.ky+" × "+dh+" = "+e.iy+"； ix = "+e.ox+" × "+sw+" − "+pl+" + "+e.kx+" × "+dw+" = "+e.ix+"。全 "+op.K+" 項含 Bias 的累加值 = "+fmt(tile.prefix[lane*tile.width+e.ox-tile.x][op.K])+"。";
 }
 panel.preparePE=async(animate=false)=>{wantPlay=animate;if(op){if(animate)start();return}if(loading)return;loading=true;
  try{op=await vectorOperands(node);for(const [i,r] of op.rows.entries())make(filter,"option","","o = "+r.o).value=i;
   const g=op.kernel;signature.textContent="X ["+[op.x.length/(op.inH*op.inW),op.inH,op.inW].join(" × ")+"] → Y ["+[g.weight[0],op.H,op.W].join(" × ")+"]";
   geometry.textContent="Kernel "+g.kernel.join("×")+"　Stride "+g.stride.join("×")+"　Padding [上,左,下,右] "+g.pad.join(",")+"　Dilation "+g.dilation.join("×");
   cy.max=op.H-1;cx.max=op.W-1;const run=wantPlay;setTile(Math.floor((op.H-Math.min(2,op.H))/2),Math.floor((op.W-Math.min(6,op.W))/2));panel.dataset.ready="true";if(run&&!panel.hidden&&panel.isConnected)start()
  }catch(err){note.textContent="PE array 載入失敗 · "+err.message;panel.dataset.error=err.message}};
 panel.pausePE=pause;return panel;
}
