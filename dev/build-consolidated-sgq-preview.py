"""Compile the authenticated modules with offline fixtures for review."""
import argparse
import base64
import json
from pathlib import Path
from runpy import run_path
from subprocess import run

ROOT = Path(__file__).resolve().parents[1]
BUILDER = run_path(str(Path(__file__).with_name("build-operational-review.py")))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zip", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--esbuild", default="esbuild")
    parser.add_argument("--r2-catalog", type=Path)
    args = parser.parse_args()
    files = BUILDER["read_package"](args.zip)
    frames = BUILDER["make_frames"](files)
    fixture = run([args.esbuild, str(ROOT / "dev/consolidated-preview-fixtures.mjs"),
                   "--bundle", "--format=iife", "--platform=browser",
                   '--define:import.meta.url="https://preview.invalid/"'],
                  check=True, capture_output=True, text=True).stdout.replace("</script", r"<\/script")
    sewing_art = base64.b64encode((ROOT / "assets/costura/atividades-v2.webp").read_bytes()).decode()
    fixture = fixture.replace("/assets/costura/atividades-v2.webp", "data:image/webp;base64," + sewing_art)
    style = (ROOT / "chemical-analysis-v1.css").read_text()
    styles = style + (ROOT / "chemical-recipe-r2.css").read_text() if args.r2_catalog else style
    data = ('<script type="application/json" id="r2-fixture">' + BUILDER["json_script"](json.loads(args.r2_catalog.read_text())) + "</script>") if args.r2_catalog else ""
    base = """<!doctype html><html lang="pt-BR"><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob: data:; connect-src 'none'; form-action 'none'; base-uri 'none'">
<style>body{background:#111c28;color:#edf6ff;padding:12px;font:16px system-ui;margin:0}button,input,select,textarea{font:inherit;padding:7px}summary{cursor:pointer}</style>"""
    frames["repairs"] = base + '<body data-module="sewing"><p>Ambiente de teste · lançamentos fictícios.</p><main id="q142"></main><script>' + fixture + "</script>"
    frames["analyses"] = base + '<body data-module="analysis"><p>Ambiente de teste · os arquivos desta prévia ficam na sessão.</p><button type="button" data-simulate>Simular falha no vínculo da próxima foto</button><style id="analysis-style">' + styles + '</style><main id="preview-analyses"></main>' + data + '<script>' + fixture + "</script>"
    html = """<!doctype html><html lang="pt-BR"><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>SGQ · Prévia consolidada de desenvolvimento</title>
<style>body{margin:0;background:#101c2a;color:#eef6ff;font:16px system-ui}
header{padding:12px 16px}h1{font-size:clamp(1.25rem,3vw,1.7rem);margin:0}p{margin:6px 0 10px}
nav{display:flex;flex-wrap:wrap;gap:8px}button{font:inherit;padding:8px 12px;border:1px solid #85a7bd;border-radius:7px;color:white;background:#223e5a}
button[aria-pressed=true]{background:#b1dcf3;color:#113047}iframe{width:100%;height:calc(100dvh - 145px);min-height:350px;border:0}</style>
<header><h1>Portal SGQ · prévia de 14/12/2026</h1><p>Químicos usa a base auditada. Lançamentos de Costura e Análises usam dados de teste.</p>
<nav aria-label="Módulos da prévia"><button data-tab="chemicals">Químicos</button><button data-tab="repairs">Costura de reparos</button><button data-tab="analyses">Análises químicas</button></nav></header>
<main></main><script type="application/json" id="frames">""" + BUILDER["json_script"]({name:frames[name] for name in ("chemicals", "repairs", "analyses")}) + """</script>
<script>
const data=JSON.parse(document.getElementById('frames').textContent);
const frames=new Map();
const buttons=[...document.querySelectorAll('[data-tab]')];
function select(button){
 const key=button.dataset.tab;
 if(!frames.has(key)){
  const frame=document.createElement('iframe');
  frame.title=button.textContent;
  frame.setAttribute('sandbox','allow-scripts allow-forms allow-downloads');
  frame.srcdoc=data[key];
  document.querySelector('main').append(frame);
  frames.set(key,frame);
 }
 for(const [id,frame] of frames)frame.hidden=id!==key;
 for(const item of buttons)item.setAttribute('aria-pressed', item===button);
}
buttons.forEach(button=>button.onclick=()=>select(button));select(buttons[0]);
</script>
"""
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(html, encoding="utf-8")


if __name__ == "__main__":
    main()
