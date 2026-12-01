let selectedStep=0,elementIndex=0;
const opTrail=[];
const axisSize=(n,k)=>n.shape[axes(n).indexOf(k)];
function part(parent,name,cls,text){const e=ui(name,parent,text);e.className=cls;return e}
function outerRail(parent,n){
 for(const k of geometry(n).outer){
  const size=axisSize(n,k),rail=part(parent,"div","outer-rail"),s=el("svg",rail,{viewBox:"0 0 86 19",role:"img","aria-label":k+" 外部索引軸","data-axis":k});
  el("path",s,{d:"M4 10 H79 M74 6 L80 10 L74 14",stroke:"#8cacc2",fill:"none"});
  const count=typeof size==="number"?Math.min(5,size):4;
  for(let j=0;j<count;j++)el("circle",s,{cx:8+j*13,cy:10,r:2.5,fill:j?"#7691a6":"#a7e4d4"});
  putTerm(ui("span",rail),k+" · "+(k==="B"?"Batch（批次）":"Outer Index（外部索引）")+" = "+size+" · Slice（切片） "+k.toLowerCase()+" = 0");
 }
}
function concatRanges(n,parents){
 const axis=n.concatAxis;
 if(n.op!=="concat"||!axis||!parents.length)return [];
 let offset=0;const result=[];
 for(const [i,p] of parents.entries()){
  const length=axisSize(p,axis);if(!Number.isInteger(length))return [];
  result.push({node:p,start:offset,stop:offset+length,color:branchPalette[i%branchPalette.length]});offset+=length;
 }
 return offset===axisSize(n,axis)?result:[];
}
function residualDiagram(parent,n,parents){
 const skip=parents.find(p=>p.id===n.skipParent),branch=parents.find(p=>p.id!==n.skipParent);
 if(!skip||!branch||parents.length!==2)return;
 const chain=[];let p=branch;
 while(p&&p.id!==skip.id&&p.parents.length===1){chain.unshift(p);p=nodes.get(p.parents[0])}
 if(p?.id!==skip.id)return;
 const s=el("svg",parent,{viewBox:"0 0 340 110",class:"residual-flow",role:"img","aria-label":"捷徑繞過變換分支，再逐元素相加"});
 const [mint,violet]=branchPalette;
 const path=(d,col,extra={})=>el("path",s,{d,fill:"none",stroke:col,"stroke-width":1.7,...extra});
 path("M23 50 Q30 50 30 42 V28 Q30 19 40 19 H265 Q276 19 276 30 V43",mint,{"stroke-dasharray":"4 3"});
 path("M23 50 V73 Q23 80 33 80 H120 M211 80 H266 Q276 80 276 70 V61",violet);
 el("rect",s,{x:120,y:68,width:91,height:24,rx:5,fill:"#242642",stroke:violet});
 txt(s,165,84,"變換分支 F(x)",10.5,"#e1dafc",{"text-anchor":"middle"});
 txt(s,148,13,"捷徑 x",11,mint,{"text-anchor":"middle"});
 el("circle",s,{cx:23,cy:50,r:4,fill:mint});el("circle",s,{cx:276,cy:52,r:10,fill:"#172b39",stroke:"#e4eff6"});
 txt(s,276,57,"+",16,"#fff",{"text-anchor":"middle"});path("M287 52 H317 M311 48 L318 52 L311 56","#d9e7ef");
 txt(s,325,56,"Y",12,"#fff");const via=part(parent,"div","branch-chain");for(const v of chain){const b=ui("button",via,v.label+" ↗");b.onclick=()=>selectNode(v.id,"operator",true)}
}
function showOperator(){
 const n=nodes.get(nid),parents=n.parents.map(id=>nodes.get(id)),ranges=concatRanges(n,parents);
 const add=n.op==="add"&&parents.length>1&&parents.every(p=>axes(p).join("|")===axes(n).join("|")&&dim(p)===dim(n));
 const axis=ranges.length?n.concatAxis:add?geometry(n).axis.x:null,size=axisSize(n,axis);
 const indexed=Boolean(axis)&&Number.isInteger(size),title=n.op==="concat"?"Concat（張量拼接）":add&&n.skipParent?"Residual Add（殘差相加）":n.label;
 const host=$("micro");host.replaceChildren();
 const head=part(host,"div","op-header"),name=ui("div",head);
 part(name,"div","eyebrow",groups.get(gid).label+"　/　#"+n.id);ui("h2",name,title);
 const back=ui("button",name,opTrail.length?"← #"+opTrail.at(-1).id:"← Stage（回區段）");back.id="opBack";back.title="Esc · 返回上一個檢視";back.onclick=goUp;
 part(head,"div","shape-tag",axes(n).join(" · ")+"　 "+dim(n));
 if(M.caseStudy&&new URLSearchParams(location.hash.slice(1)).get("from")==="case"){
  const result=part(host,"a","case-back","← 回到分析問題");result.href="#analysis";
 }
 const amounts=mergeAmounts(n);if(amounts)mergeRibbon(host,n,amounts);
 const sizes=parents.map((p,i)=>{
  const label=amounts?.values[i]??axisAmount(p,"C"),r=ranges[i];
  if(!r)return label;
  const percent=100*(r.stop-r.start)/size;
  const digits=percent>0&&percent<.1?"<0.1":percent>99.9&&percent<100?">99.9":Number(percent.toFixed(1));
  return label+" · "+digits+"%";
 });
 const hasVector=n.walk&&["conv","linear"].includes(n.walk.kind);
 const tabs=hasVector?part(host,"nav","vec-tabs"):null;
 const flow=n.walk?.kind==="conv"?drawDataflow(host,n):null;
 const array=flow?drawPEArray(host,n):null;
 const vector=hasVector?drawVector(host,n):null;
 const walk=n.walk?drawWalk(host,n):null;
 if(tabs){
  tabs.setAttribute("aria-label","計算動畫");
  const vb=ui("button",tabs,"Vector MAC（向量乘加）"),wb=ui("button",tabs,n.walk.kind==="conv"?"Filter Sweep（空間掃描）":"Matrix View（矩陣全圖）");
  const fb=flow?ui("button",tabs,"Convolution Dataflow（卷積資料流）"):null;
  const ab=array?ui("button",tabs,"PE Array（三種排程並排）"):null;
  if(fb)tabs.prepend(ab,fb);
  function choose(which,animate){
   if(flow){flow.hidden=which!==flow;flow.pauseFlow();fb.setAttribute("aria-pressed",String(which===flow))}
   vector.hidden=which!==vector;walk.hidden=which!==walk;vb.setAttribute("aria-pressed",String(which===vector));wb.setAttribute("aria-pressed",String(which===walk));
   vector.pauseVector();walk.pauseWalk();
   if(array){array.hidden=which!==array;array.pausePE();ab.setAttribute("aria-pressed",String(which===array))}
   if(which===array&&array)array.preparePE(animate);
   else if(which===flow)flow.prepareFlow(animate);
   else if(which===vector){vector.prepareVector();if(animate)vector.playVector()}
   else if(animate)walk.playWalk();
  }
  if(ab){ab.onclick=()=>choose(array,!reduced.matches);array.showPE=()=>choose(array,!reduced.matches)}
  if(fb){fb.onclick=()=>choose(flow,!reduced.matches);flow.showFlow=()=>choose(flow,false)}
  vb.onclick=()=>choose(vector,!reduced.matches);wb.onclick=()=>choose(walk,!reduced.matches);
  walk.showWalk=()=>choose(walk,false);vector.showVector=()=>choose(vector,false);
  const query=new URLSearchParams(location.hash.slice(1)),view=query.get("layer")===n.id?query.get("view"):null;
  const chosen=view==="pe"&&array?array:view==="lanes"?vector:["dataflow","vector"].includes(view)?flow||vector:walk;
  choose(chosen,Boolean(view)&&query.get("from")!=="case"&&!reduced.matches&&view!=="terms");
 }
 let scalarHost=host;
 if(walk&&n.mac){scalarHost=part(host,"details","walk-details");ui("summary",scalarHost,"Scalar products（展開逐項乘加）")}
 const mac=n.mac?drawMac(scalarHost,n):null;
 const analysis=part(host,"div","operator-analysis");
 compareAxes(analysis,n,parents);
 part(analysis,"section","formula-card");displayFormula(operatorFormula(n,n.views?.[0],selectedStep));
 operatorViews(analysis,n);
 const external=apiInputs.includes(n.id),bench=part(host,"div","workbench"),inputs=part(bench,"div","operands");ui("h3",inputs,parents.length?"輸入張量 · 運算順序":external?"模型輸入":"來源節點");
 const operandRows=[];
 for(const [i,p] of parents.entries()){
  const row=part(inputs,"div","operand"),pick=part(row,"button","operand-pick"),figure=ui("span",pick),label=ui("span",pick);
  pick.type="button";pick.setAttribute("aria-label","追蹤輸入 "+(i+1)+" "+p.label);pick.onclick=()=>chooseBranch(i);
  const color=branchPalette[i%branchPalette.length];
  ui("b",label,"#"+p.id+"　"+p.label);ui("small",label,dim(p));
  const role=add&&n.skipParent?(p.id===n.skipParent?"Shortcut（捷徑分支）":"Transform（變換分支）"):"Input "+(i+1)+"（輸入）";
  const caption=part(label,"span","sample",role);caption.style.color=color;
  const b=ui("button",row,"追溯 ↗");b.setAttribute("aria-label","追溯 "+p.id);b.onclick=()=>selectNode(p.id,"operator",true);
  operandRows.push({p,figure,caption,color,role,row,pick});
 }
 if(!parents.length)part(inputs,"div","sample",n.note||(external?"推論入口":"此節點沒有上游張量"));
 if(add&&n.skipParent)residualDiagram(inputs,n,parents);
 let art;motionView=null;
 const branchFlow=!n.walk&&!n.views?.some(v=>v.kind==="kernel")&&!["nms","decode"].includes(n.op);
 if(!branchFlow)bench.style.gridTemplateColumns="1fr";
 if(branchFlow){
 const result=part(bench,"div","result"),rt=part(result,"div","out-top");ui("h3",rt,"Signal Flow（訊號流）");
 const ref=part(rt,"div","signal-output-ref","Y  /  #"+n.id);ui("small",ref,[axes(n).join(" · "),dim(n)].filter(Boolean).join("　"));
 art=part(result,"div","signal-stage");outerRail(result,n);
 motionView=createSignalView(art,n,parents,chooseBranch,returnMotion,sizes,amounts?.result??axisAmount(n,"C"),ranges);returnMotion=null;
 }
 function chooseBranch(i,fromCanvas=false){
  if(!motionView){selectNode(parents[i].id,"operator",true);return}
  motionView.branch=i;
  if(ranges[i]&&(elementIndex<ranges[i].start||elementIndex>=ranges[i].stop))elementIndex=ranges[i].start;
  updateIndex();
  if(fromCanvas)art.querySelector('[data-slot="'+i+'"]')?.focus({preventScroll:true});
 }
 let slider,value,mapping;
 if(indexed){
  const controls=part(host,"div","index-control"),label=ui("label",controls,"追蹤輸出 "+axis+" 索引");label.htmlFor="element";slider=ui("input",controls);slider.id="element";slider.type="range";slider.min=0;slider.max=size-1;slider.step=1;value=ui("output",controls);value.htmlFor="element";
  mapping=part(host,"p","mapping");mapping.id="mapping";mapping.setAttribute("aria-live","polite");slider.oninput=()=>{elementIndex=Number(slider.value);updateIndex()};
 }
 function coordinates(p,index){return "["+axes(p).map(k=>k===axis?index:(k==="B"&&axisSize(p,k)===1?"0":k.toLowerCase())).join(", ")+"]"}
 function updateIndex(){
  elementIndex=indexed?Math.min(elementIndex,size-1):0;
  const alongX=axis===geometry(n).axis.x,active=ranges.find(r=>elementIndex>=r.start&&elementIndex<r.stop);
  const options={axes:"full"};
  if(indexed&&alongX){options.cursor=(elementIndex+.5)/size;if(ranges.length)options.segments=ranges.map(r=>({color:r.color,end:r.stop/size}))}
  if(active)motionView.branch=ranges.indexOf(active);
  if(motionView){motionView.build(options);queueMotion()}
  for(const [i,r] of operandRows.entries()){
   const band=ranges[i],chosen=band&&elementIndex>=band.start&&elementIndex<band.stop;
   const srcIndex=band?elementIndex-band.start:elementIndex;
   const opts={};if(indexed&&alongX&&(chosen||add))opts.cursor=(srcIndex+.5)/axisSize(r.p,axis);
   r.figure.replaceChildren();tensorFigure(r.figure,r.p,r.color,opts);
   const focused=i===motionView?.branch;r.pick.setAttribute("aria-pressed",String(focused));
   r.row.classList.toggle("active-source",focused);r.row.style.setProperty("--branch",r.color);
   putTerm(r.caption,termName(r.role)+(sizes[i]?"　"+sizes[i]:"")+(band?"　"+axis+" "+band.start+"–"+(band.stop-1):""));
  }
  if(!indexed)return;
  slider.value=elementIndex;value.textContent=axis.toLowerCase()+" = "+elementIndex;

  mapping.textContent="Y"+coordinates(n,elementIndex)+" = "+(active?"#"+active.node.id+coordinates(active.node,elementIndex-active.start):parents.map(p=>"#"+p.id+coordinates(p,elementIndex)).join(" + "));
  formulaExample(mapping.textContent);
 }
 updateIndex();
 const next=[...new Set(consumers.get(n.id))];
 if(next.length){
  const nav=part(host,"div","flow-next");ui("span",nav,"Downstream（下游算子）");
  let select;if(next.length>1){select=ui("select",nav);select.setAttribute("aria-label","選擇下游算子");for(const id of next)ui("option",select,"#"+id+" "+nodes.get(id).label).value=id}
  const go=ui("button",nav,next.length===1?nodes.get(next[0]).label+" →":"Open（進入） →");go.id="flowNext";
  go.onclick=()=>selectNode(select?.value??next[0],"operator",true);
 }
 host.append(analysis);
 const sectionNav=part(head,"nav","op-sections");sectionNav.setAttribute("aria-label","算子檢視位置");
 for(const [label,section] of [[walk?"Animation（完整運算）":"MAC（逐項乘加）",tabs||walk||mac],[branchFlow?"Flow（資料流）":"Inputs（輸入來源）",bench],["Formula（公式）",analysis.querySelector(".formula-card")],["Analysis（分析）",analysis.querySelector(".family-view")]]){
  if(!section||section.hidden)continue;
  const jump=ui("button",sectionNav,label);jump.onclick=()=>{section.tabIndex=-1;section.focus({preventScroll:true});section.scrollIntoView({block:"start"})};
 }
 let steps=n.steps||M.algorithms?.[n.method||n.op];
 if(!steps&&n.op==="concat"&&n.concatAxis){steps=[["確認形狀","各路輸入沿 "+n.concatAxis+" 軸依序拼接，其他軸須一致。",""],["串接輸入","輸出在拼接軸上的長度等於所有輸入在該軸上的長度總和。",""]]}
 if(!steps&&add)steps=[["對齊座標","各路張量使用相同的維度順序與尺寸。",""],["逐元素相加","同一個座標的值相加，輸出保留原形狀。","Y[i] = Σ Xⱼ[i]"]];
 if(steps?.length){
  const pane=part(host,"div","steps");ui("h3",pane,"算法分解");const buttons=part(pane,"div","step-tabs"),expl=part(pane,"div","step-text");expl.setAttribute("aria-live","polite");
  function pick(i){selectedStep=i;if(!n.views?.length&&!amounts)displayFormula(operatorFormula(n,null,i));[...buttons.children].forEach((b,j)=>b.setAttribute("aria-pressed",String(i===j)));expl.replaceChildren();ui("p",expl,technicalProse(steps[i][1]));if(steps[i][2])ui("code",expl,steps[i][2])}
  steps.forEach((s,i)=>{const b=ui("button",buttons,(i+1)+"　"+termName(s[0]));b.onclick=()=>pick(i)});pick(Math.min(selectedStep,steps.length-1));
 }else{part(host,"p","step-text",n.note||"目前可核對此層的輸入、輸出與張量形狀。")}
}
