import test from 'node:test';import assert from 'node:assert/strict';
import {leaveApp} from '../app/exit.mjs';
function setup(overrides={}){const calls=[];return {calls,options:{save:async()=>calls.push('save'),isSyncing:()=>false,hasPending:async()=>false,confirm:()=>{calls.push('confirm');return true;},logout:async()=>calls.push('logout'),clear:()=>calls.push('clear'),...overrides}};}
test('sair salva antes de encerrar sessão e limpa apenas a memória',async()=>{const {calls,options}=setup();assert.equal(await leaveApp(options),true);assert.deepEqual(calls,['save','confirm','logout','clear']);});
test('envio offline pendente impede troca de conta e não encerra sessão',async()=>{const {calls,options}=setup({hasPending:async()=>true});await assert.rejects(leaveApp(options),/envios aguardando/);assert.deepEqual(calls,['save']);});
test('envio em andamento impede corrida com logout',async()=>{const {calls,options}=setup({isSyncing:()=>true});await assert.rejects(leaveApp(options),/envio terminar/);assert.deepEqual(calls,['save']);});
test('falha ao salvar rascunho mantém a sessão',async()=>{const {calls,options}=setup({save:async()=>{throw Error('armazenamento');}});await assert.rejects(leaveApp(options),/armazenamento/);assert.deepEqual(calls,[]);});
test('cancelar saída preserva conta e rascunhos',async()=>{const {calls,options}=setup({confirm:()=>false});assert.equal(await leaveApp(options),false);assert.deepEqual(calls,['save']);});
test('falha no logout não limpa tela nem os dados da conta',async()=>{const {calls,options}=setup({logout:async()=>{throw Error('sessão');}});await assert.rejects(leaveApp(options),/sessão/);assert.deepEqual(calls,['save','confirm']);});
