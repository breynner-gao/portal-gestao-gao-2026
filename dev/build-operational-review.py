"""Monta a revisão local a partir do ZIP auditado, sem acessar serviços."""
import argparse
import base64
from collections import Counter
import csv
from decimal import Decimal
from hashlib import sha256
from html import escape
from io import StringIO
import json
import mimetypes
from pathlib import Path, PurePosixPath
import re
import unicodedata
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
AUDIT = "auditoria-quimicos-20261211/"
MANIFEST = "manifesto-pacote-sgq-20261213.json"
CHECKSUM = "1fa3f3dd0feb140f8eaa92b984103f1e936b4fb8629ab988e7543d14eaddccfa"
CONSOLIDATED_CHECKSUM = "12b3ea53346651017aa8373c9fc92d1336c70b4e10d074ecb797a4d6f57e6d2a"
R2_CHECKSUM = "14bf662dbfcbe63edc0a6bfe248d4d0da67f773c5bd084bafa7988b81b736720"
FRAME_POLICY = (
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
    "img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'"
)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def text(data):
    return data.decode("utf-8-sig").replace("\r\n", "\n")


def json_script(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")


def embedded_json(source, marker):
    start = re.search(re.escape(marker) + r"\s*=?", source)
    require(start is not None, f"Base incorporada ausente: {marker}")
    return json.JSONDecoder().raw_decode(source[start.end():].lstrip())[0]


def norm(value):
    return "".join(ch for ch in unicodedata.normalize("NFD", value.lower()) if not unicodedata.combining(ch))


def read_package(path):
    actual = sha256(path.read_bytes()).hexdigest()
    require(actual in {CHECKSUM, CONSOLIDATED_CHECKSUM, R2_CHECKSUM}, "SHA-256 do ZIP divergente")
    r2 = actual == R2_CHECKSUM
    consolidated = actual in {CONSOLIDATED_CHECKSUM, R2_CHECKSUM}
    manifest_name = "MANIFESTO-R2.json" if r2 else "MANIFESTO.json" if consolidated else MANIFEST
    count = 169 if r2 else 146 if consolidated else 81

    with ZipFile(path) as archive:
        names = archive.namelist()
        require(len(names) == len(set(names)) == count, f"Esperados {count} arquivos diferentes")
        for name in names:
            member = PurePosixPath(name)
            require(not member.is_absolute() and ".." not in member.parts, "Caminho inválido no ZIP")
        files = {name: archive.read(name) for name in names}
    manifest = json.loads(files[manifest_name])
    covered = set()
    for item in manifest["arquivos"]:
        name = item["arquivo" if consolidated else "nome"]
        content = files[name]
        require(len(content) == item["bytes"] and sha256(content).hexdigest() == item["sha256"], f"Arquivo divergente: {name}")
        covered.add(name)
    require(covered == set(files) - {manifest_name}, "Manifesto incompleto")
    if consolidated:
        comparison = json.loads(files["conferencia-semanal-dosagens-20261214/comparacao-semanal.json"])
        machines = comparison["extratoras"]
        require(machines["receitas_conferidas"] == 101 and machines["doses_conferidas"] == 556
                and not machines["mudancas_formula"] and not machines["mudancas_precos_densidade"],
                "Conferência LavNet não conciliada")
        require(comparison["tunel"]["status"] == "Não conferido", "Situação da conferência do túnel divergente")
    return files


def check_data(files, chemicals, sewing):
    def source(name):
        return json.loads(files[f"formulas/{name}-20261213.json"])

    tunnel = source("tunel-formulas-cadastradas")["receitas"]
    tunnel_cost = source("tunel-custos-formulas")
    extractors = source("extratoras-formulas-cadastradas")
    loads = source("pesos-cargas-referencia")
    for marker, data in [
        ("const FORMULAS_TUNEL", tunnel_cost),
        ("const FORMULAS_EXTRATORAS", extractors),
        ("const PESOS_CARGAS", loads),
    ]:
        require(embedded_json(chemicals, marker) == data, f"{marker}: divergência entre HTML e fonte")
    require(len(tunnel) == len(tunnel_cost["receitas"]) == 22, "Contagem de receitas do túnel")
    require(all(len(row["quimicos"]) == 12 for row in tunnel), "Canais do túnel")
    require(sum(channel[3] > 0 for row in tunnel for channel in row["quimicos"]) == 124, "Canais positivos")
    formulas = extractors["receitas"]
    require(len(formulas) == 101 and Counter(f["maquina"] for f in formulas) == {1:17,2:17,3:17,4:16,5:17,6:17}, "Cadastros das extratoras")
    require(len({json_script([f[k] for k in ("numero","receita","produtos","fases")]) for f in formulas}) == 20, "Agrupamento das extratoras")
    doses = list(csv.DictReader(StringIO(text(files["formulas/extratoras-dosagens-cadastradas-20261213.csv"]))))
    require(sum(len(f["fases"]) for f in formulas) == len(doses) == 556, "Dosificações")
    for formula in formulas:
        values = [Decimal(p["custo_R_kg"]) for p in formula["fases"]]
        require(sum(values) == sum(Decimal(p["custo_R_kg"]) for p in formula["produtos"]) == Decimal(formula["custo_R_kg"]), formula["id"])
        for p in formula["fases"]:
            product_cost = Decimal(str(p["dose_ml_kg"])) * Decimal(p["preco_R_L"]) / 1000
            require(product_cost == Decimal(p["custo_R_kg"]), formula["id"])
            test_prices = {"ULTRAWASH": "28.65", "GREENWAHS": "14.97", "SENSE": "12.50"}
            if p["produto"] in test_prices:
                require(Decimal(p["preco_R_L"]) == Decimal(test_prices[p["produto"]]), p["produto"])

    for key, count in (("tunel", 37750), ("extratoras", 9659)):
        require(len(loads[key]) == len({row[0] for row in loads[key]}) == count, f"Cargas únicas: {key}")
    require(sum(row[-1] == 0 for row in loads["tunel"]) == 43, "Pesos zero")
    keys = {(f["maquina"], f["numero"], norm(f["receita"])) for f in formulas}
    require(all((r[3], r[4], norm(r[5])) in keys and r[-1] in (140, 180) for r in loads["extratoras"]), "Identidade ou peso nominal")
    tunnel_rates = {r["numero"]: Decimal(r["custo_R_kg"]) for r in tunnel_cost["receitas"]}
    extractor_rates = {(r["maquina"], r["numero"], norm(r["receita"])): Decimal(r["custo_R_kg"]) for r in formulas}
    for load_id, expected in ((108742, "6.2216309"), (108750, "12.593945")):
        row = next(r for r in loads["tunel"] if r[0] == load_id)
        require(tunnel_rates[row[3]] * Decimal(str(row[-1])) == Decimal(expected), f"Carga Vision {load_id}")
    for load_id, expected in ((462, "10.170828"), (215, "89.489792")):
        row = next(r for r in loads["extratoras"] if r[0] == load_id)
        require(extractor_rates[row[3],row[4],norm(row[5])] * Decimal(str(row[-1])) == Decimal(expected), f"Linha LavNet {load_id}")

    allocation = json.loads(files[AUDIT + "tunel_estimativa_por_receita.json"], parse_float=Decimal)
    allocated = Counter()
    for recipe in allocation["receitas_semanais"]:
        allocated[recipe["semana_inicio"]] += recipe["custo_estimado_rateado"] * 100
    require(len(allocated) == 23, "Cobertura do rateio")
    for week in allocation["conciliacao_semanal"]:
        cents = week["custo_referencia_centavos"]
        require(allocated[week["semana_inicio"]] == week["custo_rateado_centavos"] == cents, "Conciliação do rateio")
    lc_leve = next(r for r in allocation["receitas_semanais"]
                   if r["semana_inicio"] == "2026-12-07" and r["receita_codigo"] == "3")
    require((lc_leve["ciclos"], lc_leve["kg_registrado"], lc_leve["custo_estimado_rateado"]) ==
            (272, Decimal("17049.6"), Decimal("1716.39")), "Rateio de LC LEVE")
    investigation = json.loads(files[AUDIT + "investigacao_divergencias_peso.json"], parse_float=Decimal)
    divergent = next(d for d in investigation["dias"] if d["data"] == "2026-12-10")
    require(divergent["total_informado_kg"] - divergent["triagem_kg"] == divergent["diferenca_kg"] ==
            Decimal("-973.18"), "Diferença lavagem × triagem")

    evidence = json.loads(files["auditoria-costura-evidencias-20261211.json"])
    snapshot = embedded_json(sewing, "const DATA")
    require(len(snapshot["ordens"]) == 14 and len(snapshot["lotes"]) == 4, "Ordens e lotes de Costura")
    expected = dict(pedidas=4084, nao_distribuidas=2426, em_corte=0, em_costura=500, aceitas=1158, saldo_entrega=2926)
    require(snapshot["totais"] == evidence["totais"] == expected, "Saldos de Costura")
    for order, checked in zip(snapshot["ordens"], evidence["ordens"]):
        require(all(order[key] == checked[key] for key in checked), f'Saldo da OS {order["os"]}')
    delivered = Counter()
    for lot in snapshot["lotes"]:
        if lot["data_entrega"]:
            delivered[lot["data_entrega"]] += lot["aceitas"]
    require(delivered == {"2026-12-08":428,"2026-12-09":730}, "Entregas por dia")
    require(sum(lot["cortadas"] for lot in snapshot["lotes"]) == 1658, "Peças cortadas")
    return tunnel


def replace_once(source, before, after):
    require(source.count(before) == 1, f"Trecho esperado na interface: {before[:70]}")
    return source.replace(before, after, 1)


def offline_frame(source, files):
    """Mantém evidências locais para download e impede navegação para produção."""
    def link(match):
        href = match[2]
        if href.startswith("#"):
            return match[0]
        asset = AUDIT + href
        if asset in files and not href.endswith(".html"):
            mime = mimetypes.guess_type(href)[0] or "application/octet-stream"
            data = base64.b64encode(files[asset]).decode()
            return f'href="data:{mime};base64,{data}" download="{escape(href, quote=True)}"'
        if asset in files and href != "auditoria-e-proposta.html#dRecipes":
            data = base64.b64encode(files[asset]).decode()
            return f'href="data:text/html;base64,{data}" download="{escape(href, quote=True)}"'
        return 'aria-disabled="true" title="Origem externa · consulta fora desta prévia"'

    # Never rewrite a link literal inside a script or JSON block.
    fragments = re.split(r"(<script\b[^>]*>.*?</script>)", source, flags=re.IGNORECASE | re.DOTALL)
    for index in range(0, len(fragments), 2):
        fragments[index] = re.sub(r"""href=(["'])([^"']+)\1""", link, fragments[index])
    source = "".join(fragments)
    navigation = """<script>document.addEventListener('click',event=>{
      const link=event.target.closest('a[href]');
      const href=link?.getAttribute('href');
      if(href&&!href.startsWith('#')&&!(href.startsWith('data:')&&link.hasAttribute('download'))){
        event.preventDefault();
      }
    });</script>"""
    source = source.replace("</body>", navigation + "</body>", 1)
    meta = f'<meta http-equiv="Content-Security-Policy" content="{FRAME_POLICY}">'
    if "<head>" in source:
        return source.replace("<head>", "<head>" + meta, 1)
    return source.replace('<html lang="pt-BR">', '<html lang="pt-BR">' + meta, 1)


def adapt_chemicals(source, tunnel):
    # The cost source lists only priced channels. Recover unassigned channels for the zero-dose view.
    marker = re.search(r"const FORMULAS_TUNEL\s*=\s*", source)
    cost_data, end = json.JSONDecoder().raw_decode(source[marker.end():])
    originals = {r["numero"]: r for r in tunnel}
    for recipe in cost_data["receitas"]:
        existing = {p["canal"] for p in recipe["produtos"]}
        for channel, name, _, dose, _, _ in originals[recipe["numero"]]["quimicos"]:
            if channel in existing:
                continue
            require(dose == 0, "Canal com dosagem positiva sem custo")
            recipe["produtos"].append(dict(canal=channel, produto_cadastrado=name or "Canal sem produto",
                                           produto_preco=None, dose_ml_kg=0, preco_R_L=None, custo_R_kg="0"))
    source = source[:marker.end()] + json_script(cost_data) + source[marker.end()+end:]
    source = replace_once(source, "const autoCost=(rate,load)=>rate==null?", "const autoCost=(rate,load)=>!load?'Sem carga no período':rate==null?")
    source = replace_once(
        source,
        "b.date.localeCompare(a.date)||b.id.localeCompare(a.id)",
        "b.date.localeCompare(a.date)||Number(b.id.slice(1))-Number(a.id.slice(1))"
    )
    source = replace_once(source, "price:Number(p.preco_R_L),cost:Number(p.custo_R_kg)",
                          "price:p.preco_R_L==null?null:Number(p.preco_R_L),cost:Number(p.custo_R_kg)")
    source = replace_once(
        source,
        'data-filter-recipe="${i}">${esc(x.name)}',
        'data-filter-recipe="${i}" aria-expanded="false">${esc(x.name)}'
    )
    source = replace_once(source, "if(x.r)openDecisionRecipe(x.source,x.name,x.ws,b)", "openInlineRecipe(x,b)")
    source = replace_once(
        source,
        """$('rFormulaAll').querySelectorAll('[data-formula]').forEach(b=>b.onclick=()=>{const r=FORMULAS_TUNEL.receitas.find(x=>x.numero===Number(b.dataset.formula));hubSource='t';hubName=r.numero+' · '+r.receita;$('rHubEquipment').value='t';$('rFormulaMode').value='formula';updateHubCatalog();renderRecipeHub();recipeHub.scrollIntoView({behavior:'smooth',block:'start'})});""",
        """$('rFormulaAll').querySelectorAll('[data-formula]').forEach(b=>{b.setAttribute('aria-expanded','false');b.onclick=()=>openInlineFormula('t',FORMULAS_TUNEL.receitas.find(x=>x.numero===Number(b.dataset.formula)),b)});"""
    )
    source = replace_once(
        source,
        """$('rEFormulaAll').querySelectorAll('[data-ef]').forEach(b=>b.onclick=()=>{const r=FORMULAS_EXTRATORAS.receitas.find(x=>x.id===b.dataset.ef);hubName=r.numero+' - '+r.receita;updateHubCatalog();renderRecipeHub();recipeHub.scrollIntoView({behavior:'smooth',block:'start'})});""",
        """$('rEFormulaAll').querySelectorAll('[data-ef]').forEach(b=>{b.setAttribute('aria-expanded','false');b.onclick=()=>openInlineFormula('e',FORMULAS_EXTRATORAS.receitas.find(x=>x.id===b.dataset.ef),b)});"""
    )
    source = source.replace("Clique na receita para ver os produtos acima.", "Clique na receita para abrir a composição logo abaixo.")
    canonical_cost = (ROOT / "chemical-cost-audit-v1.js").read_text()
    source = replace_once(source, "const targetKg=0.10,", canonical_cost + "\nconst targetKg=GAOChemicalCost.target.reaisPerKg,")
    source = replace_once(source, "const costTunnel=ws=>", "const roundedTunnel=ws=>")
    source = replace_once(source, "const preCostEquipment=equipment;", """const costTunnel=ws=>{
     if(!ws.length||roundedTunnel(ws)==null)return null;
     const channels=costReference(ws);
     if(channels.some(r=>r.custo_calculado_referencia==null||!Number.isFinite(Number(r.custo_calculado_referencia))))return null;
     return sum(channels,'custo_calculado_referencia');
    };
    const eligibleCostRows=ws=>DATA.weekly.filter(r=>ws.includes(r.semana_inicio)).map(r=>{
     const tunnel=costTunnel([r.semana_inicio]),extractors=r.extratora_simulacao_precos_vision;
     return {week:r.semana_inicio,tunnel,extractors,weight:r.kg_triado_crm,
      cost:tunnel!=null&&r.extratora_registros_arquivo>0&&Number.isFinite(extractors)?tunnel+extractors:null};
    });
    const preCostEquipment=equipment;""")
    source = replace_once(source,
        "const requested=state.weeks,cws=requested.filter(w=>costTunnel([w])!=null),weekly=DATA.weekly.filter(r=>cws.includes(r.semana_inicio)),crm=sum(weekly,'kg_triado_crm'),t=costTunnel(cws),e=equipment('e',cws),cost=Math.round((t+e.cost)*100)/100,rate=crm?cost/crm:null,budget=Math.round(crm*targetKg*100)/100,gap=Math.round((cost-budget)*100)/100,hasCost=cws.length>0&&crm>0;",
        """const requested=state.weeks,costRows=eligibleCostRows(requested),
        weekly=costRows.filter(row=>GAOChemicalCost.summarize([row]).eligible),cws=weekly.map(row=>row.week),
        totals=GAOChemicalCost.summarize(costRows),crm=totals.kg,e=equipment('e',cws),cost=totals.cost,
        rate=totals.rate,budget=totals.limit,gap=totals.deviation,hasCost=totals.eligible>0;""")
    source = replace_once(source,
        "weekly.map(r=>({week:r.semana_inicio,t:costTunnel([r.semana_inicio])/r.kg_triado_crm*100,e:r.extratora_simulacao_precos_vision/r.kg_triado_crm*100}))",
        "weekly.map(row=>{const data=GAOChemicalCost.summarize([row]);return {week:row.week,t:data.tunnel*100,e:data.extractors*100}})")
    source = replace_once(source, "return state.weeks.filter(w=>costTunnel([w])!=null)",
                          "return eligibleCostRows(state.weeks).filter(row=>GAOChemicalCost.summarize([row]).eligible).map(row=>row.week)")
    source = replace_once(source, "const y=base-10/max*height", "const y=base-targetKg*100/max*height")
    source = replace_once(source, "META 10 c/kg", "META ${fmt(targetKg*100)} centavos/kg")
    source = replace_once(source, " const ds=DATA.weightAuditDaily.filter(d=>requested.includes(d.semana_inicio))", """ let memo=$('dAuditCostMemory');
 if(!memo){
  memo=document.createElement('details');memo.id='dAuditCostMemory';memo.className='d-panel';
  $('dCostGraph').closest('article').append(memo);
 }
 memo.innerHTML='<summary>Conferir cálculo do custo e cobertura</summary><p>Referência Vision/SGQ e triagem CRM. Geral = soma dos custos das duas fontes ÷ soma dos kg CRM das semanas elegíveis. Meta = kg CRM × tarifa aprovada. A vigência inicial histórica da meta não foi informada.</p><div id="dAuditCostNumbers"></div><button type="button" id="dAuditCostExport">Exportar memória em CSV</button>';
 const components=costRows.map(row=>{const one=GAOChemicalCost.summarize([row]);return [row.week,row.tunnel,row.extractors,row.weight,one.cost,one.rate,one.limit,one.deviation,one.eligible?'Elegível':row.cost==null?'Sem custo completo':'Sem peso CRM positivo'];});
 components.push(['TOTAL',hasCost?totals.tunnel*crm:null,hasCost?totals.extractors*crm:null,crm,cost,rate,budget,gap,totals.eligible+' de '+costRows.length+' semanas']);
 table('dAuditCostNumbers',['Início ISO','Túnel (R$)','Extratoras (R$)','Triado CRM (kg)','Custo elegível (R$)','Centavos/kg','Limite (R$)','Desvio (R$)','Cobertura'],components.map(row=>row.map((value,index)=>value==null?'Não apurado':typeof value==='number'?fmt(index===5?value*100:value,2):value)));
 $('dAuditCostExport').onclick=()=>{
  const header=['inicio_iso','tunel_R$','extratoras_R$','triado_CRM_kg','custo_elegivel_R$','taxa_R$_kg','limite_R$','desvio_R$','cobertura'];
  const csv=[header,...components].map(row=>row.join(';')).join(String.fromCharCode(10));
  const url=URL.createObjectURL(new Blob([String.fromCharCode(65279),csv],{type:'text/csv;charset=utf-8'}));
  const anchor=document.createElement('a');anchor.href=url;anchor.download='quimicos-memoria-do-custo.csv';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 const ds=DATA.weightAuditDaily.filter(d=>requested.includes(d.semana_inicio))""")
    source = replace_once(source, "return {week:r.semana_inicio,tunnel,extractors,weight:r.kg_triado_crm,",
      """return {week:r.semana_inicio,tunnel,extractors,weight:r.kg_triado_crm,
       tunnelKg:r.tunel_registros>0?r.tunel_kg_registrado:null, extractorKg:r.extratora_registros_arquivo>0?r.extratora_kg_nominal_arquivo:null,
       periodStatus:r.periodo_status,""")
    loading_model = (ROOT / "dev/weekly-loading-estimate.js").read_text()
    source = replace_once(source, " const components=costRows.map", loading_model + """ const equipmentRate=(cost,kg)=>Number.isFinite(cost)&&cost>=0&&Number.isFinite(kg)&&kg>0?cost/kg:null;
 const equipmentRows=costRows.map(row=>[row.week,row.tunnel,row.tunnelKg,equipmentRate(row.tunnel,row.tunnelKg),row.extractors,row.extractorKg,equipmentRate(row.extractors,row.extractorKg),row.periodStatus]);
 const equipmentTable=document.createElement('div');equipmentTable.className='d-table-scroll';equipmentTable.innerHTML='<table id="dEquipmentCostMemory"></table>';memo.append(equipmentTable);
 table('dEquipmentCostMemory',['Semana ISO (início)','Custo túnel (R$)','Kg túnel registrados','R$/kg túnel','Custo extratoras simulado (R$)','Kg extratoras nominais','R$/kg nominal','Cobertura'],equipmentRows.map(row=>row.map((value,index)=>value==null?'Dado indisponível':typeof value==='number'?fmt(value,index===3||index===6?4:2):esc(value))));
 const loading=document.createElement('details');
 loading.innerHTML='<summary>Estimativa semanal de carregamento das extratoras</summary><p>100 × (kg triados CRM − kg lavados no túnel) ÷ kg nominais nas extratoras. O histórico disponível ainda requer conferência de período, escopo, estoque em processo e relave.</p><div class="d-table-scroll"><table id="dLoadingEstimate"></table></div>';
 memo.append(loading);
 table('dLoadingEstimate',['Semana ISO (início)','Kg triados CRM','Kg túnel','Kg nominais extratoras','Estimativa','Validação'],costRows.map(row=>{
  const result=weeklyLoadingEstimate({crm:row.weight,tunnel:row.tunnelKg,extractor:row.extractorKg});
  return [row.week,row.weight,row.tunnelKg,row.extractorKg,result.rate===null?'Dado indisponível':fmt(result.rate,2)+'%',result.status].map(value=>value==null?'—':typeof value==='number'?fmt(value,2):esc(value));
 }));
 const components=costRows.map""")
    source = replace_once(source, "decisionChart('dWeightGraph',wr,'weight');", """decisionChart('dWeightGraph',wr,'weight');
 const weightGraph=$('dWeightGraph');
 if(!$('dWeightExpand')){
  const expand=document.createElement('button');
  expand.id='dWeightExpand';expand.type='button';expand.textContent='Ampliar gráfico';
  const holder=document.createComment('Posição do gráfico de peso');
  weightGraph.before(expand,holder);
  const enlarged=document.createElement('dialog');enlarged.style.cssText='width:min(95vw,1400px);max-width:95vw;background:#162639;color:#eff7ff;border:1px solid #486579;max-height:90vh;overflow:auto';
  enlarged.innerHTML='<h2>Peso lavado × triagem CRM</h2><p>Túnel · Extratoras (peso nominal) · Total · Triagem CRM. Selecione uma barra para conferir o período.</p><form method="dialog"><button>Fechar ampliação</button></form>';
  document.body.append(enlarged);
  expand.onclick=()=>{enlarged.append(weightGraph);enlarged.showModal();};
  enlarged.addEventListener('close',()=>{holder.after(weightGraph);expand.focus();});
 }
 """)
    source = replace_once(source, "const w=b.dataset.dweek,s=b.dataset.dsource;if(s==='g')", "const w=b.dataset.dweek,s=b.dataset.dsource;if(host==='dWeightGraph')b.closest('dialog')?.close();if(s==='g')")
    source = replace_once(source, 'id="dAuditCostNumbers"></div>', 'class="d-table-scroll"><table id="dAuditCostNumbers"></table></div>')
    family_model = (ROOT / "dev/chemical-recipe-families.js").read_text()
    formula_render = "renderFormulaCompare=function(){"
    prefix, renderer = source.split(formula_render, 1)
    paired_layout = """formulaCompare.querySelector('.r-inline-badge').textContent='Receitas por finalidade';
formulaCompare.querySelector('.cf-title + p').textContent='Receitas de finalidade semelhante ficam na mesma faixa. A classificação de custo é própria de cada equipamento. Cada fórmula mantém sua dosagem e sua carga.';
formulaCompare.querySelector('.cf-columns').outerHTML='<div class="cf-pair-head"><h4>Túnel <span id="cfTCount"></span></h4><h4>Extratoras <span id="cfECount"></span></h4></div><div id="cfPairedRows"></div>';
"""
    renderer = replace_once(renderer,
        """ for(const [key,host,count] of [['tunnel','cfTunnelCards','cfTCount'],['extractor','cfExtractorCards','cfECount']]){
  const rows=model[key].sort(sort).map((r,i)=>({...r,rank:i+1})).filter(r=>!q||cfNorm(r.name+' '+r.products.map(p=>p.name).join(' ')).includes(q));$(count).textContent='· '+rows.length+' fórmulas';
  $(host).innerHTML=rows.map(r=>{""",
        """ const ranked=Object.fromEntries(Object.entries(model).map(([key,rows])=>[key,rows.sort(sort).map((r,i)=>({...r,rank:i+1}))]));
 const groups=cfPairRecipes(ranked,q);
 for(const [key,count] of [['tunnel','cfTCount'],['extractor','cfECount']]){
  $(count).textContent='· '+groups.reduce((total,group)=>total+group[key].length,0)+' fórmulas';
 }
 const card=r=>{""")
    renderer = replace_once(renderer,
        """  }).join('')||'<p>Nenhuma receita corresponde ao filtro.</p>';
 }
 $('cfCounts').textContent='Período acompanha""",
        """ };
 const column=(rows,key,label)=>'<div class="cf-pair-side cf-'+key+'"><h6>'+label+'</h6>'+
  (rows.length?rows.map(card).join(''):'<p class="cf-no-match">Sem receita similar neste filtro.</p>')+'</div>';
 $('cfPairedRows').innerHTML=groups.map(group=>'<section class="cf-pair" aria-label="'+esc(group.label??'Receita sem par')+'">'+
  (group.label?'<h5 class="cf-family-title">'+esc(group.label)+'</h5>':'')+
  column(group.tunnel,'tunnel','Túnel')+column(group.extractor,'extractor','Extratoras')+'</section>').join('')||
  '<p>Nenhuma receita corresponde ao filtro.</p>';
 $('cfCounts').textContent='Período acompanha""")
    source = prefix + family_model + paired_layout + formula_render + renderer
    invalid_loads = (ROOT / "dev/chemical-unmatched-loads.js").read_text()
    inline_recipe = (ROOT / "dev/chemical-inline-recipe.js").read_text()
    source = replace_once(source, "renderFormulaCompare();renderRecipeHub();\n\n})();",
                          "renderFormulaCompare();renderRecipeHub();\n" + invalid_loads + inline_recipe + "\n})();")
    return replace_once(source, "</style></head>", """
 .cf-pair-head,.cf-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 20px;align-items:start}
.cf-pair-head h4{margin:.8rem 0;color:#39b8df}.cf-pair-head h4:last-child{color:#b9a9ff}
.cf-pair-head span{font-size:.78em;font-weight:400}
.cf-pair{border-top:1px solid #365064;padding:12px 0 18px}
.cf-family-title{grid-column:1/-1;margin:0;color:#c5dfef;font-size:1rem}
.cf-pair-side{min-width:0;display:grid;gap:12px}
.cf-pair-side .cf-recipe{grid-column:1}.cf-pair-side>h6{display:none;margin:0;color:#c5dfef;font-size:.9rem}
.cf-no-match{padding:12px;margin:0;color:#a8c6d9;border:1px dashed #365064;border-radius:10px}
@media(max-width:700px){
 .cf-pair{grid-template-columns:minmax(0,1fr)}
 .cf-pair-head,.cf-pair-side:has(>.cf-no-match){display:none}
 .cf-pair-side>h6{display:block}
}
:root:has(.inline-recipe-row),.d-table-scroll:has(>#dRecipeTable){overflow-anchor:none}
.inline-recipe-row>td{padding:12px;background:#132b3c}
.r-products-scroll:has(>table>.inline-recipe-row),.r-products-scroll:has(>table>tbody>.inline-recipe-row){overflow-anchor:none}
.inline-recipe-row section{min-width:0}.inline-recipe-row h4{margin:0 0 6px}
.inline-recipe-row dl,.inline-recipe-controls{display:flex;flex-wrap:wrap;gap:8px}
.inline-recipe-row dl div{background:#1d3749;padding:7px 10px;border-radius:6px}
.inline-recipe-row dd{margin:0;font-weight:700}.inline-recipe-row dt{font-size:.85em}
.inline-recipe-row details{margin-top:10px}.inline-recipe-row details[hidden]{display:none}
.inline-recipe-controls label{min-width:0;max-width:100%}.inline-recipe-controls select{display:block;max-width:100%}
.inline-recipe-scroll{overflow:auto}.d-table-scroll #dRecipeTable .inline-recipe-scroll table{min-width:0}
@media(max-width:700px){
 table>tbody>.inline-recipe-row{display:block}
 table>tbody>.inline-recipe-row>td::before{display:none}
 .inline-recipe-scroll td{overflow-wrap:anywhere}
}
</style></head>""")


def adapt_sewing(source):
    source = replace_once(
        source,
        "r.em_costura?'Em costura':r.aceitas?",
        "r.em_costura?(r.previsao?'Em costura':'Em costura · sem previsão'):r.aceitas?"
    )
    source = replace_once(
        source,
        "<p><b>Preço previsto/apurado/pago:</b> não conciliados nesta coleta</p>",
        """<p><b>Custo previsto:</b> Não apurado</p>
<p><b>Custo apurado:</b> Não apurado</p>
<p><b>Custo pago:</b> Não apurado</p>
<p><b>Reserva física:</b> não conciliada · <b>Expedição:</b> não conciliada</p>
<p><b>Corte do lote (todas as OS):</b> ${r.lote?(DATA.lotes.find(l=>l.lote===r.lote)?.cortadas ?? 'Não apurado'):'Não apurado'}
 · <b>Recebidas e aceitas nesta OS:</b> ${fmt(r.aceitas)} pç</p>"""
    )
    return source


def make_frames(files):
    chemicals = text(files[AUDIT + "auditoria-e-proposta.html"])
    sewing = text(files[AUDIT + "costura-proposta.html"])
    tunnel = check_data(files, chemicals, sewing)
    if {"MANIFESTO.json", "MANIFESTO-R2.json"} & files.keys():
        chemicals = chemicals.replace("Cadastro coletado em 13/12/2026 · ml/kg",
                                    "Cadastro coletado em 13/12/2026 · não reconferido em 14/12 · ml/kg")
        chemicals = chemicals.replace("101 fórmulas consultadas em 13/12/2026 nas seis extratoras",
                                    "101 fórmulas e 556 dosificações reconferidas em 14/12/2026 no LavNet, sem mudanças desde 13/12")
        chemicals = chemicals.replace("FÓRMULAS CADASTRADAS · 13/12/2026",
                                    "TÚNEL · 13/12/2026 | EXTRATORAS · CONFERÊNCIA 14/12/2026")
    return dict(chemicals=offline_frame(adapt_chemicals(chemicals, tunnel), files),
                sewing=offline_frame(adapt_sewing(sewing), files))


def make_preview(files, *, local_routes=False):
    frames = make_frames(files)
    core = (ROOT / "portal-sgq-core.js").read_text()
    integration = (ROOT / "sgq-operational-review-v1.js").read_text()
    stylesheet = (ROOT / "sgq-operational-review-v1.css").read_text()
    initial_route = (
        "if (location.pathname === '/' && !location.hash) history.replaceState(null, '', '#quimicos');"
        if local_routes else
        "if (location.hash !== '#qualidade-costura') history.replaceState(null, '', '#quimicos');"
    )
    # The real router and the same integration module run offline without loading data clients.
    return f"""<!doctype html>
<html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="{FRAME_POLICY}; frame-src 'self' about:">
<title>Portal SGQ · Químicos e Costura em desenvolvimento</title>
<style>
*{{box-sizing:border-box}}body{{margin:0;font-family:system-ui,sans-serif}}
.gao-sidebar,.gao-header,.gao-main > :not(#sgq-operational-review){{display:none!important}}
.gao-main{{max-width:none!important;padding:10px!important}}
{stylesheet}
#sgq-operational-review{{margin:0}}
</style></head><body>
<div id="root"></div>
<script type="application/json" id="sgq-operational-review-data">{json_script(frames)}</script>
<script>
{initial_route}
{(ROOT / "chemical-cost-audit-v1.js").read_text()}
{core}
</script>
<script>{integration}</script>
</body></html>"""


def make_management_preview():
    scripts = "\n".join((ROOT / name).read_text() for name in (
        "chemical-cost-audit-v1.js", "production-management-catalog-v1.js", "production-management-v1.js"
    ))
    styles = (ROOT / "production-management-v1.css").read_text()
    return f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="{FRAME_POLICY}">
<title>Central de Produção SGQ · Prévia</title>
<style>*{{box-sizing:border-box}}body{{background:#101b29;margin:0;padding:10px;font:16px system-ui}}
{styles}</style></head><body><main id="production" class="production-management"></main>
<script>{scripts}
GAOMountProductionManagement(document.getElementById('production'),{{preview:true}});</script></body></html>"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zip", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--management-preview", type=Path)
    args = parser.parse_args()
    if args.management_preview:
        args.management_preview.parent.mkdir(parents=True, exist_ok=True)
        args.management_preview.write_text(make_management_preview(), encoding="utf-8")
    html = make_preview(read_package(args.zip))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(html, encoding="utf-8")
    print("ZIP, manifesto, fórmulas, cargas, custos e saldos conferidos.")
    print(args.output)


if __name__ == "__main__":
    main()
