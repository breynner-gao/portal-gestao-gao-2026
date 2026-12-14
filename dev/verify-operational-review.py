"""Executa os percursos da revisão no Chromium com Playwright."""
import argparse
from pathlib import Path
import re
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


def check_recipe_inline(frame):
    frame.locator("#fPeriodMode").select_option("week")
    frame.locator("#fIsoWeek").select_option("2026-12-07")
    search = frame.locator("#fRecipeSearch")
    search.fill("LC LEVE")
    button = frame.locator("#dRecipeTable [data-filter-recipe]").get_by_text("LC LEVE", exact=False)
    button.scroll_into_view_if_needed()
    before = button.evaluate("(e) => e.getBoundingClientRect().top")
    button.click()
    expect(button).to_have_attribute("aria-expanded", "true")
    assert abs(button.evaluate("(e) => e.getBoundingClientRect().top") - before) < 3
    detail = frame.locator("#dRecipeTable .inline-recipe-row")
    expect(detail).to_contain_text("R$ 1.716,39")
    expect(detail).to_contain_text("Produtos e dosagens no recorte")
    expect(frame.locator("#uDrill")).not_to_be_visible()
    detail.get_by_text("Memória semanal do custo").click()
    expect(detail.get_by_text("2026-W50", exact=False)).to_be_visible()
    detail.get_by_text("Fórmula atual e custo por carga").click()
    expect(detail.locator("[data-inline-load]")).to_have_value("V108742")
    expect(detail).to_contain_text("R$ 6,22")
    detail.locator("[data-inline-load]").select_option("V108741")
    expect(detail).to_contain_text("R$ 6,39")
    button.click()
    expect(detail).to_have_count(0)
    frame.locator("#fPeriodMode").select_option("last12")
    search.fill("COLAFITA")
    frame.locator("#dRecipeTable [data-filter-recipe]").first.click()
    expect(detail).to_contain_text("pesos nominais")
    detail.get_by_text("Fórmula atual e custo por carga").click()
    expect(detail).to_contain_text("R$ 89,49")
    search.fill("")
    expect(detail).to_have_count(0)


def check_formula_lists_inline(frame):
    frame.locator("#fPeriodMode").select_option("last12")
    frame.locator("#rHubEquipment").select_option("t")
    frame.locator("#rFormulaMode").select_option("formula")
    tunnel = frame.locator('#rFormulaAll [data-formula="3"]')
    tunnel.scroll_into_view_if_needed()
    top = tunnel.evaluate("(e) => e.getBoundingClientRect().top")
    tunnel.click()
    expect(tunnel).to_have_attribute("aria-expanded", "true")
    assert abs(tunnel.evaluate("(e) => e.getBoundingClientRect().top") - top) < 3
    detail = frame.locator("#rFormulaAll .inline-recipe-row")
    expect(detail).to_contain_text("R$ 6,22")
    expect(detail.locator("[data-inline-load]")).to_have_value("V108742")
    detail.locator("[data-inline-load]").select_option("V108741")
    expect(detail).to_contain_text("R$ 6,39")
    tunnel.click()
    expect(detail).to_have_count(0)

    frame.locator("#rHubEquipment").select_option("e")
    frame.locator("#rFormulaMachine").select_option("4")
    extractor = frame.locator('#rEFormulaAll [data-ef="4-16"]')
    extractor.scroll_into_view_if_needed()
    top = extractor.evaluate("(e) => e.getBoundingClientRect().top")
    extractor.click()
    assert abs(extractor.evaluate("(e) => e.getBoundingClientRect().top") - top) < 3
    detail = frame.locator("#rEFormulaAll .inline-recipe-row")
    expect(detail).to_contain_text("COLAFITA")
    expect(detail).to_contain_text("R$ 89,49")
    expect(detail.locator("[data-inline-load] option:checked")).to_contain_text("nominal")
    detail.get_by_text("Dosificações por fase").click()
    expect(detail.locator("details table tbody td[data-label='Fase']").first).to_be_visible()
    extractor.click()
    expect(detail).to_have_count(0)


def check_formula_pairs(frame, width):
    search = frame.locator("#cfSearch")
    search.fill("Relave")
    pair = frame.locator('#cfPairedRows [aria-label="Relave"]')
    tunnel = pair.locator(".cf-tunnel article")
    extractor = pair.locator(".cf-extractor article").first
    expect(tunnel).to_contain_text("18 · Relave")
    expect(extractor).to_contain_text("12 · RELAVE HOSPITALA")
    expect(pair).not_to_contain_text("TESTE MAXCLEAN")
    a, b = tunnel.bounding_box(), extractor.bounding_box()
    if width > 900:
        assert a["x"] < b["x"] and abs(a["y"] - b["y"]) < 2
    else:
        assert a["y"] < b["y"] and abs(a["x"] - b["x"]) < 2
    search.fill("TESTE MAXCLEAN")
    expect(frame.locator("#cfPairedRows .cf-tunnel article")).to_have_count(0)
    expect(frame.locator("#cfPairedRows")).to_contain_text("Sem receita similar neste filtro.")
    search.fill("")


