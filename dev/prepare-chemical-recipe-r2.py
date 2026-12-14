"""Validate the R2 archive and prepare its private catalog for a development DB."""
import argparse
import hashlib
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from zipfile import ZipFile

ARCHIVE_HASH = '14bf662dbfcbe63edc0a6bfe248d4d0da67f773c5bd084bafa7988b81b736720'


def key(name):
    plain = unicodedata.normalize('NFKD', name.upper())
    return re.sub('[^A-Z0-9]', '', plain)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    assert hashlib.sha256(args.archive.read_bytes()).hexdigest() == ARCHIVE_HASH
    with ZipFile(args.archive) as archive:
        read = lambda name: json.loads(archive.read(name).decode('utf-8-sig'))
        manifest = read('MANIFESTO-R2.json')
        assert len(archive.namelist()) == len(set(archive.namelist())) == 169
        assert {entry['arquivo'] for entry in manifest['arquivos']} | {'MANIFESTO-R2.json'} == set(archive.namelist())
        for entry in manifest['arquivos']:
            content = archive.read(entry['arquivo'])
            assert len(content) == entry['bytes'] and hashlib.sha256(content).hexdigest() == entry['sha256']
        base = 'revisao-receitas-extratoras-20261214/'
        recipes = read(base + 'receitas-base.json')
        lms = read(base + 'LMS-PROGRAMAS-CONSOLIDADOS.json')
        raw = read('formulas/pesos-cargas-referencia-20261213.json')
    assert Counter(r['equipment'] for r in recipes) == {'Túnel': 22, 'Extratoras': 101}
    assert sum(len(p['products']) for r in recipes if r['equipment'] == 'Extratoras' for p in r['phases']) == 556
    assert Counter(p['capacidade_grupo'] for p in lms['programas']) == {140:24, 180:20}
    assert sum(len(p['etapas']) for p in lms['programas']) == 316
    assert len({(p['capacidade_grupo'], page) for p in lms['programas'] for page in p['paginas']}) == 49
    assert len(raw['tunel']) == len({r[0] for r in raw['tunel']}) == 37750
    assert len(raw['extratoras']) == len({r[0] for r in raw['extratoras']}) == 9659

    def load(id_, date, week, weight):
        return dict(id=str(id_), date=date, week=week, weight=weight)

    groups = defaultdict(list)
    for id_, date, week, number, weight in raw['tunel']:
        groups[(0, number)].append(load(id_, date, week, weight))
    for id_, date, week, machine, number, name, weight in raw['extratoras']:
        assert date.startswith('2026-')
        groups[(machine, number, key(name))].append(load(f'L{id_}', date, week, weight))
    for recipe in recipes:
        parts = recipe['id'].split('-')
        tunnel = parts[0] == 'T'
        recipe['capacity'] = None if tunnel else int(re.search(r'\b(140|180)\b',recipe['machine'])[0])
        origin = (0, recipe['number']) if tunnel else (int(parts[1]), recipe['number'], key(recipe['name']))
        loads = sorted(groups[origin], key=lambda row: (row['date'],row['id']),reverse=True)
        # Every sampled load in the approved model must resolve to the same historical row.
        assert {row['id'] for row in recipe['loads']} <= {row['id'] for row in loads}, recipe['id']
        recipe['source'] = 'Vision' if tunnel else 'LavNet'
        recipe['loads'] = loads
        recipe['loadCount'] = len(loads)
    assert len({(r['source'],load['id']) for r in recipes for load in r['loads']}) == sum(r['loadCount'] for r in recipes)
    args.output.mkdir(parents=True,exist_ok=True)
    catalog = {'recipes':recipes,'lms':lms,'cutoff':'11/12/2026'}
    def serialize(body):
        return json.dumps(body,ensure_ascii=False,separators=(',',':'))
    (args.output/'catalog-r2.json').write_text(serialize(catalog),encoding='utf-8')
    # No DB connection here. The seed is an output for the isolated environment.
    values = []
    for recipe in recipes:
        data = serialize(recipe).replace("'", "''")
        values.append(f"('{recipe['id']}','{data}'::jsonb)")
    data = serialize(lms).replace("'", "''")
    values.append(f"('LMS','{data}'::jsonb)")
    (args.output/'catalog-r2.dev.sql').write_text(
        'insert into private.chemical_recipe_r2_catalog(id,data) values\n'+',\n'.join(values)+
        '\non conflict (id) do update set data=excluded.data;\n',encoding='utf-8')
    print(f'{len(recipes)} receitas; {sum(r["loadCount"] for r in recipes)} cargas compatíveis; 44 programas LMS; 316 etapas; 49 páginas')


if __name__ == '__main__':
    main()
