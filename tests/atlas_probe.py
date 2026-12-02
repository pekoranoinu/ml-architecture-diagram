"""Offline browser observations for atlas_minitest.rb. Render fresh files for every test run."""
from pathlib import Path
import json
import os
import sys
import tempfile
import numpy as np
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(ROOT/"scripts"),str(ROOT/"examples")]
from render_tensor_explorer import render
from tensor_view_checks import validate_views
from llm_quant_walkthroughs import comparison_weights, decoder, decoder_parameters, quantize, SCHEMES
from mac_explorer import spec as mac_example
from spike_conv_explorer import spec as spike_example
from vector_probe import observe_vectors
from dataflow_probe import observe_dataflow
from analysis_probe import observe_analysis
from test_tensor_explorer_routing import CHECK

def observations():
    obs=dict(errors=[],geometry=[],bounds=[],panel_labels=[],gloss=[],mobile=[],operators=0)
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as w:
        root=Path(temp)
        names=("unet","lstm","moe","dual_encoder","causal_decoder","quantization","lif")
        for name in names:
            source=ROOT/"examples"/("lif_cell.json" if name=="lif" else name+"_explorer.json")
            render(source,root/(name+".html"))
        example=mac_example()
        (root/"mac.json").write_text(json.dumps(example),encoding="utf8")
        render(root/"mac.json",root/"mac.html")
        browser=w.chromium.launch(channel=os.environ.get("ATLAS_BROWSER_CHANNEL","msedge" if os.name=="nt" else "chromium"))
        page=browser.new_page(offline=True,reduced_motion="reduce",color_scheme="dark")
        page.on("pageerror",lambda err:obs["errors"].append(str(err)))
        def open_layer(name,layer):
            page.goto((root/(name+".html")).as_uri()+"#layer="+layer)
            if page.evaluate("nid")!=layer or page.evaluate("mode")!="operator":page.evaluate("id=>selectNode(id,'operator')",layer)
        for name in names:
            page.goto((root/(name+".html")).as_uri())
            for width,theme in [(1280,"dark"),(390,"light")]:
                page.set_viewport_size({"width":width,"height":840})
                page.locator('.appearance-menu summary').click()
                page.locator('#appearance [data-mode="'+theme+'"]').click()
                for gid in [None,*page.evaluate("M.groups.map(g=>g.id)")]:
                    if gid:page.evaluate("g=>selectNode(groups.get(g).output,'detail')",gid)
                    else:page.locator("#all").click()
                    hits=page.evaluate(CHECK)
                    if hits:obs["geometry"].append([name,gid,hits[:3]])
                    clipped=page.evaluate("""()=>{const r=svg.getBoundingClientRect();return [...svg.querySelectorAll('text')].filter(t=>{const b=t.getBoundingClientRect();return b.left<r.left-1||b.right>r.right+1||b.top<r.top-1||b.bottom>r.bottom+1}).map(t=>t.textContent)}""")
                    if clipped:obs["bounds"].append([name,gid,clipped[:2]])
                obs["mobile"].append(page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"))
            for k in page.evaluate("M.nodes.map(n=>n.id)"):
                page.evaluate("id=>selectNode(id,'operator')",k)
                if page.locator(".family-view").count():page.locator("#opView").select_option("family")
                for tab in page.locator(".family-tabs button").all():
                    tab.click()
                    chart=page.locator(".family-figure svg")
                    if not chart.evaluate("s=>s.childElementCount>0"):obs["errors"].append(k)
                    overlaps=chart.evaluate("""s=>{const labels=[...s.querySelectorAll('text')],boxes=labels.map(n=>n.getBoundingClientRect()),collisions=[];
                      boxes.forEach((a,i)=>boxes.slice(0,i).forEach((b,j)=>{if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)collisions.push([labels[i].textContent,labels[j].textContent])}));return collisions}""")
                    if overlaps:obs["panel_labels"].append([name,k,overlaps])
                obs["operators"]+=1
        open_layer("unet","cat2")
        obs["concat"]=page.locator(".merge-equation").get_attribute("data-equation")
        obs["concat_time"]=page.evaluate("""()=>{const t={axes:['B','T'],shape:[1,'Tpast']},one={axes:['B','T'],shape:[1,1]};nodes.set('__past',t);nodes.set('__one',one);
            try{return amountLine(mergeAmounts({op:'concat',concatAxis:'T',axes:['B','T'],shape:[1,'Tpast+2'],parents:['__past','__one','__one']}))}
            finally{nodes.delete('__past');nodes.delete('__one')}}""")
        page.locator("#detail").click()
        obs["zoom_clearance"]=[]
        page.locator(".graph-tools summary").click()
        for _ in range(2):
            page.locator("#zoom").click()
            obs["zoom_clearance"].extend(page.evaluate(CHECK))
        open_layer("unet","cat2")
        obs["boundaries"]=[]
        for i in (0,31,32,47):
            page.locator("#element").fill(str(i));obs["boundaries"].append(page.locator("#mapping").inner_text())
        obs["gloss"]=page.locator("#micro h2 small").evaluate("(e)=>[e.textContent,parseFloat(getComputedStyle(e).fontSize),parseFloat(getComputedStyle(e.parentElement).fontSize)]")
        open_layer("causal_decoder","res1")
        obs["residual"]=[page.locator("#micro h2").text_content(),page.locator(".merge-equation").get_attribute("data-equation")]
        open_layer("causal_decoder","cache_k")
        cache_slider=page.locator(".family-details input[type=range]")
        obs["cache_reports"]=[]
        for i in (0,1,2):
            cache_slider.fill(str(i));obs["cache_reports"].append(page.locator('[data-readout=cache]').inner_text())
        open_layer("causal_decoder","gqa")
        page.locator(".family-details input[type=range]").first.fill("3")
        obs["head_report"]=page.locator('[data-readout=attention]').inner_text()
        obs["gqa_scene"]=[page.locator("#scene").get_attribute("data-kind"),page.locator("#scene polygon").count(),page.locator("#sceneEncoding").text_content()]
        obs["blocked_attention_cells"]=page.locator('[data-allowed="0"]').count()
        spec=json.loads((ROOT/"examples"/"causal_decoder_explorer.json").read_text(encoding="utf-8"))
        values,probs=decoder([[1,7,11,3]])
        obs["decoder_shapes"]={n["id"]:n["shape"] for n in spec["nodes"]}=={k:list(v.shape) for k,v in values.items()}
        actual=next(n for n in spec["nodes"] if n["id"]=="gqa")["views"][0]["weights"]
        obs["attention_error"]=float(np.max(np.abs(probs[0]-actual)))
        cache=(values["cache_k"],values["cache_v"]);obs["decode_errors"]=[]
        for i,t in enumerate((5,9),1):
            values,_=decoder([[t]],past=cache);cache=(values["cache_k"],values["cache_v"])
            whole,_=decoder([[1,7,11,3,5,9][:4+i]])
            obs["decode_errors"].append(float(np.max(np.abs(values["logits"][:,0]-whole["logits"][:,-1]))))
        open_layer("quantization","group4")
        obs["weight_scene"]=[page.locator("#scene").get_attribute("data-kind"),page.locator("#scene polygon").count()]
        obs["quant"]={}
        page.locator('.appearance-menu summary').click()
        page.locator('#appearance [data-mode="dark"]').click()
        obs["paper"]=page.evaluate("getComputedStyle(document.body).backgroundColor")
        for scheme in SCHEMES:
            page.locator(".family-details select").select_option(scheme)
            page.locator(".family-details input").fill("31")
            probe=page.evaluate("""k=>{const v=nodes.get('group4').views[0],q=quantizeMatrix(v.weights,k,v.groupSize,k===v.scheme?v:{});return {codes:q.cells.map(c=>c.code),decoded:q.cells.map(c=>c.recon),bytes:[q.payload,q.metadata],mse:q.mse}}""",scheme)
            matrix=comparison_weights();code,recon,_,_=quantize(matrix,scheme)
            probe["codes_match"]=np.array_equal(code.ravel(),probe.pop("codes"))
            probe["max_diff"]=float(np.max(abs(recon.ravel()-probe.pop("decoded"))))
            probe["mse_diff"]=abs(probe["mse"]-float(np.mean((matrix-recon)**2)))
            probe["displayed_mse"]=page.locator(".quant-metrics b").first.inner_text()
            probe["scene_scheme"]=page.locator("#sceneEncoding").text_content()
            probe["index"]=page.locator(".family-figure svg").text_content()
            probe["hist_counts"]=[page.locator('[data-series="'+k+'"]').evaluate_all("bars=>bars.map(b=>Number(b.dataset.count))") for k in ("original","recon")]
            lo,hi=min(matrix.min(),recon.min()),max(matrix.max(),recon.max())
            probe["hist_match"]=all(np.array_equal(np.histogram(values,bins=np.linspace(lo,hi,11))[0],counts) for values,counts in zip((matrix,recon),probe["hist_counts"]))
            rmse=page.locator("[data-channel][data-rmse]").evaluate_all("bars=>bars.map(b=>[Number(b.dataset.channel),Number(b.dataset.rmse)])")
            probe["rmse_error"]=max(abs(value-np.sqrt(np.mean((matrix[row]-recon[row])**2))) for row,value in rmse)
            probe["equation"]=page.locator(".math-equation").inner_text()
            probe["substitution"]=page.locator(".math-example").inner_text()
            probe["comparison"]=page.locator('.scheme-compare button[aria-pressed="true"]').count()
            obs["quant"][scheme]=probe
        page.locator('.scheme-compare tr[data-scheme="fp4"] button').click()
        page.locator(".family-details input").fill("22")
        obs["linked"]=[page.locator(".family-details select").input_value(),page.locator(".math-example").inner_text()]
        obs["fp4_ties"]=page.evaluate("quantizeMatrix([[-6,-.25,.25,.75,1.25,2.5,5,6]],'fp4',8,{scales:[1]}).cells.map(c=>c.code)")
        obs["zero_tests"]=page.evaluate("['fp4','affine4','ternary'].map(k=>quantizeMatrix([[0,0,0]],k,2).cells.every(c=>c.recon===0 && c.error===0))")
        obs["affine4_tail"]=page.evaluate("quantizeMatrix([[0,1,2,3,4]],'affine4',2).metadata")
        open_layer("causal_decoder","cache_k");page.locator(".family-details input").fill("2")
        obs["cache_substitution"]=page.locator(".math-example").inner_text()
        open_layer("lstm","i");page.locator(".family-details input").fill("2")
        obs["gate"]=[page.locator(".math-equation").inner_text(),page.locator(".math-example").inner_text()]
        open_layer("quantization","fp4")
        obs["chart_fit"]=[]
        for width in (320,360,390,1280):
            page.set_viewport_size({"width":width,"height":810})
            obs["chart_fit"].append(page.locator(".family-view").evaluate("""view=>{const bounds=view.getBoundingClientRect();
              return [...view.querySelectorAll('.diagnostic-figure, .scheme-compare td, .scheme-compare button')].every(el=>{const r=el.getBoundingClientRect();return r.left>=bounds.left-1&&r.right<=bounds.right+1})}"""))
        open_layer("unet","cat2");page.locator("#element").fill("32")
        obs["concat_substitution"]=page.locator(".math-example").inner_text()
        obs["rounds"]=page.evaluate("[-2.5,-1.5,-.5,.5,1.5,2.5].map(nearestEven)")
        obs["stored_codes"]=page.evaluate("quantizeMatrix([[0,1,500]],'affine8',4,{scales:[.5],zeroPoints:[19]}).cells.map(v=>v.code)")
        obs["odd_group"]=page.evaluate("Object.fromEntries(Object.entries(quantizeMatrix([[0,0,0,0,0],[2,2,2,2,2]],'nf4',3)).filter(([k])=>['blocks','payload'].includes(k)))")
        open_layer("causal_decoder","proj")
        actual=page.evaluate("()=>{const v=nodes.get('proj').views[0];return quantizeMatrix(v.weights,v.scheme,v.groupSize,v).cells.map(x=>x.recon)}")
        obs["w4_error"]=float(np.max(abs(np.array(actual)-quantize(decoder_parameters()['o'],'group4')[1].ravel())))
        obs["invalid"]=[]
        for v in [dict(kind="quantization",weights=[[0],[1,2]],scheme="group4",groupSize=4,provenance="test"),
                  dict(kind="quantization",weights=[[1]],scheme="affine8",groupSize=1,scales=[1],provenance="test"),
                  dict(kind="kv_cache",prompt=1,decodeSteps=-1,batch=1,kvHeads=3,queryHeads=4,headDim=4,layers=1,bytes=2,dtype="FP16",provenance="test")]:
            try:validate_views({},{"x":{"id":"x","axes":["O","I"],"shape":[1,1],"views":[v]}})
            except ValueError:obs["invalid"].append(True)
            else:obs["invalid"].append(False)
        open_layer("unet","cat2")
        motion=obs["motion"]={}
        motion["reduced"]=page.evaluate("!motionView.running")
        shares=obs["shares"]={}
        shares["lanes"]=page.locator(".signal-lane-size").all_text_contents()
        shares["output"]=page.locator(".signal-output-size").all_text_contents()
        shares["amounts"]=page.locator(".allocation-size").all_text_contents()
        shares["ranges"]=page.locator(".allocation-range").all_text_contents()
        shares["widths"]=page.locator(".allocation-bar span").evaluate_all("bars=>bars.map(b=>b.getBoundingClientRect().width/b.parentElement.getBoundingClientRect().width)")
        shares["fonts"]=page.evaluate("""()=>['h1','#opBack','.math-equation','.signal-lane-size','.allocation-size','.signal-status'].map(s=>{
            const el=document.querySelector(s);return el&&getComputedStyle(el).fontFamily.split(',')[0].trim()})""")
        shares["fits"]=[]
        for width in (320,390,1280):
            page.set_viewport_size({"width":width,"height":844})
            shares["fits"].append(page.locator(".signal-stage").evaluate("""stage=>[...stage.querySelectorAll('.allocation-key button,.allocation-range,.allocation-head,.signal-output-size')].every(e=>{
                const r=e.getBoundingClientRect(),p=stage.getBoundingClientRect();return r.width>0&&r.left>=p.left-1&&r.right<=p.right+1&&e.scrollWidth<=e.clientWidth+1})"""))
        if page.locator(".allocation-key button").count():
            page.locator(".allocation-key button").nth(1).focus()
            page.keyboard.press("Enter")
            shares["picked"]=[page.locator("#element").input_value(),page.locator(".allocation-key button").nth(1).get_attribute("aria-pressed")]
        else:shares["picked"]=[]
        page.locator('.signal-source[data-slot="1"]').focus()
        page.keyboard.press("Enter")
        motion["branch"]=[page.locator(".signal-figure").get_attribute("data-branch"),page.locator("#element").input_value(),page.locator("#mapping").inner_text()]
        positions=[]
        for percentage in (15,35,50,73):
            page.locator(".signal-time").fill(str(percentage))
            positions.append([page.locator(".signal-canvas").get_attribute("data-phase"),page.locator(".signal-packet").get_attribute("transform")])
        motion["positions"]=positions
        motion["slices"]=[page.locator(".signal-figure [data-wafer]").count()]
        page.locator(".signal-spread").click();motion["slices"].append(page.locator(".signal-figure [data-wafer]").count())
        page.locator("#flowNext").click()
        motion["next"]=page.evaluate("nid")
        page.locator("#opBack").click()
        motion["return"]=page.evaluate("[nid,motionView.branch,motionView.time,motionView.spread,elementIndex,motionView.running]")
        page.locator(".signal-time").focus();page.keyboard.press("ArrowLeft")
        motion["scrub"]=page.locator(".signal-time").input_value()
        page.locator(".signal-play").click()
        page.wait_for_function("motionView.time>.75")
        page.locator(".signal-play").click()
        motion["paused"]=page.evaluate("!motionView.running")
        page.locator(".signal-time").fill("99");page.locator(".signal-play").click()
        page.wait_for_function("motionView.time===1&&!motionView.running")
        motion["ended"]=page.locator(".signal-play").inner_text()
        page.keyboard.press("Escape")
        motion["stage_focus"]=page.evaluate("[mode,document.activeElement.dataset.id,nid]")
        shares["fonts"].append(page.locator("#diagram text").first.evaluate("el=>getComputedStyle(el).fontFamily.split(',')[0].trim()"))
        page.keyboard.press("Escape");page.keyboard.press("Enter")
        motion["reenter"]=page.evaluate("[mode,document.activeElement.dataset.id===nid]")
        page.locator("#graphNext").click();page.locator("#graphPrev").click()
        motion["clock"]=page.evaluate("[phase,playing]")
        edge=page.get_by_role("button",name="追蹤 #enc2 → #cat2，輸入 2",exact=True)
        motion["wire_color"]=page.locator('path[data-from="enc2"][data-to="cat2"]').get_attribute("stroke")
        edge.focus();page.keyboard.press("Enter")
        motion["wire"]=page.evaluate("[nid,motionView.branch,elementIndex,document.activeElement.tagName]")
        open_layer("causal_decoder","res1")
        motion["shortcut"]=page.evaluate("document.querySelector('.signal-figure path[data-input][stroke-dasharray]').dataset.input===String(nodes.get(nid).parents.indexOf(nodes.get(nid).skipParent))")
        shares["residual"]=[page.locator(".signal-lane-size").all_text_contents(),page.locator(".allocation-bar").count(),page.locator(".signal-output-size").all_text_contents()]
        open_layer("unet","cat2")
        def time_axis_counts(symbolic):
            return page.evaluate("""symbolic=>{
                const op=nodes.get('cat2'),a=nodes.get('up2'),b=nodes.get('enc2');
                for(const node of [op,a,b])node.axes=['B','T','H','W'];
                op.concatAxis='T';op.parents=[a.id,b.id,b.id];
                a.shape[1]=symbolic?'Tpast':2;b.shape[1]=1;op.shape[1]=symbolic?'Tpast+2':4;
                showOperator();
                const labels=[...document.querySelectorAll('.signal-lane-size')];
                const paths=[...document.querySelectorAll('.signal-figure path[data-input]')];
                const clear=[...labels,...document.querySelectorAll('.signal-lane-id')].every(el=>{const b=el.getBBox();return paths.every(path=>{
                  const len=path.getTotalLength();for(let d=0;d<len;d+=2){const pt=path.getPointAtLength(d);
                    if(pt.x>b.x-1&&pt.x<b.x+b.width+1&&pt.y>b.y-1&&pt.y<b.y+b.height+1)return false}return true})});
                return [labels.map(el=>el.textContent),document.querySelector('.signal-output-size').textContent,document.querySelectorAll('.allocation-bar span').length,clear];
            }""",symbolic)
        shares["time"]=time_axis_counts(False)
        shares["symbolic"]=time_axis_counts(True)
        open_layer("moe","y");page.locator("#opView").select_option("flow");page.locator(".operand-pick").last.click()
        motion["many"]=page.evaluate("[nodes.get(nid).parents.length,motionView.branch,document.querySelectorAll('.signal-source').length,document.querySelector('.signal-window').textContent]")
        motion["fits"]=[]
        for width in (320,360,390,1280):
            page.set_viewport_size({"width":width,"height":844})
            motion["fits"].append(page.locator(".signal-stage").evaluate("""s=>{const box=s.getBoundingClientRect();return [...s.querySelectorAll('.signal-controls>*')].filter(e=>!e.hidden).every(e=>{const b=e.getBoundingClientRect();return b.left>=box.left-1&&b.right<=box.right+1})&&document.documentElement.scrollWidth<=innerWidth+1}"""))
        walk=obs["walk"]={}
        for layer in ("conv","flatten","fc"):
            page.goto((root/"mac.html").as_uri()+"#layer="+layer+"&view=walk")
            page.wait_for_function("id=>nid===id && !!document.querySelector('.walk[data-ready=true]')",arg=layer)
            assert not page.locator(".walk-details[open]").count()
            marks=page.locator(".walk-step")
            frames=[]
            for i in range(int(marks.get_attribute("max"))+1):
                marks.fill(str(i))
                frames.append([page.locator(".walk-frame").inner_text(),page.locator(".walk-eq").inner_text()])
            walk[layer]=frames
            if layer=="conv":
                page.get_by_label("Output filter",exact=False).select_option("1")
                page.wait_for_function("document.querySelector('.walk-eq').textContent.endsWith('= -6')")
                page.locator(".walk").get_by_label("Input channel",exact=False).select_option("1")
                walk["slice"]=page.locator(".walk-meta").inner_text()
        mac=obs["mac"]={"totals":{},"frames":0,"fits":[],"invalid":[]}
        for node in (n for n in example["nodes"] if "mac" in n):
            url=(root/"mac.html").as_uri()+"#layer="+node["id"]+"&view=terms"
            page.goto(url)
            page.wait_for_function("id=>nid===id",arg=node["id"])
            assert page.locator(".mac-play").get_attribute("aria-pressed")=="false"
            totals=[]
            for index,trace in enumerate(node["mac"]["traces"]):
                page.locator(".mac-trace").select_option(str(index))
                frames=page.evaluate("""()=>{const q=s=>document.querySelector(s),slider=q('.mac-step');
                    return Array.from({length:Number(slider.max)},(_,i)=>{
                      slider.value=i+1;slider.dispatchEvent(new Event('input'));
                      return [...document.querySelectorAll('.mac-cell[data-state=current]')].map(e=>Number(e.textContent))
                        .concat([q('.mac-product').textContent,Number(q('.mac-sum').textContent),q('.mac-counter').textContent]);
                    })}""")
                running=trace["bias"]
                for i,(a,w) in enumerate(zip(trace["activation"],trace["weight"])):
                    running+=a*w
                    rhs=f"({w})" if w<0 else str(w)
                    assert frames[i]==[a,w,f"{a} × {rhs} = {a*w}",running,f"{i+1} / {len(frames)}"],(node["id"],index,i)
                assert running==trace["expected"]
                totals.append(running)
                mac["frames"]+=len(frames)
            mac["totals"][node["id"]]=totals
        assert page.locator(".mac-last").is_disabled()
        page.locator(".mac-prev").click()
        mac["previous"]=page.locator(".mac-counter").inner_text()
        page.locator(".mac-next").click()
        page.locator(".mac-rate").select_option("4")
        page.locator(".mac-play").click()
        page.wait_for_function("document.querySelector('.mac-step').value==='8' && document.querySelector('.mac-play').getAttribute('aria-pressed')==='false'")
        mac["replayed"]=page.locator(".mac-sum").inner_text()
        page.locator(".mac-trace").select_option("0")
        mac["reset"]=page.locator(".mac-counter").inner_text()
        for width in (320,390,1280):
            page.set_viewport_size({"width":width,"height":850})
            mac["fits"].append(page.locator(".mac-panel").evaluate("""p=>{const box=p.getBoundingClientRect();
              return [...p.querySelectorAll('button,input,select,.mac-cell,.mac-product,.mac-sum')].every(e=>{
                const b=e.getBoundingClientRect();return b.width>0 && b.left>=box.left-1 && b.right<=box.right+1
              }) && document.documentElement.scrollWidth<=innerWidth+1}"""))
        for key,value in [("at",[2,0]),("activation",[1]),("expected",999)]:
            bad=mac_example()
            next(n for n in bad["nodes"] if n["id"]=="conv")["mac"]["traces"][0][key]=value
            try:validate_views(bad,{n["id"]:n for n in bad["nodes"]})
            except ValueError as err:mac["invalid"].append("MAC" in str(err))
        obs["vectors"]=observe_vectors(page,root/"mac.html",example)
        obs["stationary"]=observe_dataflow(page,root,example)
        obs["case_studies"]=observe_analysis(page,root)
        spike = spike_example()
        (root/"spike.json").write_text(json.dumps(spike),encoding="utf8")
        render(root/"spike.json",root/"spike.html")
        page.goto((root/"spike.html").as_uri()+"#layer=spike&view=spike&out=0&in=0&x=2&y=2")
        page.locator('.sp-inspector[data-match=true]').wait_for()
        page.locator(".sp-tap").nth(4).click()
        obs["spike"] = dict(comparisons=page.locator(".sp-comparison b").all_text_contents(),
                            mapping=page.locator(".sp-match span").all_text_contents())
        chart=page.locator(".sp-curve")
        slider=page.locator(".sp-probe")
        observed=page.locator(".sp-recorded").inner_text()
        obs["spike"]["transfer"]=[]
        for value in (-5,-4,-2,-1,1,2,4,5):
            slider.fill(str(value))
            obs["spike"]["transfer"].append(int(chart.get_attribute("data-count")))
            assert page.locator(".sp-recorded").inner_text()==observed
        page.locator(".sp-reset").click()
        obs["spike"]["reference"]=[chart.get_attribute("data-input"),chart.get_attribute("data-count")]
        slider.focus()
        page.keyboard.press("ArrowLeft")
        assert chart.get_attribute("data-input")=="-5"
        page.locator(".sp-y").fill("0")
        page.locator(".sp-x").fill("0")
        page.locator(".sp-tap").first.click()
        obs["spike"]["padding"] = page.locator(".sp-a").inner_text()
        obs["spike"]["shift"] = page.locator(".sp-shift").inner_text()
        page.reload()
        page.locator('.sp-inspector[data-match=true]').wait_for()
        obs["spike"]["restored"] = [page.locator(cls).input_value() for cls in (".sp-out",".sp-channel",".sp-y",".sp-x")]
        page.goto((root/"mac.html").as_uri()+"#layer=conv&view=terms")
        page.locator(".mac-step").fill("10")
        obs["spike"]["scalar_location"] = page.locator(".mac-map-index").inner_text()
        browser.close()
    return obs

if __name__=="__main__":
    print(json.dumps(observations(),ensure_ascii=True))
