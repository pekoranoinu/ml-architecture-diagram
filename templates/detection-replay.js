// Reference boxes are independently supplied [class, x1, y1, x2, y2] in the displayed input plane.
function detectionClassColor(cls){
 return ["#84d8ff","#ffb788","#bca6ff","#80e1b1","#f4a4c4","#ffe08c","#85d6cf"][cls%7];
}
function drawDetectionTruth(host,{photo,side,names,groundTruth,title}){
 host.replaceChildren();host.classList.add("gt-reference");
 const add=(p,tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;p.append(e);return e};
 const ns="http://www.w3.org/2000/svg";
 const svg=(p,tag,attrs,text)=>{const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);if(text!==undefined)e.textContent=text;p.append(e);return e};
 const header=add(host,"div","gt-header"),heading=add(header,"strong","","Ground Truth ");add(heading,"small","","（標註答案）");
 const boxes=groundTruth?.boxes;
 add(header,"span","gt-count",Array.isArray(boxes)?boxes.length+" 個標註":"未提供標註");
 const plane=add(host,"div","gt-plane"),image=add(plane,"img","");image.alt=title+" · 標註答案";image.src=photo;
 if(!Array.isArray(boxes)){add(host,"p","gt-caption","此影像未提供獨立的標註答案。");return}
 // A normalized overlay keeps text and strokes legible for both small fixtures and full model inputs.
 const display=640,scale=display/side;
 const over=svg(plane,"svg",{viewBox:"0 0 640 640",role:"img","aria-label":title+" · "+boxes.length+" 個標註框"});
 const labels=[],tally=new Map(),placed=[];
 for(const [cls,x1,y1,x2,y2] of boxes){
  const name=names[cls],color=detectionClassColor(cls);
  tally.set(name,1+(tally.get(name)||0));
  const rect=svg(over,"rect",{class:"gt-box",x:x1*scale,y:y1*scale,width:(x2-x1)*scale,height:(y2-y1)*scale,fill:"none",stroke:color,"stroke-width":3});
  svg(rect,"title",{},name+" ["+[x1,y1,x2,y2].map(v=>Number(v.toFixed(2))).join(", ")+"] px");
  labels.push({name,color,x:x1*scale,top:y1*scale,bottom:y2*scale});
 }
 for(const {name,color,x,top,bottom} of labels){
  const w=name.length*11+18,h=25,left=Math.max(0,Math.min(display-w,x));
  const ys=[top-h,top,bottom-h,bottom].map(y=>Math.max(0,Math.min(display-h,y)));
  const y=ys.find(y=>!placed.some(b=>left<b[0]+b[2]&&b[0]<left+w&&y<b[1]+h&&b[1]<y+h));
  if(y===undefined)continue;
  placed.push([left,y,w]);svg(over,"rect",{x:left,y,width:w,height:h,rx:3,fill:color});
  svg(over,"text",{x:left+7,y:y+18,fill:"#11171b","font-family":"Arial","font-weight":"bold","font-size":17},name);
 }
 add(host,"p","gt-caption",tally.size?[...tally].map(([name,n])=>name+" × "+n).join("　·　"):"已標註此影像，物件數為 0。");
 if(groundTruth.source)add(host,"small","gt-source",groundTruth.source);
}
// Rows are score-ranked by the source NMS. state is the suppressing rank, -1 kept, or -2 unprocessed.
function drawDetectionReplay(host,scene){
 const {rows,names,side,photo,conf,iou,limit}=scene;
 const add=(p,tag,cls="",v)=>{const e=document.createElement(tag);e.className=cls;if(v!==undefined)e.textContent=v;p.append(e);return e};
 const fmt=(v,n=3)=>Number(v.toFixed(n)).toString(),percent=v=>fmt(v*100,2)+"%";
 const svg=(p,tag,attrs)=>{const e=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);p.append(e);return e};
 function button(p,text,fn){const b=add(p,"button","",text);b.type="button";b.onclick=fn;return b}
 host.replaceChildren();host.classList.add("nm-panel");const header=add(host,"header"),title=add(header,"div");
 add(title,"h3","","Detection Head → NMS");add(title,"p","",scene.title);add(header,"strong","df-shape",scene.rawCount.toLocaleString()+" × "+(5+names.length)+" → "+scene.kept+" × 6");
 const facts=add(host,"div","nm-facts");for(const [n,v] of [["Objectness > "+conf,scene.objectness],["Class score > "+conf,scene.candidates],["Sorted（排序後）",rows.length],["Kept（保留）",scene.kept]]){const b=add(facts,"div");add(b,"small","",n);add(b,"b","",v.toLocaleString())}
 const keep=rows.map((r,i)=>r.state===-1?i:-1).filter(i=>i>=0);
 if(!keep.length){
  const pair=add(host,"div","nm-main nm-final"),prediction=add(pair,"figure","nm-stage");
  add(prediction,"strong","nm-pred-label","Prediction（模型預測） · 0 個框");
  const img=add(add(prediction,"div","nm-photo"),"img");img.src=photo;img.alt=scene.title;
  add(prediction,"figcaption","","此影像在目前信心門檻下沒有輸出框。");
  drawDetectionTruth(add(pair,"figure","gt-reference"),scene);return;
 }
 const phases=["Head Tensor","Grid & Anchor","Box Decode","Confidence","Select","IoU","Suppress / Keep","Output Boxes"];
 const bar=add(host,"nav","nm-phases"),main=add(host,"div","nm-main");
 const stage=add(main,"figure","nm-stage"),predLabel=add(stage,"strong","nm-pred-label","Prediction（模型預測）"),photoBox=add(stage,"div","nm-photo");const img=add(photoBox,"img");img.src=photo;img.alt=scene.title;
 const over=svg(photoBox,"svg",{viewBox:"0 0 "+side+" "+side,role:"img","aria-label":"解碼框、交集與最後輸出框"});const cap=add(stage,"figcaption");
 const ref=add(main,"figure","gt-reference");ref.hidden=true;
 const story=add(main,"section","nm-explain"),h=add(story,"h4"),body=add(story,"p"),math=add(story,"div","nm-math"),more=add(story,"p"),identity=add(story,"div","nm-identity");
 const layout=add(story,"section","nm-layout"),layoutHead=add(layout,"strong"),groups=add(layout,"div","nm-groups"),readout=add(layout,"output","nm-readout");
 const wordHost=add(host,"section","");
 const controls=add(host,"div","nm-bar"),play=button(controls,"▶ Play（播放）",()=>timer?stop():start());button(controls,"‹ 上一步",()=>seek(phase-1));button(controls,"下一步 ›",()=>seek(phase+1));
 const round=add(add(controls,"label","","NMS round（保留框 A） "),"select","nm-round"),compare=add(add(controls,"label","","Candidate（比較框 B） "),"select","nm-compare");
 const finalGo=scene.onOutput?button(controls,"Inference Replay（查看輸出框） ↗",()=>scene.onOutput(rows[target])):null;
 const summary=r=>"#"+r.flat+" · "+names[r.cls]+" "+percent(r.row[4]);
 const option=(sel,v,label)=>{const o=add(sel,"option","",label);o.value=v};
 keep.forEach((r,i)=>option(round,r,(i+1)+" · "+summary(rows[r])));
 let winner=keep[0],peer=-1,target=winner,phase=scene.startPhase??0,timer=0;
 const selected=rows.findIndex(r=>r.flat===scene.selected?.flat&&r.cls===scene.selected?.cls);
 let decodedRank=selected;
 if(selected>=0){winner=rows[selected].state>=0?rows[selected].state:rows[selected].state===-1?selected:keep[0]}
 const stepSelect=add(add(bar,"label","","Step（步驟） "),"select","nm-step");
 phases.forEach((v,i)=>option(stepSelect,i,(i+1)+" / "+phases.length+" · "+v));stepSelect.onchange=()=>seek(Number(stepSelect.value));
 function stop(){clearInterval(timer);timer=0;play.textContent="▶ Play（播放）";play.setAttribute("aria-pressed","false")}
 function start(){stop();if(phase===7)phase=0;paint();play.textContent="Ⅱ Pause（暫停）";play.setAttribute("aria-pressed","true");timer=setInterval(()=>{if(!host.isConnected||!host.getClientRects().length||document.hidden){stop();return}phase++;paint();if(phase===7)stop()},1350)}
 function seek(i){stop();phase=Math.min(7,Math.max(0,i));paint()}
 function peers(prefer){compare.replaceChildren();round.value=winner;const active=[];
  for(let i=winner+1;i<rows.length;i++){const r=rows[i];if(r.state>=0&&r.state<winner)continue;active.push(i)}
  active.sort((i,j)=>priority(i)-priority(j));function priority(i){return rows[i].state===winner?0:rows[i].cls===rows[winner].cls?1:2}
  for(const i of active){const r=rows[i];option(compare,i,(r.state===winner?"剔除":r.cls===rows[winner].cls?"留待後輪":"不同類別")+" · "+summary(r))}
  peer=active.includes(prefer)?prefer:active[0]??-1;if(peer>=0)compare.value=peer;else option(compare,-1,"無剩餘候選");compare.disabled=peer<0;target=winner}
 round.onchange=()=>{stop();winner=+round.value;decodedRank=winner;peers();phase=4;paint()};compare.onchange=()=>{stop();peer=+compare.value;decodedRank=peer;phase=5;paint()};
 function paint(){const A=rows[winner],B=rows[peer],v=decodedRank===peer&&B?B:A,bb=v.row,fmtBox=r=>r.row.slice(0,4).map(x=>fmt(x,1)).join(", "),mint="#6bffdb",amber="#ffc66e",red="#ff799b",lilac="#c3a3ff";
  over.replaceChildren();stepSelect.value=phase;round.parentElement.hidden=phase<4||phase===7;compare.parentElement.hidden=phase<4||phase===7;
  function rect(x,y,w,h,color,extra={}){return svg(over,"rect",{x,y,width:Math.max(0,w),height:Math.max(0,h),fill:"none",stroke:color,"stroke-width":Math.max(1.5,side/175),...extra})}
  function box(r,col,caption,dash=false){const [x,y,X,Y]=r.row,el=rect(x,y,X-x,Y-y,col,{"stroke-dasharray":dash?"10 5":"","data-flat":r.flat,"data-cls":r.cls});if(caption){const w=Math.min(side*.68,Math.max(side*.15,caption.length*side*.014)),lx=Math.max(0,Math.min(side-w,x)),ly=Math.max(side*.05,Math.min(side-2,dash?Y:y));svg(over,"rect",{x:lx,y:ly-side*.045,width:w,height:side*.045,rx:3,fill:"#071016",opacity:.94});svg(over,"text",{x:lx+4,y:ly-side*.012,fill:col,"font-size":side*.031,"font-weight":700}).textContent=caption}return el}
  function grid(){const x=v.x*v.st,y=v.y*v.st,gx=x+v.st/2,gy=y+v.st/2;const d=[];for(let i=0;i<=v.size;i++)d.push("M"+i*v.st+" 0V"+side+"M0 "+i*v.st+"H"+side);
   svg(over,"path",{d:d.join(" "),stroke:"#a3f7ff","stroke-width":.75,opacity:.36,fill:"none"});rect(x,y,v.st,v.st,mint,{fill:"#5affd455"});rect(gx-v.anc[0]/2,gy-v.anc[1]/2,...v.anc,lilac,{"stroke-dasharray":"8 5"});svg(over,"circle",{cx:gx,cy:gy,r:4,fill:mint})}
  if(phase<3)grid();if(phase>=2&&phase<4){const el=box(v,amber,"#"+v.flat);
   if(phase===2&&!matchMedia("(prefers-reduced-motion: reduce)").matches){const starts=[(v.x+.5)*v.st-v.anc[0]/2,(v.y+.5)*v.st-v.anc[1]/2,...v.anc];["x","y","width","height"].forEach((name,i)=>svg(el,"animate",{attributeName:name,from:starts[i],to:el.getAttribute(name),dur:".65s",fill:"freeze"}))}}
  if(phase>=4&&phase<=6){box(A,mint,"A #"+A.flat);if(B)box(B,phase===6&&B.state===winner?red:amber,"B #"+B.flat,true)}
  const intersection=B?[Math.max(A.row[0],B.row[0]),Math.max(A.row[1],B.row[1]),Math.min(A.row[2],B.row[2]),Math.min(A.row[3],B.row[3])]:[0,0,0,0];
  const [l,t,r,b]=intersection,iw=Math.max(0,r-l),ih=Math.max(0,b-t),inter=iw*ih,union=B?A.w*A.h+B.w*B.h-inter:0,iouValue=inter/(union+1e-9);
  if(B&&phase===5&&inter)rect(l,t,iw,ih,"white",{fill:"#ffffff66","stroke-width":1});
  if(phase===7){for(const i of keep.filter(i=>i!==target)){const e=box(rows[i],"#69cbb1","");e.setAttribute("stroke-opacity",".7");e.setAttribute("pointer-events","stroke");e.onclick=()=>{target=i;paint()}}
   box(rows[target],amber,names[rows[target].cls]+" "+percent(rows[target].row[4]));}
  main.classList.toggle("nm-final",phase===7);predLabel.hidden=ref.hidden=phase!==7;
  if(phase===7&&!ref.childElementCount)drawDetectionTruth(ref,scene);
  if(finalGo)finalGo.hidden=phase!==7;
  const labels=["Head Tensor（輸出頭張量）","Grid & Anchor（網格與先驗框）","Box Decode（框座標解碼）","Confidence（信心分數）","Select（保留本輪最高分）","Intersection over Union（交並比）","Class-aware NMS（逐類抑制）","Output Boxes（最終偵測框）"];
  h.textContent=labels[phase];const no=5+names.length;
  const docs=[
   ["定位候選框 #"+v.flat+" 的原始輸出通道。先選 Anchor 和網格位置，再讀取此處的座標、物體分數與類別欄位。","Head ["+(scene.anchors*no)+" × "+v.size+" × "+v.size+"] → ["+scene.anchors+" anchors × "+no+" fields × "+v.size+" × "+v.size+"]","Anchor "+v.a+" 佔通道 "+v.a*no+"–"+((v.a+1)*no-1)+"。欄位 0–3 是 tx, ty, tw, th，4 是 Objectness，5–"+(no-1)+" 是各類別。"],
   ["青色方格是輸出網格座標，紫色虛線是放在該格中心的 Anchor。Stride 把格點間距換成輸入圖的像素。","Grid [y,x] = ["+v.y+","+v.x+"]　·　Stride = "+v.st+" px　·　Anchor = "+v.anc.map(x=>fmt(x,1)).join(" × ")+" px","網格中心 (x,y) = ("+fmt((v.x+.5)*v.st)+", "+fmt((v.y+.5)*v.st)+") px。模型會預測相對此網格的中心偏移與尺寸。"],
   ["以 tx 為例，q = "+v.q[0]+"，Logit z = "+(v.frac?"q × 2⁻ᶠ = "+v.q[0]+" × 2^("+(-v.frac[0])+") = ":"")+fmt(v.z[0],5)+"。p = sigmoid(z) = 1 / (1 + exp(−z)) = "+fmt(v.p[0],5)+"。中心依網格定位，寬高依 Anchor 縮放。","cx = (2 × "+fmt(v.p[0])+" − 0.5 + "+v.x+") × "+v.st+" = "+fmt(v.cx,1)+"　·　cy = (2 × "+fmt(v.p[1])+" − 0.5 + "+v.y+") × "+v.st+" = "+fmt(v.cy,1),"w = (2 × "+fmt(v.p[2])+")² × "+fmt(v.anc[0],1)+" = "+fmt(v.w,1)+"；h = (2 × "+fmt(v.p[3])+")² × "+fmt(v.anc[1],1)+" = "+fmt(v.h,1)+"。以中心 ± 半寬、半高得到 ["+fmtBox(v)+"] px。"],
   ["每個類別各自乘上 Objectness。分數超過門檻的框與類別組合才進入排序，同一座標可以產生多個類別候選。","score = P(object) × P("+names[v.cls]+") = "+fmt(v.p[4],5)+" × "+fmt(v.p[5+v.cls],5)+" = "+fmt(bb[4],6),"Confidence Threshold = "+conf+"，依分數由高到低排序。此候選排名 "+((v===A?winner:peer)+1)+" / "+rows.length+"。"],
   ["從仍在排序佇列的候選中，取最高分 A 加入輸出，再和剩餘候選比較。","A = "+summary(A)+"　·　排序第 "+(winner+1)+" 位",B?"虛線 B = "+summary(B)+"。下步查看兩框的交集與面積。":"剩餘佇列已空，此輪沒有比較對象。"],
   [B?"白色交集由兩框較大的左上角與較小的右下角決定。交集寬高最低為零。":"目前只剩 A，沒有待比較框。",B?"IoU = 交集 / 聯集 = ("+fmt(iw,1)+" × "+fmt(ih,1)+") / ("+fmt(A.w*A.h,1)+" + "+fmt(B.w*B.h,1)+" − "+fmt(inter,1)+") = "+fmt(iouValue,5):"Comparisons = 0",B?"A ["+fmtBox(A)+"]　B ["+fmtBox(B)+"] px。只有同類別才依 IoU 決定是否剔除。":""],
   [!B?"這輪保留 A。":B.cls!==A.cls?"A、B 類別不同，B 留在佇列。":B.state===winner?"A、B 類別相同且重疊超過門檻，這一輪剔除 B。":"A、B 類別相同，這一輪保留 B 供後續比較。",
    B?names[A.cls]+" / "+names[B.cls]+"　·　IoU "+fmt(iouValue,5)+(iouValue>iou?" > ":" ≤ ")+iou:"A = "+summary(A),"移除被抑制框後，再取剩餘最高分。佇列清空或保留 "+limit+" 框時停止。可用 NMS round 切換實際輪次。"],
   ["原圖疊上全部 "+keep.length+" 個保留框。金色標出目前選取的輸出，可點其他框線檢查。","[x₁, y₁, x₂, y₂, score, class] = ["+fmtBox(rows[target])+", "+fmt(rows[target].row[4],5)+", "+rows[target].cls+"]","輸出 #"+rows[target].flat+" · "+names[rows[target].cls]+"。座標單位是 "+side+" × "+side+" 模型輸入平面上的像素。"]
  ];
  [body.textContent,math.textContent,more.textContent]=docs[phase];
  groups.replaceChildren();wordHost.hidden=phase!==0;readout.textContent="";
  if(phase<4){
   layoutHead.textContent="Channel layout（輸出通道配置）";
   for(let a=0;a<scene.anchors;a++)add(groups,"span",a===v.a?"selected":"","Anchor "+a+" · "+a*no+"–"+((a+1)*no-1));
   const fieldNames=["tx","ty","tw","th","Objectness",...names],selectedField=phase===3?5+v.cls:phase===2?2:0;
   function showField(rec,f){readout.textContent="C = "+(rec.a*no+f)+" · "+fieldNames[f]+" · q = "+rec.q[f]+" → z = "+fmt(rec.z[f],4)+" → sigmoid(z) = "+fmt(rec.p[f],5)}
   drawHeadWords(wordHost,{vectors:[v],selected:v,fieldNames,bits:scene.headBits,field:selectedField,onPick:showField});showField(v,selectedField);
  }else{
   layoutHead.textContent=phase===7?"Detection（輸出列）":"NMS round（本輪候選數）";
   if(phase===7){const v=rows[target];for(const [i,k] of ["x₁","y₁","x₂","y₂","score","class"].entries()){const cell=add(groups,"span");add(cell,"small","",k);add(cell,"b","",i===5?names[v.cls]:fmt(v.row[i],i===4?5:1))}}
   else{let before=0,removed=0;for(let i=winner;i<rows.length;i++){const state=rows[i].state;if(state<0||state>=winner)before++;if(state===winner)removed++}
    for(const [name,value] of [["待處理",before],["保留 A",1],["本輪剔除",removed],["進入下輪",before-1-removed]]){const cell=add(groups,"span");add(cell,"small","",name);add(cell,"b","",String(value))}}
  }
  identity.textContent=phase<4?"#"+v.flat+" · Grid ["+v.y+","+v.x+"] · Anchor "+v.a:"A  "+summary(A)+(B?"　／　B  "+summary(B):"");
  cap.textContent=phase<2?"青色 · Grid cell　　 紫色虛線 · Anchor":phase<4?"金色 · Decoded box":phase<7?"青色 · 本輪保留框 A　　 虛線 · 比較框 B":"金色 · 目前選取框　　 綠色 · 其他保留框";
  Object.assign(host.dataset,{ready:"true",phase,winner,peer,target,iou:iouValue,kept:keep.length,suppressed:B?.state===winner})
 }
 peers(selected);paint();
}
