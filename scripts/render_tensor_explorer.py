from pathlib import Path
import argparse
import json
from graphlib import TopologicalSorter
from tensor_view_checks import validate_views

def render(source, destination):
    data = json.loads(source.read_text(encoding="utf-8-sig"))
    groups = {g["id"]: g for g in data["groups"]}
    nodes = {n["id"]: n for n in data["nodes"]}
    if len(nodes) != len(data["nodes"]) or len(groups) != len(data["groups"]):
        raise ValueError("Node and group IDs must be unique")

    for port in ("inputs", "outputs"):
        if port in data and (not isinstance(data[port], list) or
                             any(not isinstance(key, str) or key not in nodes for key in data[port])):
            raise ValueError(f"{port} must be a list of known node IDs in interface order")
    for n in nodes.values():
        if n["group"] not in groups or any(s not in nodes for s in n["parents"]):
            raise ValueError(f"Unknown group or source at {n['id']}")
        if "formula" in n:
            formula = n["formula"]
            if not isinstance(formula, dict) or not all(isinstance(formula.get(key), str) and formula[key].strip() for key in ("expression", "explanation")):
                raise ValueError(f"Formula at {n['id']} needs an expression and explanation")
            symbols = formula.get("symbols", [])
            if not isinstance(symbols, list) or not all(isinstance(pair, list) and len(pair)==2 and all(isinstance(value, str) for value in pair) for pair in symbols):
                raise ValueError(f"Formula symbols at {n['id']} must be [symbol, meaning] pairs")
            if "example" in formula and not isinstance(formula["example"], str):
                raise ValueError(f"Formula example at {n['id']} must be text")
        shape = n["shape"]
        if n.get("scalar") and shape != []:
            raise ValueError(f"A scalar must have an empty shape at {n['id']}")
        axes = n.get("axes", data.get("axes", []))
        if len(shape) != len(axes) or not all((type(v) is int and v > 0) or (isinstance(v, str) and v.strip()) for v in shape):
            raise ValueError(f"Supply one axis name per numeric or symbolic dimension at {n['id']}")
        if "skipParent" in n and n["skipParent"] not in n["parents"]:
            raise ValueError(f"The shortcut must be an actual input at {n['id']}")
        if "concatAxis" in n:
            axis = n["concatAxis"]
            if n.get("op") != "concat" or axis not in axes or not n["parents"]:
                raise ValueError(f"Invalid concat axis or inputs at {n['id']}")
            k = axes.index(axis)
            sizes = []
            for parent_id in n["parents"]:
                parent = nodes[parent_id]
                if parent.get("axes", data.get("axes", [])) != axes:
                    raise ValueError(f"Concat inputs must share an axis order at {n['id']}")
                for i, (a, b) in enumerate(zip(parent["shape"], shape)):
                    if i != k and isinstance(a, int) and isinstance(b, int) and a != b:
                        raise ValueError(f"Concat input differs along {axes[i]} at {n['id']}")
                sizes.append(parent["shape"][k])
            if isinstance(shape[k], int) and all(isinstance(v, int) for v in sizes) and sum(sizes) != shape[k]:
                raise ValueError(f"Concat extent differs from the input sum at {n['id']}")
    tuple(TopologicalSorter({n["id"]: n["parents"] for n in nodes.values()}).static_order())
    validate_views(data, nodes)
    study = data.get("caseStudy")
    if study is not None:
        if not isinstance(study, dict) or not all(isinstance(study.get(k), str) and study[k].strip()
                                                  for k in ("question", "finding", "evidence")):
            raise ValueError("caseStudy needs a question, finding and evidence")
        actions = study.get("actions")
        if not isinstance(actions, list) or not actions:
            raise ValueError("caseStudy needs a route to the evidence")
        for a in actions:
            if (not isinstance(a, dict) or not isinstance(a.get("label"), str) or not a["label"].strip()
                    or not isinstance(a.get("node"), str) or a["node"] not in nodes):
                raise ValueError("Invalid caseStudy action or node")
            node = nodes[a["node"]]
            views = {v["kind"] for v in node.get("views", [])}
            kind = node.get("walk", {}).get("kind")
            if kind:
                views.add("walk")
            if kind == "conv" or (kind == "linear" and node.get("mac")):
                views.add("lanes")
            if kind == "conv":
                views.update(("dataflow", "pe", "row"))
                if "spike" in node["walk"]:
                    views.add("spike")
            if node.get("mac"):
                views.add("terms")
            if "view" in a and (not isinstance(a["view"], str) or a["view"] not in views):
                raise ValueError(f"Unsupported caseStudy view for {node['id']}")
    stage_sources = {key: set() for key in groups}
    for n in nodes.values():
        stage_sources[n["group"]].update(nodes[p]["group"] for p in n["parents"] if nodes[p]["group"] != n["group"])
    order = tuple(TopologicalSorter(stage_sources).static_order())
    if any("x" not in g or "y" not in g for g in groups.values()):
        depth = {}
        for key in order:
            depth[key] = max((depth[p] + 1 for p in stage_sources[key]), default=0)
        columns = [[key for key in order if depth[key] == i] for i in range(max(depth.values()) + 1)]
        width = max(1280, len(columns) * 200)
        height = max(540, max(map(len, columns)) * 145 + 50)
        data["canvas"] = [width, height]
        for i, column in enumerate(columns):
            for j, key in enumerate(column):
                groups[key].setdefault("x", round(75 + i * (width - 250) / max(1, len(columns) - 1)))
                groups[key].setdefault("y", round(height * (j + 1) / (len(column) + 1) - 12))
    for key, group in groups.items():
        if nodes[group["output"]]["group"] != key:
            raise ValueError(f"Representative output lies outside group {key}")
        if group["family"] not in data["palette"]:
            raise ValueError(f"Unknown color family for {key}")
    if data["initial"] not in groups:
        raise ValueError("Unknown initial group")
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c").replace("&", "\\u0026")
    templates = Path(__file__).resolve().parents[1] / "templates"
    template = (templates / "tensor-explorer.html").read_text(encoding="utf-8")
    for marker, name in (("__ATLAS_TERMS__", "tensor-terms.js"), ("__ATLAS_LLM__", "tensor-llm.js"),
                         ("__ATLAS_FORMULA__", "tensor-formula.js"), ("__ATLAS_DIAGNOSTICS__", "tensor-quant-analysis.js")):
        template = template.replace(marker, (templates / name).read_text(encoding="utf-8"))
    template = template.replace("__TENSOR_ROUTING_JS__", (templates / "tensor-routing.js").read_text(encoding="utf-8"))
    for extension in ("css", "js"):
        asset = (templates / f"tensor-studio.{extension}").read_text(encoding="utf-8")
        template = template.replace(f"__TENSOR_STUDIO_{extension.upper()}__", asset)
    template = template.replace("__TENSOR_MOTION_JS__", (templates / "tensor-motion.js").read_text(encoding="utf-8"))
    template = template.replace("__TENSOR_OPERATOR_JS__", (templates / "tensor-operator.js").read_text(encoding="utf-8"))
    template = template.replace("__TENSOR_FAMILIES_JS__", (templates / "tensor-families.js").read_text(encoding="utf-8"))
    has_walk = any("walk" in n for n in nodes.values())
    for ext in ("css", "js"):
        asset = (templates / f"tensor-walk.{ext}").read_text(encoding="utf-8") if has_walk else ""
        if any(n.get("walk", {}).get("kind") == "linear" for n in nodes.values()):
            asset += "\n" + (templates / f"tensor-fc.{ext}").read_text(encoding="utf-8")
        if any(n.get("walk", {}).get("kind") == "conv" or (n.get("walk", {}).get("kind") == "linear" and n.get("mac")) for n in nodes.values()):
            asset += "\n" + (templates / f"tensor-vector.{ext}").read_text(encoding="utf-8")
            asset += "\n" + (templates / f"tensor-dataflow.{ext}").read_text(encoding="utf-8")
            asset += "\n" + (templates / f"tensor-pe.{ext}").read_text(encoding="utf-8")
        if any(n.get("walk", {}).get("spike") for n in nodes.values()):
            asset += "\n" + (templates / f"tensor-spike.{ext}").read_text(encoding="utf-8")
        template = template.replace(f"__WALK_{ext.upper()}__", asset)
    has_mac = any("mac" in n for n in nodes.values())
    for ext in ("css", "js"):
        asset = (templates / f"tensor-mac.{ext}").read_text(encoding="utf-8") if has_mac else ""
        template = template.replace(f"__MAC_{ext.upper()}__", asset)
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(template.replace("__MODEL_JSON__", payload), encoding="utf-8")

if __name__ == "__main__":
    cli = argparse.ArgumentParser(description="Render a stand-alone Traditional Chinese tensor and topology explorer")
    cli.add_argument("model", type=Path)
    cli.add_argument("html", type=Path)
    args = cli.parse_args()
    render(args.model, args.html)
