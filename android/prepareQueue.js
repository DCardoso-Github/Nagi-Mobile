import {get,put} from './partTools.js'
import {btn,esc} from './ui.js'

const key=w=>'nagi.prep.1.'+w.id
const rev=w=>JSON.stringify([w.path,w.bytes,w.subtitle,w.mokuro,w.alternatives?.length])
export function preparation(w){
  const data=get(key(w),{})
  return data.rev===rev(w)?data:{rev:rev(w)}
}
export function preparationView(w,i){
  const row=preparation(w)
  const stage=row.error?'Falha no preparo':row.finished?'Preparo concluído':row.stopped?'Em pausa':
    Nagi.conserving?.()?'Aguardando o fim da economia de bateria':'Preparando'
  const text=row.count===-1?'Livro grande · Busca ao abrir':row.count?'Texto para consulta e busca · '+row.count+' trechos':
    w.alternatives?.length?'Selecione a legenda':w.kind==='Mangá'?'Leitura por balão sob demanda':
    row.finished?'Busca depende de legenda ou transcrição':'Verificando texto'
  return '<section class="stack box"><b>'+stage+'</b><small>'+
    (w.absolute?'Nº absoluto '+Number(w.absolute)+' · ':'')+esc(w.edition||'')+
    (row.file?' Arquivo local · Recorte disponível no leitor':' Verificando mídia')+'</small><small>'+
    esc(text)+'</small>'+(row.error?'<p>'+esc(row.error)+'</p>':'')+
    (!row.finished?btn('prep-toggle',row.stopped||row.error?'Retomar preparo':'Pausar preparo','link',i):'')+'</section>'
}

// A local checkpoint per stage. Never serializes source bytes or waits for another part in the reader.
export function prepareQueue({probe,load,background}){
  let active=false,queue=[],timer
  function schedule(ms=200){
    clearTimeout(timer)
    if(queue.length)timer=setTimeout(run,ms)
  }
  async function run(){
    if(active||!queue.length)return
    if(document.hidden||background()||Nagi.conserving?.())return schedule(15000)
    active=true
    const w=queue.shift(),row=preparation(w)
    const save=()=>{
      const current=preparation(w)
      if(current.stopped)return false
      return put(key(w),row)
    }
    try{
      if(row.finished||row.stopped||row.error)return
      if(!row.file){
        await probe(w)
        row.file=true
        if(!save())return
      }
      row.count=await load(w)
      if(row.count===0&&w.subtitle&&!w.alternatives?.length&&w.kind!=='Mangá')throw Error('Legenda sem falas legíveis. Confira o arquivo.')
      row.finished=true;save()
    }catch(e){row.error=e.message||'Falha ao conferir a obra.';save()}
    finally{active=false;schedule()}
  }
  function observe(works){
    queue=works.filter(w=>{
      if(w.remote||!w.path)return false
      const row=preparation(w)
      return !row.finished&&!row.error&&!row.stopped
    })
    schedule()
  }
  function toggle(w){
    const row=preparation(w)
    row.stopped=!(row.stopped||row.error)
    delete row.error;put(key(w),row)
  }
  return {observe,toggle}
}
