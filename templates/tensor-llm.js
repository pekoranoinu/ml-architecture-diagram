const quantSchemes={
 tensor8:"INT8 Symmetric · Per Tensor（整張量對稱）",channel8:"INT8 Symmetric · Per Channel（逐輸出通道）",
 affine8:"UINT8 Affine · Per Tensor（整張量非對稱）",group4:"INT4 Symmetric · Group-wise（分組對稱）",
 nf4:"NF4 Codebook · Block-wise（區塊查表）",affine4:"UINT4 Affine · Group-wise（分組非對稱）",
 fp4:"FP4 E2M1 · Block-wise（區塊浮點）",ternary:"Ternary AbsMean · Per Tensor（三值平均絕對值）"
};
const nf4Levels=[-1,-.6961928009986877,-.5250730514526367,-.39491748809814453,-.28444138169288635,-.18477343022823334,-.09105003625154495,0,.07958029955625534,.16093020141124725,.24611230194568634,.33791524171829224,.44070982933044434,.5626170039176941,.7229568362236023,1];
const fp4Magnitudes=[0,.5,1,1.5,2,3,4,6];
const quantBits={tensor8:8,channel8:8,affine8:8,group4:4,nf4:4,affine4:4,fp4:4,ternary:2};
function nearestEven(x){const lo=Math.floor(x),fraction=x-lo;return fraction===.5?(lo%2===0?lo:lo+1):Math.round(x)}
function nearestLevel(x,levels,tiesToEven){
 let best=0,dist=Math.abs(x-levels[0]);
 for(let k=1;k<levels.length;k++){
  const next=Math.abs(x-levels[k]);
  if(next<dist||(tiesToEven&&next===dist&&k%2===0)){best=k;dist=next}
 }
 return best;
}
function quantizeMatrix(matrix,scheme,groupSize,stored={}){
 const rows=matrix.length,cols=matrix[0].length,flat=matrix.flat(),bits=quantBits[scheme];
 const grouped=bits===4,affine=scheme==="affine8"||scheme==="affine4";
 const span=grouped?groupSize:scheme==="channel8"?cols:flat.length;
 const limit=affine?2**bits-1:scheme==="ternary"?1:2**(bits-1)-1;
 const cells=[],blocks=[];let totalError=0,maxError=0;
 for(let start=0;start<flat.length;start+=grouped?cols:flat.length){
  const stop=grouped?start+cols:flat.length;
  for(let i=start;i<stop;i+=span){
   const values=flat.slice(i,Math.min(i+span,stop)),low=values.reduce((a,x)=>Math.min(a,x),0),high=values.reduce((a,x)=>Math.max(a,x),0),amax=Math.max(-low,high);
   let estimated;
   if(scheme==="nf4")estimated=amax;
   else if(scheme==="fp4")estimated=amax/6;
   else if(scheme==="ternary")estimated=values.reduce((sum,x)=>sum+Math.abs(x),0)/values.length;
   else estimated=((affine?high-low:amax)/limit)||1;
   const group=blocks.length,scale=stored.scales?.[group]??Math.fround(estimated);
   const zp=stored.zeroPoints?.[group]??(affine?Math.max(0,Math.min(limit,nearestEven(-low/scale))):0);
   blocks.push({start:i,count:values.length,scale,zp});
   for(const x of values){
    let code,recon;
    if(scheme==="nf4"){
     code=nearestLevel(scale?x/scale:0,nf4Levels,false);recon=nf4Levels[code]*scale;
    }else if(scheme==="fp4"){
     const magnitude=nearestLevel(scale?Math.min(6,Math.abs(x)/scale):0,fp4Magnitudes,true);
     const negative=x<0||Object.is(x,-0);code=(negative?8:0)+magnitude;recon=(negative?-1:1)*fp4Magnitudes[magnitude]*scale;
    }else{
     const normalized=scheme==="ternary"?x/(scale+1e-8):x/scale;
     code=Math.max(affine?0:-limit,Math.min(limit,nearestEven(normalized)+zp));recon=(code-zp)*scale;
    }
    const error=recon-x;totalError+=error*error;maxError=Math.max(maxError,Math.abs(error));
    cells.push({x,code,recon,error,group});
   }
  }
 }
 const payload=Math.ceil(flat.length*bits/8);
 const zeroBytes=affine?Math.ceil(blocks.length*bits/8):0,metadata=blocks.length*4+zeroBytes;
 return {cells,blocks,payload,metadata,mse:totalError/flat.length,maxError};
}
const qfmt=x=>x===0?"0":Number(x.toPrecision(5)).toString();
function quantView(s,panel,n,v){
 const w=v.weights,rows=w.length,cols=w[0].length;let scheme=v.scheme,selected=0,result;
 labFacts(panel,[["Weight Matrix（權重矩陣）",(v.parameter||n.id)+" · O × I = "+rows+" × "+cols],["Model Scheme（模型方案）",quantSchemes[v.scheme]],["Source（數值來源）",v.provenance]]);
 const switcher=labSelect(panel,"Compare Scheme（比較方案）",Object.entries(quantSchemes),value=>{scheme=value;recompute()});switcher.value=scheme;
 const slider=labRange(panel,"Weight Index（權重索引）",0,rows*cols-1,1,0,i=>{selected=i;paint()});
 const metrics=part(panel,"div","quant-metrics");
 function metric(label){const cell=ui("div",metrics);ui("small",cell,label);return ui("b",cell)}
 const mse=metric("MSE（均方誤差）"),maxerr=metric("Max Error（最大誤差）"),bits=metric("Codes（碼值容量）"),meta=metric("Metadata（比例與零點）");
 const report=part(panel,"p","quant-readout");report.dataset.readout="quant";
 const rule=part(panel,"p","lab-report");
 const diagnostics=quantDiagnostics(panel,v,id=>{switcher.value=id;switcher.dispatchEvent(new Event("change"))});
 s.setAttribute("viewBox","0 0 440 253");
 function paint(){
  s.replaceChildren();const cell=result.cells[selected],block=result.blocks[cell.group],r=Math.floor(selected/cols),c=selected%cols;
  const nr=Math.min(8,rows),nc=Math.min(10,cols),r0=Math.min(rows-nr,Math.floor(r/nr)*nr),c0=Math.min(cols-nc,Math.floor(c/nc)*nc);
  const size=Math.min(11,111/nc,100/nr),abs=result.cells.reduce((a,v)=>Math.max(a,Math.abs(v.x)),1e-12);
  for(const [chart,[field,title]] of [["x","FP Weight"],["code","Quantized Code"],["recon","Reconstruction"]].entries()){
   const x0=15+chart*145,y0=55,heading=labText(s,x0,22,title,{size:12,bold:true,color:labColors.blue});
   const gloss=heading.querySelector(".term-gloss");gloss.setAttribute("x",x0);gloss.setAttribute("dy",14);
   for(let i=0;i<nr;i++)for(let j=0;j<nc;j++){
    const index=(r0+i)*cols+c0+j,vv=result.cells[index],bits=quantBits[scheme];
    const intensity=field!=="code"?vv[field]/abs:scheme==="nf4"?nf4Levels[vv.code]:scheme==="fp4"?(vv.code&8?-1:1)*fp4Magnitudes[vv.code&7]/6:scheme==="ternary"?vv.code:scheme.startsWith("affine")?(vv.code-result.blocks[vv.group].zp)/(2**bits-1):vv.code/(2**(bits-1)-1);
    const tile=el("rect",s,{x:x0+j*size,y:y0+i*size,width:size-.65,height:size-.65,rx:1,fill:intensity<0?"#ed9cbd":"#5de2cf","fill-opacity":.18+.82*Math.min(1,Math.abs(intensity)),stroke:index===selected?"#fff":"none","stroke-width":1.5,cursor:"pointer"});
    el("title",tile,{},"["+ (r0+i)+", "+(c0+j)+"] = "+qfmt(vv[field]));tile.onclick=()=>{selected=index;slider.value=index;slider.dispatchEvent(new Event("input"))};
   }
   labText(s,x0,171,qfmt(cell[field]),{size:17,bold:true,color:chart===1?labColors.amber:labColors.green});
  }
  labRule(s,15,188,423,188,"#48526a");labText(s,15,209,"Index ["+r+", "+c+"]   ·   Block "+cell.group+"   ·   Δ "+qfmt(cell.error),{size:12});
  labText(s,15,231,"Rows "+r0+"–"+(r0+nr-1)+"  /  Columns "+c0+"–"+(c0+nc-1),{size:11,color:labColors.muted});
  report.textContent="scale = "+qfmt(block.scale)+"   ·   zero point = "+(scheme.startsWith("affine")?block.zp:"—")+"   ·   "+block.count+" weights / selected domain";
  displayFormula(quantFormula(scheme,v,cell,block,r,c));
  putTerm(rule,"Packed Size（打包容量） = "+result.payload+" B + "+result.metadata+" B · FP32 scale"+(scheme.startsWith("affine")?" + UINT"+quantBits[scheme]+" zero point":"")+" · excludes alignment & shared codebook（不含對齊與共用碼本）");
 }
 function recompute(){result=quantizeMatrix(w,scheme,v.groupSize,scheme===v.scheme?v:{});setSceneSignal(n,v,{scheme,result});mse.textContent=qfmt(result.mse);maxerr.textContent=qfmt(result.maxError);bits.textContent=result.payload+" B";meta.textContent=result.metadata+" B";diagnostics(result,scheme);paint()}
 recompute();
}
function cacheView(s,panel,n,v){
 let step=0;const total=v.prompt+v.decodeSteps;
 labFacts(panel,[["Attention Heads（注意力頭）","Q "+v.queryHeads+"  /  KV "+v.kvHeads],["Cache Layout（快取排列）","B × Hkv × T × Dh"],["Cache Precision（快取精度）",v.dtype+" · "+v.bytes+" B / element"],["Decoder Layers（解碼層數）",v.layers],["Source（來源）",v.provenance]]);
 labRange(panel,"Decode Step（解碼步數）",0,v.decodeSteps,1,0,i=>{step=i;paint()});const report=part(panel,"p","quant-readout");report.dataset.readout="cache";
 function paint(){s.replaceChildren();const len=v.prompt+step,bytes=2*v.batch*v.kvHeads*len*v.headDim*v.bytes*v.layers;
  const visible=Math.min(total,16),start=Math.max(0,len-visible),dx=Math.min(23,317/visible);
  labText(s,17,25,step?"Decode（逐步解碼）":"Prefill（提示填充）",{size:15,bold:true,color:labColors.violet});
  for(const [row,name] of ["Key","Value"].entries()){const y=60+row*48;labText(s,14,y+18,name,{size:12});
   for(let j=0;j<visible&&start+j<total;j++){const t=start+j;el("rect",s,{x:64+j*dx,y,width:dx-2,height:25,rx:3,fill:t>=len?"#243446":t<v.prompt?"#78b8e7":"#69d8ae",stroke:t===len-1?"white":"none"});}
  }
  labText(s,18,176,"T = "+len+"   |   K + V = "+bytes+" B",{size:16,bold:true,color:labColors.green});
  labText(s,18,204,"2 × B × Hkv × T × Dh × bytes × layers",{size:12,color:labColors.muted});
  report.textContent="Q: "+(step?1:v.prompt)+" token(s) · K/V: "+[v.batch,v.kvHeads,len,v.headDim].join(" × ")+" · "+bytes+" B";
  formulaExample("2 × "+[v.batch,v.kvHeads,len,v.headDim,v.bytes,v.layers].join(" × ")+" = "+bytes+" B");
 }paint()
}
