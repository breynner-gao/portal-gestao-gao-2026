import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const files=execFileSync('git',['diff','--name-only','4dfd576'],{encoding:'utf8'}).trim().split('\n');
for(const file of files){
 if(!fs.existsSync(file))continue;
 let before;try{before=execFileSync('git',['show','4dfd576:'+file],{encoding:'utf8',stdio:['ignore','pipe','ignore']});}catch{continue;}
 const eol=before.includes('\r\n')?'\r\n':'\n';
 fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace(/\r?\n/g,eol));
}
for(const file of ['dev/apply-phase2-b.mjs','dev/finish-phase2-b.mjs'])fs.writeFileSync(file,fs.readFileSync(file,'utf8').trimEnd()+'\n');
console.log('Padrão original de linhas preservado.');
