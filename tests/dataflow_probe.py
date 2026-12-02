"""Check spatial schedules against scalar products and inspect real interactive NMS decisions."""
from detection_replay import render as render_detection, scene


def observe_dataflow(page, root, model):
    conv = next(n for n in model['nodes'] if n['id']=='conv')
    path=(root/'mac.html').as_uri()
    counts={}
    for mode in ('os','ws','rs'):
        page.goto(path+'#layer=conv&view=dataflow&stationary='+mode)
        panel=page.locator('.df-panel[data-ready=true]:visible')
        panel.wait_for()
        assert not page.locator('.signal-stage').count()
        assert panel.get_attribute('data-mode')==mode
        for o,rec in enumerate(conv['walk']['filters']):
            panel.locator('select').select_option(str(o))
            captured=panel.evaluate("""p=>{const t=p.querySelector('.df-time'),seen=[];
                for(let i=0;i<=+t.max;i++){t.value=i;t.oninput();seen.push([+p.dataset.k,p.dataset.positions.split(',').map(Number),+p.dataset.sum,+p.dataset.ref])}
                return seen}""")
            seen=set()
            for k,positions,total,ref in captured:
                assert total==ref==rec['out'][positions[0]]
                terms=range(k,k+(9 if mode=='rs' else 1))
                for pos in positions:
                    for term in terms:
                        assert (pos,term) not in seen
                        seen.add((pos,term))
            assert len(seen)==len(rec['out'])*len(rec['w'])
            counts[mode]=len(captured)
        panel.locator('.df-time').fill('0')
        before=panel.get_attribute('data-positions')
        panel.get_by_text('下一幀 ›',exact=True).click()
        assert (panel.get_attribute('data-positions')==before)==(mode=='os')
    page.goto(path+'#layer=conv&view=vector')
    page.locator('.df-panel[data-ready=true]:visible').wait_for()
    page.goto(path+'#layer=conv&view=pe')
    array=page.locator('.pe-panel[data-ready=true]:visible')
    array.wait_for()
    assert array.locator('.pe-card').count()==3 and array.locator('.pe-chip').count()==18
    array.locator('.pe-time').fill('3')
    array.locator('.pe-ws .pe-chip').nth(4).click()
    assert array.get_attribute('data-mode')=='ws' and array.get_attribute('data-slot')=='4'
    schedule=page.evaluate("""async()=>{const op=await vectorOperands(nodes.get('conv')),checks=[];
      for(const row of op.rows)for(const [y,x] of [[0,0],[1,1]]){
       const tile=peTile(op,row,y,x);
       for(const m of ['os','ws','rs']){const terms=new Set(),completed=new Set();
        for(let t=0;t<peSteps(op,tile,m);t++)for(let r=0;r<3;r++)for(let l=0;l<2;l++){
         const e=peEvent(op,row,tile,m,t,r,l);if(!e)continue;
         const address=e.pos+','+e.k;if(terms.has(address))throw Error('duplicate '+address);terms.add(address);
         if(e.last){if(e.sum!==row.output[e.pos])throw Error('wrong final '+m);completed.add(e.pos)}
         if(e.send.startsWith('PE[')){const recv=peEvent(op,row,tile,m,t+1,r+1,l);
          if(!recv||recv.pos!==e.pos||(m==='rs'?recv.up:recv.local)!==e.sum)throw Error('invalid inter-PE transfer')}
        }checks.push(terms.size===tile.width*tile.height*op.K&&completed.size===tile.width*tile.height);
       }
      }return checks}""")
    assert all(schedule) and len(schedule)==12
    dst=root/'detection.html'
    render_detection(dst)
    page.goto(dst.as_uri())
    panel=page.locator('.nm-panel[data-ready=true]')
    assert panel.locator('.hw-table tbody tr').count()==7
    panel.get_by_role('button',name='Field 5 Circle Anchor 0',exact=True).click()
    for row in panel.locator('.hw-table tbody tr').all():
        q=int(row.get_attribute('data-q'))
        assert row.locator('.hw-word').inner_text().replace(' ','')==format(q%256,'08b')
    assert 'Circle' in panel.locator('.nm-readout').inner_text()
    panel.locator('.nm-step').select_option('5')
    assert float(panel.get_attribute('data-iou'))>.65 and panel.get_attribute('data-suppressed')=='true'
    panel.locator('.nm-step').select_option('6')
    assert '剔除 B' in panel.locator('.nm-explain p').first.inner_text()
    candidates=scene()['rows']
    cross=next(i for i,r in enumerate(candidates) if r['cls']!=candidates[0]['cls'] and r['flat'] in [v['flat'] for v in candidates if v['state']==0])
    panel.locator('.nm-compare').select_option(str(cross))
    panel.locator('.nm-step').select_option('6')
    assert '類別不同' in panel.locator('.nm-explain p').first.inner_text()
    panel.locator('.nm-step').select_option('7')
    assert panel.locator('svg rect[data-flat]').count()==scene()['kept']
    # Check the annotated drawing against the two independent geometric primitives.
    page.goto(dst.as_uri()+'#output')
    reference=page.locator('.nm-final .gt-reference')
    assert reference.is_visible()
    boxes=reference.locator('.gt-box').evaluate_all(
        "rs=>rs.map(r=>['x','y','width','height'].map(k=>Number(r.getAttribute(k))))")
    assert boxes==[[168,168,220,220],[360,404,188,140]]
    for width in (1280,390,320):
        page.set_viewport_size({'width':width,'height':850})
        images=page.locator('.nm-final figure img')
        left,right=[im.bounding_box() for im in images.all()]
        assert images.nth(0).get_attribute('src')==images.nth(1).get_attribute('src')
        assert left['x']+left['width']<=right['x'] and abs(left['y']-right['y'])<1,(width,left,right)
        assert abs(left['width']-right['width'])<1 and right['x']+right['width']<=width
    states=page.evaluate("""()=>{const host=document.createElement('div');
        drawDetectionReplay(host,{...scene,rows:[],kept:0,candidates:0});
        const zero=[host.querySelector('.nm-stage figcaption').textContent,host.querySelectorAll('.gt-box').length];
        drawDetectionTruth(host,{...scene,groundTruth:{boxes:[],source:'test'}});
        const empty=host.querySelector('.gt-count').textContent;
        drawDetectionTruth(host,{...scene,groundTruth:undefined});
        return [...zero,empty,host.querySelector('.gt-count').textContent]}""")
    assert states==['此影像在目前信心門檻下沒有輸出框。',2,'0 個標註','未提供標註']
    return counts
