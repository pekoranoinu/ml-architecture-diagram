"""A numerical Conv2d → Flatten → Linear example, including every reduction."""
import json
from pathlib import Path
import sys
import numpy as np


def spec():
    x = np.array([[[2,1,0,3],[1,4,2,0],[3,0,1,2],[2,1,0,4]],
                  [[0,2,1,0],[1,0,3,2],[2,1,0,1],[0,3,2,0]]])
    filters = np.array([[[[1,0,-1],[2,-1,0],[0,1,1]],[[0,2,1],[-1,0,1],[1,-1,0]]],
                        [[[0,1,0],[-1,2,1],[1,0,-2]],[[1,0,-1],[0,1,2],[-1,0,1]]]])
    conv_bias = [1,-2]
    patches = np.lib.stride_tricks.sliding_window_view(x, (3,3), axis=(1,2))
    feature = np.einsum("cyxij,ocij->oyx", patches, filters) + np.array(conv_bias)[:,None,None]
    flat = feature.flatten()
    matrix = np.array([[2,-1,0,1,-2,1,1,0],[-1,0,2,-2,1,0,1,1]])
    fc_bias = [3,-4]
    scores = matrix @ flat + fc_bias
    conv_traces = []
    for o,y,col in np.ndindex(feature.shape):
        conv_traces.append(dict(out=o, at=[y,col], activation=patches[:,y,col].flatten().tolist(),
                                weight=filters[o].flatten().tolist(), bias=conv_bias[o], expected=int(feature[o,y,col])))
    fc_traces = [dict(out=o, activation=flat.tolist(), weight=row.tolist(), bias=fc_bias[o], expected=int(scores[o]))
                 for o,row in enumerate(matrix)]
    kernel = dict(kind="kernel", kernel=[3,3], stride=[1,1], dilation=[1,1], pad=[0,0,0,0],
                  paddingMode="Zero Padding", weight=list(filters.shape), groups=1, bias=True, dtype="integer")
    source = "Teaching example（教學數據） · examples/mac_explorer.py · NumPy forward"
    nodes = [
        dict(id="x", label="Input", group="input", parents=[], shape=list(x.shape), op="input"),
        dict(id="conv", label="3×3 Conv2d", group="filter", parents=["x"], shape=list(feature.shape), op="conv",
             views=[kernel], mac=dict(kind="conv2d",source=source,traces=conv_traces),
             walk=dict(kind="conv",source=source,x=x.flatten().tolist(),filters=[
                 dict(o=o,bias=conv_bias[o],w=filters[o].flatten().tolist(),out=feature[o].flatten().tolist())
                 for o in range(len(filters))]),
             steps=[["Convolve","逐輸入通道和卷積核座標相乘，加入該輸出通道的偏置。","Y[o,y,x] = b[o] + Σ X[c,y+i,x+j] · W[o,c,i,j]"]]),
        dict(id="flatten", label="Flatten", group="readout", parents=["conv"], shape=[flat.size],axes=["F"],
             walk=dict(kind="flatten",source=source,x=flat.tolist()),
             steps=[["Flatten","按照 C、H、W 順序攤平，相鄰的 W 座標仍然相鄰。","i = (cH+h)W+w"]]),
        dict(id="fc", label="Fully Connected", group="readout", parents=["flatten"], shape=[len(scores)],axes=["O"],
             mac=dict(kind="linear",inputAxis="F",outputAxis="O",source=source,traces=fc_traces),
             walk=dict(kind="linear",source=source),
             steps=[["Dot Product","每個輸出神經元使用一整列權重和自己的偏置。","Y[o] = b[o] + Σ X[i] · W[o,i]"]])]
    groups=[dict(id="input",label="Input",family="Input",output="x"),
            dict(id="filter",label="Convolution",family="CNN",output="conv"),
            dict(id="readout",label="Readout",family="FC",output="fc")]
    return dict(title="Convolution & Fully Connected",subtitle="Activation × Weight · 逐幀追蹤卷積與全連接層的乘加",
                file="mac_explorer",palette=dict(Input="#83c8fd",CNN="#76dfba",FC="#beabff"),
                initial="filter",axes=["C","H","W"],groups=groups,nodes=nodes,inputs=["x"],outputs=["fc"],
                caseStudy=dict(question="這組輸入經過 CNN 和 FC，算出哪兩個分數？",
                               finding=f"Output 0 = {scores[0]}，Output 1 = {scores[1]}。兩者都是加上偏置後的原始分數。",
                               evidence="教學資料 · 固定輸入 [2, 4, 4] · NumPy 前向計算",
                               actions=[dict(label="驗算 Output 0",node="fc",view="walk"),
                                        dict(label="追查八個輸入特徵",node="flatten",view="walk")]),
                stats=[[18,"每個卷積輸出的乘積"],[8,"每個 FC 輸出的乘積"]],
                geometry="卷積張量採 CHW 排列。每次播放完整計算所選的單一輸出。",
                spotlights=[dict(id="conv",label="CNN"),dict(id="fc",label="FC")],sources=[source])


if __name__ == "__main__":
    Path(sys.argv[1]).write_text(json.dumps(spec(),ensure_ascii=False,indent=2),encoding="utf-8")
