"""Exercise the same links, operator controls and keyboard navigation as a reader."""
import json
from pathlib import Path
import re

from playwright.sync_api import expect
from render_tensor_explorer import render


def observe_analysis(page, root):
    page.emulate_media(reduced_motion="no-preference")
    page.goto((root / "mac.html").as_uri() + "#analysis")
    expect(page.locator("#caseFinding")).to_contain_text("Output 0 = 9，Output 1 = -29")
    expect(page.locator("#caseEvidence")).to_contain_text("NumPy")
    entry = page.locator("#caseActions a").first
    entry.focus()
    entry.press("Enter")
    expect(page.locator(".case-back")).to_be_focused()
    walk = page.locator(".walk:visible")
    expect(walk.locator(".walk-play")).to_have_attribute("aria-pressed", "false")

    def score():
        return list(map(int,walk.locator(".fc-y tr[data-state=active] td").all_text_contents()))

    scores = [score()]
    expect(walk.locator(".walk-next")).to_be_disabled()
    for source in ("Flatten", "Filter Sweep"):
        walk.locator(".walk-links button").filter(has_text="← " + source).click()
        expect(page.locator(".case-back")).to_be_visible()
        expect(walk).to_have_attribute("data-ready", "true")
        expect(walk.locator(".walk-play")).to_have_attribute("aria-pressed", "false")
    expect(walk.locator(".walk-eq")).to_contain_text("[10, 13]")
    page.keyboard.press("Escape")
    expect(walk.locator(".walk-eq")).to_contain_text("[10, 13]")
    page.keyboard.press("Escape")
    expect(walk.locator(".walk-frame")).to_have_text("Activation Row · X[0, :]")
    scores.append(score())
    page.locator(".case-back").click()
    expect(entry).to_be_focused()

    page.goto((root / "causal_decoder.html").as_uri() + "#analysis")
    page.locator("#caseActions a").first.click()
    readout = page.locator('[data-readout="cache"]')
    slider = page.locator(".family-details input:visible").first
    cache_bytes = []
    for key in ("Home", "ArrowRight", "ArrowLeft"):
        slider.press(key)
        cache_bytes.append(int(re.search(r"(\d+) B$", readout.inner_text()).group(1)))
    page.locator(".case-back").click()
    expect(page.locator("#caseActions a").first).to_be_focused()

    page.goto((root / "unet.html").as_uri())
    expect(page.locator("#caseStudy")).to_be_hidden()
    expect(page.locator("#stats")).to_be_visible()
    source = root / "mac.json"
    for key, value in (("finding", ""), ("node", "absent"), ("view", "attention")):
        model = json.loads(source.read_text(encoding="utf8"))
        target = model["caseStudy"] if key == "finding" else model["caseStudy"]["actions"][0]
        target[key] = value
        invalid = root / "invalid-case.json"
        invalid.write_text(json.dumps(model), encoding="utf8")
        try:
            render(invalid, root / "invalid-case.html")
        except ValueError as error:
            assert "caseStudy" in str(error)
        else:
            raise AssertionError(f"Invalid {key} was accepted")
    page.goto((root / "mac.html").as_uri() + "#layer=conv&view=row&from=case")
    expect(walk.locator(".walk-counter")).to_have_text("1 / 2")
    walk.locator(".walk-next").click()
    expect(walk.locator(".walk-eq")).to_have_text("Y[0, 1, :] = [5, 17]")
    walk.get_by_label("Output filter",exact=False).select_option("1")
    expect(walk.locator(".walk-eq")).to_have_text("Y[1, 1, :] = [3, -6]")
    page.locator("#opView").select_option("geometry")
    expect(page.locator(".operator-geometry .studio")).to_be_visible()
    expect(page.locator(".walk")).to_be_hidden()
    page.locator("#opView").select_option("walk")
    expect(page.locator(".studio")).to_be_hidden()
    expect(walk.locator(".walk-eq")).to_have_text("Y[1, 1, :] = [3, -6]")

    fixture = Path(__file__).resolve().parents[1] / "examples" / "fc_matrix_explorer.json"
    broken = json.loads(fixture.read_text(encoding="utf8"))
    broken["nodes"][-1]["walk"]["matrix"]["output"][2][1] += 1
    invalid.write_text(json.dumps(broken),encoding="utf8")
    try:
        render(invalid,root / "invalid-case.html")
    except ValueError as error:
        assert "X @ W.T" in str(error)
    else:
        raise AssertionError("Mismatched output row accepted")
    render(fixture,root / "batch.html")
    page.goto((root / "batch.html").as_uri() + "#analysis")
    page.locator("#caseActions a").first.click()
    panel = page.locator(".fc-walk")
    expect(panel).to_have_attribute("data-ready", "true")
    expect(panel.locator("table")).to_have_count(3)
    weight = panel.locator(".fc-weight tbody tr").evaluate_all("rs=>rs.map(r=>[...r.querySelectorAll('td')].map(x=>+x.textContent))")
    results = []
    for i in range(3):
        panel.locator(".walk-step").fill(str(i))
        row = list(map(int,panel.locator(".fc-x tr[data-state=active] td").all_text_contents()))
        y = list(map(int,panel.locator(".fc-y tr[data-state=active] td").all_text_contents()))
        assert y == [sum(v * w[o] for v,w in zip(row,weight)) + bias for o,bias in enumerate([1,-2,0])]
        assert panel.locator(".fc-y tr[data-state=done]").count() == i
        results.append(y)
    panel.locator(".walk-speed").select_option("4")
    panel.locator(".walk-play").click()
    expect(panel.locator(".walk-play")).to_have_attribute("aria-pressed","true")
    expect(panel.locator(".walk-play")).to_have_attribute("aria-pressed","false")
    expect(panel.locator(".walk-counter")).to_have_text("3 / 3")
    panel.locator(".walk-links button").click()
    expect(page.locator(".traced-row")).to_have_text("X[2, :] = [1, 2, -1, 0]")
    expect(page.locator(".outer-rail")).to_contain_text("b = 2")
    page.keyboard.press("Escape")
    expect(panel.locator(".walk-counter")).to_have_text("3 / 3")
    return {"scores": scores, "cache_bytes": cache_bytes, "matrix":results}
