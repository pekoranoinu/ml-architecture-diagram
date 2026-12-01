// K indexes the reduction dimension. Work tiles change scheduling, not the captured tensors.
function vectorTile(method,K,width,count,targetCount,frame){
 const chunks=Math.ceil(K/width),split=method==="split"||method==="lanewise";
 const frames=split?Math.ceil(chunks/count):Math.ceil(targetCount/count)*chunks;
 const firstChunk=split?frame*count:frame%chunks;
 const firstTarget=split?0:Math.floor(frame/chunks)*count;
 const lanes=[];
 for(let i=0;i<count;i++){
  const target=firstTarget+(split?0:i),begin=(firstChunk+(split?i:0))*width;
  if(target>=targetCount||begin>=K)break;
  lanes.push({target,begin,end:Math.min(K,begin+width)});
 }
 return {frames,lanes};
}
async function vectorOperands(n){
 const cfg=n.walk;
 if(cfg.kind==="linear"){
  const rows=n.mac.traces,x=rows[0].activation;
  return {K:x.length,rows:rows.map(r=>({o:r.out,bias:r.bias,w:r.weight,output:[r.expected],group:0})),
   H:1,W:1,conv:false,source:cfg.source,axis:"i",at:(row,pos,k)=>x[k]};
 }
 const parent=nodes.get(n.parents[0]),kernel=n.views.find(v=>v.kind==="kernel"&&v.weight);
 const [kh,kw]=kernel.kernel,[O,I]=kernel.weight,H=axisSize(parent,"H"),W=axisSize(parent,"W"),ow=axisSize(n,"W");
 const [x,rows]=await Promise.all([walkValues(cfg.x),Promise.all(cfg.filters.map(async rec=>{
  const [w,output]=await Promise.all([walkValues(rec.w),walkValues(rec.out)]);
  return {o:rec.o,bias:rec.bias,w,output,transform:rec.transform,group:Math.floor(rec.o/(O/kernel.groups))};
 }))]);
 rows.sort((a,b)=>a.o-b.o);
 return {K:I*kh*kw,H:axisSize(n,"H"),W:ow,rows,x,inH:H,inW:W,kernel,conv:true,source:cfg.source,post:cfg.post,axis:"(c, ky, kx)",dims:[I,kh,kw],
  at:(row,pos,k)=>{
   const y=Math.floor(pos/ow)*kernel.stride[0]-kernel.pad[0]+Math.floor(k/kw)%kh*kernel.dilation[0];
   const x0=pos%ow*kernel.stride[1]-kernel.pad[1]+k%kw*kernel.dilation[1];
   const c=row.group*I+Math.floor(k/(kh*kw));
   return y<0||y>=H||x0<0||x0>=W?0:x[(c*H+y)*W+x0];
  }};
}
function drawVector(host,node){
 const box=part(host,"section","vector-panel");box.tabIndex=-1;box.setAttribute("aria-label","Vector MAC（向量乘加）");
 const add=(p,tag,cls,text)=>{const e=document.createElement(tag);e.className=cls;if(text!==undefined)e.textContent=text;p.append(e);return e};
 function button(p,cls,text,aria=text){const b=add(p,"button",cls,text);b.type="button";b.setAttribute("aria-label",aria);return b}
 function select(p,cls,title){const l=add(p,"label","",title);return add(l,"select",cls)}
 function option(sel,v,title){const o=add(sel,"option","",title);o.value=v}
 const header=add(box,"header","vec-head"),caption=add(header,"div","");
 const h=add(caption,"h3","","Vector MAC ");add(h,"small","","（向量乘加）");
 add(caption,"div","vec-source",node.walk.source);
 const signature=add(header,"div","vec-signature");
 const modes=add(box,"div","vec-modes"),config=add(box,"div","vec-config");
 const algo=select(config,"vec-width","Vector length（每條元素數）"),countSel=select(config,"vec-count","Parallel vectors（每幀向量數）");
 const filter=select(config,"vec-filter","Output start（起始輸出）");
 const conv=node.walk.kind==="conv";
 function coord(axis){const l=add(config,"label","","Output "+axis);const input=add(l,"input","vec-"+axis);input.type="number";input.step=1;input.min=0;return input}
 const y=conv?coord("y"):null,x=conv?coord("x"):null;
 const note=add(box,"p","vec-note"),comparison=add(box,"div","vec-compare"),bar=add(box,"div","vec-bar");
 const play=button(bar,"vec-play","▶ Play（播放）"),prev=button(bar,"vec-prev","‹","上一幀"),next=button(bar,"vec-next","›","下一幀");
 const slider=add(bar,"input","vec-step");slider.type="range";slider.min=0;slider.value=0;slider.setAttribute("aria-label","向量運算幀");
 const counter=add(bar,"output","vec-counter"),speed=select(bar,"vec-speed","Speed");for(const v of [.5,1,2,4])option(speed,v,v+"×");speed.value=1;
 const metric=add(box,"div","vec-metrics"),route=add(box,"div","vec-route"),board=add(box,"div","vec-board");
 const ledger=add(box,"div","vec-ledger"),view=add(box,"div","vec-footer"),slice=select(view,"vec-slice","Vector slice（檢視元素）");
 add(view,"span","vec-caption","動畫幀表示運算分組；硬體週期與延遲須由執行紀錄量測。");
 const methods={split:["Split-K","分段歸約"],lanewise:["Lane-wise MAC","逐元素累加"],output:["Output Parallel","共享輸入"],spatial:["Spatial Parallel","共享權重"]};
 const link=new URLSearchParams(location.hash.slice(1));
 const preset=link.get("layer")===node.id&&["vector","lanes"].includes(link.get("view"));
 let op,method="output",tileIndex=0,targets=[],frame=0,timer=0,pending=false,frames=0;
 const btns={};for(const key of Object.keys(methods).filter(key=>conv||key!=="spatial")){
  const [en,zh]=methods[key];const b=button(modes,"vec-mode",en);add(b,"small","","（"+zh+"）");btns[key]=b;
  b.onclick=()=>{if(op){method=key;configure()}};
 }
 const format=v=>Number.isInteger(v)?String(v):String(+v.toPrecision(7));
 const label=t=>conv?"Y["+t.row.o+", "+Math.floor(t.pos/op.W)+", "+t.pos%op.W+"]":"Y["+t.row.o+"]";
 function pause(){clearTimeout(timer);timer=0;pending=false;play.textContent="▶ Play（播放）";play.setAttribute("aria-pressed","false")}
 function tick(){timer=setTimeout(()=>{if(!box.isConnected||!box.getClientRects().length||document.hidden){pause();return}
  frame++;paint();if(frame===frames-1)pause();else tick()},1000/Number(speed.value))}
 function start(){if(timer)return;if(!op){pending=true;return}if(frames<=1){paint();return}if(frame===frames-1){frame=0;paint()}
  play.textContent="Ⅱ Pause（暫停）";play.setAttribute("aria-pressed","true");tick()}
 function seek(index){if(!op)return;pause();frame=Math.max(0,Math.min(frames-1,index));paint()}
 play.onclick=()=>timer||pending?pause():start();prev.onclick=()=>seek(frame-1);next.onclick=()=>seek(frame+1);
 slider.oninput=()=>seek(Number(slider.value));speed.onchange=()=>{if(timer){clearTimeout(timer);tick()}};
 function bounded(el,extent){const i=Math.max(0,Math.min(extent-1,Math.trunc(Number(el.value)||0)));el.value=i;return i}
 function configure(){
  pause();frame=0;tileIndex=0;
  for(const [key,b] of Object.entries(btns))b.setAttribute("aria-pressed",String(key===method));
  const row=op.rows[Number(filter.value)],pos=conv?bounded(y,op.H)*op.W+bounded(x,op.W):0;
  if(method==="split"||method==="lanewise")targets=[{row,pos}];
  else if(method==="output")targets=op.rows.filter(v=>v.group===row.group&&v.o>=row.o).map(v=>({row:v,pos}));
  else targets=Array.from({length:op.W-pos%op.W},(_,i)=>({row,pos:pos+i}));
  const width=Number(algo.value),max=method==="split"||method==="lanewise"?Math.ceil(op.K/width):targets.length;
  const preferred=Number(countSel.dataset.preferred||2);
  countSel.replaceChildren();const choices=[1,2,4,8].filter(v=>v<=max);for(const n of choices)option(countSel,n,n);
  countSel.value=choices.filter(v=>v<=preferred).at(-1)||1;
  comparison.replaceChildren();
  const base=vectorTile(method,op.K,width,1,targets.length,0).frames;
  add(comparison,"span","","Same workload（相同工作量）");
  for(const p of choices){
   const num=vectorTile(method,op.K,width,p,targets.length,0).frames;
   const choice=button(comparison,"",p+" vector"+(p===1?"":"s")+" · "+num+" 幀");
   choice.setAttribute("aria-pressed",String(p===Number(countSel.value)));choice.style.setProperty("--work",(100*num/base)+"%");
   choice.onclick=()=>{countSel.dataset.preferred=p;configure()};
  }
  slice.replaceChildren();for(let i=0;i<width;i+=8)option(slice,i, i+"–"+(Math.min(width,i+8)-1));
  slice.parentElement.hidden=width<=8;
  note.textContent=method==="split"?"將同一個內積的 K 軸切成多條向量，同幀各算一段，再歸約到同一個累加器。":
   method==="lanewise"?"每條向量逐元素執行 V ← V + X ⊙ W。各元素跨幀保存，最後一次水平加總並加入 Bias。":
   method==="output"?"同一條 Activation 同時送給多個輸出，各用自己的 Weight 和累加器。":"同一條 Weight 同時套用到同一列的相鄰輸入視窗，每個空間位置各有一個累加器。";
  paint();
 }
 function productView(card,t,lane,vec){
  const s=Math.min(tileIndex,Math.floor((lane.end-lane.begin-1)/8)*8),start=lane.begin+s,end=Math.min(lane.end,start+8);
  const grid=add(card,"div","vec-values");grid.style.setProperty("--terms",end-start);
  const indices=Array.from({length:end-start},(_,i)=>start+i);
  const bands=[["k","K"],["a","X"],["w","W"],["p","X × W"]];
  if(vec)bands.push(["old","V prev"],["new","V next"]);
  for(const [key,caption] of bands){
   add(grid,"b","vec-axis",caption);
   for(const k of indices){const a=op.at(t.row,t.pos,k),w=t.row.w[k],j=k-lane.begin;
    const v=key==="k"?k:key==="a"?a:key==="w"?w:key==="old"?vec.before[j]:key==="new"?vec.after[j]:a*w;
    add(grid,"span","vec-cell vec-"+key,format(v))}
  }
  if(lane.end-lane.begin>8)add(card,"small","vec-window","顯示 k "+start+"–"+(end-1)+"／本向量 "+(lane.end-lane.begin)+" 項");
 }
 function routing(lanes){
  route.replaceChildren();const ns="http://www.w3.org/2000/svg";
  const mark=(p,tag,attr,text)=>{const e=document.createElementNS(ns,tag);for(const [key,v] of Object.entries(attr))e.setAttribute(key,v);if(text!==undefined)e.textContent=text;p.append(e);return e};
  const count=lanes.length,height=32*count+34,mid=height/2;
  const g=mark(route,"svg",{viewBox:"0 0 880 "+height,role:"img","aria-label":methods[method][0]+" · "+count+" active vectors"});
  const ink=method==="spatial"?"#b9a3ff":"#77e5c3";
  const txt=(x,y,str,color,side="start")=>mark(g,"text",{x,y,fill:color,"font-size":13,"font-weight":600,"text-anchor":side},str);
  const line=(x,y,X,Y,c,moving)=>{
   const d="M"+x+" "+y+" C"+(x+52)+" "+y+" "+(X-52)+" "+Y+" "+X+" "+Y;
   mark(g,"path",{d,stroke:c,fill:"none","stroke-width":1.4,opacity:.7});
   if(!moving||reduced.matches)return;
   const packet=mark(g,"g",{});for(let i=0;i<4;i++)mark(packet,"rect",{x:i*4-8,y:-3,width:3,height:6,rx:1,fill:c});
   const travel=mark(packet,"animateMotion",{path:d,dur:(.65/Number(speed.value))+"s",begin:"indefinite",fill:"freeze"});travel.beginElement();
  };
  const sliced=method==="split"||method==="lanewise";
  if(!sliced)txt(185,mid+4,method==="output"?"Broadcast X[k]":"Broadcast W[k]",ink,"end");
  lanes.forEach((l,i)=>{
   const cy=32+i*32,t=targets[l.target],out=method==="split"?mid:cy;
   if(sliced)txt(185,cy+4,"X, W ["+l.begin+"…"+(l.end-1)+"]",ink,"end");
   line(194,sliced?cy:mid,320,cy,ink,true);
   mark(g,"rect",{x:321,y:cy-13,width:222,height:26,rx:5,fill:"#232c39",stroke:"#486070"});
   txt(432,cy+4,method==="output"?"MAC · W["+t.row.o+", k]":method==="spatial"?"MAC · X @ ["+Math.floor(t.pos/op.W)+", "+t.pos%op.W+"]":method==="lanewise"?"V ← V + X ⊙ W":"Dot · K["+l.begin+"…"+(l.end-1)+"]","#e1e7f1","middle");
   line(544,cy,664,out,"#efbb79",false);
   if(method!=="split"||i===0)txt(677,out+4,method==="lanewise"?"V"+(i+1)+"[j]":(method==="split"?"Σ → ":"")+label(t),"#f1ce99");
  });
 }
 function paint(){
  const width=Number(algo.value),count=Number(countSel.value);
  const tile=vectorTile(method,op.K,width,count,targets.length,frame);frames=tile.frames;
  const lanes=tile.lanes,terms=lanes.reduce((n,l)=>n+l.end-l.begin,0);
  slider.max=frames-1;slider.value=frame;counter.textContent=(frame+1)+" / "+frames;
  prev.disabled=frame===0;next.disabled=frame===frames-1;
  if(frames===1)play.textContent="↻ Replay（重播）";
  box.dataset.frame=frame;metric.replaceChildren();board.replaceChildren();ledger.replaceChildren();
  for(const [v,s] of [[lanes.length+" / "+count,"Active vectors（本幀啟用）"],[terms,"Products（本幀乘積）"],[op.K*targets.length,"Products（整段合計）"]]){
   const m=add(metric,"div","");add(m,"b","",v);add(m,"small","",s);
  }
  routing(lanes);
  const sums=new Map(),laneDots=[];
  let registers;
  if(method==="lanewise"){
   registers=Array.from({length:count},()=>Array(width).fill(0));
   const t=targets[0];for(let k=0;k<lanes[0].begin;k++)registers[Math.floor(k/width)%count][k%width]+=op.at(t.row,t.pos,k)*t.row.w[k];
  }
  for(const [i,lane] of lanes.entries()){
   const t=targets[lane.target];let reduction=0;
   if(!registers&&!sums.has(lane.target)){let previous=t.row.bias;
    const termsPerFrame=width*(method==="split"?count:1);
    for(let first=0;first<lane.begin;first+=termsPerFrame){
     let frameSum=0;
     for(let begin=first;begin<first+termsPerFrame;begin+=width){
      let dot=0;for(let k=begin;k<begin+width;k++)dot+=op.at(t.row,t.pos,k)*t.row.w[k];
      frameSum+=dot;
     }
     previous+=frameSum;
    }
    sums.set(lane.target,{previous,partial:0,end:0});
   }
   for(let k=lane.begin;k<lane.end;k++)reduction+=op.at(t.row,t.pos,k)*t.row.w[k];
   if(!registers){const sum=sums.get(lane.target);sum.partial+=reduction;sum.end=lane.end}
   const card=add(board,"article","vec-lane");
   const top=add(card,"div","vec-lane-top");add(top,"b","","Vector "+(i+1));add(top,"span","",label(t)+"　·　k "+lane.begin+"–"+(lane.end-1));
   let vec;
   if(registers){const after=registers[i],before=after.slice();
    for(let k=lane.begin;k<lane.end;k++)after[k-lane.begin]+=op.at(t.row,t.pos,k)*t.row.w[k];
    vec={before,after};
   }
   productView(card,t,lane,vec);laneDots.push(reduction);
   const foot=add(card,"div","vec-part");add(foot,"span","",vec?"V"+(i+1)+"（向量累加器）":"Dot product（向量內積）");
   add(foot,"strong","",vec?lane.end-lane.begin+" active elements":format(reduction));
   Object.assign(card.dataset,{sum:reduction,begin:lane.begin,end:lane.end,o:t.row.o,pos:t.pos});
  }
  if(registers){
   const done=frame===frames-1,t=targets[0],r=add(ledger,"div","vec-result");
   if(done){
    const subtotals=registers.map(v=>v.reduce((a,b)=>a+b,0)),result=subtotals.reduce((a,b)=>a+b,t.row.bias);
    add(r,"span","",label(t)+" · Horizontal sum");add(r,"b","","Bias "+format(t.row.bias)+" + ("+subtotals.map(format).join(" + ")+") = "+format(result));
    add(r,"strong","vec-final",(op.post||"Output")+" "+format(t.row.output[t.pos]));
    Object.assign(r.dataset,{acc:result,o:t.row.o,pos:t.pos,done:true});
   }else add(r,"span","","V1…V"+count+" 保留至下一幀　·　Bias "+format(t.row.bias)+" 於最終歸約時加入");
   return;
  }
  for(const [target,sum] of sums){
   const t=targets[target],result=sum.previous+sum.partial,done=sum.end===op.K;
   const r=add(ledger,"div","vec-result");add(r,"span","",label(t)+(lanes[0].begin===0?" · Bias":" · Acc"));
   const delta=method==="split"?laneDots.map(format).join(" + "):format(sum.partial);
   add(r,"b","",format(sum.previous)+" + ("+delta+") = "+format(result));
   if(done)add(r,"strong","vec-final",(op.post||"Output")+" "+format(t.row.output[t.pos]));
   r.dataset.acc=result;r.dataset.o=t.row.o;r.dataset.pos=t.pos;r.dataset.done=done;
  }
 }
 algo.onchange=filter.onchange=()=>configure();if(conv)y.onchange=x.onchange=configure;
 countSel.onchange=()=>{countSel.dataset.preferred=countSel.value;configure()};
 slice.onchange=()=>{pause();tileIndex=Number(slice.value);paint()};
 const controls=[algo,countSel,filter,y,x,slider,prev,next,play,slice,...Object.values(btns)].filter(Boolean);
 for(const control of controls)control.disabled=true;
 note.textContent="正在載入 Activation 和 Weight…";
 let setup;
 box.prepareVector=()=>setup??=(async()=>{
  const data=await vectorOperands(node);if(!box.isConnected)return;
  op=data;signature.textContent="K = "+op.K+"　·　"+(op.conv?"I × Kh × Kw = "+op.dims.join(" × ")+"　·　"+op.rows.length+" / "+axisSize(node,"C")+" filters":"Input features　·　"+op.rows.length+" outputs");
  const widths=[...new Set([2,4,8,16,32,op.K].filter(v=>v<=op.K))].sort((a,b)=>a-b);
  for(const v of widths)option(algo,v,v===op.K?"Full K · "+v:String(v));algo.value=widths.filter(v=>v<=(op.K<=18?4:8)).at(-1)||widths[0];
  op.rows.forEach((v,i)=>option(filter,i,"o = "+v.o));
  if(conv){x.max=op.W-1;y.max=op.H-1;x.value=op.W<8?0:Math.floor(op.W/2);y.value=op.H<8?0:Math.floor(op.H/2)}
  if(preset){
   if(Object.hasOwn(btns,link.get("algorithm")))method=link.get("algorithm");
   if(widths.includes(Number(link.get("width"))))algo.value=link.get("width");
   if([1,2,4,8].includes(Number(link.get("vectors"))))countSel.dataset.preferred=link.get("vectors");
  }
  for(const control of controls)control.disabled=false;
  const resume=pending;configure();box.dataset.ready="true";if(resume&&!box.hidden)start();
 })().catch(e=>{note.textContent="無法載入向量資料 · "+e.message;play.disabled=true});
 box.playVector=start;box.pauseVector=pause;pause();return box;
}
