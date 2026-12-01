// Explicit English（中文） labels take precedence; technical aliases keep earlier model files readable.
const atlasTerms=new Map();
for(const row of `
Concat|張量拼接|Concat · 張量拼接
Skip Concat|跳接拼接|Concat 跳接
Residual Add|殘差相加|Residual add|Residual Add · 殘差相加
Residual|殘差
Shortcut|捷徑分支
Transform|變換分支
Channel|通道
Tensor|張量
Batch|批次
Weights|權重
Kernel|卷積核
Filter|濾波器
Stride|步幅
Padding|填補
Dilation|膨脹率
Activation|啟動函數
ReLU|線性整流
SiLU|自閘啟動
Softmax|指數正規化
Pooling|池化
Backbone|主幹網路
Detection Head|預測頭
RGB Image|RGB 影像
Classifier|分類器
GraphSAGE Classifier|圖分類器|GraphSAGE 圖分類器
Spiking Detector|脈衝偵測網路
Transformer Encoder|序列編碼器|Transformer 序列編碼器
U-Net Segmentation|影像分割|U-Net 影像分割
LSTM Cell|單步狀態更新|LSTM 單步狀態更新
Top-2 MoE|混合專家|Top-2 混合專家
Dual Encoder|雙塔圖文檢索
LIF Neuron|脈衝神經元|LIF 脈衝神經元
Segmentation Head|分割頭
Token IDs|詞元編號|Token ID
Token Features|詞元特徵|Token 特徵
Token Embedding|詞元嵌入|詞嵌入查表|Token embedding
Embedding|嵌入
Projection|投影
Linear Head|線性輸出頭|Linear head
Self-Attention|自注意力|Self-attention
LayerNorm|層正規化
Final LayerNorm|最終層正規化
Logits|未正規化分數|Linear logits
Current Input|本步輸入
Previous State|前步狀態
Hidden State|隱藏狀態
Cell Update|記憶更新
Gate Projections|輸入與狀態投影
Four Gates|四個閘門
Input Projection|輸入投影
State Projection|狀態投影
Gate Preactivation|投影加偏置
Input Gate|輸入閘 i
Forget Gate|遺忘閘 f
Candidate State|候選 g
Output Gate|輸出閘 o
Memory Retention|保留前步記憶
Memory Write|寫入候選值
Cell State|記憶 cₜ
State Activation|記憶壓縮
Hidden Output|隱藏 hₜ
Previous Hidden State|隱藏 hₜ₋₁
Previous Cell State|記憶 cₜ₋₁
Input Features|輸入 xₜ
Top-2 Router|Top-2 路由
Router Scores|路由分數
Top-2 Indices|Top-2 索引
Routing Weights|選中權重
Weighted Scatter-Add|加權回填|加權 Scatter-add
Image Batch|影像批次
Text Batch|文字批次
Image Encoder|影像編碼
Text Encoder|文字編碼
Image Normalization|影像向量正規化
Text Normalization|文字向量正規化
Pairwise Similarity|兩兩相似度
Spatial Mean|空間平均
Image Projection|影像投影
Token Mean|詞向量平均
Text Projection|文字投影
L2 Normalization|L2 正規化
Cosine Similarity|餘弦相似度
Node Features|節點特徵
Edge Index|邊索引
Directed Edge Index|有向邊索引
Mean Aggregation|平均聚合
SAGEConv|均值圖卷積|SAGEConv（mean）
Global Mean Pooling|全圖平均
Class Probabilities|類別機率
Linear Classifier|線性分類
Input Current|輸入電流
Current Sequence|電流序列
LIF Cell|LIF 單元
Spike Output|LIF 放電
Spiking Activation|脈衝啟動|SNN 脈衝啟動
Activation Curve|啟動曲線|Activation 曲線
Softmax|指數正規化|Softmax 正規化
Attention Mask|注意力遮罩|Q / K / V 與注意力遮罩
Feed-Forward Network|前饋網路|FFN 特徵寬度
Message Passing|訊息傳遞|鄰居與訊息聚合
Operator Pipeline|內部資料流
Membrane Potential|膜電位與放電
Receptive Field|取樣視窗|Filter 與取樣視窗
Input Tensors|輸入張量|輸入張量 · 運算順序
Model Input|模型輸入
Model Output|模型輸出
Output Tensor|輸出張量
Source Node|來源節點
Algorithm|算法分解
Residual Path|捷徑
Downsampling|下採樣
Upsampling|上採樣
Encoder|編碼器
Decoder|解碼器
Bottleneck|瓶頸
Feature Pyramid|特徵金字塔
Model Interface|模型介面
Stage Interface|區段介面
Operator Interface|算子介面
Input|輸入
Output|輸出
Encoder Path|編碼
Fusion|融合
State|狀態
Gate|閘門
Expert|專家
Image|影像
Text|文字
Readout|讀出
Graph Input|圖輸入
Graph Convolution|圖卷積
Classification|分類
Detection Heads|偵測頭
Model Input Shape|模型輸入形狀
Convolution|卷積
Pointwise Addition|逐元素相加
Input Shape|輸入尺寸
Output Shape|輸出尺寸
Kernel Size|空間 Filter
Effective Kernel|有效視窗
Kernel Count / Shape|Filter 數 / 權重形狀
Padding (T/L/B/R)|Padding 上左下右
Input / Output Shape|空間輸入 → 輸出
Attention Scores|分數矩陣
Attention Scale|分數縮放
Attention Heads|Query / KV 頭數
QK / Value Width|每頭 QK / V 寬度
Q/K/V Sources|Q / K / V 來源
Query Shape|Q · 分頭後
Key / Value Shapes|K / V · 分頭後
Mask / Softmax Axis|遮罩 / Softmax 軸
Head Index|Head 索引
Query Position|示意 Query 位置
Feature Axis|維度軸
Feature Widths|寬度變化
Expansion Ratio|最大展寬
Computation|計算粒度
Graph Size|節點 / 有向邊
Message Direction|訊息方向
Aggregation|鄰居聚合
Update Rule|更新規則
Batch Size|批次大小
Graph Nodes|節點
Directed Edges|有向邊
Prediction Scales|預測尺度
Channel Concats|通道拼接
Source Nodes|原始圖節點
Classes|輸出類別
Hidden Size|特徵維度
Skip Scales|跳接尺度
Input Resolution|輸入解析度
Hidden Width|隱藏寬度
Returned States|回傳狀態
Gate Branches|閘門分支
Candidate Experts|候選專家
Top-k|每個 token 選用
Dispatches|總派送次數
Images|影像數
Texts|文字數
Embedding Size|共同特徵寬度
Encoder Layers|編碼層
Attention Heads|注意力頭
LIF Threshold|發放門檻
Decay|衰減係數
Time Steps|時間步
Stem|輸入幹層
Norm / Mean|正規化與平均
Incoming Messages|傳入目標節點的訊息
Target Node|目標節點
Membrane Potential vs. Time|放電前膜電位 / 時間
Spike Events|放電事件
Time Steps|時間步數|時間步
Decay / Threshold|衰減 / 門檻
Reset|重設
Input Source|輸入來源
Time Step|時間 t
Normalized Threshold Response|正規化門檻響應
Activation Response|啟動函數響應
Feature Width per Token|每個 token 的特徵寬度
Softmax Axis|歸一化維度
Expression|運算式
Test Logit|測試 logit
Element|元素
Polarity|極性
Input Coordinates|輸入座標
Spike Count Limits|正 / 負脈衝上限
Positive Threshold Range|整數門檻 Th⁺ 範圍
Negative Threshold Range|整數門檻 Th⁻ 範圍
Normalized Input|正規化輸入 z
Function Input|函數輸入 x
Negative Slope|負半軸斜率
Single Filter [I/group × KH × KW]|單一濾波器|單一 Filter · I/group × KH × KW
Logical / Physical Channels|邏輯 / 實體輸入通道
Weights / Bias|權重 / 偏置|權重 / bias
Output Row|輸出 h
Output Column|輸出 w
FP Weight|浮點權重
Quantized Code|量化碼
Reconstruction|還原值
`.trim().split("\n")){
 const [en,zh,...aliases]=row.split("|"),term=en+"（"+zh+"）";
 for(const key of [en,zh,...aliases])atlasTerms.set(key,term);
}
function termName(value){
 const s=String(value);
 if(atlasTerms.has(s))return atlasTerms.get(s);
 for(const [pattern,replacement] of [
  [/^(\d+×\d+) (?:Conv|卷積)$/,"$1 Conv（卷積）"],[/^(\d+×\d+) 預測卷積$/,"$1 Prediction Conv（預測卷積）"],
  [/^(\d+×\d+) (?:Pool|最大池化)$/,"$1 Max Pool（最大池化）"],[/^(?:Upsample ×2|最近鄰放大 ×2)$/,"Upsample ×2（上採樣）"],
  [/^Backbone (P\d+)$/,"Backbone $1（主幹）"],[/^(P\d+) 預測頭$/,"$1 Detection Head（預測頭）"],
  [/^D4\/T1 脈衝偵測網路$/,"D4/T1 Spiking Detector（脈衝偵測網路）"],
  [/^編碼 (.+)$/,"Encoder $1（編碼器）"],[/^解碼 (.+)$/,"Decoder $1（解碼器）"],[/^瓶頸 (.+)$/,"Bottleneck $1（瓶頸）"],
  [/^專家 (\d+)$/,"Expert $1（專家）"],[/^派送至 (E\d+)$/,"Dispatch $1（派送）"],
  [/^升維 (.+)$/,"Up Projection $1（升維）"],[/^投影 (.+)$/,"Down Projection $1（降維）"],
  [/^Encoder (\d+)$/,"Encoder $1（編碼器）"],[/^Linear (\d+)$/,"Linear $1（線性層）"]]){
  if(pattern.test(s))return s.replace(pattern,replacement);
 }
 return s;
}
const proseTerms={
 "逐元素相加":"Elementwise Add","逐元素相乘":"Elementwise Multiply","查詢頭":"Query Head","鍵值頭":"KV Head","注意力頭":"Attention Head","注意力權重":"Attention Weights","輸出通道":"Output Channel","輸入通道":"Input Channel","通道":"Channel","卷積核":"Kernel","卷積":"Convolution","濾波器":"Filter","張量":"Tensor","資料流":"Data Flow","捷徑":"Shortcut","殘差":"Residual","拼接":"Concat","啟動函數":"Activation","嵌入矩陣":"Embedding Matrix","詞元":"Token","偏置":"Bias","解碼器":"Decoder","編碼器":"Encoder","快取":"Cache","權重":"Weights","投影":"Projection","量化":"Quantization","解量化":"Dequantization","零點":"Zero Point","正規化":"Normalization","膜電位":"Membrane Potential","脈衝":"Spike","門控分支":"Gate Branch"
};
const prosePattern=new RegExp(Object.keys(proseTerms).sort((a,b)=>b.length-a.length).join("|"),"g");
function technicalProse(text){
 return String(text).split(/(（[^（）]*）)/).map(part=>part.startsWith("（")?part:part.replace(prosePattern,zh=>proseTerms[zh]+"（"+zh+"）")).join("");
}
function putTerm(node,value){
 const s=termName(value);
 if(node.tagName==="OPTION"||node.tagName==="CODE"||!s.includes("（")){node.textContent=s;return node}
 node.replaceChildren();
 for(const piece of s.split(/(（[^（）]*[\u3400-\u9fff][^（）]*）)/)){
  if(!piece)continue;
  if(piece.startsWith("（")&&piece.endsWith("）")){
   const child=node.namespaceURI===NS?document.createElementNS(NS,"tspan"):document.createElement("small");
   child.setAttribute("class","term-gloss");child.textContent=piece;node.append(child);
  }else node.append(document.createTextNode(piece));
 }
 return node;
}
function axisAmount(node,axis){
 const size=axisSize(node,axis);
 return size==null?"":size+" "+(axis==="C"?"ch":axis);
}
function mergeAmounts(n){
 const pp=n.parents.map(id=>nodes.get(id)),cat=n.op==="concat"&&n.concatAxis;
 const axis=cat||(n.op==="add"&&pp.length>1&&pp.every(p=>dim(p)===dim(n)&&axes(p).join()===axes(n).join())&&(axes(n).includes("C")?"C":axes(n).at(-1)));
 if(!axis||!pp.length)return null;
 const amount=t=>axisAmount(t,axis)||"? "+(axis==="C"?"ch":axis);
 return {values:pp.map(amount),result:amount(n),axis,join:cat?" + ":" ⊕ "};
}
function amountLine(m,compact=false){
 const items=compact&&m.join===" + "&&m.values.length>2&&m.values.every(v=>v===m.values[0])?m.values.length+" × "+m.values[0]:m.values.join(m.join);
 return items+" → "+m.result;
}
function mergeRibbon(host,n,m){
 const pane=part(host,"section","merge-ribbon"),caption=part(pane,"div","merge-caption");
 putTerm(caption,n.op==="concat"?"Concatenation Axis（拼接軸）":"Elementwise Add（逐元素相加）");
 caption.append(" · "+m.axis);
 const line=part(pane,"div","merge-equation");line.dataset.equation=amountLine(m);
 m.values.forEach((v,i)=>{if(i)ui("span",line,m.join.trim());const cell=ui("b",line,v);cell.style.setProperty("--band",branchPalette[i%branchPalette.length]);cell.title="#"+n.parents[i]+" "+nodes.get(n.parents[i]).label});
 ui("span",line,"→");part(line,"b","merge-result",m.result);
}
