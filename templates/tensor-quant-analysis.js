// All comparisons use the supplied matrix. Keep complete results only for the selected method.
const schemeShort={tensor8:"INT8 · tensor",channel8:"INT8 · channel",affine8:"UINT8 · affine",group4:"INT4 · group",nf4:"NF4",affine4:"UINT4 · group",fp4:"FP4 E2M1",ternary:"Ternary"};
function quantDiagnostics(panel,v,selectScheme){
 const area=part(panel.parentElement,"section","quant-analysis");
 ui("h3",area,"Quantization Diagnostics（量化分析）");
 const grid=part(area,"div","diagnostic-grid");
 function figure(title,caption){
  const fig=part(grid,"figure","diagnostic-figure");ui("h4",fig,title);
  const svg=el("svg",fig,{viewBox:"0 0 340 162",role:"img","aria-label":title});
  ui("figcaption",fig,caption);return svg;
 }
 const hist=figure("Weight Distribution（權重分布）","X 為權重值；Y 為筆數。共用分箱比較原始值與還原值。");
 const errs=figure("Channel RMSE（逐通道均方根誤差）","RMSE[o] = √(meanᵢ[(ŵ[o,i] − w[o,i])²])。沿輸入維度計算，顯示誤差最大的六個輸出通道。");
 const compare=part(area,"div","scheme-compare");ui("h4",compare,"Error & Storage（誤差與空間）");
 const legend=part(compare,"p","chart-key");ui("span",legend,"Codes（碼值）");ui("span",legend,"Metadata（比例與零點）");
 ui("p",compare,"MSE = Σ(ŵ − w)² / N。選擇方法可同步比較整張矩陣的平均誤差和打包容量。").className="chart-key";
 const table=ui("table",compare),header=ui("tr",ui("thead",table));
 for(const name of ["Method（方法）","Packed Size（打包容量）","MSE（均方誤差）"])ui("th",header,name).scope="col";
 const body=ui("tbody",table),summaries={};
 for(const [id,name] of Object.entries(schemeShort)){
  const q=quantizeMatrix(v.weights,id,v.groupSize,id===v.scheme?v:{});
  summaries[id]={size:q.payload+q.metadata,codes:q.payload,meta:q.metadata,mse:q.mse};
 }
 const maxSize=Math.max(...Object.values(summaries).map(q=>q.size)),rows={};
 for(const [id,q] of Object.entries(summaries)){
  const row=ui("tr",body);row.dataset.scheme=id;const button=ui("button",ui("td",row),schemeShort[id]);button.type="button";button.onclick=()=>selectScheme(id);
  const storage=ui("td",row),bar=part(storage,"span","byte-bar");bar.style.width=(100*q.size/maxSize)+"%";
  const payload=ui("i",bar);payload.style.width=(100*q.codes/q.size)+"%";ui("i",bar);
  const count=ui("small",storage,q.codes+" + "+q.meta+" = "+q.size+" B");count.title="Codes + Metadata";
  ui("td",row,qfmt(q.mse));rows[id]=button;
 }
 const point=(svg,x,y,value,align="start",color="#bcc0c8")=>labText(svg,x,y,String(value),{size:11,anchor:align,color});
 function update(result,id){
  Object.entries(rows).forEach(([key,button])=>button.setAttribute("aria-pressed",String(key===id)));
  hist.replaceChildren();errs.replaceChildren();
  const N=10,original=Array(N).fill(0),decoded=Array(N).fill(0);
  let lo=Infinity,hi=-Infinity;
  for(const q of result.cells){lo=Math.min(lo,q.x,q.recon);hi=Math.max(hi,q.x,q.recon)}
  if(lo===hi){const step=Math.abs(lo)*.05||1;lo-=step;hi+=step}
  const bin=x=>Math.min(N-1,Math.floor((x-lo)/(hi-lo)*N));
  for(const q of result.cells){original[bin(q.x)]++;decoded[bin(q.recon)]++}
  const peak=Math.max(...original,...decoded),plotX=35,base=129,dx=29;
  for(const n of [0,peak]){const y=base-n/peak*85;labRule(hist,plotX,y,325,y,"#414548");point(hist,26,y+4,n,"end")}
  for(let i=0;i<N;i++){
   const x=plotX+i*dx,range=qfmt(lo+i*(hi-lo)/N)+" … "+qfmt(lo+(i+1)*(hi-lo)/N);
   for(const [j,count] of [original[i],decoded[i]].entries()){
    const h=count/peak*85,r=el("rect",hist,{x:x+2+j*12,y:base-h,width:10,height:h,rx:1,fill:j?"#dca3ff":"#6ee8cb","data-series":j?"recon":"original","data-count":count});
    el("title",r,{},range+" · "+count);
   }
  }
  point(hist,34,18,"FP32","start","#6ee8cb");point(hist,107,18,"Reconstructed","start","#dca3ff");
  point(hist,35,150,qfmt(lo));point(hist,325,150,qfmt(hi),"end");
  const cols=v.weights[0].length;
  const errors=v.weights.map((_,r)=>{
   let sum=0;for(let c=0;c<cols;c++)sum+=result.cells[r*cols+c].error**2;
   return {r,value:Math.sqrt(sum/cols)};
  }).sort((a,b)=>b.value-a.value||a.r-b.r).slice(0,6);
  const max=errors[0].value,step=Math.min(25,121/errors.length);
  errors.forEach(({r,value},i)=>{
   const y=15+i*step;point(errs,4,y+10,"O["+r+"]");el("rect",errs,{x:54,y,width:174,height:10,rx:2,fill:"#32353a"});
   const bar=el("rect",errs,{x:54,y,width:max?174*value/max:0,height:10,rx:2,fill:i===0?"#e3ae78":"#a698d5","data-channel":r,"data-rmse":value});
   el("title",bar,{},"O["+r+"] · RMSE "+qfmt(value));point(errs,242,y+10,qfmt(value));
  });
  point(errs,54,150,"0");point(errs,228,150,qfmt(max),"end");
 }
 return update;
}
