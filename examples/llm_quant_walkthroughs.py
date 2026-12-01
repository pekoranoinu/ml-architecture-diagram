"""Reproducible teaching decoder and weight quantizers. Requires NumPy; HTML runs offline."""
from pathlib import Path
import json
import numpy as np

SCHEMES = ("tensor8", "channel8", "affine8", "group4", "nf4", "affine4", "fp4", "ternary")
FP4 = np.array([0, .5, 1, 1.5, 2, 3, 4, 6])
NF4 = np.array([-1, -.6961928009986877, -.5250730514526367, -.39491748809814453,
                -.28444138169288635, -.18477343022823334, -.09105003625154495, 0,
                .07958029955625534, .16093020141124725, .24611230194568634, .33791524171829224,
                .44070982933044434, .5626170039176941, .7229568362236023, 1], dtype=np.float64)

def quantize(weights, scheme, group_size=4):
    """FP32 scales, RNE integer rounding, per-output-row blocks with a possible short tail."""
    w = np.asarray(weights, dtype=np.float64)
    rows, cols = w.shape
    if scheme not in SCHEMES or group_size < 1:
        raise ValueError("Unknown scheme or invalid group size")
    grouped = scheme in ("group4", "nf4", "affine4", "fp4")
    if grouped:
        parts = [(r*cols+c, min(group_size, cols-c)) for r in range(rows) for c in range(0, cols, group_size)]
    elif scheme == "channel8":
        parts = [(r*cols, cols) for r in range(rows)]
    else:
        parts = [(0, w.size)]
    codes = np.empty(w.size, dtype=np.int32)
    restored = np.empty(w.size)
    scales, zeros = [], []
    for pos, length in parts:
        sl = slice(pos, pos+length)
        block = w.ravel()[sl]
        amax = np.max(np.abs(block))
        zero = 0
        if scheme == "nf4":
            scale = float(np.float32(amax))
            normalized = block/scale if scale else np.zeros_like(block)
            code = np.abs(normalized[:, None]-NF4).argmin(axis=1)
            recon = NF4[code]*scale
        elif scheme == "fp4":
            scale = float(np.float32(amax/6))
            normal = np.minimum(abs(block)/scale, 6) if scale else np.zeros_like(block)
            distances = abs(normal[:, None]-FP4)
            # An exact midpoint goes to the even low mantissa bit.
            priority = np.array([0, 2, 4, 6, 1, 3, 5, 7])
            index = priority[distances[:, priority].argmin(axis=1)]
            code = index + 8*np.signbit(block)
            recon = np.copysign(FP4[index]*scale, block)
        elif scheme == "ternary":
            scale = float(np.float32(np.mean(abs(block))))
            code = np.clip(np.rint(block/(scale+1e-8)), -1, 1).astype(np.int32)
            recon = code*scale
        else:
            symmetric = scheme not in ("affine8", "affine4")
            lo, hi = min(0., block.min()), max(0., block.max())
            qmin, qmax = ((-7, 7) if symmetric else (0, 15)) if grouped else ((-127, 127) if symmetric else (0, 255))
            scale = float(np.float32((amax / qmax if symmetric else (hi-lo)/qmax) or 1))
            if not symmetric:
                zero = int(np.clip(np.rint(-lo/scale), 0, qmax))
            code = np.clip(np.rint(block/scale)+zero, qmin, qmax).astype(np.int32)
            recon = (code-zero)*scale
        scales.append(scale)
        zeros.append(zero)
        codes[sl], restored[sl] = code, recon
    return codes.reshape(w.shape), restored.reshape(w.shape), scales, zeros

def comparison_weights():
    return np.array([[-.12,-.08,-.04,0,.02,.04,.07,.11],
                     [-2.1,-1.7,-.8,-.3,.2,.5,.8,1.6],
                     [0,.03,.05,.06,.11,.14,.18,.43],
                     [-.45,-.2,-.09,0,.03,.15,.29,3.1]], dtype=np.float32)

