# ML Architecture Diagram Skill

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Python](https://img.shields.io/badge/Python-3.10%2B-blue.svg)](pyproject.toml)

Use this agent skill to investigate a neural network and produce an offline interactive HTML explorer or an editable architecture figure. It accepts model code, an exported graph or a structured specification.

## 從一個模型問題開始

把模型檔案交給 Agent，並告訴它你想確認哪個結果。有原始碼或設定檔，就能分析實際執行的 Stage、各層維度與分支。有一組可執行輸入和權重，或配對的張量紀錄，就能追到這個樣本的輸出數值。要分析預測對錯，再附上標註、資料切分與評估方法。

> 使用 $ml-architecture-diagram 分析這個模型和這筆輸入。先讓我看到輸出，再讓我點一個結果，沿著原始座標追到產生它的計算。請輸出可離線開啟的 HTML。

| 可以先問 | 在範例裡試一次 |
|---|---|
| 同一筆輸入的兩個 CNN 分數怎麼算？ | 在 [CNN → Flatten → FC](https://pekoranoinu.github.io/ml-architecture-diagram/mac_explorer.html#analysis) 打開「驗算整列輸出」，同時讀出兩個原始分數。 |
| 一次如何算出一整列輸出？ | [FC 矩陣動畫](https://pekoranoinu.github.io/ml-architecture-diagram/fc_matrix_explorer.html#layer=fc&view=walk) 顯示完整的 X、Wᵀ、b 和 Y。每幀把一整列 Activation 投影到全部輸出欄。 |
| 多解碼一個 Token 要多存多少？ | 在 [Causal Decoder](https://pekoranoinu.github.io/ml-architecture-diagram/causal_decoder_explorer.html#analysis) 打開 KV Cache，將 Decode Step 從 0 調到 1，比較前後的 Bytes。 |
| 哪個候選框被保留？ | 在 [Detection Head → NMS](https://pekoranoinu.github.io/ml-architecture-diagram/detection_replay.html) 對照兩個框的交集、IoU 與最後留下的框。 |

也可以直接從指定細節進入，例如 [Concat 的通道分配](https://pekoranoinu.github.io/ml-architecture-diagram/unet_explorer.html#layer=cat2) 或 [三種 Stationary 的 PE Array](https://pekoranoinu.github.io/ml-architecture-diagram/mac_explorer.html#layer=conv&view=pe)。完整清單含 SNN、GNN、MoE、量化與其他架構。[線上範例](https://pekoranoinu.github.io/ml-architecture-diagram/) · [離線入口](examples/gallery/index.html) · [Skill 使用流程](SKILL.md)

For publication figures, the toolkit recovers a framework-neutral architecture graph and exports editable SVG, draw.io and PowerPoint, plus PNG/PDF. [Worked example](docs/real-model-workflow.md)

## Rebuild the interactive gallery

Every push runs Minitest and rebuilds the gallery. A passing build of the current `main` revision publishes the examples to GitHub Pages. [Workflow runs](https://github.com/pekoranoinu/ml-architecture-diagram/actions/workflows/gallery.yml)

```sh
python -m pip install playwright pillow numpy
python -m playwright install chromium
python scripts/refresh_gallery.py
```

The builder uses Edge on Windows and Chromium elsewhere. Set `ATLAS_BROWSER_CHANNEL=chromium` to use the Playwright installation on Windows. Run `ruby tests/atlas_minitest.rb` with NumPy and Playwright installed in the selected Python environment. Commit the offline gallery when you want to refresh the bundled snapshot. The accompanying WebP animations are recorded release previews.

## Highlights

- Static PyTorch and Keras parsers that inspect common execution patterns without running user code.
- Framework-neutral Architecture IR with JSON Schema validation.
- Semantic-review workflow for complex multi-input, attention, fusion, gating, and multi-output models.
- Scientific Visual Grammar for CNNs, Transformers, U-Net/encoder-decoder models, GNNs, MoE, RNNs, diffusion models, operator learning, multimodal networks, and generic DAGs.
- Scientific Illustration Composer with editable primitives for temporal histories, fields, coordinates, graphs, spherical nodes, spectral operators, attention, uncertainty, measurement geometry, and custom vector sketches.
- Content-driven publication layout with stage sizing based on labels, illustrations, graph depth, and branch complexity.
- Obstacle-aware routing, stage gutters, semantic ports, fan-in/fan-out buses, and geometry linting.
- Joint layout optimization using routed crossings, path length, bends, and occupied area.
- Automatic `(a) Overall architecture` + `(b) Detailed proposed block` when verified block internals are available.
- Editable SVG, draw.io, and native PowerPoint output; PNG/PDF for manuscript use.
- Optional AI-reference bundle for image-model art direction while keeping deterministic vector output as the structural source of truth.

## Installation

```bash
python -m venv .venv
source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -e '.[dev,export]'
```

For optional image-model integration:

```bash
pip install -e '.[ai]'
```

## Quick start

### Parse a PyTorch model

```bash
ml-arch parse-pytorch examples/pytorch/residual_cnn.py \
  --class ResidualCNN \
  --output build/residual.yaml
```

### Parse a Keras model

```bash
ml-arch parse-keras examples/keras/functional_fusion.py \
  --output build/keras.yaml
```

### Review a complex model

For non-trivial source models, inspect the parsed IR and active execution path before creating the paper figure:

```bash
ml-arch parse-pytorch examples/pytorch/complex_multibranch.py \
  --class ComplexFusionNet \
  --output build/complex.yaml

ml-arch apply-review build/complex.yaml \
  examples/pytorch/complex_multibranch.review.yaml \
  --output build/complex.reviewed.yaml
```

The review patch may improve paper-facing labels, roles, shapes, and overview hints, but it may not add or delete exact graph nodes or edges.

### Compile the publication figure

```bash
ml-arch compile-publication build/complex.reviewed.yaml \
  --output build/complex.paper.yaml

ml-arch lint-publication build/complex.paper.yaml

ml-arch render build/complex.paper.yaml \
  --format svg pptx drawio png pdf
```

### Inspect layout quality

```bash
ml-arch layout-metrics build/complex.paper.yaml
```

### Proposed-block detail

For a custom block, inspect its implementation and record verified internals in `node.detail`. You can generate a review skeleton with:

```bash
ml-arch detail-review build/complex.reviewed.yaml \
  --output build/proposed-block-review.yaml
```

After the block internals are verified and applied, publication compilation can produce an overall panel plus a detailed proposed-block panel. Unknown custom internals are never invented merely to fill a figure.

## Architecture IR

The normalized YAML/JSON representation is the contract between parsers, Agents, layout, and renderers. It captures:

- inputs, internal nodes, outputs, and panels;
- semantic roles and groups;
- edges and edge types;
- repeats and reliable tensor shapes;
- visual and scientific-illustration metadata;
- publication-view provenance;
- unresolved facts that should not be presented as certain.

See [`templates/architecture_spec.yaml`](templates/architecture_spec.yaml) and [`templates/architecture.schema.json`](templates/architecture.schema.json).

## Scientific illustration

The renderer does not need to reduce every concept to a plain rectangle. Selected modules may carry an evidence-backed `illustration` plan. Built-in primitives are supplemented by a safe custom vector DSL using simple shapes, lines, polylines, polygons, and text. Scientific sketches are symbolic; they must not fabricate experimental observations.

See [`references/scientific-illustration.md`](references/scientific-illustration.md).

## Agent Skill

`SKILL.md` defines the recommended Agent/Codex workflow. The Agent should recover the true execution graph first, then decide the appropriate publication abstraction, local scientific illustrations, and detail hierarchy. Visual sophistication must never override topology fidelity.

## Validation

```bash
pytest -q
python scripts/render_examples.py --formats svg drawio
```

## Repository structure

```text
SKILL.md
src/ml_architecture_diagram/
templates/
references/
docs/
examples/
tests/
evals/
scripts/
.github/
```

## Contributing

Contributions are welcome. Parser changes should preserve execution-path fidelity, and visual changes should remain editable and scientifically defensible. See [`CONTRIBUTING.md`](CONTRIBUTING.md).

## License

MIT. See [`LICENSE`](LICENSE).
