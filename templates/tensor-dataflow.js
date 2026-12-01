// Logical loop schedules. PE coordinates describe the illustration, not device timing.
function stationaryStep(op,mode,f){
 const {H,W,K,dims:[I,kh,kw]}=op,tiles=Math.ceil(W/4),spatial=H*tiles;
 if(mode==="rs"){
  const y=2*Math.floor(f/(I*W)),x=f%W,c=Math.floor(f/W)%I;
  return {frames:Math.ceil(H/2)*I*W,k:c*kh*kw,positions:Array.from({length:Math.min(2,H-y)},(_,j)=>(y+j)*W+x)};
 }
 const tile=mode==="os"?Math.floor(f/K):f%spatial,k=mode==="os"?f%K:Math.floor(f/spatial);
 const y=Math.floor(tile/tiles),x=4*(tile%tiles);
 return {frames:spatial*K,k,positions:Array.from({length:Math.min(4,W-x)},(_,i)=>y*W+x+i)};
}
function featureTexture(a,offset,H,W,ink){
 const map=document.createElement("canvas");map.width=W;map.height=H;const ctx=map.getContext("2d"),im=ctx.createImageData(W,H);
 let lo=Infinity,hi=-Infinity;for(let i=offset;i<offset+W*H;i++){lo=Math.min(lo,a[i]);hi=Math.max(hi,a[i])}
 for(let i=0;i<W*H;i++){const v=hi===lo?.3:(a[offset+i]-lo)/(hi-lo);for(let j=0;j<3;j++)im.data[4*i+j]=14+v*(ink[j]-14);im.data[4*i+3]=255}
 ctx.putImageData(im,0,0);return map;
}
function drawFeatureMap(view,tex,H,W,pad,windows,points,col){
 const cv=view.canvas,ctx=cv.getContext("2d"),[top,left,bottom,right]=pad;
 const sx=Math.min(432/(W+left+right),316/(H+top+bottom)),ox=52+(432-(W+left+right)*sx)/2+left*sx,oy=31+(316-(H+top+bottom)*sx)/2+top*sx;
 ctx.clearRect(0,0,520,400);ctx.fillStyle="#091119";ctx.fillRect(0,0,520,400);const x0=ox-left*sx,y0=oy-top*sx,ww=(W+left+right)*sx,hh=(H+top+bottom)*sx;
 for(let d=9;d>=3;d-=3){ctx.fillStyle=d===3?"#354956":"#17252f";ctx.fillRect(x0+d,y0-d,ww,hh)}
 ctx.fillStyle="#3b322a";ctx.fillRect(x0,y0,ww,hh);ctx.save();ctx.beginPath();ctx.rect(x0,y0,ww,hh);ctx.clip();
 ctx.strokeStyle="#ad8053";for(let i=-hh;i<ww;i+=7){ctx.beginPath();ctx.moveTo(x0+i,y0+hh);ctx.lineTo(x0+i+hh,y0);ctx.stroke()}ctx.restore();
 ctx.imageSmoothingEnabled=false;ctx.drawImage(tex,ox,oy,W*sx,H*sx);
 if(sx>9){ctx.strokeStyle="#82aac53b";ctx.lineWidth=1;ctx.beginPath();for(let i=0;i<=W;i++){ctx.moveTo(ox+i*sx,oy);ctx.lineTo(ox+i*sx,oy+H*sx)}for(let i=0;i<=H;i++){ctx.moveTo(ox,oy+i*sx);ctx.lineTo(ox+W*sx,oy+i*sx)}ctx.stroke()}
 ctx.strokeStyle=col;ctx.lineWidth=2;for(const [y,x,h,w] of windows){ctx.strokeRect(ox+x*sx,oy+y*sx,Math.max(2,w*sx),Math.max(2,h*sx))}
 if(points.length){
 const [fy,fx]=points[0],px=ox+(fx+.5)*sx,py=oy+(fy+.5)*sx;ctx.save();ctx.setLineDash([5,5]);ctx.beginPath();ctx.moveTo(x0,py);ctx.lineTo(x0+ww,py);ctx.moveTo(px,y0);ctx.lineTo(px,y0+hh);ctx.stroke();ctx.restore();
 ctx.fillStyle=col;for(const [y,x] of points){ctx.globalAlpha=.75;ctx.fillRect(ox+x*sx+1,oy+y*sx+1,Math.max(2,sx-2),Math.max(2,sx-2))}ctx.globalAlpha=1;
 ctx.beginPath();ctx.arc(px,py,Math.max(6,Math.min(14,sx*.4)),0,Math.PI*2);ctx.stroke();
 }
 ctx.fillStyle="#c0d0d8";ctx.font="bold 17px Arial";ctx.fillText("W / x →   0 … "+(W-1),x0,380);ctx.save();ctx.translate(21,oy+H*sx);ctx.rotate(-Math.PI/2);ctx.fillText("H / y ↓   0 … "+(H-1),0,0);ctx.restore();
 return {ox,oy,sx};
}
function drawDataflow(host,node){
 const box=part(host,"section","df-panel"),make=(p,tag,cls,value)=>part(p,tag,cls,value);
 const header=make(box,"header","df-header"),title=make(header,"div","");make(title,"h3","","Convolution Dataflow");make(title,"p","","卷積資料流 · "+node.walk.source);
 const shape=make(header,"strong","df-shape"),modes=make(box,"div","df-modes");
 const modesText={os:["Output Stationary","輸出固定","每個 Processing Element（處理單元，PE）固定一個輸出座標，在本地累加所有通道和 Filter 權重，再換下一組輸出。"],
 ws:["Weight Stationary","權重固定","各 PE 保存相同的目前權重，連續讀取不同空間位置的輸入，更新對應輸出的部分和。掃完整張輸出圖才換權重。"],
 rs:["Row Stationary","列固定","每個 PE 保存一列 Filter，在輸入列上滑動並做內積。同一輸出位置沿 Filter 高度加總，再跨輸入通道累加。相鄰輸出列可共享相同的 Filter 列。"]};
 const notes=make(box,"p","df-note"),geom=make(box,"div","df-geom"),board=make(box,"div","df-board");
 function plane(title,sub){
  const p=make(board,"figure","df-plane"),h=make(p,"figcaption","");make(h,"b","",title);make(h,"small","",sub);
  const canvas=make(p,"canvas","");canvas.width=520;canvas.height=400;canvas.setAttribute("role","img");canvas.setAttribute("aria-label",title);
  const coord=make(p,"output","df-coord");return {canvas,coord};
 }
 const input=plane("Input Feature Map","輸入特徵圖 · 青色十字為本幀取樣起點"),kernel=make(board,"section","df-kernel");
 make(kernel,"h4","","Filter（濾波器）");const kernelAxis=make(kernel,"small",""),matrix=make(kernel,"div","df-matrix"),weight=make(kernel,"output","df-coord");
 make(kernel,"h4","df-patch-title","Input patch（取樣窗）");const patch=make(kernel,"div","df-matrix df-patch"),patchOrigin=make(kernel,"small","");
 const output=plane("Output Feature Map","輸出特徵圖 · 框線為目前更新的輸出位置");
 const bar=make(box,"div","df-bar");
 function btn(p,label,fn){const b=make(p,"button","",label);b.type="button";b.onclick=fn;return b}
 const play=btn(bar,"▶ Play（播放）",()=>timer?stop():start());btn(bar,"‹ 上一幀",()=>seek(frame-1));btn(bar,"下一幀 ›",()=>seek(frame+1));
 const slider=make(bar,"input","df-time");slider.type="range";slider.min=0;slider.value=0;slider.setAttribute("aria-label","資料流動畫幀");slider.oninput=()=>seek(+slider.value);
 const count=make(bar,"output","df-count"),controls=make(box,"div","df-config");
 function control(text,tag){const label=make(controls,"label","",text);return make(label,tag,"")}
 const oc=control("Output channel（輸出通道）","select"),ic=control("Input channel（組內通道）","input");
 ic.type="number";ic.min=0;ic.value=0;
 const go=btn(controls,"下一組輸出位置 →",()=>{const state=stationaryStep(op,mode,frame),p=state.positions[0],step=mode==="rs"?1:4;let idx=p+step;if(mode!=="rs"&&Math.floor(idx/op.W)!==Math.floor(p/op.W))idx=(Math.floor(p/op.W)+1)*op.W;jump(Math.floor(idx/op.W)%op.H,idx%op.W)});
 const legend=make(box,"p","df-legend","底圖顯示此通道的完整取樣結果。青色為輸入取樣窗，金色為目前寫入位置，斜線為 Zero Padding（零填補）。點輸出圖可跳到該位置。");
 const detail=make(box,"div","df-detail"),arith=make(detail,"section",""),pe=make(detail,"section","");
 make(arith,"h4","","Address & Accumulation（索引與累加）");const addr=make(arith,"p",""),eq=make(arith,"div","df-equation"),final=make(arith,"p","");
 make(pe,"h4","","Processing Elements（處理單元）");const table=make(pe,"div","df-table");
 make(box,"p","df-foot","圖中展示可核對的運算順序。幀數由排程決定，硬體執行週期需由實作量測。");
 const link=new URLSearchParams(location.hash.slice(1));let mode=Object.hasOwn(modesText,link.get("stationary"))?link.get("stationary"):"os";
 let op,row,frame=0,timer=0,prepared=false,auto=false;
 const buttons={};for(const [id,[en,zh]] of Object.entries(modesText))buttons[id]=btn(modes,en+"（"+zh+"）",()=>{if(!op)return;const st=stationaryStep(op,mode,frame),pos=st.positions[0];mode=id;jump(Math.floor(pos/op.W),pos%op.W,st.k)});
 function stop(){clearInterval(timer);timer=0;auto=false;play.textContent="▶ Play（播放）"}
 function start(){if(!op){auto=true;return}stop();if(frame===+slider.max){frame=0;paint()}play.textContent="Ⅱ Pause（暫停）";timer=setInterval(()=>{if(!box.isConnected||box.hidden||document.hidden){stop();return}frame++;paint();if(frame===+slider.max)stop()},430)}
 function seek(n){stop();frame=Math.min(+slider.max,Math.max(0,n));paint()}
 function jump(y,x,k){if(!op)return;const tiles=Math.ceil(op.W/4),tile=y*tiles+Math.floor(x/4),idx=k??stationaryStep(op,mode,frame).k,[,kh,kw]=op.dims;
  frame=mode==="rs"?(Math.floor(y/2)*op.dims[0]+Math.floor(idx/(kh*kw)))*op.W+x:mode==="ws"?idx*op.H*tiles+tile:tile*op.K+idx;stop();paint()}
 let texIn,texOut;
 let outBounds;
 output.canvas.onclick=e=>{if(!outBounds)return;const b=output.canvas.getBoundingClientRect(),{ox,oy,sx}=outBounds,x=Math.floor(((e.clientX-b.left)*520/b.width-ox)/sx),y=Math.floor(((e.clientY-b.top)*400/b.height-oy)/sx);if(y>=0&&x>=0&&y<op.H&&x<op.W)jump(y,x)};
 const fmt=v=>Number.isInteger(v)?String(v):String(+v.toPrecision(6));
 function paint(){
  if(!op)return;row=op.rows[+oc.value];const {k,positions,frames}=stationaryStep(op,mode,frame),{kernel:g,inH,inW,W,H,K}=op,[I,kh,kw]=op.dims;
  const c=Math.floor(k/(kh*kw)),channel=row.group*I+c,ky=Math.floor(k/kw)%kh,kx=k%kw,rs=mode==="rs",pos=positions[0],y=Math.floor(pos/W),x=pos%W;
  const [sh,sw]=g.stride,[pt,pl]=g.pad,[dh,dw]=g.dilation,iy=y*sh-pt+ky*dh,ix=x*sw-pl+kx*dw;
  buttons[mode].parentElement.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String(b===buttons[mode])));
  notes.textContent=modesText[mode][2]+(rs&&kh===1&&kw===1?" 此層是 1 × 1，每列只有一個權重。":"");
  slider.max=frames-1;slider.value=frame;count.textContent=(frame+1).toLocaleString()+" / "+frames.toLocaleString();ic.value=c;
  if(texIn?.key!==channel)texIn={key:channel,img:featureTexture(op.x,channel*inH*inW,inH,inW,[108,228,211])};
  if(texOut?.key!==row.o)texOut={key:row.o,img:featureTexture(row.output,0,H,W,[192,162,244])};
  const windows=[],samples=[],writes=[];
  for(const p of positions){const yy=Math.floor(p/W),xx=p%W,ay=yy*sh-pt,ax=xx*sw-pl;windows.push([ay,ax,1+(kh-1)*dh,1+(kw-1)*dw]);writes.push([yy,xx]);
   if(rs){for(let r=0;r<kh;r++)for(let l=0;l<kw;l++)samples.push([ay+r*dh,ax+l*dw])}else samples.push([ay+ky*dh,ax+kx*dw])}
  drawFeatureMap(input,texIn.img,inH,inW,g.pad,windows,samples,"#70ffdc");
  outBounds=drawFeatureMap(output,texOut.img,H,W,[0,0,0,0],writes.map(([y,x])=>[y,x,1,1]),writes,"#ffcc75");
  input.coord.textContent="X["+channel+", "+iy+", "+ix+"] = "+fmt(op.at(row,pos,k))+((iy<0||ix<0||iy>=inH||ix>=inW)?" · Zero Padding":"");
  output.coord.textContent="Y["+row.o+", "+y+", "+x+"] · "+positions.length+" 個輸出位置";kernelAxis.textContent="ky ↓   kx →   ·   "+kh+" × "+kw;
  matrix.replaceChildren();matrix.style.gridTemplateColumns="repeat("+kw+",minmax(0,1fr))";
  for(let j=0;j<kh*kw;j++){const v=make(matrix,"span",rs||j===ky*kw+kx?"active":"",fmt(row.w[c*kh*kw+j]));v.title="W["+row.o+", "+c+", "+Math.floor(j/kw)+", "+j%kw+"]"}
  weight.textContent=rs?"W["+row.o+", "+c+", :, :] · 每個 PE 讀一列":"W["+row.o+", "+c+", "+ky+", "+kx+"] = "+fmt(row.w[k]);
  patch.replaceChildren();patch.style.gridTemplateColumns=matrix.style.gridTemplateColumns;
  for(let j=0;j<kh*kw;j++){const py=y*sh-pt+Math.floor(j/kw)*dh,px=x*sw-pl+j%kw*dw,zero=py<0||px<0||py>=inH||px>=inW;
   const cell=make(patch,"span",(zero?"padded ":"")+(rs||j===ky*kw+kx?"active":""),fmt(op.at(row,pos,c*kh*kw+j)));cell.title="X["+channel+", "+py+", "+px+"]"+(zero?" · Padding":"")}
  patchOrigin.textContent="第一個輸出位置的取樣窗 · 左上 [y,x] = ["+(y*sh-pt)+","+(x*sw-pl)+"]";
  go.textContent=mode==="rs"?"下一輸出欄 →":"下一組輸出位置 →";
  addr.textContent="輸入列 iy = oy × strideH − padTop + ky × dilationH = "+y+" × "+sh+" − "+pt+" + "+ky+" × "+dh+" = "+iy+"。輸入欄 ix = "+x+" × "+sw+" − "+pl+" + "+kx+" × "+dw+" = "+ix+"。超出輸入邊界的取樣值為 0。";
  table.replaceChildren();let complete;
  for(const [j,p] of positions.entries()){
   const yy=Math.floor(p/W),xx=p%W;let sum=row.bias;for(let i=0;i<k;i++)sum+=op.at(row,p,i)*row.w[i];
   const prev=sum,contrib=[];
   for(let r=0;r<(rs?kh:1);r++){let dot=0;const terms=[];for(let l=0;l<(rs?kw:1);l++){const idx=k+r*kw+l,a=op.at(row,p,idx),w=row.w[idx];terms.push(fmt(a)+"×"+fmt(w));dot+=a*w}contrib.push(dot);sum+=dot;
    if(rs)make(table,"div","","PE["+r+","+j+"]  ·  X["+channel+","+(yy*sh-pt+r*dh)+", x="+(xx*sw-pl)+"…"+(xx*sw-pl+(kw-1)*dw)+"]   "+terms.join(" + ")+" = "+fmt(dot))}
   if(!rs)make(table,"div","","PE "+j+"  ·  Y["+row.o+","+yy+","+xx+"]   "+fmt(prev)+" + "+fmt(op.at(row,p,k))+" × "+fmt(row.w[k])+" = "+fmt(sum));
   if(j===0){eq.textContent="Partial Sum（部分和）  "+fmt(prev)+" + "+(rs?contrib.map(fmt).join(" + "):fmt(op.at(row,p,k))+" × "+fmt(row.w[k]))+" = "+fmt(sum);
    complete=sum;for(let i=k+(rs?kh*kw:1);i<K;i++)complete+=op.at(row,p,i)*row.w[i]}
  }
  const tr=row.transform;let transform="";
  if(tr?.thresholds){const u=Math.floor(complete/(2**tr.shift));transform="；⌊"+fmt(complete)+" / 2^"+tr.shift+"⌋ = "+u+"，與門檻 ["+tr.thresholds.join(", ")+"] 比較，達標個數 = "+tr.thresholds.filter(v=>u>=v).length}
  else if(tr?.headShift!==undefined){const s=tr.headShift;transform="；clip₁₆(⌊(256 × "+fmt(complete)+" + "+fmt(2**(s-1))+") / 2^"+s+"⌋)"}
  final.textContent="此輸出從 Bias（偏置）"+fmt(row.bias)+" 開始。全部 "+K+" 項乘積加總後 = "+fmt(complete)+transform+"。記錄的輸出 Y["+row.o+","+y+","+x+"] = "+fmt(row.output[pos])+"。";
  Object.assign(box.dataset,{ready:"true",mode,frame,k,positions:positions.join(","),sum:String(complete),ref:String(row.output[pos]),iy,ix});
 }
 oc.onchange=()=>{stop();paint()};ic.onchange=()=>{const c=Math.min(op.dims[0]-1,Math.max(0,Math.floor(+ic.value)||0)),p=stationaryStep(op,mode,frame).positions[0];jump(Math.floor(p/op.W),p%op.W,c*op.dims[1]*op.dims[2])};
 box.pauseFlow=stop;box.prepareFlow=async(animate=false)=>{auto=animate;if(prepared){if(auto&&op)start();return}prepared=true;
  try{op=await vectorOperands(node);const g=op.kernel;shape.textContent="X ["+[op.x.length/(op.inH*op.inW),op.inH,op.inW].join(" × ")+"] → Y ["+[g.weight[0],op.H,op.W].join(" × ")+"]";
   for(const [key,v] of [["Kernel · H × W",g.kernel],["Stride · H × W",g.stride],["Padding · 上 左 下 右",g.pad],["Dilation · H × W",g.dilation]]){const s=make(geom,"span","");make(s,"small","",key);make(s,"b","",v.join(" × "))}
   for(const [i,r] of op.rows.entries())make(oc,"option","","o = "+r.o).value=i;ic.max=op.dims[0]-1;paint();if(auto&&box.isConnected&&!box.hidden)start()
  }catch(e){notes.textContent="張量載入失敗 · "+e.message;box.dataset.error=e.message}};
 return box;
}
