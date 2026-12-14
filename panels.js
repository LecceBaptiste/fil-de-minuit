const $=selector=>document.querySelector(selector)
export function createPanel(get,route,opened) {
  const panel=$('#panel')
  let current
  function leave() {
    const visit=current
    current=null
    if(!visit)return
    $('#preview-image').replaceChildren()
    $('#download').removeAttribute('href')
    $('#contact').removeAttribute('href')
    $('#info').replaceChildren()
    $('#panel-title').textContent=''
    $('#share').onclick=null
    $('#try-file').onclick=null
    $('#contact').textContent=''
    for(const url of visit.urls) URL.revokeObjectURL(url)
    visit.button.focus({preventScroll:true})
  }
  function resource(visit,blob) {
    if(current!==visit || !panel.open) throw Error()
    const url=URL.createObjectURL(blob)
    visit.urls.push(url)
    return url
  }
  async function load(visit) {
    const {voucher}=visit.card
    $('#status').textContent='Ouverture du bon…'
    $('#try-file').hidden=true
    const download=async()=>{
      if(!$('#download').hidden)return
      const bytes=await get(voucher.file)
      const file=new File([bytes],'Mon-bon-'+(visit.position+1)+'.pdf',{type:'application/pdf'})
      const link=$('#download')
      link.href=resource(visit,file)
      link.download=file.name
      link.hidden=false
      if(navigator.canShare?.({files:[file]})) {
        const share=$('#share')
        share.hidden=false
        share.onclick=async()=>{
          try{ await navigator.share({files:[file]}) }
          catch(e){
            if(e.name!=='AbortError' && current===visit) $('#status').textContent='Utilise « Télécharger mon bon », puis enregistre-le dans Fichiers.'
          }
        }
      }
    }
    const preview=async()=>{
      if(!$('#preview-box').hidden)return
      const image=new Image()
      const data=await get(voucher.preview)
      image.src=resource(visit,new Blob([data],{type:'image/webp'}))
      image.alt='Aperçu du bon cadeau original'
      await image.decode()
      if(current!==visit)return
      $('#preview-image').replaceChildren(image)
      $('#preview-box').hidden=false
      $('#zoom').hidden=false
    }
    await Promise.allSettled([preview(),download()])
    if(current!==visit)return
    const failed=$('#download').hidden || $('#preview-box').hidden
    $('#try-file').hidden=!failed
    $('#status').textContent=failed?'Le chargement est incomplet. Vérifie ta connexion et réessaie.':
      !$('#share').hidden?'Dans le menu de partage, choisis « Enregistrer dans Fichiers ».':''
  }
  function open(card,position) {
    if(!card.voucher||!opened(position)||panel.open)return
    const visit=current={card,position,urls:[],button:$('#inspect')}
    $('#panel-title').textContent=card.venue
    const lines=[card.service,card.address,card.validity]
    for(const value of lines) {
      const row=document.createElement('p')
      row.textContent=value
      $('#info').append(row)
    }
    $('#pdf-tools').hidden=false
    for(const id of ['download','share','try-file','preview-box','zoom']) $('#'+id).hidden=true
    $('#preview-box').classList.remove('enlarged')
    $('#zoom').textContent='Agrandir'
    panel.showModal()
    panel.scrollTop=0
    route('panel',true)
    $('#contact').textContent=card.contact+' · '+card.phone
    $('#contact').href='tel:+33'+card.phone.replace(/\s/g,'').slice(1)
    $('#try-file').onclick=()=>load(visit)
    load(visit)
  }
  $('#zoom').onclick=()=>{
    $('#zoom').textContent=$('#preview-box').classList.toggle('enlarged')?'Réduire':'Agrandir'
  }
  const close=()=>{if(panel.open)panel.close();leave()}
  const dismiss=()=>{close();history.back()}
  panel.oncancel=e=>{e.preventDefault();dismiss()}
  $('#panel .close').onclick=$('#close-panel').onclick=dismiss
  return {open,close}
}

// Le fil part de chaque angle intérieur de la collection, dans le référentiel
// de la fenêtre. La dernière boucle est dessinée à la place du cachet.
export function weave(buttons) {
  const holder=$('#threads')
  const rect=holder.getBoundingClientRect()
  const seal=$('.wax').getBoundingClientRect()
  const x=seal.x+seal.width/2-rect.x, y=seal.y+seal.height/2-rect.y
  holder.setAttribute('viewBox','0 0 '+rect.width+' '+rect.height)
  holder.replaceChildren()
  function draw(d,css,transform) {
    const path=document.createElementNS('http://www.w3.org/2000/svg','path')
    path.setAttribute('d',d)
    path.setAttribute('class',css)
    path.setAttribute('pathLength',1)
    if(transform)path.setAttribute('transform',transform)
    holder.append(path)
  }
  buttons.forEach((button,i)=>{
    const from=button.getBoundingClientRect()
    const u=from.x+from.width*.5-rect.x,v=from.y+from.height*.5-rect.y
    const s=i%2?1:-1, t=i>1?1:-1
    draw('M'+u+' '+v+' C'+(u+s*105)+' '+(v-t*76)+' '+(x+s*48)+' '+(y+t*125)+' '+x+' '+y,'strand')
  })
  draw($('#signature path').getAttribute('d'),'monogram','translate('+(x-60)+' '+(y-63)+')')
}
