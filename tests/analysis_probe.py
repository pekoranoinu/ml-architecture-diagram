"""Exercise the same links, operator controls and keyboard navigation as a reader."""
import json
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
        return int(walk.locator(".walk-eq").inner_text().split("=")[-1])

    scores = [score()]
    walk.locator(".walk-next").click()
    scores.append(score())
    for source in ("flatten", "conv"):
        page.get_by_role("button", name="追溯 " + source, exact=True).click()
        expect(page.locator(".case-back")).to_be_visible()
        expect(walk).to_have_attribute("data-ready", "true")
        expect(walk.locator(".walk-play")).to_have_attribute("aria-pressed", "false")
    expect(walk.locator(".walk-eq")).to_contain_text("= 10")
    page.keyboard.press("Escape")
    expect(walk.locator(".walk-eq")).to_contain_text("[10, 13]")
    page.keyboard.press("Escape")
    expect(walk.locator(".walk-frame")).to_have_text("Output neuron 1")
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
    return {"scores": scores, "cache_bytes": cache_bytes}
