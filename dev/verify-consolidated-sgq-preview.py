"""Run interaction and retry checks on the consolidated offline preview."""
import argparse
import base64
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def run_preview(page, path, screenshots=None):
    issues = []
    outbound = []
    page.on("pageerror", lambda error: issues.append(str(error)))
    page.on("request", lambda request: outbound.append(request.url) if request.url.startswith("https:") else None)
    page.goto(path.as_uri())
    chemical = page.frame_locator('iframe[title="Químicos"]')
    expect(chemical.locator("#dCostGraph")).to_contain_text("META 10 centavos/kg")
    expect(chemical.locator("body")).to_contain_text("CONFERÊNCIA 14/12/2026")
    chemical.locator("#fPeriodMode").select_option("week")
    chemical.locator("#fIsoWeek").select_option("2026-12-07")
    chemical.locator("#fRecipeSearch").fill("LC LEVE")
    chemical.locator("#dRecipeTable [data-filter-recipe]").get_by_text("LC LEVE",exact=False).click()
    detail = chemical.locator("#dRecipeTable .inline-recipe-row")
    expect(detail).to_contain_text("R$ 1.716,39")
    detail.get_by_text("Fórmula atual e custo por carga").click()
    expect(detail.locator("[data-inline-load]")).to_have_value("V108742")

    if screenshots:
        page.screenshot(path=screenshots / f"quimicos-{page.viewport_size['width']}.png")
    page.get_by_role("button", name="Costura de reparos").click()
    sewing = page.frame_locator('iframe[title="Costura de reparos"]')
    sewing.locator('input[name="piece_type"]').fill("Fronha")
    sewing.locator('select[name="service"]').select_option("Bainha")
    sewing.locator('input[name="quantity"]').fill("14")
    sewing.get_by_role("button", name="Registrar reparo").click()
    expect(sewing.locator("[data-quick-repair] [role=status]")).to_contain_text("14 pç informadas")
    if screenshots:
        page.screenshot(path=screenshots / f"costura-{page.viewport_size['width']}.png")
    sewing.get_by_role("button", name="Meus lançamentos").click()
    expect(sewing.locator("#q142")).to_contain_text("Fronha")

    page.get_by_role("button", name="Análises químicas").click()
    analyses = page.frame_locator('iframe[title="Análises químicas"]')
    analyses.locator("#newButton").click()
    expect(analyses.get_by_role("button", name="Tirar foto")).to_be_visible()
    expect(analyses.get_by_role("button", name="Anexar fotos")).to_be_visible()
    expect(analyses.locator("#cameraInput")).to_have_attribute("capture","environment")
    analyses.locator('#analysisForm input[name="point"]').fill("Ponto de teste")
    analyses.locator('input[name="v_ph"]').fill("7,2")
    png = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aA4kAAAAASUVORK5CYII=")
    analyses.locator("#fileInput").set_input_files([
      {"name":"leitura.png","mimeType":"image/png","buffer":png},
      {"name":"descartar.png","mimeType":"image/png","buffer":png},
    ])
    expect(analyses.locator("#filePreview img")).to_have_count(2)
    analyses.locator("#filePreview img").first.click()
    expect(analyses.locator("#photoModal")).to_be_visible()
    analyses.locator('#photoModal [data-close]').click()
    analyses.locator('[data-remove-file]').last.click()
    expect(analyses.locator("#filePreview img")).to_have_count(1)
    if screenshots:
        analyses.locator("#filePreview").scroll_into_view_if_needed()
        page.screenshot(path=screenshots / f"analises-{page.viewport_size['width']}.png")
    # Turn on a forced link failure with the form open using the fixture's DOM, without closing it.
    analyses.locator('[data-simulate]').evaluate("button=>button.click()")
    analyses.locator('#analysisForm [type=submit]').click()
    expect(analyses.locator("#formError")).to_contain_text("evidências pendentes")
    expect(analyses.locator("#filePreview")).to_contain_text("Vínculo pendente")
    analyses.locator('#analysisForm [type=submit]').click()
    expect(analyses.locator("#notice")).to_contain_text("Coleta e evidências registradas")
    expect(analyses.locator('#recentTable [data-detail]')).to_have_count(1)
    analyses.locator('#recentTable [data-detail]').click()
    expect(analyses.locator('#detailPhotos img')).to_have_count(1)
    assert not issues, issues
    assert not outbound, outbound


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("preview",type=Path)
    parser.add_argument("--chromium", required=True)
    parser.add_argument("--screenshots",type=Path)
    args=parser.parse_args()
    if args.screenshots: args.screenshots.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=args.chromium,args=["--no-sandbox"])
        for width in (390, 1440):
            page=browser.new_page(viewport={"width":width,"height":900})
            run_preview(page,args.preview.resolve(),args.screenshots)
            page.close()
    print("Chromium: três módulos, 390 e 1440 px, peso automático, reparo, fotos e reenvio de evidência.")
