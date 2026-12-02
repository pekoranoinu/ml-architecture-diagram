"""Rebuild the offline example pages, their thumbnails and the gallery index."""
import argparse
from base64 import b64encode
from html import escape
from io import BytesIO
import json
import os
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory

from PIL import Image
from playwright.sync_api import sync_playwright
from render_tensor_explorer import render

ROOT = Path(__file__).resolve().parents[1]
EXAMPLES = ROOT / "examples"
sys.path.insert(0, str(EXAMPLES))
from graphsage_explorer import spec as graphsage_spec
from mac_explorer import spec as mac_spec
from spike_conv_explorer import spec as spike_spec
from detection_replay import render as render_detection

CARDS = [
    ('fc_matrix','Fully Connected（整列矩陣乘法）','每一幀把一整列輸入同時投影到三個輸出，圖上保留完整 X、Wᵀ、偏置與 Y。','X [3, 4]','Y [3, 3]','fc','Matrix Product（矩陣乘法）','#bfadff'),
    ('spike_conv','Spike Convolution（脈衝卷積）','在完整特徵圖框出九個取樣位置，對照每個乘積與四個放電門檻。','X [3, 9, 11]','S [2, 5, 6]','spike','Spike Inspector（放電門檻）','#75ddc4'),
    ('mac','CNN → Flatten → FC（完整運算）','沿整張圖移動 Filter，跟隨特徵列展開，再查看整列輸入如何與每個權重欄相乘。','X [2, 4, 4]','Scores [2]','conv','Convolution（卷積）','#73ebc3'),
    ('unet','U-Net（影像分割）','解碼階段的 Concat（拼接）將 32 ch（66.7%）與 16 ch（33.3%）合為 48 ch。拖動 Channel Index（通道索引），查看每個輸出通道對應的輸入位置。','[1, 3, 64, 64]','[1, 3, 64, 64]','cat2','Skip Concat（跳接拼接）','#78dcc3'),
    ('causal_decoder','Causal Decoder LLM（因果解碼語言模型）','追蹤四個 Query Head（查詢頭）如何共享兩個 KV Head（鍵值頭），再逐步增加 KV Cache（鍵值快取）。','Token IDs [1, 4]','Logits [1, 4, 32] + K, V','gqa','Grouped-Query Attention（群組查詢注意力）','#8ecbff'),
    ('quantization','Weight Quantization（權重量化）','在同一份權重上切換八種方法，檢視公式代入、Weight Distribution（權重分布）、Channel RMSE（逐通道誤差）與打包容量。','FP32 [4, 8]','8 × MSE（均方誤差）','fp4','FP4 Diagnostics（浮點量化分析）','#f5a8c7'),
    ('graphsage','GraphSAGE（圖神經網路）','選一個節點查看有向鄰居，追蹤 Mean Aggregation（平均聚合）和節點自身的線性投影。','X [5, 2] · Edges [2, 6]','Probability [2]','sage','Message Passing（訊息傳遞）','#a9d7af'),
    ('lif','Spiking Neural Network（脈衝神經網路）','沿八個時間步對照 Membrane Potential（膜電位）、Threshold（閾值）與放電後的重設。','Current [8]','Spikes [8]','spike','LIF Neuron（漏積分放電神經元）','#ffd08a'),
    ('lstm','LSTM（長短期記憶網路）','沿 Forget Gate（遺忘閘）與 Input Gate（輸入閘）追蹤記憶更新，再查看輸出閘如何產生隱藏狀態。','x [2, 6] · h, c [2, 8]','h, c [2, 8]','c','Cell State（記憶狀態）','#ffbe8e'),
    ('moe','Mixture of Experts（混合專家）','六個 Token（詞元）各選兩位專家。沿 FFN（前饋網路）分支檢查計算，再看輸出如何加權回填。','[6, 16]','[6, 16]','y','Weighted Gather（加權回填）','#b4a2ff'),
    ('dual_encoder','Dual Encoder（雙塔圖文檢索）','兩張影像與三段文字分別編碼，再以內積產生可逐列檢視的 Cosine Similarity（餘弦相似度）。','Image [2, 3, 16, 16] · Text [3, 5]','Similarity [2, 3]','cos','Similarity Matrix（相似度矩陣）','#87ceff')
]


def gloss(text):
    return re.sub(r"（([^（）]+)）", r'<small class="term-gloss">（\1）</small>', escape(text))


def capture(page, key, node):
    target = {"mac": ".walk", "fc_matrix": ".fc-board", "unet": ".signal-stage", "quantization": ".diagnostic-grid",
              "causal_decoder": ".family-figure", "graphsage": ".family-figure",
              "lif": ".family-figure"}.get(key, "#scroll")
    if key == "spike_conv":
        page.goto(page.url.split("#")[0]+"#layer=spike&view=spike")
        page.locator('.sp-inspector[data-match="true"]').wait_for()
        target = ".sp-board"
    elif key in ("mac","fc_matrix"):
        page.goto(page.url.split("#")[0]+"#layer=fc&view=walk&from=case")
    elif target != "#scroll":
        page.evaluate("id=>selectNode(id,'operator')", node)
    if key == "unet":
        page.locator(".allocation-key button").nth(1).click()
        page.locator(".signal-time").fill("67")
    elif key == "causal_decoder":
        for control in page.locator(".family-details input").all()[:2]:
            control.fill("3")
    elif key == "quantization":
        page.locator(".family-details input").fill("22")
    page.mouse.move(0, 0)
    with Image.open(BytesIO(page.locator(target).screenshot())) as image:
        image.thumbnail((1000, 460), Image.Resampling.LANCZOS)
        encoded = BytesIO()
        image.convert("RGB").save(encoded, format="WEBP", quality=92)
    return b64encode(encoded.getvalue()).decode("ascii")


