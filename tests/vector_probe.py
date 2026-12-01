"""Verify all scheduled scalar pairs and accumulators against the recorded forward pass."""
def observe_vectors(page, path, example):
    result = {"frames": 0, "tail": False}
    for node in (n for n in example["nodes"] if "mac" in n):
        conv = node["id"] == "conv"
        width_out = node["shape"][-1] if conv else 1
        traces = {(t["out"], t["at"][0]*width_out+t["at"][1] if conv else 0): t for t in node["mac"]["traces"]}
        methods = ("split", "lanewise", "output", "spatial") if conv else ("split", "lanewise", "output")
        for method in methods:
            page.goto(path.as_uri()+f"#layer={node['id']}&view=vector&algorithm={method}&width=4&vectors=2")
            panel = page.locator(".vector-panel:not([hidden])[data-ready=true]")
            panel.wait_for()
            assert panel.locator(".vec-mode[aria-pressed=true]").inner_text().startswith(
                {"split":"Split-K","lanewise":"Lane-wise MAC","output":"Output Parallel","spatial":"Spatial Parallel"}[method])
            recorded = panel.evaluate("""p=>{
              const q=s=>p.querySelector(s),all=s=>Array.from(p.querySelectorAll(s));
              const slider=q('.vec-step'),frames=[];
              for(let i=0;i<=Number(slider.max);i++){
                slider.value=i;slider.dispatchEvent(new Event('input'));
                frames.push([all('.vec-lane').map(c=>[...['o','pos','begin','end','sum'].map(k=>Number(c.dataset[k])),
                  ...['.vec-a','.vec-w','.vec-p','.vec-old','.vec-new'].map(k=>[...c.querySelectorAll(k)].map(el=>Number(el.textContent)))]),
                  all('.vec-result[data-acc]').map(r=>[Number(r.dataset.o),Number(r.dataset.pos),Number(r.dataset.acc),r.dataset.done==='true'])]);
              }
              return frames;
            }""")
            seen = {}
            final = {}
            for lanes, accumulators in recorded:
                for o,pos,k0,k1,delta,x,w,products,old,new in lanes:
                    tr = traces[o,pos]
                    assert x == tr["activation"][k0:k1] and w == tr["weight"][k0:k1]
                    assert products == [a*b for a,b in zip(x,w)] and sum(products) == delta
                    if method=="lanewise":
                        previous=[sum(tr["activation"][j]*tr["weight"][j] for j in range(k%8,k,8)) for k in range(k0,k1)]
                        assert previous==old and new==[v+p for v,p in zip(old,products)]
                    seen.setdefault((o,pos),[]).extend(range(k0,k1))
                    result["tail"] |= k1-k0<4
                for o,pos,acc,done in accumulators:
                    tr = traces[o,pos]
                    expected = tr["bias"]+sum(tr["activation"][k]*tr["weight"][k] for k in seen[o,pos])
                    assert acc==expected
                    if done:final[o,pos]=acc
            assert all(indices==list(range(len(traces[key]["weight"]))) for key,indices in seen.items())
            assert final == {key:traces[key]["expected"] for key in seen}
            result[node["id"]+"_"+method] = len(final)
            result["frames"] += len(recorded)
    page.goto(path.as_uri()+"#layer=conv&view=vector&algorithm=split&width=18&vectors=8")
    panel=page.locator(".vector-panel:not([hidden])[data-ready=true]")
    panel.wait_for()
    panel.locator(".vec-slice").select_option("16")
    assert panel.locator(".vec-k").all_text_contents()==["16","17"] and panel.locator(".vec-count").input_value()=="1"
    panel.locator(".vec-play").click()
    page.set_viewport_size({"width":390,"height":844})
    result["fits"]=page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
    page.set_viewport_size({"width":1280,"height":844})
    return result
