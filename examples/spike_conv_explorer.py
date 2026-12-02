"""Reproducible integer spike-count convolution with padding, stride and dilation."""
import numpy as np


def spec():
    c, y, x = np.indices((3, 9, 11))
    activation = ((x * (1 + c) + y + (x // 3) * y) % 5).astype(int)
    weight = ((np.arange(2 * 3 * 3 * 3).reshape(2, 3, 3, 3) * 3 + 2) % 7) - 3
    padded = np.pad(activation, ((0, 0), (2, 2), (2, 2)))
    patches = np.lib.stride_tricks.sliding_window_view(padded, (5, 5), axis=(1, 2))[:, ::2, ::2, ::2, ::2]
    acc = np.einsum("cyxij,ocij->oyx", patches, weight)
    first, spacing, shift = np.array([-4, 0]), np.array([3, 2]), 1
    thresholds = first[:, None] + spacing[:, None] * np.arange(4)
    spikes = ((acc >> shift)[:, :, :, None] >= thresholds[:, None, None, :]).sum(-1)
    def flat(a):
        return a.ravel().tolist()
    source = "Teaching example（教學數據） · NumPy integer convolution"
    trace = dict(w=flat(weight), out=flat(spikes), levels=4, first=flat(first), spacing=flat(spacing),
                 shift=shift, pos=[2, 2], hist=np.bincount(flat(spikes), minlength=5).tolist())
    walk = dict(kind="conv", source=source, x=flat(activation), spike=trace, filters=[
        dict(o=o, w=flat(weight[o]), out=flat(spikes[o]), bias=0, transform=dict(shift=shift, thresholds=flat(thresholds[o])))
        for o in range(2)])
    kernel = dict(kind="kernel", weight=list(weight.shape), kernel=[3, 3], groups=1, bias=False, dtype="integer",
                  pad=[2, 2, 2, 2], stride=[2, 2], dilation=[2, 2], paddingMode="Zero Padding")
    return dict(title="Spike Convolution", subtitle="從完整輸入切片追到卷積乘積，再核對每個放電門檻。",
                file="spike_conv_explorer", initial="conv", axes=["C","H","W"], palette={"Input":"#7cd7c1","SNN":"#e6bd81"},
                groups=[dict(id="input", label="Activation", family="Input", output="x"),
                        dict(id="conv", label="Spike Convolution", family="SNN", output="spike")],
                nodes=[dict(id="x", label="Input Activation", parents=[], group="input", shape=list(activation.shape)),
                       dict(id="spike", label="3×3 Spike Conv", op="conv", parents=["x"], group="conv",
                            shape=list(spikes.shape), views=[kernel], walk=walk)],
                inputs=["x"], outputs=["spike"], sources=[source],
                stats=[[3,"輸入通道"],[4,"放電門檻"]], geometry="CHW · OIHW",
                caseStudy=dict(question="輸出圖這一點讀取哪些輸入？為什麼會放電？",
                               finding="3 × 3 Filter 以 Dilation 2 在 5 × 5 範圍取九點，對三個輸入通道加總。",
                               evidence=source, actions=[dict(label="沿特徵圖驗算", node="spike", view="spike")]))
