# Operator-specific interactive views

Pass `groundTruth: {boxes, source}` with independent `[class, x1, y1, x2, y2]` reference rows in the same `side × side` pixel plane to the detection replay. An empty array denotes a verified empty target. The final output view pairs the reference and predicted image.

Read the operator implementation, initialization, active configuration and input layout. Select the matching view on each node using its optional `views` array. A fused Conv + spike node can have both a kernel and a spike view. Show conventional logical input channels and physical stored weight channels separately when an implementation concatenates positive/negative counts, packs channels or groups filters. Keep the model → group → layer → algorithm navigation and ordered graph edges.

| Model operation | Evidence and input contract |
|---|---|
| 2-D convolution / pooling | `kind: kernel`, kernel/stride/dilation in H,W order, pad in top,left,bottom,right order, paddingMode, actual input/output H,W. Optionally add OIHW weight shape, groups, bias and bits or dtype. The panel draws the contributing positions at each selected output coordinate, identifies boundary padding and counts the spatial samples. It uses the floor output convention. Pool windows have no learned weights. For Conv1d/3d, transposed conv or ceil-mode use the pipeline view for the appropriate per-axis formula and actual shapes. |
| Pointwise activation | `kind: activation`, fn one of relu, leaky_relu (with slope), sigmoid, tanh, silu, gelu (erf definition), gelu_tanh. The slider evaluates the mathematical response. Preserve the approximation setting from the model. |
| Softmax | `kind: softmax`, axis, example logits for one slice, provenance. The panel normalizes along this axis using max subtraction. Label sample logits or identify the captured input. |
| Spiking activation | `kind: spike` describes this project's bipolar count quantizer with per-channel integer threshold bounds (thPos, thNeg) and positive/negative count caps. Each polarity has its own normalized coordinate. For temporal cells use `kind: lif` only when the verified recurrence is u=decay·v+drive, spike=1[u≥threshold], followed by subtractive or fixed reset. Supply drive, initial, decay, threshold, reset, resetValue when fixed, and provenance. IF with that recurrence uses decay 1. Other leak dynamics, refractory states or comparators belong in source-defined algorithm steps. |
| Attention | `kind: attention`, heads, dk, dv, tq, tk, mask (none, causal upper-left, or explicit boolean visible matrix), optional kvHeads and numeric scale. If known, supply sourceIds [query,key,value] from the node's incoming edges. Distinguish self/cross-attention and separate Q vs KV head counts when grouped-query attention is used. An optional single-batch `weights[queryHead][q][k]` array plus provenance draws recorded post-softmax probabilities. Otherwise color encodes connectivity. Head dimensions are shown in canonical B,head,position,feature order; show actual module layout on its inputs and output. |
| Feed-forward block | `kind: ffn`, axis, path of existing linear/activation/linear node IDs in execution order. Each sublayer remains clickable. Record bias, weight shapes and parameter counts from the source. For SwiGLU or another gated FFN show the distinct projections, activation, multiply and output projection as a branched stage DAG. Use the real operation-specific views on those nodes. |
| Graph message passing | Keep feature, edge_index and any edge weights/attributes as separate structural inputs. A model graph contains operations. The separate data graph lives in top-level graphs with labels, normalized [x,y] positions and directed [source,target] edges. Attach `kind: graph` with graph ID, reduce, update rule, optional initial target index and optional recorded aggregate/output feature vectors per target. `graphGlyph` on a node reuses that data graph in the overview. Materialize actual self-loops, duplicate edges and edge direction where relevant. Record degree normalization for GCN, target-neighborhood softmax for GAT, root projection for GraphSAGE, and the scope of readout. Use the captured graph or label a teaching example. |
| Other or custom modules | Use named axes and the actual stage DAG for parallel or recurrent structures. Attach `kind: pipeline` with stages [operation, tensor shape] and facts [label,value] for a source-verified sequence. Use per-node steps and formulas for norms, embeddings, RNN/LSTM gates, diffusion steps, MoE dispatch/combine or custom operators. For multiple branches show connections in the stage instead of forcing a sequential schematic. |

## Whole-map convolution and detection

Open `#layer=ID&view=pe` to replay the same captured convolution on three logical 3-row, 2-column arrays. One active PE performs one scalar MAC per step. Up to two output rows and six neighboring columns form the common tile. OS keeps output sums locally. WS assigns reduction taps to rows and forwards sums down one row per step. RS assigns kernel rows to PEs, slides the activation window, accumulates locally across kernel columns and forwards the row reduction. The last receiver writes the accumulator before optional activation. Empty cells identify tile tails or pipeline fill/drain. The shared clock holds each completed schedule at its last step. Click a cell to inspect the exact activation and output coordinates. Actual chip timing and topology require a hardware trace.

