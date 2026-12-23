import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {renderPhase1} from '../scripts/build-phase1-sql.mjs';
const read=n=>fs.readFileSync(new URL('../'+n,import.meta.url),'utf8');

test('SQL de revisão de produção exige autorização e três verificações de backup',()=>{
 const sql=renderPhase1({input:{release_version:'fase1-prod-r1'},mode:'production'});
 assert.match(sql,/execution_authorized.*false/);
 assert.match(sql,/7678069749886157684/);
 for(const name of ['database_verified','files_verified','restore_test_verified'])assert.ok(sql.includes(name));
 assert.doesNotMatch(sql,/sgq_f1_test_app\./);
 assert.match(sql,/pg_advisory_xact_lock/);
 assert.match(sql,/Janela mudou desde a conferência/);
 assert.match(sql,/Peso\/custo de equipamento mudou/);
});

test('reversão concilia campos editados, preserva novos dados e não apaga tabelas',()=>{
 const sql=renderPhase1({input:{},mode:'production',action:'rollback'});
 assert.match(sql,/rollback_authorized/);
 assert.match(sql,/Campo alterado após o release/);
 assert.match(sql,/columns_to_restore/);
 assert.doesNotMatch(sql,/DROP TABLE|TRUNCATE|DELETE FROM public\./i);
});

test('rotina conserva o agendamento e não fornece botão manual em produção',()=>{
 const routine=read('db/phase1/ROTINA-AUTOMATICA.sql');
 assert.doesNotMatch(routine,/cron\.(schedule|unschedule|alter_job)|UPDATE\s+cron\./i);
 assert.doesNotMatch(routine,/SET\s+completed_at\s*=/i);
 assert.match(routine,/America\/Sao_Paulo/);
 for(const name of ['index.html','laundry-schedule-windows.js','auth-data-guard.js','portal-auth-loader.js','supabase-auth-v1.js']){
  const code=read(name);
  assert.doesNotMatch(code,/aotvwmuddqkqrvadngsn|AMBIENTE DE HOMOLOGAÇÃO|Gerar rotas do dia|@homolog\.gao\.test|homolog_/i,name);
 }
 assert.doesNotMatch(read('auth-data-guard.js'),/webhook|pontotel|send-email|email.*bloquead/i);
 assert.doesNotMatch(read('_headers'),/connect-src|homologation/i);
 assert.doesNotMatch(read('_headers'),/no-store/i);
 assert.match(read('index.html'),/data-gao-src="\/chemical-processing-sync-v1\.js\?v=1"/);
});

test('arquivo fixo não pode substituir histórico autenticado do banco',()=>{
 assert.equal(fs.existsSync(new URL('../assets/chemicals-history-v71.json',import.meta.url)),false);
 assert.equal(fs.existsSync(new URL('../chemical-history-stable-v2.js',import.meta.url)),false);
 assert.match(read('auth-data-guard.js'),/rpc\/get_chemical_history/);
 assert.doesNotMatch(read('index.html'),/chemical-history-stable-v2/);
});