def check_chemicals(frame):
    frame.wait_for_selector("#dDecision")
    expect(frame.locator("#dDecision")).to_contain_text("R$ 0,10/kg")
    expect(frame.locator("#dEquipment article")).to_have_count(2)
    expect(frame.locator("#cfPairedRows .cf-tunnel article")).to_have_count(22)
    expect(frame.locator("#cfPairedRows .cf-extractor article")).to_have_count(20)

    frame.locator("#fPeriodMode").select_option("last4")
    frame.locator("#fPeriodMode").select_option("range")
    frame.locator("#fIsoStart").select_option("2026-11-30")
    frame.locator("#fIsoEnd").select_option("2026-12-07")
    expect(frame.locator("#dDecision")).to_contain_text("30/11/2026")
    frame.locator("#fPeriodMode").select_option("month")
    frame.locator("#fMonth").select_option("12")
    expect(frame.locator("#dDecision")).to_contain_text("parcial")
    frame.locator("#fPeriodMode").select_option("year")
    frame.locator("#fPeriodMode").select_option("week")
    frame.locator("#fIsoWeek").select_option("2026-12-07")

    recipe = frame.locator('[data-cf-recipe="t-3"]')
    load = recipe.locator("select")
    expect(load).to_have_value("V108742")
    expect(recipe).to_contain_text("R$ 6,22")
    load.select_option("V108741")
    expect(recipe.locator("select")).to_have_value("V108741")
    expect(recipe).to_contain_text("R$ 6,39")
    frame.locator("#fIsoWeek").select_option("2026-11-30")
    expect(recipe.locator("select")).not_to_have_value("V108741")
    frame.locator("#fIsoWeek").select_option("2026-12-07")
    expect(frame.locator('[data-cf-recipe="t-16"]')).to_contain_text("Sem carga no período")
    frame.locator("#fPeriodMode").select_option("year")
    unmatched = frame.locator("#sgq-unmatched-loads")
    unmatched.locator("summary").click()
    expect(unmatched).to_contain_text("47 no período · 43 sem peso válido")
    expect(unmatched.get_by_role("row", name=re.compile("V107752"))).to_contain_text("Sem peso válido")
    frame.locator("#fPeriodMode").select_option("last12")
    frame.locator("#cfZeros").check()
    expect(frame.locator('[data-cf-recipe="t-1"]')).to_contain_text("Canal sem produto")
    frame.locator("#cfZeros").uncheck()
    frame.locator("#cfSearch").fill("COLAFITA")
    expect(frame.locator("#cfPairedRows .cf-extractor article")).to_have_count(1)
    expect(frame.locator("#cfPairedRows .cf-extractor article")).to_contain_text("R$ 89,49")
    expect(frame.locator("#cfPairedRows .cf-extractor article")).to_contain_text("nominal")
    frame.locator("#cfMachine").select_option("1")
    expect(frame.locator("#cfPairedRows .cf-extractor article")).to_have_count(0)
    frame.locator("#cfSearch").fill("")
    expect(frame.locator("#cfPairedRows .cf-extractor article")).to_have_count(17)
    frame.locator("#cfMachine").select_option("4")
    expect(frame.locator("#cfPairedRows .cf-extractor article")).to_have_count(16)
    frame.locator("#cfMachine").select_option("all")

    expect(frame.locator("#dCostGraph")).to_contain_text("META 10 centavos/kg")
    memory = frame.locator("#dAuditCostMemory")
    memory.locator("summary").click()
    expect(memory).to_contain_text("soma dos custos das duas fontes")
    expect(memory.locator("tr").last).to_contain_text("TOTAL")
    with frame.page.expect_download() as download:
        memory.get_by_role("button", name="Exportar memória em CSV").click()
    assert download.value.suggested_filename == "quimicos-memoria-do-custo.csv"
    memory.locator("summary").click()
    frame.locator('#dWeightGraph [data-dsource="g"]').last.click()
    expect(frame.locator("#uWeightDialog")).to_be_visible()
    frame.locator("#uWeightClose").click()
    frame.locator("#dLegacy > summary").click()
    frame.locator("#uMetric").select_option("auditDaily")
    for days in ("14", "30", "all"):
        frame.locator("#uAuditDays").select_option(days)
    frame.locator("#uInvestigationPanel > summary").click()
    frame.locator("#uInvestigationFilter").select_option("temporal")
    frame.locator("#uInvestigationFilter").select_option("flagged")
    frame.locator("#uMetric").select_option("cost")
    expect(frame.locator(".u-chart-panel")).to_contain_text("Custo químico")
    assert not frame.locator("#rFormulaKg").is_visible()


