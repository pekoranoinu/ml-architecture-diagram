# Designing an analysis someone can use

Write the investigation as a question with an observable answer. “Why did this person box survive?” identifies an image, candidate, comparison and decision. “Visualize YOLO” gives a starting point for an architecture overview. A user who explicitly asks for a PE, a bit or a particular layer should reach that object immediately.

## Decide what the evidence means

| Question | Example action and observable answer | Evidence boundary |
|---|---|---|
| What does the model return? | Select one image, token sequence or node and read its output, units and sample ID. | A score is a score. A probability needs the corresponding normalization, and a correctness claim needs a target. |
| Where did a number come from? | Select a single output and follow the same index into a formula and its operands. Move one index and see both highlights update. | A traced product explains the arithmetic. Assigning an input causal importance calls for an attribution method or controlled intervention. |
| Does a setting matter? | Record the baseline, change one quantity, and read both outcomes with sample and unit fixed. Restore the baseline in one action. | A display threshold filters saved predictions. Changing a model weight or input requires recomputing its affected outputs. |
| Where does it fail? | Compare a prediction with its target, then inspect examples sharing a class, size or other declared attribute. | Report error counts and sample sizes per slice. State IoU matching, ignored labels and thresholds for detection, or the corresponding task protocol. A single failure motivates a hypothesis about the larger set. |
| What does the implementation cost? | Compare equal work and equal operand shapes. Select the same destination value under two mappings. | Arithmetic counts, simulated transfers, serialized sizes and device measurements have different units and provenance. |

## Choose the first view

- **General audience.** Put an input or its identifier beside the observed output. Show the model boundary and one specific way to investigate the result. Move definitions beside the first control that needs them.
- **Model developer.** Keep candidate IDs, class, channel and coordinates visible while moving between the overview, tensor and calculation. Align a baseline and a changed condition, including labels or reference outputs where available.
- **Hardware or numerical specialist.** Enter at the requested layer, format or schedule. Keep logical tensor indices separate from storage offsets. Show the upstream and downstream value for the selected unit.

A gesture should have a visible effect with an explanation. A box click should identify its head row. A scrubber should identify which coordinate changed. A threshold slider should say which boxes entered or left. With only topology, use stage shapes, return values and branch order as the answers; leave unobserved predictions unfilled.

## Two worked investigations

**Convolution → Flatten → FC.** In the bundled NumPy teaching example, the final raw scores are 9 and −29. Open the output row and read both scores. Inspect the eight products and bias for each column, then follow Flatten back to the contributing feature maps. To ask about data movement, take the separate PE link and keep the sampled tensor fixed. The score values are reproducible from the fixture. Class names and calibrated probabilities would require extra evidence.

**Detection replay.** Pair predictions and ground truth by image ID. Transform the annotation boxes through the exact preprocessing geometry, label the annotation source, and synchronize both images when navigating the test set. Preserve reference objects even when the prediction list is empty. Keep image ID, class and candidate ID attached to the selected box. Compare the displayed count at a baseline confidence cutoff with the current cutoff on the same stored post-NMS rows. Then trace a retained candidate into the source head, score rank and relevant NMS round. Dataset mAP belongs to the recorded evaluation protocol. Recomputing it after a model or evaluation change requires its labels and evaluator.

## Design sources

CNN Explainer links the network overview to progressively deeper operation and formula views. For an explorer built with this skill, preserve the selected tensor location across that transition. [Wang et al., paper](https://arxiv.org/abs/2004.15004) · [Interactive example](https://poloclub.github.io/cnn-explainer/)

Transformer Explainer connects a concrete prompt to token probabilities and exposes sampling controls. When building an analogous control, identify the quantity it changes and show its effect on an output the reader recognizes. [Author demonstration](https://poloclub.github.io/transformer-explainer/)

The What-If Tool examines individual examples, model behavior and subsets. Use a comparable baseline and specify which examples and denominator support a claim. [Google PAIR, What-If Tool](https://pair-code.github.io/what-if-tool/)

Distill distinguishes feature visualization and attribution and discusses uncertainty in interpretation. Label an activation, operator contribution or attribution according to the method that produced it. [Olah et al., The Building Blocks of Interpretability](https://distill.pub/2018/building-blocks/)

These works informed the design decisions. Usability findings about their interfaces do not evaluate this explorer.
