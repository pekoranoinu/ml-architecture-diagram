"""Browser regression for SVG connector clearance. Requires Playwright and Chromium or Edge."""
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

SKILL = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SKILL / "scripts"))
from render_tensor_explorer import render


@unittest.skipIf(sync_playwright is None, "Install Playwright to run SVG geometry tests")
class ConnectorGeometry(unittest.TestCase):
    def test_sparse_dense_and_reflow(self):
        with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
            root = Path(folder)
            channel = os.environ.get("ATLAS_BROWSER_CHANNEL", "msedge" if os.name == "nt" else "chromium")
            browser = pw.chromium.launch(channel=channel)
            page = browser.new_page(offline=True, reduced_motion="reduce")
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            for name in ("unet", "moe", "obstructed"):
                source = SKILL / "examples" / (("unet" if name == "obstructed" else name) + "_explorer.json")
                if name == "obstructed":
                    model = json.loads(source.read_text(encoding="utf-8"))
                    # An authored inset encloses the source's ports. All connections must survive reflow.
                    model["legend"] = [5, 20]
                    source = root / "blocked.json"
                    source.write_text(json.dumps(model), encoding="utf-8")
                dest = root / (name + ".html")
                render(source, dest)
                page.goto(dest.as_uri())
                if name == "obstructed":
                    self.assertIn("展開節點間距", page.locator("#hint").inner_text())
                for view in [None, *page.evaluate("M.groups.map(g=>g.id)")]:
                    if view is not None:
                        page.evaluate("id=>selectNode(groups.get(id).output, 'detail')", view)
                    with self.subTest(name=name, view=view):
                        self.assertEqual(page.evaluate(CHECK), [])
            self.assertEqual(errors, [])
            browser.close()


# Sample the rendered strokes and the end marker in root-SVG units, independently of the router.
CHECK = r"""() => {
 const svg=document.querySelector('#diagram'),undo=svg.getScreenCTM().inverse();
 const boxes=[...svg.querySelectorAll('text')].map(t=>{
  const b=t.getBoundingClientRect(),p=new DOMPoint(b.left,b.top).matrixTransform(undo),q=new DOMPoint(b.right,b.bottom).matrixTransform(undo);
  return [p.x-2,p.y-2,q.x+2,q.y+2,t.textContent];
 });
 const key=e=>JSON.stringify(e),expected=(mode==='all'?overview():interior()).edges.map(key).sort();
 const edges=[...svg.querySelectorAll('path[data-from]')],actual=edges.map(e=>key([e.dataset.from,e.dataset.to])).sort();
 if(key(actual)!==key(expected))return ['missing or unexpected edge',actual,expected];
 const hits=[];
 for(const edge of edges){
  const len=edge.getTotalLength(),sw=Number(edge.getAttribute('stroke-width'));
  if(len<1){hits.push('empty edge');continue}
  for(let i=0;i<=Math.ceil(len);i++){
   const d=Math.min(len,i),p=edge.getPointAtLength(d);
   // The last five stroke widths cover this template's marker including its wings.
   const pad=len-d<=5*sw?2.5*sw:sw/2;
   for(const [x,y,r,b,label] of boxes)if(p.x+pad>=x&&p.x-pad<=r&&p.y+pad>=y&&p.y-pad<=b){
    hits.push([edge.dataset.from,edge.dataset.to,label]);break;
   }
  }
 }
 return hits;
}"""

if __name__ == "__main__":
    unittest.main()
