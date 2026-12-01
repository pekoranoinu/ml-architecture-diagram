"""Generate a small directed GraphSAGE classifier explorer. All values are example inputs/weights."""
import argparse
import json
from pathlib import Path

FEATURES = [[1,0], [0,2], [-1,1], [2,1], [0,-1]]
EDGES = [[0,2], [1,2], [3,2], [2,3], [4,3], [1,4]]
ROOT = [[1,0], [0,1], [1,-1]]
NEIGHBOR = [[.5,0], [0,.5], [.5,.5]]
CLASSIFIER = [[1,-.5,.25], [-.5,1,-.25]]

def project(w, x):
    return [sum(a*b for a,b in zip(row,x)) for row in w]

def average(rows, width):
    return [sum(row[i] for row in rows)/len(rows) for i in range(width)] if rows else [0.0]*width

def forward():
    aggregates, hidden = [], []
    for i, x in enumerate(FEATURES):
        neighbor_features=[FEATURES[src] for src,dst in EDGES if dst==i]
        mean=average(neighbor_features,2)
        aggregates.append(mean)
        hidden.append([a+b for a,b in zip(project(ROOT,x),project(NEIGHBOR,mean))])
    activated=[[max(0,v) for v in row] for row in hidden]
    pooled=average(activated,3)
    return aggregates,hidden,pooled,project(CLASSIFIER,pooled)

def spec():
    agg,h,pooled,logits=forward()
    def node(id,label,group,parents,axes,shape,**fields):
        return dict(id=id,label=label,group=group,parents=parents,axes=axes,shape=shape,**fields)
    def stage(id,label,family,output,x,y):
        return dict(id=id,label=label,family=family,output=output,x=x,y=y)
    graph=dict(labels=list("ABCDE"),positions=[[.08,.12],[.12,.80],[.49,.26],[.90,.42],[.60,.89]],edges=EDGES)
    def concise(rows):return [[round(x,5) for x in row] for row in rows]
    topo=dict(kind="graph",graph="sample",reduce="mean · 空鄰居回傳零向量",update="Wroot xᵢ + Wnbr meanⱼ xⱼ",aggregate=concise(agg),output=concise(h),initial=2)
    return dict(title="GraphSAGE 圖分類器",file="graphsage_explorer",subtitle="可重算的教學模型　/　有向鄰居平均　/　圖級分類",
        initial="G",stats=[[5,"節點"],[6,"有向邊"],[2,"輸出類別"]],
        palette={"圖輸入":"#91cfe1","圖卷積":"#68dcb9","讀出":"#b099fa","分類":"#f7ab83"},
        graphs={"sample":graph},groups=[
          stage("X","節點特徵","圖輸入","x",90,117),stage("E","邊索引","圖輸入","edges",90,333),
          stage("G","GraphSAGE","圖卷積","sage",335,224),stage("A","ReLU","圖卷積","act",555,224),
          stage("R","全圖平均","讀出","pool",763,224),stage("Y","類別機率","分類","prob",1035,224)],
        nodes=[
          node("x","節點特徵","X",[],["N","F"],[5,2],steps=[["讀取特徵","依 A 至 E 的順序排列五個節點的二維特徵。",str(FEATURES)]]),
          node("edges","有向邊索引","E",[],["src/dst","E"],[2,6],graphGlyph="sample",steps=[["讀取邊","每對索引表示來源與目的節點。",str(EDGES)]]),
          node("sage","SAGEConv（mean）","G",["x","edges"],["N","F"],[5,3],views=[topo],graphGlyph="sample",
               facts=[["根權重 3×2",str(ROOT)],["鄰居權重 3×2",str(NEIGHBOR)],["偏差","無"],["self-loop","無自動加邊，根節點獨立投影"]],
               steps=[["收集訊息","取所有指向目標 i 的來源節點特徵。","mⱼ→ᵢ = xⱼ"],["聚合","沿鄰居集合取平均，空集合回傳零向量。","aᵢ = meanⱼ mⱼ→ᵢ"],["更新","分別線性投影根節點特徵、鄰居平均，再相加。","hᵢ = Wroot xᵢ + Wnbr aᵢ"]]),
          node("act","ReLU","A",["sage"],["N","F"],[5,3],views=[dict(kind="activation",fn="relu")],steps=[["逐元素啟動","負值截為零，保留節點及特徵軸。","h′ = max(0,h)"]]),
          node("pool","全圖平均","R",["act"],["F"],[3],steps=[["圖級讀出","沿五個節點取平均，保留三個特徵。","g = meanᵢ h′ᵢ"]],facts=[["實際輸出",str(concise([pooled])[0])]]),
          node("head","線性分類","Y",["pool"],["K"],[2],steps=[["投影至類別","以兩列分類權重做線性投影。","z = Wg"]],facts=[["權重 2×3",str(CLASSIFIER)],["偏差","無"]]),
          node("prob","Softmax","Y",["head"],["K"],[2],steps=[["歸一化","在類別軸上將 logits 轉換為機率。","p = softmax(z,dim=K)"]],views=[dict(kind="softmax",axis="K",logits=logits,provenance="初值為此範例前向輸出的 logits，可拖曳試算")])],
        geometry="N 為節點數，F 為特徵數，E 為有向邊數，K 為類別數。圖形顯示範例的真實邊清單。權重、特徵和輸出來自下列可重算教學範例。",
        sources=["技能內建 examples/graphsage_explorer.py · FEATURES、EDGES、權重和 forward()","https://pytorch-geometric.readthedocs.io/en/latest/generated/torch_geometric.nn.conv.SAGEConv.html"],
        spotlights=[{"id":"sage","label":"GNN 訊息傳遞"},{"id":"act","label":"Activation"},{"id":"prob","label":"Softmax"}])

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output",type=Path)
    args=parser.parse_args()
    args.output.write_text(json.dumps(spec(),ensure_ascii=False,indent=2),encoding="utf-8")

