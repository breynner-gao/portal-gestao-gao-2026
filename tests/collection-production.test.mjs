import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const read=n=>fs.readFileSync(new URL('../'+n,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const expected=JSON.parse(read('tests/fixtures/collection-production-hashes.json'));
const hash=file=>createHash('sha256').update(read(file)).digest('hex');
test('production collection module is exactly homologated revision 31e0194 with production connection only',()=>{for(const file of ['laundry-collection-v97.js','laundry-collection-cards-v1.css'])assert.equal(hash(file),expected.files[file],file);assert.match(read('laundry-collection-v97.js'),/fquzuxdqvhecijjuxbmg/);assert.doesNotMatch(read('laundry-collection-v97.js'),/aotvwmuddqkqrvadngsn/)});
test('production preserves authentication, history and unrelated modules from current production',()=>{for(const file of ['auth-data-guard.js','portal-auth-loader.js','supabase-auth-v1.js','laundry-delivery-v622.js','laundry-dashboard-v97.js','_headers'])assert.equal(hash(file),expected.files[file],file);const html=read('index.html');assert.match(html,/laundry-collection-v97.js\?v=109/);assert.match(html,/laundry-collection-cards-v1.css\?v=2/);assert.doesNotMatch(html,/homologation-guard|AMBIENTE DE HOMOLOGAÇÃO|Gerar rotas do dia|aotvwmuddqkqrvadngsn/);});
