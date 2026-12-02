---
name: ml-architecture-diagram
description: Analyze a neural network's architecture and inference behavior. Build editable architecture figures or offline interactive explorers from model code, graphs and captured tensors. Trace predictions, shapes and operators or compare quantization and execution dataflows.
---

For inference replay, show each prediction beside the independently sourced ground truth for the same sample. Keep both in the same coordinate system. Apply model confidence controls only to predictions. Distinguish missing annotations from verified empty targets.

# ML Architecture Diagram

Start with the question the reader needs to answer. A researcher comparing two quantizers, a new reader tracing a detection, and an engineer checking a PE transfer can use the same model with different opening views. Honor a requested starting point or output format.

## Establish the evidence

Find the active forward path, configuration, model version, input and output contract. Capture tensor axes, ordered parents, residual paths, repeats, masks and all returned branches. Use the input the reader cares about when it is available. [Model inspection](references/model-inspection.md)

| Available input | What the artifact can establish |
|---|---|
| Source, config or exported graph | Which stages execute and how shapes and branches connect. Preserve unresolved dimensions symbolically. |
| Checkpoint and executable example, or paired input/output traces | What this sample produced. Values inside a layer require its trace or a reproducible calculation from its operands. |
| Predictions plus labels and evaluation protocol | Where the model makes errors. State the split, denominator, matching rule and threshold. |
| A second run or a reproducible intervention | What changed under the stated conditions. Keep the sample, coordinate system and other settings aligned. |
| Execution mapping or device trace | A mapping supports schedule simulation. Measured latency, utilization and power require matching device evidence. |

Use available files before asking for missing material. If the available evidence supports part of the question, deliver that part and identify the specific missing input for the rest. Mark teaching examples, recorded inference, derived arithmetic and simulation at the relevant view.

## Build an interactive analysis

1. **Orient.** Give the model's purpose and show its inputs and outputs with axes and units. For behavior analysis, show one identifiable example and the observed result early. For a structure-only request, open the graph. An explicit link to an operator or hardware schedule should land there directly.
2. **Trace.** Let the reader select an output, box, token, node or channel and follow it back to its producing stage. Carry its identity through the image, tensor, formula and table. Give a clear route back to the result.
3. **Compare when relevant.** Name the baseline, vary one meaningful quantity and show the change beside the original. State whether the action reruns inference, recomputes an operator, simulates a schedule or filters recorded results.
4. **Give each level its own view.** Keep the model graph, stage graph, operator calculation and prediction replay on distinct screens. Group secondary tools under a selector. Preserve the selected sample, frame or detection when following a dependency and returning. For FC, show the complete X, Wᵀ and Y matrices with the bias and aligned indices. One animation frame consumes an activation row and writes its entire output row. For convolution, show the full map and the output row being computed. Keep individual filter positions and scalar MACs available for detailed inspection. Anchor each local calculation to a boxed region on the full source activation plane. Link the magnified entries to their absolute indices, weight indices and destination on the full output. For thresholded activations show the actual comparison operand, every model threshold, equality rule and observed output at that location. Plot the input-to-output staircase for a threshold bank. Pin the observed point while a trial input moves across its thresholds.
5. **Open detail on demand.** Start a new calculation at a readable, paused frame. Let the reader step before playing it. Put filters, partial sums, PE traffic, raw bits and packing detail where they answer the selected question. Keep expert deep links available.

Use the [analysis workflow and worked examples](references/analysis-workflow.md) to choose evidence, a comparison and a realistic walkthrough. Build a self-contained HTML explorer from the documented JSON contract. [Explorer format and command](references/tensor-explorer.md)

| Reader's question | Useful view |
|---|---|
| Which channels or dimensions join at this branch? | Ordered input ports, Concat axis and ranges, or matched coordinates for Residual Add. |
| What produces this spatial value, neuron output or spike? | Full feature map, selected position, real filter/window, row product or membrane trajectory, and a numerical substitution. |
| Which nodes or tokens contribute to this computation? | GNN neighbors and aggregation, or attention heads, causal mask and KV cache with explicit indices. |
| How did the detector select this box? | Image and selected candidate, head channel, grid/anchor, class score, competing box, IoU decision, retained output. |
| What does quantization change? | Same source weights, scale/group/format, reconstruction and channel error, footprint with packing assumptions. |
| Where does the hardware mapping move a value? | Synchronized arrays on the same tile, identifiable active PE, held operands and transfer endpoints, linked back to full maps. |

For implementation details use [operator views and capture requirements](references/operator-views.md) and [LLM and quantization](references/llm-quantization.md). Use left-to-right flow, explicit tensor axes, readable Arial Latin text and numerals, and standard English terminology with smaller Traditional Chinese glosses. Keep black and light modes legible. Pair color with labels or shape. Use 3D for dimensions or stacking and motion for a change the reader can track.

## Produce an editable paper figure

Build the exact architecture IR first. Review the executed branches and returned tensors against source before compiling a publication view. Preserve stable IDs, topology and order. Record uncertainty in `metadata.unresolved` and the provenance of semantic compression. [Architecture template](templates/architecture_spec.yaml) · [Schema](templates/architecture.schema.json) · [Semantic review](references/semantic-review.md)

Choose overview stages and expand a proposed block when its internals explain the method. Inspect that block's implementation before drawing its subgraph. Use the publication compiler and linter for manuscript layout, then inspect the render at its final size. [End-to-end commands](docs/real-model-workflow.md) · [Block detail](references/proposed-block-detail.md) · [Publication design](references/publication-design.md)

Choose model-specific glyphs, route arrows away from labels and unrelated nodes, and retain an editable vector source. For a requested AI-assisted illustration, verify the rendered branches, shapes and labels against the reviewed IR. [Visual grammar](references/visual-grammar.md) · [Scientific illustrations](references/scientific-illustration.md) · [Typography](references/style-guide.md) · [Routing](references/routing-and-layout.md) · [Dense layouts](references/joint-layout-optimization.md) · [AI-assisted rendering](references/ai-rendering.md)

## Verify the reader's task

Open the delivered artifact through its normal entry point. Locate one result, follow a concrete index, cross-check the value against the source, and return to the same context. For a comparison, check the baseline, a changed setting and the restored baseline. Try keyboard controls, reduced motion and a narrow viewport. For editable figures, verify exported edges and text at publication size. [Figure review](references/quality-checklist.md)

Deliver the direct starting link or file with one operation the reader can try, one verifiable finding and any limitation that changes its interpretation. Publish model-specific traces only to a destination authorized for those data.
