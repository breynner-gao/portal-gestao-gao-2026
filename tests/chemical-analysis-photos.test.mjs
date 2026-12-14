import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analysisPhotoBytes,validateAnalysisPhotos,persistAnalysisPhotos} from '../chemical-analysis-photos-v1.mjs';

test('rejeita formato, tamanho ou quantidade antes de incluir as fotos',()=>{
 const file={type:'image/png',size:analysisPhotoBytes};
 assert.doesNotThrow(()=>validateAnalysisPhotos([file],7));
 assert.throws(()=>validateAnalysisPhotos([file],8),/oito fotos/);
 assert.throws(()=>validateAnalysisPhotos([{...file,size:analysisPhotoBytes+1}],0),/10 MB/);
 assert.throws(()=>validateAnalysisPhotos([{...file,type:'image/svg+xml'}],0),/JPG/);
});

test('reenvio confirma o vínculo com a mesma chave e sem duplicar upload',async()=>{
 const files=[{id:'stable',file:{name:'foto.jpg',type:'image/jpeg',size:1}}];
 let uploads=0,links=0;
 const service={files,org:'gao',sample:'amostra',
  upload:async path=>{uploads++;assert.equal(path,'gao/amostra/stable.jpg');},
  attach:async args=>{links++;assert.equal(args.p_id,'stable');if(links===1)throw Error('Falha parcial');}
 };
 await assert.rejects(persistAnalysisPhotos(service),/Falha parcial/);
 assert.equal(files[0].uploaded,true);
 await persistAnalysisPhotos(service);
 await persistAnalysisPhotos(service);
 assert.equal(uploads,1);
 assert.equal(links,2);
 assert.equal(files[0].attached,true);
});

test('reenvio da foto da receita reconhece apenas o objeto com os mesmos bytes',async()=>{
  const {uploadRecipePhoto}=await import('../chemical-analysis-photos-v1.mjs');
  const original=new Blob([new Uint8Array([37,66,35])],{type:'image/png'});
  const changed=new Blob([new Uint8Array([37,66,36])],{type:'image/png'});
  const failed=Error('Falha após enviar');
  const upload=async()=>{throw failed;};
  await uploadRecipePhoto('test.png',original,{upload,download:async()=>new Blob([original],{type:original.type})});
  await assert.rejects(uploadRecipePhoto('test.png',original,{upload,download:async()=>changed}),error=>error===failed);
  await assert.rejects(uploadRecipePhoto('test.png',original,{upload,download:async()=>{throw Error('403');}}),error=>error===failed);
});
