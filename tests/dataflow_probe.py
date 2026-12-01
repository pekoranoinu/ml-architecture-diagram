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
    dst=root/'detection.html'
    render_detection(dst)
    page.goto(dst.as_uri())
    panel=page.locator('.nm-panel[data-ready=true]')
    assert panel.locator('.nm-fields button').count()==7
    panel.get_by_role('button',name='Field 5 Circle',exact=True).click()
    assert 'Circle' in panel.locator('.nm-readout').inner_text()
    panel.locator('.nm-phases button').nth(5).click()
    assert float(panel.get_attribute('data-iou'))>.65 and panel.get_attribute('data-suppressed')=='true'
    panel.locator('.nm-phases button').nth(6).click()
    assert '剔除 B' in panel.locator('.nm-explain p').first.inner_text()
    candidates=scene()['rows']
    cross=next(i for i,r in enumerate(candidates) if r['cls']!=candidates[0]['cls'] and r['flat'] in [v['flat'] for v in candidates if v['state']==0])
    panel.locator('.nm-compare').select_option(str(cross))
    panel.locator('.nm-phases button').nth(6).click()
    assert '類別不同' in panel.locator('.nm-explain p').first.inner_text()
    panel.locator('.nm-phases button').nth(7).click()
    assert panel.locator('svg rect[data-flat]').count()==scene()['kept']
    return counts
