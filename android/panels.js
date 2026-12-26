import {bubbleIssue,mergeBubbles} from './preparation.js'
import {get,put} from './partTools.js'
import {esc} from './ui.js'

let ticket=0
const jobs=new Map()
window.bubblesDone=(id,rows)=>{
  const finish=jobs.get(id)
  jobs.delete(id)
  finish?.(rows)
}
function scan(img,[l,t,r,b]=[0,0,1,1]){
  if(!img?.complete||!img.naturalWidth)throw Error('Aguarde a imagem da página.')
  const w=img.naturalWidth,h=img.naturalHeight,sw=(r-l)*w,sh=(b-t)*h
  const canvas=document.createElement('canvas')
  const scale=Math.min(2,1840/Math.max(sw,sh))
  canvas.width=Math.ceil(sw*scale);canvas.height=Math.ceil(sh*scale)
  canvas.getContext('2d').drawImage(img,l*w,t*h,sw,sh,0,0,canvas.width,canvas.height)
  return new Promise((resolve,reject)=>{
    const id=++ticket
    const timeout=setTimeout(()=>window.bubblesDone(id,null),50000)
    jobs.set(id,rows=>{
      clearTimeout(timeout)
      if(!rows)reject(Error('Leitura indisponível. Tente novamente ou edite o texto.'))
      else resolve(mergeBubbles([],rows))
    })
    if(!Nagi.readBubbles)return window.bubblesDone(id,null)
    Nagi.readBubbles(canvas.toDataURL('image/jpeg',.94).split(',')[1],id)
  })
}
export async function mokuro(w,asset){
  if(!asset(w.mokuro))return []
  const doc=await (await fetch(w.mokuro)).json()
  return (doc.pages||[]).map(p=>(p.blocks||[]).map(b=>{
    const box=b.box?.map((v,i)=>Math.max(0,Math.min(1,v/(i%2?p.img_height:p.img_width))))
    const text=Array.isArray(b.lines)?b.lines.join(''):String(b.text||'')
    return {box,text}
  }).filter(({box:q})=>q?.length===4&&q.every(Number.isFinite)&&q[0]<q[2]&&q[1]<q[3]))
}
const pageKey=(w,i)=>'nagi.boxes.'+JSON.stringify([w.id,w.path,i])
const bubbles=(r,i)=>get(pageKey(r.w,i),r.mokuro?.[i]||[])
export function pageBody(r,i){
  return bubbles(r,i).map(b=>b.text).filter(Boolean).join('\n')||
    r.pages.find(p=>p.number===i+r.first)?.body||''
}
export function editPage(r,{sheet,notify,refresh}){
  const img=document.querySelector('.page.selected')
  const index=r.position+Number(img?.classList.contains('second'))
  const key=pageKey(r.w,index)
  let list=bubbles(r,index)
  function render(){
    sheet('Balões · página '+(index+1),'<div class="stack" id="bubbles"><button data-read class="sub">'+(list.length?'Reler página':'Ler página no aparelho')+'</button>'+
      '<small>Confira a ordem de leitura. Balões corrigidos são preservados.</small>'+
      (list.length?'':'<p class="hint">Nenhum balão delimitado nesta página. Selecione uma área na imagem para ler ou digitar.</p>')+
      '<canvas id="page-area" style="width:100%;touch-action:none"></canvas>'+
      '<button class="link" data-area>Adicionar área marcada</button>'+
      list.map((b,i)=>'<section class="stack box"><b>Balão '+(i+1)+' · '+(b.corrected?'Corrigido':bubbleIssue(b,list[i-1])||'Texto')+'</b>'+
        '<textarea lang="ja" aria-label="Texto do balão '+(i+1)+'" data-body="'+i+'">'+esc(b.text)+'</textarea>'+
        '<div class="filters"><button data-again="'+i+'" class="sub">Reler área</button><button data-keep="'+i+'" class="primary">Salvar</button></div>'+
        (i?'<button class="link" data-up="'+i+'">Mover para cima</button>':'')+'</section>').join('')+'</div>')
    const root=document.querySelector('#bubbles')
    const canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d')
    let box,start
    if(!img?.naturalWidth)return notify('Aguarde a imagem da página.')
    const scale=Math.min(1,900/Math.max(img.naturalWidth,img.naturalHeight))
    canvas.width=img.naturalWidth*scale;canvas.height=img.naturalHeight*scale
    const paint=()=>{
      ctx.drawImage(img,0,0,canvas.width,canvas.height)
      ctx.font='bold 18px sans-serif';ctx.lineWidth=2
      for(const [i,b] of [...list,...(box?[{box}]:[])].entries()){
        const [x,y,r,bottom]=b.box.map((v,j)=>v*(j%2?canvas.height:canvas.width))
        ctx.strokeStyle=ctx.fillStyle=i===list.length?'#ff8424':'#6638cc'
        ctx.strokeRect(x,y,r-x,bottom-y);ctx.fillRect(x,y,28,24)
        ctx.fillStyle='#fff';ctx.fillText(String(i+1),x+2,y+18)
      }
    }
    paint()
    function point(e){
      const rect=canvas.getBoundingClientRect()
      return [(e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height].map(n=>Math.max(0,Math.min(1,n)))
    }
    canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);start=point(e)}
    canvas.onpointermove=e=>{
      if(!start)return
      const [x,y]=point(e),[a,b]=start
      box=[Math.min(x,a),Math.min(y,b),Math.max(x,a),Math.max(y,b)];paint()
    }
    canvas.onpointerup=canvas.onpointercancel=()=>{start=null}
    const save=()=>{
      if(!put(key,list))return notify('Sem espaço para salvar o texto.')
      refresh(index);render()
    }
    root.onclick=async e=>{
      const btn=e.target.closest('button')
      if(!btn||root.ariaBusy==='true')return
      const {area,again,read,keep,up}=btn.dataset
      if(area!=null){
        if(!box||box[2]-box[0]<.01||box[3]-box[1]<.01)return notify('Arraste sobre o balão para marcar uma área.')
        list.push({box,text:''});save();return
      }
      if(up!=null){
        const n=Number(up)
        list.splice(n-1,0,list.splice(n,1)[0]);save();return
      }
      if(keep!=null){
        list[keep]={...list[keep],text:root.querySelector('[data-body="'+keep+'"]').value.trim(),corrected:true}
        save();return
      }
      const title=btn.textContent
      try{
        root.ariaBusy='true';btn.disabled=true;btn.textContent='Lendo…'
        const found=await scan(img,list[again]?.box)
        if(!root.isConnected)return
        if(!found.length)return notify('Nenhum texto japonês reconhecido. Use a edição manual.')
        if(read!=null){list=mergeBubbles(list,found);save()}
        else{
          const field=root.querySelector('[data-body="'+again+'"]')
          field.value=found.map(b=>b.text).join('');field.focus()
          notify('Confira o texto antes de salvar.')
        }
      }catch(e){notify(e.message)}
      finally{root.ariaBusy='false';btn.disabled=false;btn.textContent=title}
    }
  }
  render()
}
