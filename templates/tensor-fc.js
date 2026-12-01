// W is stored [O,I]. The displayed right operand is Wᵀ [I,O].
function drawFCMatrix(host,{x,weight,bias,output}){
 const rows=x.length,inputs=x[0].length,outputs=weight.length;
 const tones=["#bfa6ff","#ffc187","#89d9ff","#e9a9cc"];
 const tone=o=>tones[o%tones.length];
 const number=v=>Number.isInteger(v)?String(v):String(Number(v.toPrecision(6)));
 const board=part(host,"div","fc-board"),audit=part(host,"div","fc-products");
 const axis=(figure,text)=>part(figure,"figcaption","fc-axis",text);
 function matrix(kind,symbol,label,h,w,at){
  const figure=part(board,"figure","fc-matrix fc-"+kind);figure.dataset.matrix=kind;
  const caption=part(figure,"div","fc-title");part(caption,"b","",symbol);part(caption,"span","",label);
  part(figure,"div","fc-dim",h+" × "+w);
  const surface=part(figure,"div","fc-grid");
  const large=h>24||w>24;
  if(large){
   const canvas=part(surface,"canvas","fc-heat");canvas.width=w;canvas.height=h;
   canvas.setAttribute("role","img");canvas.setAttribute("aria-label",symbol+" "+h+" × "+w+" 完整矩陣熱圖");
   const ctx=canvas.getContext("2d"),pixels=ctx.createImageData(w,h);let max=1;
   for(let r=0;r<h;r++)for(let c=0;c<w;c++)max=Math.max(max,Math.abs(at(r,c)));
   for(let r=0;r<h;r++)for(let c=0;c<w;c++){
    const v=at(r,c),bright=Math.round(50+205*Math.abs(v)/max),index=4*(r*w+c);
    pixels.data.set(v<0?[bright,75,110,255]:[55,bright,170,255],index);
   }
   ctx.putImageData(pixels,0,0);
   const band=part(surface,"div","fc-band");band.hidden=kind==="weight";
   axis(figure,kind==="weight"?"↓ Input feature · → Output":"↓ Batch · → "+(kind==="x"?"Input feature":"Output"));
   const pending=kind==="y"?part(surface,"div","fc-pending"):null;
   return row=>{band.style.top=(100*row/h)+"%";band.style.height=(100/h)+"%";if(pending)pending.style.top=(100*(row+1)/h)+"%"};
  }
  const table=part(surface,"table","");table.setAttribute("aria-label",symbol+" "+h+" × "+w);
  const head=ui("tr",ui("thead",table));ui("th",head,"");
  for(let c=0;c<w;c++){
   const item=ui("th",head,String(c));item.scope="col";if(kind!=="x")item.style.setProperty("--col",tone(c));
  }
  const body=ui("tbody",table),lines=[];
  for(let r=0;r<h;r++){
   const tr=ui("tr",body);lines.push(tr);const index=ui("th",tr,String(r));index.scope="row";
   for(let c=0;c<w;c++){const cell=ui("td",tr,number(at(r,c)));cell.dataset.value=at(r,c);if(kind!=="x")cell.style.setProperty("--col",tone(c))}
  }
  axis(figure,kind==="weight"?"↓ Input feature · → Output":"↓ Batch · → "+(kind==="x"?"Input feature":"Output"));
  return row=>lines.forEach((line,i)=>{line.dataset.state=kind==="weight"?"column":i===row?"active":i<row?"done":"pending"});
 }
 const activateX=matrix("x","X","Activation（輸入）",rows,inputs,(r,c)=>x[r][c]);
 part(board,"span","fc-sign","×");
 const activateW=matrix("weight","Wᵀ","Weight（轉置權重）",inputs,outputs,(r,c)=>weight[c][r]);
 part(board,"span","fc-sign fc-equals","+ b =");
 const activateY=matrix("y","Y","Output（輸出）",rows,outputs,(r,c)=>output[r][c]);
 const biasLine=part(board.querySelector(".fc-weight"),"div","fc-bias","b = ["+bias.map(number).join(", ")+"]");
 biasLine.title="每一列共用的輸出偏置";
 const equations=part(audit,outputs>8?"details":"div","fc-equations");
 if(outputs>8)ui("summary",equations,"展開 "+outputs+" 個輸出欄的數值");
 const lines=part(equations,"div","fc-lines");
 return row=>{
  activateX(row);activateW(row);activateY(row);lines.replaceChildren();
  for(let o=0;o<outputs;o++){
   const p=part(lines,"div","fc-dot");p.style.setProperty("--col",tone(o));
   part(p,"b","","Y["+row+", "+o+"]");
   const terms=x[row].map((v,i)=>v*weight[o][i]);
   const dot=terms.reduce((a,b)=>a+b,0);
   const label=part(p,"span","",inputs<=16?"Σ ["+terms.map(number).join(", ")+"]":inputs+" 項乘積和 = "+number(dot));
   label.title="X["+row+", :] · Wᵀ[:, "+o+"]";
   part(p,"strong","","+ ("+number(bias[o])+") = "+number(output[row][o]));
  }
  board.classList.remove("fc-write");void board.offsetWidth;board.classList.add("fc-write");
 };
}