def build(destination):
    sections = []
    with TemporaryDirectory() as tmp, sync_playwright() as playwright:
        mac = Path(tmp) / "mac.json"
        mac.write_text(json.dumps(mac_spec(), ensure_ascii=False), encoding="utf-8")
        spike = Path(tmp) / "spike.json"
        spike.write_text(json.dumps(spike_spec(), ensure_ascii=False), encoding="utf-8")
        sage = Path(tmp) / "graphsage.json"
        sage.write_text(json.dumps(graphsage_spec(), ensure_ascii=False), encoding="utf-8")
        channel = os.getenv("ATLAS_BROWSER_CHANNEL", "msedge" if os.name == "nt" else "chromium")
        browser = playwright.chromium.launch(channel=channel)
        page = browser.new_page(viewport={"width": 1320, "height": 950}, offline=True,
                                reduced_motion="reduce", color_scheme="dark")
        for key, name, detail, src, dst, node, action, accent in CARDS:
            path = key + "_explorer.html"
            source = {"spike_conv": spike, "graphsage": sage, "mac": mac, "lif": EXAMPLES / "lif_cell.json"}.get(key, EXAMPLES / (key + "_explorer.json"))
            render(source, destination / path)
            page.goto((destination / path).as_uri())
            thumbnail = capture(page, key, node)
            extras = {"mac": [("flatten", "Flatten（特徵展開）"), ("fc", "Fully Connected（全連接）")], "causal_decoder": [("cache_k", "KV Cache（鍵值快取）"), ("res1", "Residual Add（殘差相加）")],
                      "quantization": [("ternary", "Ternary（三值量化）")]}.get(key, [])
            view = "&amp;view=walk" if key in ("mac","fc_matrix") else "&amp;view=spike" if key == "spike_conv" else ""
            links = "".join(f'<a href="{path}#layer={layer}{view}">{gloss(label)} →</a>' for layer, label in extras)
            if key == "spike_conv":
                links += f'<a href="{path}#layer=spike&amp;view=spike&amp;focus=threshold">Spike Thresholds <small>（門檻階梯圖）</small> →</a>'
            if key == "mac":
                links += f'<a href="{path}#layer=conv&amp;view=pe">PE Array <small>（三種資料流並排）</small> →</a>'
            sections.append(f"""<article style="--tone:{accent}">
  <a class="preview" href="{path}" aria-label="開啟{name}全圖"><img alt="{name}的計算圖預覽" src="data:image/webp;base64,{thumbnail}"></a>
  <div class="copy"><h2><a href="{path}">{gloss(name)}</a></h2><p>{gloss(detail)}</p>
  <dl><div><dt>Input</dt><dd>{gloss(src)}</dd></div><div><dt>Output</dt><dd>{gloss(dst)}</dd></div></dl>
  <footer><a class="open" href="{path}">Open Model <small class="term-gloss">（全圖）</small> <span>↗</span></a><a href="{path}#layer={node}{view}">{gloss(action)} →</a>{links}</footer></div></article>""")
        render_detection(destination / "detection_replay.html")
        page.goto((destination / "detection_replay.html").as_uri())
        page.locator(".nm-step").select_option("5")
        with Image.open(BytesIO(page.locator(".nm-main").screenshot())) as image:
            image.thumbnail((1000, 460), Image.Resampling.LANCZOS)
            encoded = BytesIO()
            image.convert("RGB").save(encoded, format="WEBP", quality=92)
        thumb = b64encode(encoded.getvalue()).decode("ascii")
        sections.append(f'<article style="--tone:#e4bb93"><a class="preview" href="detection_replay.html"><img alt="原圖上的 NMS 候選框與交集" src="data:image/webp;base64,{thumb}"></a><div class="copy"><h2><a href="detection_replay.html">Detection Head → NMS</a></h2><p>從輸出頭網格追蹤候選框，逐輪查看分數、交集、抑制判斷與最終輸出。</p><footer><a class="open" href="detection_replay.html">Open Replay（播放） →</a><a href="detection_replay.html#output">Prediction / Ground Truth（預測對照） →</a></footer></div></article>')
        browser.close()
    clips = [("signal-flow.webp", "觀看分支追蹤"), ("llm-quantization-walkthrough.webp", "觀看量化示範")]
    clip_links = "　".join(f'<a href="{file}">{label} ↗</a>' for file, label in clips if (destination / file).is_file())
    template = (ROOT / "templates" / "explorer-gallery.html").read_text(encoding="utf-8")
    index = destination / "index.html"
    index.write_text(template.replace("__CARDS__", "\n".join(sections)).replace("__CLIPS__", clip_links), encoding="utf-8")
    print(index)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path, nargs="?", default=EXAMPLES / "gallery")
    build(parser.parse_args().destination.resolve())