def decoder_parameters():
    rng = np.random.default_rng(71)
    return {k:(rng.standard_normal((out,inp))*.16).astype(np.float32) for k,out,inp in [
        ("embedding",32,16),("q",16,16),("k",8,16),("v",8,16),("o",16,16),
        ("gate",32,16),("up",32,16),("down",16,32)]}

def decoder(tokens, parameters=None, past=None):
    p = decoder_parameters() if parameters is None else parameters
    token_ids = np.asarray(tokens, dtype=int)
    batch, length = token_ids.shape
    offset = 0 if past is None else past[0].shape[2]
    r = {"ids":token_ids, "embed":p["embedding"][token_ids]}
    def norm(x):
        return x / np.sqrt(np.mean(x*x, axis=-1, keepdims=True) + 1e-6)
    r["norm1"] = norm(r["embed"])
    for name, heads in (("q",4),("k",2),("v",2)):
        r[name] = (r["norm1"] @ p[name].T).reshape(batch,length,heads,4).transpose(0,2,1,3)
    theta = (np.arange(offset,offset+length)[:,None] / (10000.**(np.arange(0,4,2)/4))).astype("f")
    for name in ("q","k"):
        x = r[name]
        even, odd = x[...,0::2], x[...,1::2]
        r[name+"r"] = np.stack((even*np.cos(theta)-odd*np.sin(theta), even*np.sin(theta)+odd*np.cos(theta)),axis=-1).reshape(x.shape)
    for i,(name,src) in enumerate((("cache_k","kr"),("cache_v","v"))):
        current = r[src].astype(np.float16)
        r[name] = current if past is None else np.concatenate((past[i],current),axis=2)
    keys = r["cache_k"].astype("f").repeat(2,axis=1)
    values = r["cache_v"].astype("f").repeat(2,axis=1)
    scores = r["qr"] @ keys.swapaxes(-1,-2) / 2
    visible = np.arange(offset+length)[None,:] <= np.arange(offset,offset+length)[:,None]
    scores = np.where(visible,scores,-np.inf)
    probs = np.exp(scores-scores.max(axis=-1,keepdims=True))
    probs /= probs.sum(axis=-1,keepdims=True)
    r["gqa"] = probs @ values
    r["join"] = r["gqa"].transpose(0,2,1,3).reshape(batch,length,16)
    _, restored, scales, _ = quantize(p["o"], "group4", 4)
    # Reference W4A16 projection: FP16 activation/decoded weight, FP32 dot accumulation.
    r["proj"] = r["join"].astype("f2").astype("f") @ restored.astype("f2").astype("f").T
    r["res1"] = r["embed"] + r["proj"]
    r["norm2"] = norm(r["res1"])
    r["gate"] = r["norm2"] @ p["gate"].T
    r["up"] = r["norm2"] @ p["up"].T
    r["silu"] = r["gate"]/(1+np.exp(-r["gate"]))
    r["product"] = r["silu"]*r["up"]
    r["down"] = r["product"] @ p["down"].T
    r["res2"] = r["res1"] + r["down"]
    r["final"] = norm(r["res2"])
    r["logits"] = r["final"] @ p["embedding"].T
    return r, probs

if __name__ == "__main__":
    root = Path(__file__).parent
    spec = json.loads((root/"causal_decoder_explorer.json").read_text(encoding="utf-8"))
    r, weights = decoder([[1,7,11,3]])
    assert {n["id"]:n["shape"] for n in spec["nodes"]} == {k:list(v.shape) for k,v in r.items()}
    gqa = next(n for n in spec["nodes"] if n["id"]=="gqa")
    np.testing.assert_allclose(gqa["views"][0]["weights"], weights[0], atol=1e-7)
    cache=(r["cache_k"],r["cache_v"])
    for t,token in enumerate((5,9),1):
        nxt,_ = decoder([[token]],past=cache)
        full,_ = decoder([[1,7,11,3,5,9][:4+t]])
        np.testing.assert_allclose(nxt["logits"][:,0],full["logits"][:,-1],rtol=1e-4,atol=2e-5)
        cache=(nxt["cache_k"],nxt["cache_v"])
        assert sum(x.nbytes for x in cache)==32*(4+t)
    print("PASS: decoder node shapes, causal attention, prefill, two cached decode steps, KV bytes")
