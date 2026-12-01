# LLM and quantization views

Write technical labels as `English（繁體中文）`. The offline renderer lays out the English label, its smaller gloss and the tensor shape before routing edges. The explorer computes Concat arithmetic from ordered inputs, including repeated or symbolic extents. Residual Add preserves the common width.

## Decoder

Use the real projection widths, head grouping, RoPE convention and position offset. Document prompt and decode steps separately. For a cached step, each query can see all past tokens and appropriate new positions. Use an explicit offset-aware mask for a rectangular attention panel; the built-in causal view aligns the upper-left corners. Show tied weights and both returned caches when supplied by the model.

The bundled `examples/causal_decoder_explorer.json` shows one prefill pass, with recorded GQA attention probabilities and a W4A16 output projection. `examples/llm_quant_walkthroughs.py` carries both FP16 caches between two decode calls and compares their logits with full-sequence evaluation. This is a seeded teaching model.

Attach `{"kind":"kv_cache","prompt":4,"decodeSteps":2,"batch":1,"kvHeads":2,"queryHeads":4,"headDim":4,"layers":1,"bytes":2,"dtype":"FP16","provenance":"trace or source"}` to a K or V cache with named axes B, Hkv, T, Dh. The capacity readout is the logical storage of K **and** V. Report allocator reservations, paging, sliding windows or other runtime-specific overhead separately when evidenced. The supplied layout models a growing dense cache.

## Weight quantization

Attach `kind: quantization` to a projection or weight operation. Supply `weights` as a finite rectangular O×I matrix, `groupSize` as a positive integer, a displayed `parameter` name, `provenance`, and `scheme` from this table.

| Scheme | Codes | Scale domain |
|---|---|---|
| tensor8 | Signed INT8, −127…127 | Whole matrix |
| channel8 | Signed INT8, −127…127 | Per output row |
| affine8 | UINT8, 0…255, with zero point | Whole matrix |
| group4 | Signed INT4, −7…7 | Contiguous input-column groups within each row |
| nf4 | 16 reconstruction levels | Per-row contiguous blocks with absmax scale |
| affine4 | UINT4, 0…15 | Per-row groups with one FP32 scale and one tightly packed 4-bit zero point per group |
| fp4 | FP4 E2M1, signed magnitudes 0, 0.5, 1, 1.5, 2, 3, 4, 6 | Per-row blocks with FP32 scale = absmax / 6, nearest-even mantissa |
| ternary | −1, 0, +1 in fixed 2-bit storage | Entire matrix, FP32 mean absolute weight, epsilon 10⁻⁸ in the rounding denominator |

The matrix panels share row/column selection and report input, code, reconstruction and signed error. The formula shows the live substitution for that weight. The distribution plots bin raw and restored values on the same ten intervals. Channel RMSE averages squared errors over the input columns of each output; the chart ranks the six largest. The comparison table uses all weights and includes both packed codes and metadata. Each scheme uses one FP32 scale per domain; affine schemes additionally pack their zero points at the code width (padding the final byte). Groups stop at row boundaries, including a possible short tail. These estimates exclude runtime allocation, alignment and shared codebooks. When deriving calibration from an all-zero domain, integer affine/symmetric methods use scale 1 and NF4, FP4 or ternary use scale 0. For FP4 the view displays the raw 4-bit nibble as an integer.

For calibrated weights, supply stored `scales` in row-major domain order and `zeroPoints` for affine UINT4 or UINT8. Otherwise the view estimates scales from the supplied weights. For an excerpt of a large real checkpoint, name the slice and preserve its original grouping and calibration; figures for that slice describe only that slice. Selecting a comparison scheme recalibrates the same displayed input without modifying the graph. The reference lab implements scalar and codebook quantizers; do not label a min/max comparison as an execution of an optimizer such as GPTQ or AWQ.

The integer rounding and axis/block concepts are described in the [ONNX QuantizeLinear specification](https://onnx.ai/onnx/operators/onnx__QuantizeLinear.html). The NF4 values come from the [bitsandbytes reference codebook](https://github.com/bitsandbytes-foundation/bitsandbytes/blob/main/bitsandbytes/functional.py). For decoder configuration see the [Llama configuration reference](https://huggingface.co/docs/transformers/v4.46.0/model_doc/llama).

The rotatable 3D panel shows recorded attention probabilities for the selected head, or absolute weight reconstruction error for the selected quantizer. Color distinguishes error sign. Switching the head or scheme updates both the matrix and the 3D panel. The I/O signature reports the operator’s output shape.
    
The FP4 codes and ties follow [ONNX E2M1](https://onnx.ai/onnx/technical/float4.html). The FP32 block-scale convention belongs to this example. The ternary method illustrates the weight mapping from [BitNet b1.58](https://arxiv.org/html/2402.17764v1) on this fixed matrix. A hardware FP4 runtime or a trained ternary network can have different storage and inference behavior.

## Reproduce the checks

Render either JSON with `python scripts/render_tensor_explorer.py <input.json> <output.html>`. Run `python examples/llm_quant_walkthroughs.py` for the decoder reference, or `ruby tests/atlas_minitest.rb` for browser and numerical comparisons. Minitest uses a Python with NumPy and Playwright (set `PYTHON` if needed), and a Chromium browser (set `ATLAS_BROWSER_CHANNEL`, default Edge on Windows). The generated HTML works by opening the file locally.
