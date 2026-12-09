export const sheets = {
  'cadastro.csv':21, 'jornada_diaria.csv':4950, 'ocorrencias.csv':237,
  'contexto_jornada.csv':null, 'apontamentos_pontotel.csv':6916, 'correspondencia_pontotel.csv':21,
  'resumo_extracao.json':null, 'validacao_importacao.json':null
};
const limit = 8 * 1024 * 1024;
const decoder = new TextDecoder('utf-8',{fatal:true});
const fileName = name => name.split('/').at(-1).toLowerCase();
const owns = name => Object.hasOwn(sheets,name);

async function decompress(bytes, expected) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const result = new Uint8Array(expected);
  let offset = 0;
  try {
    for (;;) {
      const {value,done} = await reader.read();
      if (done) break;
      if (offset+value.length>expected) throw Error('Tamanho de arquivo incompatível com o ZIP.');
      result.set(value,offset);
      offset += value.length;
    }
  } finally { await reader.cancel(); }
  if(offset!==expected) throw Error('Arquivo incompleto dentro do ZIP.');
  return result;
}

async function zipFiles(file) {
  if(file.size>limit) throw Error('O pacote deve ter até 8 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer()), dv = new DataView(bytes.buffer);
  let end = bytes.length-22;
  while(end>=Math.max(0,bytes.length-65557) &&
    (dv.getUint32(end,true)!==0x06054b50 || end+22+dv.getUint16(end+20,true)!==bytes.length)) end--;
  if(end<Math.max(0,bytes.length-65557)||dv.getUint16(end+4,true)||dv.getUint16(end+6,true)) throw Error('ZIP inválido.');
  const entries=dv.getUint16(end+10,true), files=new Map();
  let cursor=dv.getUint32(end+16,true), total=0;
  if(entries>100) throw Error('O ZIP contém arquivos demais.');
  for(let i=0;i<entries;i++){
    if(cursor+46>end||dv.getUint32(cursor,true)!==0x02014b50) throw Error('Diretório ZIP inválido.');
    const nameLength=dv.getUint16(cursor+28,true), extras=dv.getUint16(cursor+30,true), comment=dv.getUint16(cursor+32,true);
    const name=fileName(decoder.decode(bytes.subarray(cursor+46,cursor+46+nameLength)));
    const method=dv.getUint16(cursor+10,true), flags=dv.getUint16(cursor+8,true);
    const size=dv.getUint32(cursor+20,true), expected=dv.getUint32(cursor+24,true), local=dv.getUint32(cursor+42,true);
    cursor+=46+nameLength+extras+comment;
    if(!owns(name)) continue;
    if(files.has(name)||flags&1||local+30>bytes.length||dv.getUint32(local,true)!==0x04034b50||!([0,8].includes(method))) throw Error('Entrada ZIP inválida ou duplicada.');
    total+=expected;
    const offset=local+30+dv.getUint16(local+26,true)+dv.getUint16(local+28,true);
    if(total>limit||offset+size>bytes.length||method===0&&size!==expected) throw Error('Tamanho das entradas ZIP inválido.');
    const data=bytes.subarray(offset,offset+size);
    files.set(name,decoder.decode(method===0?data:await decompress(data,expected)));
  }
  return files;
}

const header = value => value.trim().normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'_');
export function parseCsv(source) {
  source=source.replace(/^\uFEFF/,'');
  const delimiter=source.split(/\r?\n/,1)[0].includes(';')?';':',';
  const rows=[];
  let row=[], value='', quoted=false, closed=false;
  const cell=()=>{row.push(value);value='';closed=false;};
  const line=()=>{cell();if(row.some(x=>x.trim()!==''))rows.push(row);row=[];};
  for(let i=0;i<source.length;i++){
    const c=source[i];
    if(quoted){
      if(c==='"'&&source[i+1]==='"'){value+='"';i++;}
      else if(c==='"'){quoted=false;closed=true;}
      else value+=c;
    }else if(c===delimiter) cell();
    else if(c==='\n'||c==='\r'){if(c==='\r'&&source[i+1]==='\n')i++;line();}
    else if(c==='"'&&!value&&!closed)quoted=true;
    else if(closed||c==='"') throw Error('Aspas inválidas no CSV.');
    else value+=c;
  }
  if(quoted)throw Error('Aspas abertas no CSV.');
  line();
  const keys=(rows.shift()||[]).map(header);
  if(!keys.length||keys.some(x=>!x)||new Set(keys).size!==keys.length)throw Error('Cabeçalho CSV vazio ou duplicado.');
  return rows.map((fields,i)=>{
    if(fields.length!==keys.length)throw Error('Quantidade inválida de colunas na linha '+(i+2)+'.');
    return Object.fromEntries(keys.map((key,index)=>[key,fields[index].trim()||null]));
  });
}

export async function readPontoTel(files) {
  const selected=Array.from(files);
  if(selected.reduce((n,f)=>n+f.size,0)>limit) throw Error('Selecione até 8 MB de arquivos.');
  const contents=selected.length===1&&/\.zip$/i.test(selected[0].name) ? await zipFiles(selected[0]) : new Map();
  if(!contents.size){
    for(const file of selected){
      const name=fileName(file.name);
      if(!owns(name))continue;
      if(contents.has(name))throw Error('Arquivo repetido: '+name);
      contents.set(name,await file.text());
    }
  }
  const result={};
  for(const [name,count] of Object.entries(sheets)){
    if(!contents.has(name))throw Error('Arquivo obrigatório ausente: '+name);
    try {
      const raw=contents.get(name);
      const value=name.endsWith('.csv')?parseCsv(raw):JSON.parse(raw.replace(/^\uFEFF/,''));
      if(name.endsWith('.json')&&(!value||typeof value!=='object'||Array.isArray(value)||!Object.keys(value).length))throw Error('JSON de controle vazio ou inválido.');
      if(count!==null&&value.length!==count)throw Error('Esperadas '+count+' linhas, recebidas '+value.length+'.');
      result[name]=value;
    } catch(error){ throw Error(name+': '+error.message); }
  }
  return result;
}
