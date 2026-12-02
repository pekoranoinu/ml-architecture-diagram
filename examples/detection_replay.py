"""Small, fully reproducible anchor-based detection and class-aware NMS example."""
from base64 import b64encode
from io import BytesIO
import json
from math import exp
from pathlib import Path

from PIL import Image, ImageDraw


def scene():
    side, stride, size, anchors = 160, 20, 8, [(56, 56), (52, 54), (34, 34)]
    image = Image.new("RGB", (side, side), "#152632")
    draw = ImageDraw.Draw(image)
    for y in range(side):
        draw.line((0, y, side, y), fill=(21 + y // 10, 35 + y // 12, 51 + y // 12))
    circle=(42,42,96,96)
    triangle=[(112,101),(136,135),(90,135)]
    draw.ellipse(circle, fill="#70d5bf", outline="#c8f3e5", width=3)
    draw.polygon(triangle, fill="#ac9bda", outline="#e8dff9")
    buf = BytesIO()
    image.save(buf, format="PNG")
    rows = []
    objectness = 0
    # Other grid cells have objectness below the confidence threshold.
    for a,y,x,q in [(0,3,3,[0,0,0,0,12,11,-12]),(1,3,3,[1,0,0,0,10,9,4]),
                    (2,5,5,[2,2,1,1,9,-9,10]),(0,3,4,[-1,0,-2,-2,6,4,-12])]:
        p = [1 / (1 + exp(-v/4)) for v in q]
        objectness += p[4] > .25
        anc = anchors[a]
        cx,cy = [(2*t-.5+grid)*stride for t,grid in zip(p[:2],(x,y))]
        w,h = [(2*t)**2*d for t,d in zip(p[2:4],anc)]
        for cls in range(2):
            score = p[4]*p[5+cls]
            if score <= .25:
                continue
            rows.append(dict(flat=(a*size+y)*size+x,cls=cls,row=[cx-w/2,cy-h/2,cx+w/2,cy+h/2,score,cls],
                             w=w,h=h,cx=cx,cy=cy,p=p,q=q,z=[v/4 for v in q],frac=[2]*len(q),anc=anc,a=a,x=x,y=y,st=stride,size=size,state=-2))
    rows.sort(key=lambda v:-v['row'][4])
    for i,a in enumerate(rows):
        if a['state'] != -2:
            continue
        a['state'] = -1
        for b in rows[i+1:]:
            if b['cls'] != a['cls'] or b['state'] != -2:
                continue
            x,y,X,Y = a['row'][:4]
            l,t,r,u = b['row'][:4]
            intersection = max(0,min(X,r)-max(x,l))*max(0,min(Y,u)-max(t,y))
            if intersection/(a['w']*a['h']+b['w']*b['h']-intersection+1e-9)>.65:
                b['state']=i
    # Pillow includes the last pixel; annotation edges are half-open image coordinates.
    xs,ys=zip(*triangle)
    truth=dict(boxes=[[0,*circle[:2],circle[2]+1,circle[3]+1],
                      [1,min(xs),min(ys),max(xs)+1,max(ys)+1]], source="教學影像 · 依原始幾何形狀標註")
    return dict(rows=rows,groundTruth=truth,names=['Circle','Triangle'],headBits=8,side=side,conf=.25,iou=.65,limit=300,anchors=3,rawCount=192,
                objectness=objectness,candidates=len(rows),kept=sum(v['state']==-1 for v in rows),
                title='Teaching example（教學數據） · 160 × 160 · 固定輸出張量',
                photo='data:image/png;base64,'+b64encode(buf.getvalue()).decode())


def render(destination):
    templates=Path(__file__).resolve().parents[1]/'templates'
    css='\n'.join((templates/p).read_text(encoding='utf-8') for p in ('tensor-dataflow.css','detection-replay.css','head-words.css'))
    js='\n'.join((templates/p).read_text(encoding='utf-8') for p in ('head-words.js','detection-replay.js'))
    payload=json.dumps(scene(),ensure_ascii=False).replace('<',r'\u003c')
    destination.write_text(f'''<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Detection Head → NMS</title><style>*{{box-sizing:border-box}}body{{background:#080b10;color:#e6f4f8;margin:0 auto;max-width:1350px;padding:12px;font:16px Arial,sans-serif}}a{{color:#a5edda}}{css}</style><a href="index.html">← Model Gallery</a><main id="replay"></main><script>{js}\nconst scene={payload};if(location.hash==='#output')scene.startPhase=7;drawDetectionReplay(document.querySelector('main'),scene);</script></html>''',encoding='utf-8')