Use `templates/head-words.js` and its CSS alongside the detection replay assets. Pass named fields, source word width (`scene.headBits` for replay), scale exponents and captured raw values. `drawHeadWords` can accept multiple decoded vectors from the same grid cell, one per anchor. The table uses zero-based element offsets within a contiguous CHW head. It displays two’s-complement words with the most significant bit first and applies each channel’s own binary scale.

Use `#layer=ID&view=dataflow&stationary=os`, `ws`, or `rs` for a captured Conv2d. The same CHW input, OIHW weights and captured output planes feed all three views. Output stationary keeps a partial sum per output location. Weight stationary reuses each coefficient across spatial tiles. Row stationary computes one-dimensional row dot products and reduces them vertically for each output. The logical PE mapping follows the data-reuse definitions in [Chen et al., ISCA 2016](https://eems.mit.edu/wp-content/uploads/2016/04/eyeriss_isca_2016.pdf). Each filter can include `transform: {shift, thresholds}` for threshold counts or `transform: {headShift}` for the LT-IQ integer prediction format.

For square-input anchor-based heads with sigmoid/stride/anchor decoding, use `templates/detection-replay.js`, `templates/detection-replay.css` and the shared `tensor-dataflow.css`. Call `drawDetectionReplay(host,scene)`. [The executable example](../examples/detection_replay.py) documents the scene, image, thresholds, decoded candidate fields and ordering. Each score-ranked row carries its original flat grid index, class, and NMS state. State −1 means retained, −2 means unprocessed at the cap, and a nonnegative state identifies the rank that suppressed it. Preserve the original tie order and multi-label rows. Verify retained indices against the model. Other decoders require their own field mapping and coordinate formulas.

## Vector multiply–accumulate

For a captured Conv2d or linear `walk`, open `#layer=NODE_ID&view=lanes`. Supply all contributing inputs, biases and weights as described below. Multiple output filters enable input broadcast. Adjacent output positions enable weight broadcast. The explorer uses the recorded tensors directly.

| Schedule | One frame | Accumulator |
| --- | --- | --- |
| Split-K | Multiply up to P disjoint slices of L terms from one activation/weight pair. | Sum lane dot products into one output, applying bias once. |
| Lane-wise MAC | Accumulate P elementwise product vectors into P persistent vectors of length L. | Horizontally sum the vector accumulators and add bias once at the end. |
| Output Parallel | Broadcast one activation slice to P captured weight vectors in the same input group. | Each output channel retains its own sum. |
| Spatial Parallel (Conv2d) | Broadcast one filter slice to P windows from the chosen x coordinate through the end of that output row. | Each spatial position retains its own sum. |

K is the total reduction dimension. A convolution flattens local input channel, kernel row, kernel column in that order. L is the vector length and P the number of simultaneous vector pairs. Tail frames display their actual valid terms. Full K evaluates complete dot products. The frame comparison holds the work fixed as P changes. Scope all performance claims to the illustrated schedule unless the model provides a measured hardware trace. An example preset is `#layer=conv&view=lanes&algorithm=split&width=4&vectors=2`; schedules are `split`, `lanewise`, `output` and `spatial`.

## Whole-operator animation

Use `#layer=NODE_ID&view=walk` for the spatial overview. The [runnable CNN → Flatten → FC example](../examples/mac_explorer.py) supplies all three animations from one forward pass. Use the operator view selector for scalar terms or link directly with `view=terms`. A convolution opened from the graph starts with a whole output row. `view=row` shares this mode and `view=walk` opens the individual filter-position sweep.

- For a Conv2d layer with a kernel view, set `walk.kind` to `conv` and supply the complete CHW activation as `x`. Each item in `filters` contains the output channel `o`, its `bias`, flattened IHW weights `w`, and the entire post-operator HW plane `out`. Supply the captured input in `source` and the fused output name in `post` where appropriate. The sweep traverses output positions in row-major order, uses the actual stride, dilation, groups and zero padding, and sums every contributing input channel. Set `rgb: true` for RGB byte input.
- For CHW → F Flatten, set `walk.kind` to `flatten` and supply `source` and the flattened CHW values in `x`. Each frame moves a complete W row to its contiguous vector interval.
- For a dense projection, set `walk.kind` to `linear` and supply `source` plus one `mac` trace per output, ordered by output index and sharing the same input. The displayed Wᵀ columns are the stored output weight rows. Each frame evaluates the activation row against all output columns and writes a full output row. For multiple samples provide the complete `walk.matrix` as documented in [the explorer format](tensor-explorer.md).

Buffers accept flat numeric arrays or `{"dtype":"uint8","gz":"..."}` with base64-encoded gzip bytes, using `uint8`, `int8` or little-endian signed 16-bit `<i2`. Explicitly identify the recorded sample, supported channels and postprocessing rule. When building a detection replay, retain the candidate index and raw fields before NMS so each retained box can link back to its originating head, anchor and grid cell.

## Frame-by-frame multiply–accumulate

Attach `mac` directly to the layer node. Each trace records **one output** from one example input. Start the accumulator with that output's bias (zero when absent), and provide the preactivation from the forward pass as `expected`. Optional `after` text describes a verified downstream activation, spike count or requantization. The HTML embeds the values and works offline.

- **Conv2d** uses `kind: "conv2d"` and the layer's kernel view with OIHW weights. Supply `out` and `at: [y, x]` in **output** coordinates. Flatten both `activation` and `weight` in local input channel, kernel row, kernel column order. For groups, slice the activation channels for the output's group. Apply the layer's stride, dilation and actual padding rule when capturing the window.
- **Fully Connected** uses `kind: "linear"`, `inputAxis` and `outputAxis`. Supply the input feature vector and the full weight row for output `out`. When multiple inputs or output positions are possible, describe the fixed example, batch or token in `source`.

For example, a node with three input features and one output can declare:

```json
{"mac":{"kind":"linear","source":"Teaching example, input 0","inputAxis":"F","outputAxis":"O","traces":[{"out":0,"activation":[2,-1,3],"weight":[4,2,-1],"bias":1,"expected":4}]}}
```

[The runnable CNN → FC example](../examples/mac_explorer.py) builds both trace types from the same NumPy forward pass. Open a rendered layer with `#layer=NODE_ID&view=mac`. Play or scrub to inspect one pair at a time. Grid coordinates are zero-based.

## Minimal declarations

```json
{"kind":"kernel","kernel":[3,3],"stride":[2,2],"pad":[1,1,1,1],"dilation":[1,1],"weight":[32,3,3,3],"groups":1,"bits":8,"bias":true,"paddingMode":"零填補"}
```

```json
{"kind":"attention","heads":8,"dk":32,"dv":32,"tq":"T","tk":"T","mask":"none","sourceIds":["embed","embed","embed"]}
```

Set spotlights to node IDs or objects such as `{"id":"0","label":"SNN 啟動","view":"spike"}`. The optional view field selects one of a fused operator's panels. Keep user-provided UI language and preferences when adjusting the template.

The dependency-free [GraphSAGE example](../examples/graphsage_explorer.py) creates a model spec from an executable forward pass. The [LIF cell](../examples/lif_cell.json) is an explicitly defined temporal example. Render either normalized spec with `scripts/render_tensor_explorer.py SPEC.json OUTPUT.html`. Test a padded corner and interior sample, positive/negative thresholds, masked queries, FFN widths, isolated/connected graph nodes and recurrence resets when applicable. Compare numeric displays against the source or independent forward calculation.

### Trace a spike-count convolution from its input

For bias-free integer convolution with zero padding and evenly spaced comparators, attach `walk.spike` to a captured convolution walk. Supply flattened OIHW `w`, complete CHW output counts `out`, a nonnegative layer `shift`, per-output-channel integer arrays `first` and positive `spacing`, the number of comparators `levels`, and the initial output `pos: [y,x]`. Optional `parameterSource` describes where the parameters come from and how they were fitted or trained, when known. Optional `hist` contains counts of all output values from zero through `levels`. Arrays and gzip buffers use the walk encoding. Use the declared forward rule and distinguish other SNN activations such as temporal LIF. [Reproducible teaching capture](../examples/spike_conv_explorer.py)

Open `#layer=ID&view=spike&out=O&y=Y&x=X`. Optional `in` is a global input channel and `tap` is a row-major kernel index. Label both complete feature planes with their source, channel, axes and range. Outline the receptive field, mark its sampled positions and connect the inset to the destination. Show padding, groups, stride and dilation when translating indices. Verify a selected product, the sum across every participating input channel, the shift, each numerical threshold comparison and the recorded output count. For a 1×1 filter, give channel reduction the same visual prominence as the single spatial cell.

For an equally spaced threshold bank, plot the integer transfer function with shifted input on x and spike count on y. Mark the stored first threshold T, the horizontal spacing D, and each jump at θⱼ = T + jD (j starts at zero). Use an open lower endpoint and a closed upper endpoint for an inclusive comparator. Pin the captured result when sweeping a trial input. Show the numeric substitution at the next or newly reached boundary; label off-scale inputs. Link directly with `&focus=threshold`. Check θ−1 and θ for every comparator and restore the captured point.
