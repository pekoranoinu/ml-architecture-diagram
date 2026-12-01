// CHW storage indices are relative to the start of one head. flat indexes the decoded candidate matrix.
function drawHeadWords(host,{vectors,fieldNames,bits,selected,field=0,expanded=false,onPick}){
 host.replaceChildren();host.classList.add("hw-section");const add=(p,tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;p.append(e);return e};
 const head=add(host,"div","hw-title");add(head,"h4","","Head Tensor（輸出頭數值表）");const status=add(head,"output","");
 const numberOfFields=fieldNames.length,known=Number.isInteger(bits)&&bits>0&&bits<=32;
 const axis=add(host,"p","hw-caption","CHW 以 c = anchor × "+numberOfFields+" + field 排列。N 是解碼矩陣內的候選索引，Element 是本尺度 CHW 的零起始元素位移。"+(known?"每個值是有號 INT"+bits+"，位元從最高位排到最低位，最高位是符號位。":"位元寬度依來源紀錄。"));
 const strip=add(host,"div","hw-strip"),scale=add(host,"p","hw-scale");
 const controls=add(host,"div","hw-controls"),scroll=add(host,"div","hw-scroll");scroll.tabIndex=0;scroll.setAttribute("aria-label","可捲動的輸出頭欄位表");
 const table=add(scroll,"table","hw-table"),thead=add(table,"thead"),keys=add(thead,"tr"),tbody=add(table,"tbody");
 for(const [k,title] of [["Field","欄位"],["a / f","Anchor / field 索引"],["CHW [c,y,x]","原始矩陣索引"],["[N,f]","解碼矩陣索引"],["Element","CHW 元素位移"],["q","有號整數"],["Bits","二補數 · MSB → LSB"],["f_out","小數位數"],["Logit","q × 2⁻ᶠ"],["Sigmoid","1 / (1 + e⁻ᶻ)"]]){const th=add(keys,"th","",k);th.scope="col";th.title=title}
 const signedBits=q=>{const raw=(q<0?2**bits+q:q).toString(2).padStart(bits,"0");return raw.replace(/\B(?=(\d{4})+(?!\d))/g," ")};
 const fmt=n=>Number(n.toFixed(6)).toString(),rows=[];
 let current=selected,currentField=field,showAll=expanded&&vectors.length>1;
 const toggle=add(controls,"button","");toggle.type="button";toggle.hidden=vectors.length<2;
 toggle.onclick=()=>{showAll=!showAll;render();scroll.scrollTop=0};
 function select(v,i){
  current=v;currentField=i;strip.replaceChildren();
  if(known){const q=v.q[i],digits=signedBits(q).replaceAll(" ",""),frac=v.frac?.[i];
   for(let j=0;j<bits;j++){const k=bits-1-j,cell=add(strip,"span",j===0?"hw-sign":k<frac?"hw-frac":"hw-int");add(cell,"small","","b"+k);add(cell,"b","",digits[j]);cell.title=Number.isInteger(frac)?"位權 "+(j===0?"−":"")+"2^("+String(k-frac)+")":"Bit "+k}
   scale.textContent=Number.isInteger(frac)?"Sign（符號位）b"+(bits-1)+"　·　f_out = "+frac+"　·　LSB = 2^("+(-frac)+")　·　"+q+" × 2^("+(-frac)+") = "+fmt(v.z[i]):"Sign bit = b"+(bits-1);
  }
  for(const item of rows){const active=item.v.a===v.a&&item.i===i;item.row.classList.toggle("hw-selected",active);item.button.setAttribute("aria-pressed",active)}
  status.textContent="Anchor "+v.a+" · Grid ["+v.y+","+v.x+"] · "+fieldNames[i]+" · "+(known?"INT"+bits:"")+" · "+(showAll?vectors.length*numberOfFields:numberOfFields)+" 個值";
 }
 function render(){tbody.replaceChildren();rows.length=0;toggle.textContent=showAll?"只看選取的 Anchor（"+numberOfFields+"）":"展開全部 Anchor（"+vectors.length*numberOfFields+"）";toggle.setAttribute("aria-pressed",showAll);
  for(const v of showAll?vectors:[current]){
   for(let i=0;i<numberOfFields;i++){const c=v.a*numberOfFields+i,element=(c*v.size+v.y)*v.size+v.x,q=v.q[i],row=add(tbody,"tr",i<4?"hw-box":i===4?"hw-object":"hw-class");
    const first=add(row,"th");first.scope="row";const b=add(first,"button","",fieldNames[i]);b.type="button";b.setAttribute("aria-label","Field "+i+" "+fieldNames[i]+" Anchor "+v.a);
    for(const val of [v.a+" / "+i,"["+c+","+v.y+","+v.x+"]","["+v.flat+","+i+"]",element,q])add(row,"td","",val);
    const word=add(row,"td","hw-word",known?signedBits(q):"—");word.title=known?"此頭 CHW 連續儲存相對位元 "+(element*bits)+"–"+((element+1)*bits-1):"未記錄字長";
    for(const val of [v.frac?.[i]??"—",fmt(v.z[i]),fmt(v.p[i])])add(row,"td","",val);
    Object.assign(row.dataset,{anchor:v.a,field:i,channel:c,element,q,bits:known?bits:""});
    row.onclick=()=>{select(v,i);onPick?.(v,i)};rows.push({v,i,row,button:b});
   }
  }select(current,currentField);
 }
 render();return {select,get expanded(){return showAll}};
}
