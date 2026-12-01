// Panels consume explicit operator metadata from the model specification.
const laboratoryNames={quantization:"Weight Quantization（權重量化）",kv_cache:"KV Cache（鍵值快取）",kernel:"Filter 與取樣視窗",spike:"SNN 脈衝啟動",activation:"Activation 曲線",softmax:"Softmax 正規化",attention:"Q / K / V 與注意力遮罩",ffn:"FFN 特徵寬度",graph:"鄰居與訊息聚合",pipeline:"內部資料流",lif:"膜電位與放電"};
const labColors={green:"#71e2c6",blue:"#98b9ff",amber:"#ffbd84",muted:"#a6bacd",violet:"#c3a6fa"};
const pairText=a=>a.join(" × ");
function labText(s,x,y,msg,opts={}){return txt(s,x,y,msg,opts.size||13,opts.color||"#deebf4",{"text-anchor":opts.anchor||"start",class:"mono","font-weight":opts.bold?650:450})}
function labRule(s,a,b,c,d,color="#577187"){return el("line",s,{x1:a,y1:b,x2:c,y2:d,stroke:color,"stroke-width":1.4})}
function labFacts(root,pairs){
 const dl=part(root,"dl","lab-facts");
 for(const [k,v] of pairs){ui("dt",dl,k);ui("dd",dl,String(v))}
}
function labRange(root,label,min,max,step,initial,change){
 const box=part(root,"label","lab-control");ui("span",box,label);
 const input=ui("input",box);input.type="range";input.min=min;input.max=max;input.step=step;input.value=initial;
 const value=ui("output",box,String(initial));input.oninput=()=>{value.value=input.value;change(Number(input.value))};return input
}
function labSelect(root,label,choices,change){
 const box=part(root,"label","lab-control");ui("span",box,label);const select=ui("select",box);
 for(const [v,t] of choices){ui("option",select,t).value=v}
 select.onchange=()=>change(select.value);return select
}
function kernelView(s,panel,n,v){
 const input=nodes.get(n.parents[0]),hin=axisSize(input,"H"),win=axisSize(input,"W"),hout=axisSize(n,"H"),wout=axisSize(n,"W");
 const [kh,kw]=v.kernel,[sh,sw]=v.stride,[dh,dw]=v.dilation,[pt,pl,pb,pr]=v.pad;
 let row=0,col=0;const effective=[dh*(kh-1)+1,dw*(kw-1)+1];
 labFacts(panel,[["空間 Filter",pairText(v.kernel)],["Stride / Dilation",pairText(v.stride)+" / "+pairText(v.dilation)],["Padding 上左下右",v.pad.join(" / ")+" · "+v.paddingMode],
 ...(v.weight?[["單一 Filter · I/group × KH × KW",pairText(v.weight.slice(1))],["Filter 數 / 權重形狀",v.weight[0]+" 組　·　"+pairText(v.weight)],["邏輯 / 實體輸入通道",axisSize(input,"C")+" / "+v.weight[1]*v.groups+"　·　groups "+v.groups],["權重 / bias",(v.dtype||v.bits+" bit")+"　·　"+v.weight.reduce((a,b)=>a*b,1).toLocaleString()+" 個權重 / "+(v.bias?v.weight[0]:0)+" 個 bias"]]:[]),["有效視窗",pairText(effective)],["空間輸入 → 輸出",pairText([hin,win])+" → "+pairText([hout,wout])]]);
 const numeric=[hin,win,hout,wout].every(Number.isInteger);
 if(numeric){labRange(panel,"輸出 h",0,hout-1,1,row,i=>{row=i;paint()});labRange(panel,"輸出 w",0,wout-1,1,col,i=>{col=i;paint()})}
 const report=part(panel,"p","lab-report");report.dataset.readout="window";
 function paint(){
  s.replaceChildren();const r0=row*sh-pt,c0=col*sw-pl;
  const sample=span=>Array.from({length:Math.min(25,span)},(_,i)=>Math.round(i*(span-1)/(Math.min(25,span)-1)));
  const rows=sample(effective[0]+2),cols=sample(effective[1]+2),spanH=rows.length,spanW=cols.length,cell=Math.min(27,154/spanH,340/spanW),left=210-spanW*cell/2,top=118-spanH*cell/2;
  labText(s,16,20,pairText(v.kernel)+" Input Window（輸入視窗）",{color:labColors.muted});labText(s,405,20,"H ↓   W →",{anchor:"end",color:labColors.blue});
  const validTaps=(origin,spacing,count,extent)=>Math.max(0,Math.min(count-1,Math.floor((extent-1-origin)/spacing))-Math.max(0,Math.ceil(-origin/spacing))+1);
  const valid=numeric?validTaps(r0,dh,kh,hin)*validTaps(c0,dw,kw,win):null;
  for(let j=0;j<spanW;j++)if(spanW<9||j===0||j===spanW-1)labText(s,left+(j+.5)*cell,top-5,String(c0+cols[j]-1),{anchor:"middle",size:9,color:labColors.muted});
  for(let i=0;i<spanH;i++)if(spanH<9||i===0||i===spanH-1)labText(s,left-6,top+(i+.6)*cell,String(r0+rows[i]-1),{anchor:"end",size:9,color:labColors.muted});
  for(let a=0;a<spanH;a++)for(let b=0;b<spanW;b++){
   const h=r0+rows[a]-1,w=c0+cols[b]-1,pad=h<0||w<0||(Number.isInteger(hin)&&h>=hin)||(Number.isInteger(win)&&w>=win);
   const tap=a>0&&b>0&&a<spanH-1&&b<spanW-1&&(rows[a]-1)%dh===0&&(cols[b]-1)%dw===0;
   el("rect",s,{x:left+b*cell+.5,y:top+a*cell+.5,width:Math.max(.5,cell-1.4),height:Math.max(.5,cell-1.4),rx:1.5,
    fill:tap?(pad?"#523e39":"#3aab96"):pad?"#202b39":"#23384a",stroke:tap?(pad?labColors.amber:labColors.green):"#334657","stroke-width":tap?1.1:.6,"data-tap":tap?1:0,"data-padding":pad?1:0});
  }
  labText(s,16,217,"■ Samples（有效取樣）",{color:labColors.green});labText(s,195,217,"■ Padding（邊界填補）",{color:labColors.amber});
  report.textContent=numeric?"輸出 ["+row+", "+col+"]　→　輸入起點 ["+r0+", "+c0+"]。"+valid+" 個有效位置、"+(kh*kw-valid)+" 個填補位置。":"動態尺寸。圖示為輸出原點的局部視窗，完整邊界依執行形狀決定。";
  if(rows.length<effective[0]+2||cols.length<effective[1]+2)report.append(" 大視窗採樣顯示，統計涵蓋全部取樣點。");
 }
 paint()
}
function erfApprox(x){
 const t=1/(1+.3275911*Math.abs(x));
 return Math.sign(x)*(1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-.284496736)*t+.254829592)*t*Math.exp(-x*x))
}
const activationMethods={
 relu:{f:x=>Math.max(0,x),formula:"max(0, x)"},leaky_relu:{f:(x,v)=>Math.max(x,0)+v.slope*Math.min(x,0),formula:"max(x,0) + α min(x,0)"},
 sigmoid:{f:x=>1/(1+Math.exp(-x)),formula:"1 / (1 + exp(−x))"},tanh:{f:Math.tanh,formula:"tanh(x)"},
 silu:{f:x=>x/(1+Math.exp(-x)),formula:"x · sigmoid(x)"},gelu:{f:x=>.5*x*(1+erfApprox(x/Math.SQRT2)),formula:"x · Φ(x)"},gelu_tanh:{f:x=>.5*x*(1+Math.tanh(Math.sqrt(2/Math.PI)*(x+.044715*x*x*x))),formula:"GELU · tanh approximation"}
};
function activationView(s,panel,n,v){
 const spike=v.kind==="spike",a=activationMethods[v.fn];let polarity=1,x=0;
 const bound=spike?Math.max(v.positive,v.negative)+1:4;
 const f=t=>spike?Math.min(polarity===1?v.positive:v.negative,Math.max(0,Math.floor(polarity*t+.5))):a.f(t,v);
 const ymin=spike?-.45:Math.min(-.45,...Array.from({length:65},(_,i)=>f(-bound+2*bound*i/64)))-.1;
 const ymax=spike?bound:Math.max(1,f(bound))+.45;
 if(spike){
  labFacts(panel,[["正 / 負脈衝上限",v.positive+" / "+v.negative],["輸入座標","z = a₂ / (2 · Th)，依所選通道與極性正規化"],["整數門檻 Th⁺ 範圍",v.thPos.join(" … ")],["整數門檻 Th⁻ 範圍",v.thNeg.join(" … ")]]);
  labSelect(panel,"極性",[[1,"正脈衝 q⁺"],[-1,"負脈衝 q⁻"]],val=>{polarity=Number(val);paint()})
 }else labFacts(panel,[["啟動函數",v.fn],["運算式",a.formula],...(v.fn==="leaky_relu"?[["負半軸斜率",v.slope]]:[]),["維度","啟動函數對送入的每個元素獨立計算"]]);
 labRange(panel,spike?"正規化輸入 z":"函數輸入 x",-bound,bound,.05,x,val=>{x=val;paint()});const report=part(panel,"p","lab-report");report.dataset.readout="activation";
 function paint(){
  s.replaceChildren();const X=t=>45+(t+bound)*340/(2*bound),Y=t=>183-(t-ymin)*141/(ymax-ymin);
  labText(s,16,20,spike?"正規化門檻響應":"啟動函數響應",{color:labColors.muted});
  labRule(s,43,Y(0),396,Y(0));labRule(s,X(0),34,X(0),190);
  const topTick=spike?(polarity===1?v.positive:v.negative):Number(Math.max(f(bound),1).toFixed(2));
  for(const t of [0,topTick]){labRule(s,X(0)-3,Y(t),X(0)+3,Y(t));labText(s,X(0)-7,Y(t)-3,String(t),{anchor:"end",size:10,color:labColors.muted})}
  const pts=[];if(spike){pts.push([X(-bound),Y(f(-bound))]);for(let t=-bound+.5;t<bound;t++){pts.push([X(t),Y(f(t-.001))],[X(t),Y(f(t+.001))])}pts.push([X(bound),Y(f(bound))])}
  else for(let i=0;i<=180;i++){const t=-bound+2*bound*i/180;pts.push([X(t),Y(f(t))])}
  el("polyline",s,{points:pts.map(p=>p.join(",")).join(" "),stroke:labColors.green,"stroke-width":2.7,fill:"none"});
  labRule(s,X(x),Y(0),X(x),Y(f(x)),labColors.violet);el("circle",s,{cx:X(x),cy:Y(f(x)),r:5,fill:labColors.amber});
  for(const t of [-bound,0,bound])labText(s,X(t),210,String(t),{anchor:"middle",color:labColors.muted});
  labText(s,398,210,spike?"z":"x");labText(s,X(0)+8,45,spike?"q":"y");
  report.textContent=(spike?"z":"x")+" = "+x.toFixed(2)+"　→　"+(spike?(polarity===1?"q⁺":"q⁻"):"y")+" = "+Number(f(x).toFixed(4))+"　（函數示意）";
  formulaExample(report.textContent);
 }
 paint()
}
function softmaxView(s,panel,n,v){
 const logits=[...v.logits];let i=0;
 labFacts(panel,[["歸一化維度",v.axis],["輸入來源",v.provenance],["運算式","pᵢ = exp(zᵢ − max z) / Σ exp(zⱼ − max z)"]]);
 const adjust=labRange(panel,"測試 logit",Math.min(-5,...logits),Math.max(5,...logits),.05,logits[0],x=>{logits[i]=x;paint()});
 labSelect(panel,"元素",logits.map((_,j)=>[j,String(j)]),val=>{i=Number(val);adjust.value=logits[i];adjust.nextElementSibling.value=logits[i];paint()});
 const report=part(panel,"p","lab-report");function paint(){s.replaceChildren();const max=Math.max(...logits),ex=logits.map(x=>Math.exp(x-max)),sum=ex.reduce((a,b)=>a+b,0),p=ex.map(x=>x/sum);
 labText(s,14,22,"Probability（機率分布） · Axis "+v.axis,{color:labColors.muted});const gap=340/p.length;
 p.forEach((a,j)=>{el("rect",s,{x:42+j*gap,y:184-a*144,width:Math.max(.8,gap*.7),height:a*144,fill:j===i?labColors.green:labColors.blue});if(p.length<=12)labText(s,42+j*gap,208,String(j),{size:11})});
 report.textContent="p["+i+"] = "+p[i].toFixed(4)+"　·　Σp = "+p.reduce((a,b)=>a+b,0).toFixed(4);formulaExample(report.textContent)}paint()
}
function attentionView(s,panel,n,v){
 const mask={none:"Unmasked（無遮罩）",causal:"Causal Mask（因果遮罩，左上對齊）",explicit:"Explicit Mask（顯式布林遮罩）"}[v.mask],kv=v.kvHeads??v.heads;
 const sample=v.weights?.[0]||v.visible,nq=Math.min(8,sample?.length??(Number.isInteger(v.tq)?v.tq:8)),nk=Math.min(8,sample?.[0]?.length??(Number.isInteger(v.tk)?v.tk:8));let head=0,q=0;
 labFacts(panel,[["Query / KV 頭數",v.heads+" / "+kv],["每頭 QK / V 寬度",v.dk+" / "+v.dv],...(v.sourceIds?[["Q / K / V 來源",v.sourceIds.map(id=>"#"+id).join(" / ")]]:[]),["Q · 分頭後",pairText(["B",v.heads,v.tq,v.dk])],["K / V · 分頭後",pairText(["B",kv,v.tk,v.dk])+" / "+pairText(["B",kv,v.tk,v.dv])],["分數矩陣",pairText(["B",v.heads,v.tq,v.tk])],["遮罩 / Softmax 軸",mask+" / Key"],["分數縮放",v.scale===undefined?"1 / √"+v.dk:String(v.scale)]]);
 labRange(panel,"Head 索引",0,v.heads-1,1,0,i=>{head=i;paint()});labRange(panel,"示意 Query 位置",0,nq-1,1,0,i=>{q=i;paint()});
 const report=part(panel,"p","lab-report");report.dataset.readout="attention";
 function paint(){const kvHead=Math.floor(head/(v.heads/kv));
 if(v.weights&&sceneSignals.get(v)?.head!==head)setSceneSignal(n,v,{head});
 s.replaceChildren();labText(s,16,21,v.weights?"Attention Weights（注意力權重）":"Visible Keys（可見鍵）",{color:labColors.muted});const cell=Math.min(22,145/nq,244/nk),x=211-nk*cell/2,y=121-nq*cell/2;
 for(let i=0;i<nq;i++)for(let j=0;j<nk;j++){const allowed=v.mask==="explicit"?v.visible[i][j]:v.mask==="none"||j<=i,weight=v.weights?.[head][i][j];
 const pixel=el("rect",s,{x:x+j*cell,y:y+i*cell,width:cell-2,height:cell-2,rx:2,fill:!allowed?"#17202d":weight!==undefined?labColors.violet:i===q?"#957ed8":"#36475d","fill-opacity":allowed&&weight!==undefined?.12+.88*weight:1,stroke:allowed&&i===q?labColors.violet:"#344253","stroke-width":.6,"data-allowed":allowed?1:0,"data-row":i});if(weight!==undefined)el("title",pixel,{},"Q "+i+" / K "+j+" = "+weight)}
 const token=(x,y,k)=>{el("rect",s,{x,y,width:55,height:24,rx:4,fill:"#23384c",stroke:"#66849a"});labText(s,x+27,y+17,k,{anchor:"middle",size:12})};
 token(14,66,"Q["+head+"]");token(14,115,"K["+kvHead+"]");labRule(s,70,78,x-17,95,labColors.blue);labRule(s,70,127,x-17,105,labColors.blue);
 token(345,141,"V["+kvHead+"]");labRule(s,x+nk*cell+2,91,332,98,labColors.violet);labRule(s,372,140,372,114,labColors.blue);labText(s,372,107,"A["+head+"] · V["+kvHead+"]",{anchor:"middle",size:12,color:labColors.green});
 labText(s,x-8,y+(q+.65)*cell,"q"+q,{anchor:"end",color:labColors.violet});labText(s,211,210,"Key →",{anchor:"middle",color:labColors.muted});
 const access=v.mask==="none"?"All "+v.tk+" Keys":v.mask==="causal"?"Visible Keys: j ≤ "+q:"Visible Keys: "+v.visible[q].flatMap((ok,i)=>ok?[i]:[]).join(", ");
 putTerm(report,"Q head "+head+" → KV head "+Math.floor(head/(v.heads/kv))+" · q="+q+" · "+access+" · "+nq+" × "+nk+(v.weights?" · Attention Weights（注意力權重） · "+v.provenance:" · Mask Visibility（遮罩可見性）"));
 if(v.weights){const row=v.weights[head][q],max=row.reduce((best,x)=>Math.max(best,x),0),j=row.indexOf(max);formulaExample("Q["+head+"] → KV["+Math.floor(head/(v.heads/kv))+"] · A["+q+", "+j+"] = "+qfmt(max)+" · Σ A["+q+", :] = "+qfmt(row.reduce((a,b)=>a+b,0)))}
 }paint()
}
function ffnView(s,panel,n,v){
 const chain=v.path.map(id=>nodes.get(id)),first=nodes.get(chain[0].parents[0]),width=t=>axisSize(t,v.axis);
 const bands=[first,...chain],max=Math.max(...bands.map(width)),gap=Math.min(41,151/bands.length);
 labText(s,16,20,"每個 token 的特徵寬度",{color:labColors.muted});
 bands.forEach((t,i)=>{const y=46+i*gap,w=205*width(t)/max,full=termName(i?t.label:"輸入"),[name,gloss]=full.split("（");
  const label=labText(s,10,y+11,name,{size:12});label.textContent=name;
  if(label.getComputedTextLength()>98){label.setAttribute("textLength",98);label.setAttribute("lengthAdjust","spacingAndGlyphs")}
  if(gloss)labText(s,10,y+23,"（"+gloss,{size:10,color:labColors.muted});
  el("rect",s,{x:115,y,width:w,height:17,rx:3,fill:i===1?"#9c8de0":"#63bfae"});labText(s,123+w,y+13,String(width(t)),{size:12})});
 labFacts(panel,[["維度軸",v.axis],["寬度變化",bands.map(width).join(" → ")],["最大展寬",(max/width(first)).toFixed(2)+"×"],["計算粒度","各 token 獨立運算"]]);
 const links=part(panel,"div","family-links");for(const t of chain){const b=ui("button",links,t.label+(t.id===n.id?"":" ↗"));b.disabled=t.id===n.id;b.onclick=()=>selectNode(t.id,"operator",true)}
}
function graphGlyph(g,graph,col){
 const p=graph.positions.map(([x,y])=>[(x-.5)*67,(y-.5)*55]);
 graph.edges.forEach(([a,b])=>labRule(g,...p[a],...p[b],col));
 for(const [cx,cy] of p)el("circle",g,{cx,cy,r:4.6,fill:"#1c3546",stroke:col,"stroke-width":1.6})
}
function graphView(s,panel,n,v){
 const graph=M.graphs[v.graph],pts=graph.positions,labels=graph.labels;let target=v.initial??0;
 const edgeSet=new Set(graph.edges.map(([a,b])=>a+","+b));
 const select=labSelect(panel,"目標節點",labels.map((l,i)=>[i,l]),val=>{target=Number(val);paint()});select.value=target;
 labFacts(panel,[["節點 / 有向邊",labels.length+" / "+graph.edges.length],["訊息方向","source → target"],["鄰居聚合",v.reduce],["更新規則",v.update]]);
 const report=part(panel,"p","lab-report");report.dataset.readout="graph";const trace=part(panel,"p","lab-report");
 function paint(){s.replaceChildren();labText(s,16,20,"傳入目標節點的訊息",{color:labColors.muted});
 const pos=pts.map(([x,y])=>[48+315*x,47+148*y]);
 for(const [i,j] of graph.edges){const [x,y]=pos[i],[u,w]=pos[j],color=j===target?labColors.green:"#51697c";if(i===j){el("path",s,{d:"M"+(x-8)+" "+(y-8)+" c-20,-28 36,-28 17,0",stroke:color,fill:"none"});continue}
 const dx=u-x,dy=w-y,dist=Math.hypot(dx,dy),a=dx/dist,b=dy/dist;
 const bend=edgeSet.has(j+","+i)?19:0,cx=(x+u)/2-b*bend,cy=(y+w)/2+a*bend;
 const ds=Math.hypot(cx-x,cy-y),dt=Math.hypot(u-cx,w-cy),ax=(u-cx)/dt,ay=(w-cy)/dt,tx=u-15*ax,ty=w-15*ay;
 el("path",s,{d:"M"+(x+14*(cx-x)/ds)+" "+(y+14*(cy-y)/ds)+" Q"+cx+" "+cy+" "+tx+" "+ty,fill:"none",stroke:color,"stroke-width":j===target?2:1.3});
 el("polygon",s,{points:[[tx,ty],[tx-7*ax+3*ay,ty-7*ay-3*ax],[tx-7*ax-3*ay,ty-7*ay+3*ax]].map(p=>p.join(",")).join(" "),fill:color})}
 const incoming=graph.edges.filter(e=>e[1]===target).map(e=>e[0]);
 pos.forEach(([x,y],i)=>{const g=el("g",s,{tabindex:0,role:"button","aria-label":"目標 "+labels[i],style:"cursor:pointer"});el("circle",g,{cx:x,cy:y,r:13,fill:i===target?"#7964bb":incoming.includes(i)?"#206654":"#263747",stroke:i===target?labColors.violet:incoming.includes(i)?labColors.green:"#7d91a2","stroke-width":1.8});labText(g,x,y+4,labels[i],{anchor:"middle",size:12,bold:true});const pick=()=>{target=i;select.value=i;paint()};g.onclick=pick;g.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();pick()}}});
 report.textContent=labels[target]+" ← "+(incoming.map(i=>labels[i]).join(", ")||"無傳入鄰居");trace.textContent=v.aggregate&&v.output?"聚合 = ["+v.aggregate[target].join(", ")+"]　→　輸出 = ["+v.output[target].join(", ")+"]":"";
 if(trace.textContent)formulaExample(report.textContent+" · "+trace.textContent);
 }paint()
}
function pipelineView(s,panel,n,v){
 const chain=v.stages;s.setAttribute("viewBox","0 0 420 "+Math.max(175,chain.length*55+24));
 chain.forEach((st,i)=>{const y=12+i*55;el("rect",s,{x:22,y,width:374,height:42,rx:6,fill:"#192c3b",stroke:"#486d75"});labText(s,35,y+16,st[0],{color:labColors.green,bold:true});labText(s,35,y+32,st[1],{size:11});if(i<chain.length-1)labRule(s,210,y+42,210,y+55,labColors.green)});
 labFacts(panel,v.facts);if(v.note)part(panel,"p","lab-report",v.note)
}
function lifTrace(v){
 let mem=v.initial;
 return v.drive.map(i=>{const pre=v.decay*mem+i,fire=Number(pre>=v.threshold);mem=fire?(v.reset==="subtract"?pre-v.threshold:v.resetValue):pre;return [pre,fire,mem]});
}
function lifView(s,panel,n,v){
 let step=0;const trace=lifTrace(v);
 labFacts(panel,[["時間步數",trace.length],["衰減 / 門檻",v.decay+" / "+v.threshold],["重設",v.reset==="subtract"?"扣除門檻":"固定為 "+v.resetValue],["輸入來源",v.provenance]]);
 labRange(panel,"時間 t",0,trace.length-1,1,0,i=>{step=i;paint()});const report=part(panel,"p","lab-report");
 function paint(){s.replaceChildren();const lo=Math.min(0,...trace.map(r=>r[0])),hi=Math.max(v.threshold,...trace.map(r=>r[0]),lo+1),x=i=>45+325*i/Math.max(trace.length-1,1),y=u=>160-110*(u-lo)/(hi-lo);
 labText(s,16,20,"放電前膜電位 / 時間",{color:labColors.muted});labRule(s,40,y(v.threshold),388,y(v.threshold),labColors.amber);el("polyline",s,{points:trace.map((r,i)=>[x(i),y(r[0])].join(",")).join(" "),fill:"none",stroke:labColors.green,"stroke-width":2});trace.forEach((r,i)=>{if(r[1])labRule(s,x(i),192,x(i),176,labColors.violet)});el("circle",s,{cx:x(step),cy:y(trace[step][0]),r:4,fill:"#fff"});labText(s,40,215,"放電事件",{color:labColors.violet});report.textContent="t="+step+"　I="+v.drive[step]+"　Vpre="+Number(trace[step][0].toFixed(4))+"　spike="+trace[step][1]+"　Vpost="+Number(trace[step][2].toFixed(4));formulaExample(report.textContent)}
 paint()
}
const viewRenderers={quantization:quantView,kv_cache:cacheView,kernel:kernelView,activation:activationView,softmax:softmaxView,spike:activationView,attention:attentionView,ffn:ffnView,graph:graphView,pipeline:pipelineView,lif:lifView};
function operatorViews(host,n){
 if(!n.views?.length)return;
 const area=part(host,"section","family-view"),tabs=part(area,"div","family-tabs"),box=part(area,"div","family-body");
 function choose(i){const v=n.views[i];box.replaceChildren();[...tabs.children].forEach((b,j)=>b.setAttribute("aria-pressed",String(i===j)));const fig=part(box,"div","family-figure"),panel=part(box,"div","family-details");const s=el("svg",fig,{role:"img","aria-label":laboratoryNames[v.kind],viewBox:"0 0 420 235"});box.dataset.kind=v.kind;displayFormula(operatorFormula(n,v,selectedStep));viewRenderers[v.kind](s,panel,n,v)}
 n.views.forEach((v,i)=>{const b=ui("button",tabs,v.title||laboratoryNames[v.kind]);b.dataset.kind=v.kind;b.onclick=()=>choose(i)});choose(0)
}
