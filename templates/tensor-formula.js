// Optional authored formula fields take the same path as built-in operator explanations.
function displayFormula(f){
 const card=document.querySelector("#micro .formula-card");if(!card)return;
 card.hidden=!f;if(!f)return;
 card.replaceChildren();ui("h3",card,"Formula（公式解說）");
 part(card,"code","math-equation",f.expression);part(card,"p","math-meaning",f.explanation);
 if(f.symbols?.length){
  const list=part(card,"dl","math-symbols");
  for(const [symbol,meaning] of f.symbols){const item=ui("div",list);ui("dt",item,symbol);ui("dd",item,meaning)}
 }
 const sample=part(card,"p","math-example",f.example||"");sample.hidden=!f.example;
}
function formulaExample(text){const e=document.querySelector("#micro .math-example");if(e){e.textContent=text;e.hidden=false}}
function operatorFormula(n,view,step){
 const shape=dim(n),input=n.parents.map(id=>dim(nodes.get(id))).join(" · ");
 const f=(expression,explanation,symbols,example)=>({expression,explanation,symbols,example});
 if(n.formula)return n.formula;
 if(n.op==="concat"&&n.concatAxis){
  return f("L = Σⱼ Lⱼ     Y[…, i, …] = Xⱼ[…, i − oⱼ, …]","先把各分支沿拼接軸的長度相加。索引 i 落在第 j 段時，減去該段起點，就得到來源分支的局部索引。",
   [["Lⱼ","第 j 路在 "+n.concatAxis+" 軸的長度"],["oⱼ","前面各路長度的總和"],["i","從 0 起算的輸出索引"]],amountLine(mergeAmounts(n)));
 }
 if(n.op==="add"&&n.parents.length>1&&n.parents.every(id=>dim(nodes.get(id))===shape)){
  return f("Y[i] = Σⱼ Xⱼ[i]","在相同座標讀取各分支的值並相加；輸出保留原來的維度。",[["i","同一組張量座標"],["Xⱼ","第 j 個輸入分支"],["Y","相加後的輸出"]],input+" → "+shape);
 }
 if(view?.kind==="kernel"){
  const k=view,hin=axisSize(nodes.get(n.parents[0]),"H"),out=axisSize(n,"H");
  return f("Hout = ⌊(Hin + pₜ + pᵦ − dₕ(kₕ − 1) − 1) / sₕ⌋ + 1","對此取樣視窗，先計入上下填補和膨脹後的卷積核，再依步幅計算可放下幾個位置。寬度用相同規則。",[["kₕ","卷積核高度"],["sₕ","垂直步幅"],["dₕ","垂直膨脹率"],["pₜ, pᵦ","上、下填補"]],
   "Hout = ⌊("+hin+" + "+k.pad[0]+" + "+k.pad[2]+" − "+k.dilation[0]+" × ("+k.kernel[0]+" − 1) − 1) / "+k.stride[0]+"⌋ + 1 = "+out);
 }
 if(view?.kind==="attention"){
  const scale=view.scale??("1/√"+view.dk);
  return f("A = softmax(α QKᵀ + M)     Y = AV","每個 Query 與可見的 Key 計算相似度。沿鍵的位置正規化後，用機率對 Value 加權求和。",
   [["Q, K, V","查詢、鍵、值"],["α","分數縮放係數 "+scale],["M","遮罩，可見位置加 0，遮住的位置加 −∞"],["A","每個查詢對各鍵的權重"]],"Q heads = "+view.heads+" · KV heads = "+(view.kvHeads??view.heads));
 }
 if(view?.kind==="kv_cache")return f("bytes = 2 × B × Hkv × T × Dh × b × L","快取同時保存 Key 與 Value。每多一個詞元，各層的每個鍵值頭都需要一組新的向量。",
  [["B","批次大小"],["Hkv","鍵值頭數"],["T","已儲存的詞元數"],["Dh","每頭的特徵寬度"],["b","每個元素的位元組數"],["L","解碼層數"]]);
 if(view?.kind==="lif"){
  const reset=view.reset==="subtract"?"Vpre − θ":String(view.resetValue);
  return f("Vpre = λ Vprev + Iₜ     Sₜ = 𝟙[Vpre ≥ θ]","先衰減舊膜電位，再加入本步電流。達到閾值時放電，並套用模型指定的重設方式。",[["λ","衰減係數 "+view.decay],["θ","放電閾值 "+view.threshold],["Sₜ","此步是否放電"]],"Vpost = "+reset+"  (Sₜ = 1) · Vpost = Vpre  (Sₜ = 0)");
 }
 if(view?.kind==="activation"&&activationMethods[view.fn]){
  const source=n.steps?.[step]||n.steps?.[0],rule="y = "+activationMethods[view.fn].formula;
  return f(source?.[2]?source[2]+"\n"+rule:rule,(source?.[1]||"逐元素套用啟動函數。")+" 移動滑桿可核對單一元素。",[["x","送入啟動函數的單一元素"],["y","同座標的輸出元素"]],input+" → "+shape);
 }
 if(view?.kind==="softmax")return f("pᵢ = exp(zᵢ − m) / Σⱼ exp(zⱼ − m)","先減去最大值，使指數運算穩定；將每個指數值除以總和，就得到所選維度上的機率。",[["zᵢ","第 i 個輸入分數"],["m","輸入分數的最大值"],["pᵢ","第 i 個輸出機率"]]);
 const steps=n.steps||M.algorithms?.[n.method||n.op]||[];
 const item=steps[step]||steps[0];
 if(!item?.[2])return null;
 return f(item[2],technicalProse(item[1]),[],null);
}
function quantFormula(scheme,v,cell,block,r,c){
 const bits=quantBits[scheme],affine=scheme.startsWith("affine");
 let expression,explanation,reconstruction;
 const symbols=[["w","原始權重"],["q","量化碼"],["s","此校準範圍共用的 FP32 比例"],["ŵ","還原後的權重"]];
 if(scheme==="nf4"||scheme==="fp4"){
  const fp=scheme==="fp4",level=fp?(cell.code&8?-1:1)*fp4Magnitudes[cell.code&7]:nf4Levels[cell.code];
  expression=fp?"s = a / 6     q = E2M1(w / s)     ŵ = s · decode(q)":"s = a     q = argminⱼ |w/s − Cⱼ|     ŵ = s · Cq";
  explanation=fp?"區塊最大絕對值對應到 6。把正規化權重捨入最近的 E2M1 值，中點採偶數尾數，再乘回比例。":"每個區塊共用最大絕對值作為比例。將正規化權重配到最近的 NF4 碼本值，再乘回比例。";
  symbols.push(["a","區塊內的最大絕對值"],[fp?"decode(q)":"Cq","碼值對應的數值"]);
  reconstruction=qfmt(block.scale)+" × "+qfmt(level);
 }else if(scheme==="ternary"){
  expression="s = mean(|W|)     q = clip(RNE(w / (s + ε)), −1, 1)     ŵ = sq";
  explanation="用整張矩陣的平均絕對值校準，把權重映射到 −1、0、+1，再用同一比例還原。此處每個三值碼以 2 bits 打包。";
  symbols.push(["ε","分母穩定項 10⁻⁸"],["RNE","最接近整數，中點取偶數"]);
  reconstruction=qfmt(block.scale)+" × "+cell.code;
 }else{
  const max=affine?2**bits-1:2**(bits-1)-1;
  expression=affine?"s = (u − l) / "+max+"     z = clip(RNE(−l/s), 0, "+max+")":"s = max(|W|) / "+max+"     z = 0";
  expression+="\nq = clip(RNE(w/s) + z, "+(affine?"0":"−"+max)+", "+max+")     ŵ = (q − z)s";
  explanation=(scheme==="channel8"?"每個輸出通道":bits===4?"每列中相鄰的一組權重":"整張權重矩陣")+"共用一個比例。先除以比例後捨入、加上零點並限幅，再以相反順序還原。";
  symbols.push(["z","整數中代表實數零的碼"],["RNE","最接近整數，中點取偶數"]);
  if(affine)symbols.push(["l, u","包含實數零的校準下界、上界"]);
  reconstruction="("+cell.code+" − "+block.zp+") × "+qfmt(block.scale);
 }
 const origin=v.scales&&scheme===v.scheme?"採用模型提供的比例，上式列出校準規則。":"比例由畫面中的權重估算。";
 return {expression,explanation:explanation+" "+origin,symbols,example:"W["+r+", "+c+"] = "+qfmt(cell.x)+"  →  q = "+cell.code+"  →  ŵ = "+reconstruction+" ≈ "+qfmt(cell.recon)+"  ·  Δ = ŵ − w ≈ "+qfmt(cell.error)};
}
