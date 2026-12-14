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
