import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

const dir=path.resolve(import.meta.dirname,'../db/phase1');
export function renderPhase1({input,mode='production',action='migrate',transaction=true}){
 if(!['production','rehearsal'].includes(mode)||!['migrate','rollback'].includes(action))throw Error('Modo/ação inválidos');
 const schemas=mode==='production'?{app:'public',priv:'private',system:'7678069749886157684'}:{app:'sgq_f1_test_app',priv:'sgq_f1_test_private',system:'7720369675150186069'};
 let sql=fs.readFileSync(path.join(dir,action==='migrate'?'MIGRAR-FASE1.sql':'REVERTER-FASE1.sql'),'utf8');
 sql=sql.replace(/-- @include ([A-Z0-9-]+\.sql)/g,(_,name)=>fs.readFileSync(path.join(dir,name),'utf8'));
 sql=sql.replaceAll('__app__',schemas.app).replaceAll('__priv__',schemas.priv).replaceAll('__authz__','public').replaceAll('__system_id__',schemas.system);
 if(/__[a-z_]+__/.test(sql))throw Error('Template incompleto');
 const payload={...input,run_id:input.run_id||randomUUID(),rehearsal:mode==='rehearsal'};
 if(mode==='production'&&(payload.rehearsal||payload.execution_authorized!==true)&&action==='migrate'){
  // It is valid to prepare a review artifact; the SQL gate will refuse to execute it.
  payload.execution_authorized=false;
 }
 const literal=JSON.stringify(payload).replaceAll("'","''");
 return `${transaction?'BEGIN;\n':''}SELECT set_config('sgq.phase1.input','${literal}',true);\n${sql}\n${transaction?'COMMIT;':''}`;
}
if(process.argv[1]&&path.resolve(process.argv[1])===import.meta.filename){
 const [inputPath,outputPath,mode='production',action='migrate']=process.argv.slice(2);
 if(!inputPath||!outputPath)throw Error('Informe entrada privada e arquivo de saída privado. Este programa não executa SQL.');
 const target=path.resolve(outputPath),repo=path.resolve(import.meta.dirname,'..');
 if(target===repo||target.startsWith(repo+path.sep))throw Error('O SQL preenchido com dados deve ficar fora do repositório público.');
 const input=JSON.parse(fs.readFileSync(inputPath,'utf8'));
 fs.writeFileSync(target,renderPhase1({input,mode,action}));
 console.log('Arquivo privado gerado; nenhum comando enviado ao banco.');
}