def check_sewing(frame):
    expect(frame.locator("#count")).to_contain_text("14 ordens")
    expect(frame.locator("#stageChart")).to_contain_text("2.426")
    expect(frame.locator("#stageChart")).to_contain_text("500")
    expect(frame.locator("#stageChart")).to_contain_text("1.158")
    expect(frame.locator("#rows")).to_contain_text("Não apurado")
    frame.locator("#from").fill("2026-12-09")
    frame.locator("#to").fill("2026-12-09")
    expect(frame.locator("#stageChart")).to_contain_text("2.426")
    expect(frame.get_by_text("730 peças aceitas no intervalo", exact=False)).to_be_visible()
    frame.locator('[data-stage="sewing"]').click()
    expect(frame.locator("#count")).to_contain_text("4 ordens")
    expect(frame.locator("#rows")).to_contain_text("Não informada")
    expect(frame.locator("#alerts")).to_contain_text("sem previsão")
    frame.get_by_role("button", name="Limpar filtros").click()
    frame.locator("#search").fill("OS 21")
    expect(frame.locator("#count")).to_contain_text("926 peças pedidas")
    frame.locator('[data-os="21"]').click()
    expect(frame.locator('[data-os="21"]')).to_have_attribute("aria-expanded", "true")
    expect(frame.locator("#rows")).to_contain_text("7db62331")
    expect(frame.locator("#rows")).to_contain_text("498")
    expect(frame.locator("#rows")).to_contain_text("Custo pago: Não apurado")
    frame.locator("#sort").select_option(index=1)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("preview", help="HTML local ou URL da prévia em loopback")
    parser.add_argument("--chromium", help="Executável do Chromium, se instalado fora do Playwright")
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    address = urlsplit(args.preview)
    local_origin = None
    if address.scheme in ("http", "https"):
        if address.hostname not in ("127.0.0.1", "::1", "localhost"):
            parser.error("Use uma URL local para a conferência.")
        local_origin = (address.scheme, address.netloc)
        preview = args.preview
    else:
        preview = Path(args.preview).resolve().as_uri()

    def record_external(request):
        url = urlsplit(request.url)
        if url.scheme in ("http", "https") and (url.scheme, url.netloc) != local_origin:
            external.append(request.url)

    errors, external = [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chromium, args=["--no-sandbox"])
        for width, height in ((1440,1000),(390,844)):
            page = browser.new_page(viewport={"width":width,"height":height}, locale="pt-BR")
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("request", record_external)
            page.set_default_timeout(6500)
            page.goto(preview)
            frame = page.frames[-1]
            frame.wait_for_selector("#dEquipment article")
            cards = frame.locator("#dEquipment article").evaluate_all(
                "(cards) => cards.map(c => [c.offsetLeft,c.offsetTop,getComputedStyle(c).getPropertyValue('--equip')])"
            )
            assert [c[2] for c in cards] == ["#39b8df","#a89bff"]
            assert (cards[0][0] < cards[1][0]) if width > 900 else (cards[0][1] < cards[1][1])
            assert not frame.evaluate("document.documentElement.scrollWidth > innerWidth")
            if args.screenshots:
                args.screenshots.mkdir(parents=True,exist_ok=True)
                page.screenshot(path=args.screenshots / f"quimicos-{width}.png")
            check_formula_pairs(frame, width)
            check_recipe_inline(frame)
            check_formula_lists_inline(frame)
            if width > 900:
                check_chemicals(frame)
            page.locator('#sgq-operational-review').get_by_role("link",name="Costura",exact=True).click()
            page.wait_for_selector('iframe[title="Painel auditado de Costura"]')
            frame = page.frames[-1]
            frame.wait_for_selector("#stageChart")
            assert not frame.evaluate("document.documentElement.scrollWidth > innerWidth")
            if args.screenshots:
                page.screenshot(path=args.screenshots / f"costura-{width}.png")
            check_sewing(frame)
            if local_origin:
                assert page.url.endswith("/producao/costura")
                page.reload()
                expect(page.locator('iframe[title="Painel auditado de Costura"]')).to_be_visible()
                page.locator('#sgq-operational-review').get_by_role("link", name="Químicos", exact=True).click()
                assert page.url.endswith("/producao/quimicos")
                expect(page.locator('iframe[title="Painel auditado de Químicos"]')).to_be_visible()
                page.go_back()
                expect(page.locator('iframe[title="Painel auditado de Costura"]')).to_be_visible()
            page.close()
        assert not errors, errors
        assert not external, external
    print("Chromium: Químicos e Costura em 1440 px e 390 px; navegação em leitura, sem erros JS nem rede externa.")


if __name__ == "__main__":
    main()
