"""Runnable numerical definitions of four small teaching models. Run with Python and NumPy."""
import json
from pathlib import Path
import numpy as np

def unet():
    rng = np.random.default_rng(7)
    r = {"rgb": rng.normal(size=(1, 3, 64, 64)).astype("f")}
    def conv(key, parent, channels, k=3):
        x = r[parent]
        w = rng.normal(0, .1, (channels, x.shape[1], k, k)).astype("f")
        bias = rng.normal(0, .01, channels).astype("f")
        p = k // 2
        padded = np.pad(x, ((0, 0), (0, 0), (p, p), (p, p)))
        windows = np.lib.stride_tricks.sliding_window_view(padded, (k, k), axis=(2, 3))
        r[key] = np.einsum("bchwij,ocij->bohw", windows, w, optimize=True) + bias[None, :, None, None]
    parent = "rgb"
    for level, channels in enumerate((8, 16, 32), 1):
        if level > 1:
            x = r[parent]
            parent = f"pool{level}"
            r[parent] = x.reshape(1, x.shape[1], x.shape[2]//2, 2, x.shape[3]//2, 2).max(axis=(3, 5))
        conv(f"conv{level}", parent, channels)
        parent = f"enc{level}"
        r[parent] = np.maximum(r[f"conv{level}"], 0)
    for level, channels in ((2, 16), (1, 8)):
        up, cat, proj = f"up{level}", f"cat{level}", f"decode{level}"
        r[up] = r[parent].repeat(2, axis=2).repeat(2, axis=3)
        r[cat] = np.concatenate([r[up], r[f"enc{level}"]], axis=1)
        conv(proj, cat, channels)
        parent = f"dec{level}"
        r[parent] = np.maximum(r[proj], 0)
    conv("logits", parent, 3, 1)
    return r

def lstm():
    rng = np.random.default_rng(11)
    r = {k: rng.normal(size=(2, width)) for k, width in (("x", 6), ("h0", 8), ("c0", 8))}
    r["wx"] = r["x"] @ rng.normal(size=(6, 32))
    r["uh"] = r["h0"] @ rng.normal(size=(8, 32))
    r["z"] = r["wx"] + r["uh"] + rng.normal(size=(32,))
    for gate, z in zip(("i", "f", "g", "o"), np.split(r["z"], 4, axis=1)):
        r[gate] = np.tanh(z) if gate == "g" else 1 / (1 + np.exp(-z))
    r["keep"] = r["f"] * r["c0"]
    r["write"] = r["i"] * r["g"]
    r["c"] = r["keep"] + r["write"]
    r["tc"] = np.tanh(r["c"])
    r["h"] = r["o"] * r["tc"]
    return r

def moe():
    rng = np.random.default_rng(13)
    r = {"tokens": rng.normal(size=(6, 16))}
    r["scores"] = r["tokens"] @ rng.normal(size=(16, 4))
    r["ids"] = np.argsort(-r["scores"], axis=1, kind="stable")[:, :2]
    selected = np.take_along_axis(r["scores"], r["ids"], axis=1)
    exp = np.exp(selected - selected.max(axis=1, keepdims=True))
    r["weights"] = exp / exp.sum(axis=1, keepdims=True)
    y = np.zeros_like(r["tokens"])
    for e in range(4):
        token, slot = np.where(r["ids"] == e)
        r[f"g{e}"] = r["tokens"][token]
        r[f"up{e}"] = r[f"g{e}"] @ rng.normal(size=(16, 32))
        r[f"relu{e}"] = np.maximum(r[f"up{e}"], 0)
        r[f"expert{e}"] = r[f"relu{e}"] @ rng.normal(size=(32, 16))
        np.add.at(y, token, r["weights"][token, slot, None] * r[f"expert{e}"])
    r["y"] = y
    return r

def dual_encoder():
    rng = np.random.default_rng(17)
    r = {"image": rng.normal(size=(2, 3, 16, 16)), "ids": rng.integers(0, 32, size=(3, 5))}
    r["rgbmean"] = r["image"].mean(axis=(2, 3))
    r["iv"] = r["rgbmean"] @ rng.normal(size=(3, 8))
    r["emb"] = rng.normal(size=(32, 12))[r["ids"]]
    r["pool"] = r["emb"].mean(axis=1)
    r["tv"] = r["pool"] @ rng.normal(size=(12, 8))
    for source, dest in (("iv", "ivn"), ("tv", "tvn")):
        r[dest] = r[source] / np.maximum(np.linalg.norm(r[source], axis=-1, keepdims=True), 1e-12)
    r["cos"] = r["ivn"] @ r["tvn"].T
    return r

if __name__ == "__main__":
    for fn in (unet, lstm, moe, dual_encoder):
        values = fn()
        model = json.loads(Path(__file__).with_name(fn.__name__ + "_explorer.json").read_text(encoding="utf-8"))
        symbols = {}
        assert set(values) == {n["id"] for n in model["nodes"]}
        for n in model["nodes"]:
            actual = values[n["id"]].shape
            assert len(actual) == len(n["shape"])
            for extent, size in zip(n["shape"], actual):
                expected = symbols.setdefault(extent, size) if isinstance(extent, str) else extent
                assert expected == size, (n["id"], extent, size)
        if fn is moe:
            assert sum(symbols.values()) == 12 and np.allclose(values["weights"].sum(axis=1), 1)
        if fn is dual_encoder:
            assert np.max(np.abs(values["cos"])) <= 1 + 1e-12
        print(fn.__name__, {k: values[k].shape for k in model["outputs"]})
