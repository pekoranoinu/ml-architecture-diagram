"""Validate optional operator views against the same graph used for rendering."""
import base64
import gzip
from math import isclose, isfinite, prod

def validate_views(model, nodes):
    def integer(x):
        return type(x) is int and x > 0

    def number(x):
        return type(x) in (int, float) and isfinite(x)

    def vector(values, length, lower):
        return isinstance(values, list) and len(values) == length and all(type(x) is int and x >= lower for x in values)

    def extent(node, axis):
        axes = node.get("axes", model.get("axes", []))
        return node["shape"][axes.index(axis)] if axis in axes else None

    def walk_buffer(data, size):
        if isinstance(data, list):
            return len(data) == size and all(number(v) for v in data)
        widths = {"uint8": 1, "int8": 1, "<i2": 2}
        if not isinstance(data, dict) or data.get("dtype") not in widths:
            return False
        try:
            raw = gzip.decompress(base64.b64decode(data["gz"], validate=True))
        except (KeyError, TypeError, ValueError, OSError, EOFError):
            return False
        return len(raw) == size * widths[data["dtype"]]

    def check_walk(n):
        walk = n["walk"]
        def require(ok, message):
            if not ok:
                raise ValueError(f"{n['id']} / walk: {message}")
        require(isinstance(walk, dict) and walk.get("kind") in ("conv", "linear", "flatten")
                and isinstance(walk.get("source"), str) and walk["source"].strip(), "supply kind and captured input source")
        require(len(n["parents"]) == 1, "one activation input required")
        parent = nodes[n["parents"][0]]
        if walk["kind"] == "linear":
            if "matrix" in walk:
                matrix = walk["matrix"]
                require(isinstance(matrix, dict) and len(parent["shape"]) == len(n["shape"]) == 2,
                        "supply X[B,I] and Y[B,O]")
                batch, inputs = parent["shape"]
                rows, outputs = n["shape"]
                require(all(integer(v) for v in (batch, inputs, outputs)) and rows == batch, "matrix dimensions disagree")
                def dense(values, height, width):
                    return isinstance(values, list) and len(values) == height and all(
                        isinstance(row, list) and len(row) == width and all(number(v) for v in row) for row in values)
                x, w, b, y = (matrix.get(k) for k in ("x", "weight", "bias", "output"))
                require(dense(x, batch, inputs) and dense(w, outputs, inputs) and dense([b], 1, outputs)
                        and dense(y, batch, outputs), "incomplete X, W, bias or Y")
                require(all(isclose(sum(a * v for a, v in zip(row, w[o])) + b[o], y[i][o], rel_tol=1e-5, abs_tol=1e-6)
                            for i, row in enumerate(x) for o in range(outputs)), "Y must equal X @ W.T + bias")
                return
            mac = n.get("mac", {})
            require(mac.get("kind") == "linear", "supply complete linear projections")
            traces = mac["traces"]
            require([t["out"] for t in traces] == list(range(extent(n, mac["outputAxis"])))
                    and all(t["activation"] == traces[0]["activation"] for t in traces),
                    "supply every column in order for the same activation row")
            return
        shape = [extent(parent, ax) for ax in ("C", "H", "W")]
        require(all(integer(v) for v in shape) and walk_buffer(walk.get("x"), prod(shape)), "incomplete CHW input")
        if walk["kind"] == "flatten":
            require(n["shape"] == [prod(shape)], "flat vector must match CHW input size")
            return
        k = next((v for v in n.get("views", []) if v["kind"] == "kernel" and "weight" in v), None)
        require(k and k["weight"][1] * k["groups"] == shape[0] and all(integer(extent(n, a)) for a in ("C","H","W")),
                "convolution kernel, groups or feature extents disagree")
        require(not walk.get("rgb") or shape[0] == 3, "RGB requires three input channels")
        if "spike" in walk:
            t = walk["spike"]
            channels, h, w = [extent(n, a) for a in ("C", "H", "W")]
            require(isinstance(t, dict) and channels % k["groups"] == 0 and k.get("bias") is False
                    and "zero" in k.get("paddingMode", "").lower(), "spike trace requires bias-free zero-padded convolution")
            require(vector(t.get("pos"), 2, 0) and t["pos"][0] < h and t["pos"][1] < w, "invalid spike position")
            require(integer(t.get("levels")) and type(t.get("shift")) is int and 0 <= t["shift"] <= 52
                    and all(isinstance(t.get(key),list) and len(t[key]) == channels and all(type(v) is int and
                        (key == "first" or v > 0) for v in t[key]) for key in ("first","spacing")), "invalid spike thresholds")
            require(walk_buffer(t.get("w"), prod(k["weight"])) and walk_buffer(t.get("out"), channels*h*w),
                    "supply all spike weights and the complete output tensor")
            if "parameterSource" in t:
                require(isinstance(t["parameterSource"], str) and t["parameterSource"].strip(), "invalid threshold parameter source")
            if "hist" in t:
                require(vector(t["hist"], t["levels"]+1, 0) and sum(t["hist"]) == channels*h*w, "invalid spike histogram")
        filters = walk.get("filters")
        require(isinstance(filters, list) and filters, "supply a captured output filter")
        seen = set()
        for v in filters:
            require(isinstance(v, dict) and type(v.get("o")) is int and 0 <= v["o"] < k["weight"][0] and v["o"] not in seen
                    and number(v.get("bias")), "invalid filter or bias")
            seen.add(v["o"])
            require(walk_buffer(v.get("w"), prod(k["weight"][1:]))
                    and walk_buffer(v.get("out"), extent(n,"H") * extent(n,"W")), "incomplete filter or output map")

    for name, graph in model.get("graphs", {}).items():
        labels, positions, edges = graph["labels"], graph["positions"], graph["edges"]
        if not labels or len(labels) != len(positions) or len(set(labels)) != len(labels):
            raise ValueError(f"{name}: supply a position for every unique graph node")
        if any(len(p) != 2 or not all(number(x) and 0 <= x <= 1 for x in p) for p in positions) or len(set(map(tuple,positions))) != len(positions):
            raise ValueError(f"{name}: graph positions must be distinct normalized pairs")
        if any(not vector(e, 2, 0) or max(e) >= len(labels) for e in edges):
            raise ValueError(f"{name}: edge endpoint outside graph")
    for n in nodes.values():
        for v in n.get("views", []):
            kind = v["kind"]
            def require(condition, message):
                if not condition:
                    raise ValueError(f"{n['id']} / {kind}: {message}")
            if kind == "quantization":
                w = v.get("weights")
                require(isinstance(w, list) and w and isinstance(w[0], list) and w[0], "supply a nonempty O×I weight matrix")
                cols, rows = len(w[0]), len(w)
                require(all(isinstance(row, list) and len(row) == cols and all(number(x) for x in row) for row in w), "weights must be a rectangular finite matrix")
                scheme = v.get("scheme")
                grouped = scheme in ("group4", "nf4", "affine4", "fp4")
                require((grouped or scheme in ("tensor8", "affine8", "channel8", "ternary")) and integer(v.get("groupSize")) and v.get("provenance"), "supply scheme, comparison group size and weight provenance")
                groups = rows * ((cols + v["groupSize"] - 1) // v["groupSize"]) if grouped else rows if scheme == "channel8" else 1
                if "scales" in v or "zeroPoints" in v:
                    scales = v.get("scales")
                    require(isinstance(scales,list) and len(scales)==groups and all(number(x) and (x>=0 if scheme in ("nf4","fp4","ternary") else x>0) for x in scales), "supply one valid stored scale per domain")
                    if scheme in ("affine4","affine8"):
                        zp = v.get("zeroPoints")
                        limit = 15 if scheme=="affine4" else 255
                        require(isinstance(zp,list) and len(zp)==groups and all(type(x) is int and 0<=x<=limit for x in zp), "affine zero point outside its code range")
                    else:
                        require("zeroPoints" not in v, "selected scheme uses an implicit zero")
            elif kind == "kv_cache":
                require(all(integer(v.get(k)) for k in ("prompt","batch","kvHeads","headDim","layers","bytes","queryHeads")), "positive cache dimensions required")
                require(type(v.get("decodeSteps")) is int and v["decodeSteps"]>=0 and v["queryHeads"]%v["kvHeads"]==0, "invalid decode steps or head grouping")
                require(v.get("dtype") and v.get("provenance"), "supply actual cache dtype and provenance")
                for name,k in (("B","batch"),("Hkv","kvHeads"),("T","prompt"),("Dh","headDim")):
                    size=extent(n,name)
                    require(size is not None and (not integer(size) or size==v[k]), "cache shape disagrees with "+name)
            elif kind == "kernel":
                require(len(n["parents"]) == 1, "supply one activation input")
                for key in ("kernel", "stride", "dilation"):
                    require(vector(v.get(key), 2, 1), f"{key} must be [height,width]")
                require(vector(v.get("pad"), 4, 0) and v.get("paddingMode"), "supply top/left/bottom/right padding and boundary rule")
                parent = nodes[n["parents"][0]]
                for i, axis in enumerate(("H", "W")):
                    src, dst = extent(parent, axis), extent(n, axis)
                    require(src is not None and dst is not None, f"missing {axis} axis")
                    if integer(src) and integer(dst):
                        e = (v["kernel"][i]-1)*v["dilation"][i]+1
                        available = src + v["pad"][i] + v["pad"][i+2] - e
                        # The kernel view currently represents the floor output convention.
                        require(available//v["stride"][i]+1 == dst, f"{axis} extent disagrees with kernel geometry")
                if "weight" in v:
                    w = v["weight"]
                    require(vector(w, 4, 1) and w[2:] == v["kernel"] and integer(v.get("groups")) and w[0]%v["groups"] == 0, "invalid OIHW/groups")
                    require(not integer(extent(n,"C")) or w[0] == extent(n,"C"), "output filter count differs from C")
                    require(isinstance(v.get("bias"),bool) and (integer(v.get("bits")) or v.get("dtype")), "specify bias and weight precision")
            elif kind == "spike":
                require(integer(v.get("positive")) and integer(v.get("negative")), "supply positive/negative count caps")
                for key in ("thPos","thNeg"):
                    t = v.get(key,[])
                    require(len(t)==2 and all(number(x) for x in t) and 0<t[0]<=t[1], "invalid integer threshold bounds")
            elif kind == "activation":
                require(v.get("fn") in ("relu","leaky_relu","sigmoid","tanh","silu","gelu","gelu_tanh"), "unsupported pointwise function")
                if v["fn"] == "leaky_relu":
                    require(number(v.get("slope")), "supply the source slope")
            elif kind == "softmax":
                require(extent(n,v.get("axis")) is not None and len(v.get("logits",[]))>0 and all(number(x) for x in v["logits"]) and v.get("provenance"), "supply axis and labeled example logits")
                length = extent(n,v["axis"])
                require(not integer(length) or length==len(v["logits"]), "example vector must span the reduction axis")
            elif kind == "attention":
                require(all(integer(v.get(k)) for k in ("heads","dk","dv")), "supply head count and QK/V widths")
                require(all(integer(v.get(k)) or isinstance(v.get(k),str) and v[k] for k in ("tq","tk")), "supply Q and KV lengths")
                kv=v.get("kvHeads",v["heads"])
                require(integer(kv) and v["heads"]%kv==0, "Q heads must divide into KV groups")
                require(v.get("mask") in ("causal","none","explicit") and ("scale" not in v or number(v["scale"])), "unsupported attention mask or scale")
                if "sourceIds" in v:
                    require(len(v["sourceIds"])==3 and all(k in n["parents"] for k in v["sourceIds"]), "Q/K/V must reference actual input nodes")
                matrices = []
                if v["mask"]=="explicit":
                    matrices.append(v["visible"])
                    require(all(type(x) is bool for row in v["visible"] for x in row), "visibility matrix must use boolean entries")
                if "weights" in v:
                    require(len(v["weights"])==v["heads"] and v.get("provenance"), "expected recorded weights for each query head")
                    require(all(number(x) and 0<=x<=1 for matrix in v["weights"] for row in matrix for x in row), "expect probabilities after softmax")
                    matrices.extend(v["weights"])
                if matrices:
                    rows, cols = len(matrices[0]), len(matrices[0][0]) if matrices[0] else 0
                    require(rows>0 and cols>0 and all(len(a)==rows and all(len(r)==cols for r in a) for a in matrices), "inconsistent attention grid")
                    require((not integer(v["tq"]) or v["tq"]==rows) and (not integer(v["tk"]) or v["tk"]==cols), "recorded batch sample must match Q/K lengths")
            elif kind == "ffn":
                path = v.get("path",[])
                require(len(path)>=2 and n["id"] in path and all(k in nodes for k in path), "supply the real FFN node IDs")
                require(len(nodes[path[0]]["parents"])==1 and all(nodes[b]["parents"]==[a] for a,b in zip(path,path[1:])), "FFN view requires an ordered sequential path")
                stages = [nodes[path[0]]["parents"][0],*path]
                require(all(integer(extent(nodes[k],v["axis"])) for k in stages), "feature widths must be known")
            elif kind == "graph":
                graph = model.get("graphs",{}).get(v.get("graph"))
                require(graph is not None and v.get("reduce") and v.get("update"), "supply the data graph, reducer and update")
                count = len(graph["labels"])
                require(type(v.get("initial",0)) is int and 0<=v.get("initial",0)<count, "invalid target node")
                if "output" in v or "aggregate" in v:
                    for key in ("output","aggregate"):
                        rows=v.get(key,[])
                        require(len(rows)==count and all(isinstance(r,list) and r and all(number(x) for x in r) for r in rows), "traces must include every graph node")
            elif kind == "lif":
                require(all(number(v.get(k)) for k in ("initial","decay","threshold")) and v.get("drive") and all(number(x) for x in v["drive"]), "invalid neuron state or current trace")
                require(v["reset"]=="subtract" or v["reset"]=="fixed" and number(v.get("resetValue")), "supply reset rule")
                require(v.get("provenance"), "name the origin of the current trace")
            elif kind == "pipeline":
                require(v.get("stages") and all(len(s)==2 for s in v["stages"]) and isinstance(v.get("facts"),list), "supply labeled stages, dimensions and facts")
            else:
                raise ValueError(f"{n['id']}: unknown operator view {kind}")
        if "mac" in n:
            mac = n["mac"]
            def check(ok, why):
                if not ok:
                    raise ValueError(f"{n['id']} / MAC: {why}")
            check(isinstance(mac, dict) and mac.get("kind") in ("conv2d", "linear") and
                  isinstance(mac.get("source"), str) and mac["source"].strip(), "supply operator kind and data source")
            check(len(n["parents"]) == 1, "supply one activation input")
            parent = nodes[n["parents"][0]]
            conv = mac["kind"] == "conv2d"
            inputs = extent(parent, "C" if conv else mac.get("inputAxis"))
            outputs = extent(n, "C" if conv else mac.get("outputAxis"))
            check(integer(inputs) and integer(outputs), "captured feature axes need concrete extents")
            terms = inputs
            if conv:
                k = next((v for v in n.get("views", []) if v["kind"]=="kernel" and "weight" in v), None)
                check(k is not None and k["weight"][1]*k["groups"]==inputs, "supply matching convolution kernel and groups")
                terms = k["weight"][1]*k["kernel"][0]*k["kernel"][1]
            traces = mac.get("traces")
            check(isinstance(traces,list) and traces, "supply recorded scalar outputs")
            for trace in traces:
                check(isinstance(trace,dict) and type(trace.get("out")) is int and 0<=trace["out"]<outputs, "output index outside layer")
                if conv:
                    where = trace.get("at")
                    check(vector(where,2,0) and all(integer(extent(n,axis)) and pos<extent(n,axis)
                          for axis,pos in zip(("H","W"),where)), "output coordinate outside feature map")
                for key in ("activation","weight"):
                    values = trace.get(key)
                    check(isinstance(values,list) and len(values)==terms and all(number(x) for x in values), f"{key} must cover every term")
                check(number(trace.get("bias")) and number(trace.get("expected")), "supply bias and recorded preactivation")
                total = trace["bias"]
                for x,w in zip(trace["activation"],trace["weight"]):
                    total += x*w
                expected = trace["expected"]
                exact = type(total) is int and type(expected) is int
                check(total == expected if exact else isclose(total, expected, rel_tol=1e-6, abs_tol=1e-8),
                      "bias + dot product differs from recorded preactivation")
        if "walk" in n:
            check_walk(n)
