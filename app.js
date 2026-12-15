import {box,importKey,read} from './box.js'
import {createMemory,recall} from './memory.js?v=plateau6'
import {createSound} from './sound.js'
import {createVoices} from './voices.js?v=plateau6'
import {canFly,fly,durations,refit} from './motion.js'
import {cues} from './timing.js'
import {scene,resetStage,warmSet,fadeToGift} from './scenes.js'
import {createPanel,weave} from './panels.js'
import {prepareOffline} from './offline.js'

const $ = s => document.querySelector(s)
const svg = tag => document.createElementNS('http://www.w3.org/2000/svg',tag)
const setText = (selector,text) => { $(selector).textContent = text }
const show = (selector,visible) => { $(selector).hidden = !visible }
const focus = el => el?.focus({preventScroll:true})
const nextFrame = () => new Promise(ok => requestAnimationFrame(ok))
const pref = key => { try {return localStorage.getItem('pref-'+key)} catch {return null} }
const save = (key,v) => { try {localStorage.setItem('pref-'+key,v)} catch {} }
const motionSetting = matchMedia('(prefers-reduced-motion: reduce)')
const reduced = () => motionSetting.matches
function comfort() {
  document.documentElement.classList.toggle('reduced',reduced())
}
function atmosphere() {
  for (let i=0;i<32;i++) {
    if (i%4 === 0) continue
    const ray = svg('path')
    ray.setAttribute('d','M110 16V'+ (i%2===0 ? 5 : 11))
    ray.setAttribute('transform','rotate('+i*11.25+' 110 43)')
    $('#rays').append(ray)
  }
  for(let i=0;i<46;i++){
    const mote = document.createElement('i')
    const size = .65+Math.random()*1.9+'px'
    Object.assign(mote.style,{left:Math.random()*99+'%',top:Math.random()*104+'%',width:size,
      height:size,animationDelay:-Math.random()*19+'s',animationDuration:4+Math.random()*9+'s'})
    $('.motes').append(mote)
  }
}
async function request(path) {
  const controller = new AbortController()
  const timer = setTimeout(()=>controller.abort(),9000)
  try {
    const response = await fetch('v/'+path,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'})
    if (!response.ok) throw Error()
    return new Uint8Array(await response.arrayBuffer())
  } finally {clearTimeout(timer)}
}
let noticeTimer
function notice(text, ms=3650) {
  clearTimeout(noticeTimer)
  setText('#notice',text)
  show('#notice',true)
  noticeTimer = setTimeout(()=>show('#notice',false),ms)
}
function decorateSlot(slot,i) {
  slot.style.setProperty('--i',i)
  const button = document.createElement('button')
  button.className = 'tile'
  const back = document.createElement('span')
  back.className = 'back'
  const stitch = document.createElement('i')
  stitch.className = 'stitch s'+i
  const glint = document.createElement('i')
  glint.className = 'glint'
  back.append(stitch,glint)
  const print = document.createElement('span')
  print.className = 'print'
  print.hidden = true
  button.append(back,print)
  slot.append(button)
  return button
}
function looseThread(slot,i) {
  if (slot.querySelector('.loose')) return
  const thread=svg('svg')
  thread.classList.add('loose','strand-'+i)
  thread.setAttribute('aria-hidden','true')
  thread.setAttribute('viewBox','0 0 124 64')
  const path=svg('path')
  path.setAttribute('d','M42 43C19 27 3 35 6 46S37 52 59 43Q97 30 117 45')
  path.setAttribute('pathLength',1)
  thread.append(path)
  slot.prepend(thread)
}
function createImage(url,alt='') {
  const img = new Image()
  img.alt = alt
  img.draggable = false
  img.src = url
  return img
}
async function decode(img) {
  await img.decode()
  if(!img.naturalWidth) throw Error()
  return img
}
async function saveCopy(bytes) {
  const file = new File([bytes],'Noel-2026-progression.bin',{type:'application/octet-stream'})
  if (navigator.canShare?.({files:[file]})) {
    try { await navigator.share({files:[file]}); return }
    catch (e) { if(e.name === 'AbortError') return }
  }
  const link = document.createElement('a')
  link.download = file.name
  link.href = URL.createObjectURL(file)
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}

export async function launch(bytes) {
  comfort()
  const meta = read(await request('catalog.json'))
  const saved = await recall(meta.id)
  if (!bytes && !saved) return
  const key = bytes ? await importKey(bytes) : saved
  bytes?.fill(0)
  const cipher = box(key, meta)
  const get = async part => cipher.open(part,await request(part+'.bin'))
  const index = read(await get('index'))
  const cards = index.cards
  const media = new Map()
  let locked = false
  function picture(part) {
    if (!media.has(part)) {
      const job = get(part).then(async data=>{
        const url = URL.createObjectURL(new Blob([data],{type:'image/webp'}))
        try {
          const img = await decode(createImage(url))
          if(locked) throw Error()
          return img
        } catch(e) { URL.revokeObjectURL(url); throw e }
      }).catch(e=>{ media.delete(part); throw e })
      media.set(part,job)
    }
    return media.get(part)
  }
  const back = await picture(index.back)
  document.documentElement.style.setProperty('--back','url("'+back.src+'")')
  let voices
  const sound = createSound(active=>{
    for(const id of ['#sound','#bonus-sound']){
      $(id).setAttribute('aria-label',active?'Couper le son':'Activer le son')
      $(id+' use').setAttribute('href',active?'#voice':'#mute')
    }
    voices?.activity(active)
  })
  let task, page, chosen=0, remembered=!!saved, zero=0, dismissed=false
  let volatile = false
  const memory = await createMemory({
    id:meta.id,ids:cards.map(c=>c.id),seal:cipher.seal,unseal:cipher.unseal,
    onVolatile:()=>{volatile=true;notice('La mémoire locale est indisponible. Sauvegarde ta progression dans Mes cadeaux.',6500)},
    onForgotten:lock,
    onExternal(state,reset) {
      if (reset) initial()
      else if(task)voices?.links()
      else if(!task&&page){
        if(page==='invite'&&state.entered){view('table');route('table')}
        if(page==='album')album()
        if(page==='table')refreshCards()
        links()
        celebrate()
      }
    }
  })
  function lock() {
    locked = true
    cancelRecap()
    voices.reset()
    sound.disable()
    endTracking()
    memory.close()
    for(const job of media.values()) job.then(img=>URL.revokeObjectURL(img.src)).catch(()=>{})
    media.clear()
    document.body.hidden = true
    location.replace(location.pathname)
  }
  const opened = i => memory.state.order.includes(cards[i].id)
  const ready = c => !!c.image && !!c.title
  const tile = i => buttons[i]
  atmosphere()
  setText('#name',index.name)
  setText('#heading',index.name)
  setText('#invite .edition',index.year)
  setText('#table .edition',index.year)
  setText('.phrase',index.invitation)
  let pointer
  const buttons = cards.map((c,i)=>{
    const slot = document.createElement('div')
    slot.className = 'slot'
    const btn = decorateSlot(slot,i)
    $('#board').append(slot)
    function light(e) {
      const r=btn.getBoundingClientRect()
      btn.style.setProperty('--x',100*(e.clientX-r.left)/r.width+'%')
      btn.style.setProperty('--y',100*(e.clientY-r.top)/r.height+'%')
    }
    btn.onpointerdown = e=>{
      if(task || !e.isPrimary || e.button!==0) return
      pointer={btn,x:e.clientX,y:e.clientY,ok:false}
      btn.classList.add('down')
      light(e)
    }
    btn.onpointermove = e=>{
      if (!reduced()) light(e)
      if (pointer?.btn===btn && Math.hypot(pointer.x-e.clientX,pointer.y-e.clientY)>14) {
        pointer.cancelled=true
        btn.classList.remove('down')
      }
    }
    btn.onpointerup = e=>{
      if(pointer?.btn===btn) pointer.ok = !pointer.cancelled && btn.contains(document.elementFromPoint(e.clientX,e.clientY))
      btn.classList.remove('down')
    }
    btn.onpointercancel = ()=>{pointer=null;btn.classList.remove('down')}
    btn.onpointerleave = ()=>btn.classList.remove('down')
    btn.onclick = e=>{
      if (task || page!=='table' || (e.detail && pointer && (pointer.btn!==btn || !pointer.ok))) return
      pointer=null
      openCard(i,opened(i)?'direct':'open')
    }
    return btn
  })

  function refreshCards(replay = -1) {
    buttons.forEach((btn,i)=>{
      const c=cards[i]
      const done = opened(i) && ready(c) && replay!==i
      btn.setAttribute('aria-label',done?c.title:'Carte '+(i+1)+' sur 4, à découvrir')
      const print = btn.querySelector('.print')
      const slot = btn.parentElement
      const back = btn.querySelector('.back')
      print.hidden = true
      back.hidden = false
      if (done) {
        const render = img=>{
          if (!opened(i) || task?.i === i && task.kind==='replay') return
          print.replaceChildren(createImage(img.src))
          print.hidden=false
          back.hidden=true
          looseThread(slot,i)
        }
        picture(c.thumb).then(render).catch(()=>picture(c.image).then(render).catch(()=>{}))
      } else {
        slot.querySelector('.loose')?.remove()
        print.replaceChildren()
      }
    })
  }
  function album() {
    $('#items').replaceChildren()
    const known = memory.state.order.map(id=>cards.findIndex(c=>c.id===id)).filter(i=>ready(cards[i]))
    show('#empty',!known.length)
    updateAccess()
    for (const i of known) {
      const c=cards[i]
      const item=document.createElement('button')
      item.className='item'
      item.dataset.pos=i
      const text=document.createElement('span')
      const title=document.createElement('b')
      title.textContent=c.title
      const info=document.createElement('small')
      info.textContent=c.summary
      text.append(title,info)
      item.append(text)
      item.onclick=()=>openCard(i,'direct')
      $('#items').append(item)
      picture(c.thumb).then(img=>{
        const thumb=createImage(img.src)
        thumb.className='thumb'
        item.prepend(thumb)
      }).catch(()=>{})
    }
  }
  function updateAccess(){
    show('#access',memory.state.order.length>0 || remembered)
    show('#remember',!remembered)
    show('#forget',remembered)
    show('#available',remembered && offlineReady && memory.persistent)
    setText('#access-info',remembered?'Tu peux revenir ici sans rescanner ta carte.':'Retrouve tes cadeaux sans rescanner ta carte. Toute personne utilisant ce navigateur déverrouillé pourra aussi les voir.')
  }
  const full=()=>memory.state.order.length===4
  // Un décompte appartient à une seule visite continue du plateau.
  // Une navigation ou une interruption invalide aussi un rappel déjà en file.
  let countdown=null
  function availableForRecap(){
    return page==='table'&&!locked&&!task&&!cover&&!openingText&&
      !document.hidden&&!document.body.classList.contains('away')&&
      !$('#table').hidden&&!$('#table').inert&&$('#ceremony').hidden&&
      $('#interlude').hidden&&!$('dialog[open]')&&
      full()&&memory.state.read&&!voices.discovered
  }
  function cancelRecap(){
    if(!countdown)return
    clearTimeout(countdown.timer)
    countdown=null
    voices.cancelPreview()
  }
  function syncRecap(){
    if(!availableForRecap())return cancelRecap()
    if(countdown)return
    const visit=countdown={until:performance.now()+7000}
    function finish(){
      if(countdown!==visit)return
      if(!availableForRecap())return cancelRecap()
      const left=visit.until-performance.now()
      if(left>0){
        visit.timer=setTimeout(finish,Math.ceil(left))
        return
      }
      let shown=false
      const present=()=>{
        if(shown)return true
        if(countdown!==visit||!availableForRecap())return false
        clearTimeout(visit.timer)
        countdown=null
        shown=voices.firstRecap()
        return shown
      }
      // L'arbitrage entre onglets ne doit pas bloquer l'écran si le
      // stockage est suspendu. Le même contrôle de visite reste obligatoire.
      visit.timer=setTimeout(present,250)
      memory.recordRecap(present).then(()=>{
        if(countdown===visit){cancelRecap();voices.links()}
      }).catch(present)
    }
    visit.timer=setTimeout(finish,7000)
    voices.previewRecap()
  }
  function links(){
    const visible=full()
    for(const id of ['#end-link','#album-link']){
      show(id,visible)
      setText(id+' span',visible?(memory.state.read?index.readText:index.openText):'')
    }
    show('.instruction',!visible)
    show('#table .finial',!visible)
    setText('#collection span',visible?'Revoir les cartes':'Les cartes')
    voices.links()
    syncRecap()
  }
  function view(name) {
    page = name
    document.body.classList.toggle('reading',name==='sheet')
    for(const section of document.querySelectorAll('.screen')) {
      section.hidden = section.id !== name
      section.inert = false
    }
    show('header',name!=='invite')
    show('#wallet',name!=='album')
    show('#collection',name==='album')
    show('#notice',false)
    if(name!=='sheet') {
      $('#frame').replaceChildren()
      show('#prose',false)
      $('#action').removeAttribute('href')
      for(const field of ['#title','#note','#still','#subtitle','#action span','#inspect span'])setText(field,'')
    }
    if(name!=='reading')setText('#body-copy','')
    links()
    if(name==='album') album()
    else $('#items').replaceChildren()
    if(name==='table') refreshCards()
    sound.scene(name)
    voices.screen(name)
    window.scrollTo(0,0)
  }
  // Seul un numéro de visite sans donnée descriptive est inscrit dans l’historique.
  const trail=new Map()
  let counter=0, cover, openingText, offlineReady=false
  function enableSound(){
    save('silent','0')
    sound.enable()
  }
  voices=createVoices({
    sound,get,memory,reduced,enable:enableSound,
    canPresent:()=>!locked&&!document.hidden&&(!task||task.failed)&&!openingText&&
      (!cover||!$('#open-envelope').disabled)&&page!=='invite'&&!$('dialog[open]')
  })
  history.scrollRestoration='manual'
  function route(name,push=false) {
    const n=++counter
    trail.set(n,{name,chosen,zero})
    try{history[push?'pushState':'replaceState']({n},'',location.pathname)}
    catch(error){
      trail.delete(n)
      // Une limitation de l'historique ne doit pas interrompre la découverte.
      if(error.name!=='SecurityError')throw error
    }
  }
  const panel=createPanel(get,route,opened)
  function closeDialogs(){
    panel.close()
    for(const id of ['#options','#forget-check'])if($(id).open)$(id).close()
    clearCode()
  }
  function initial() {
    zero++
    voices.reset()
    dismissed=false
    trail.clear()
    stop()
    closeDialogs()
    sound.disable()
    view('invite')
    refreshCards()
    route('invite')
    focus(pref('silent')==='1'?$('#silent'):$('#audible'))
  }
  function clearLayer() {
    $('#table').classList.remove('depart')
    $('#flight').replaceChildren()
    resetStage()
    setText('#spoken','')
    $('#shade').getAnimations?.().forEach(a=>a.cancel())
    for(const id of ['#flight','#shade','#waiting','#skip']) show(id,false)
    for(const btn of buttons) btn.style.visibility=''
    document.body.classList.remove('busy')
    $('#table').inert=false
    $('#sheet').inert=false
    $('#prose').style.visibility=''
  }
  function stop(){
    cancelRecap()
    voices.release()
    if(task) {
      clearTimeout(task.timeout)
      clearTimeout(task.late)
      task=null
    }
    if(cover&&!document.hidden&&!memory.state.presented&&full()){
      dismissed=true
      memory.present().catch(()=>{})
    }
    if(cover || openingText){
      clearTimeout(cover?.timer)
      cover=openingText=null
      show('#ceremony',false)
      $('#table').classList.remove('behind')
      $('#ceremony').classList.remove('arriving','unsealing')
      $('#threads').replaceChildren()
      setText('#final-title','')
      setText('#open-label','')
      $('#open-envelope').disabled=false
    }
    sound.stop()
    clearLayer()
  }
  function toAlbum(push=true) {
    const from = page
    if(task?.kind==='open'||cover)push=false
    stop()
    sound.paper()
    view('album')
    route('album',push)
    focus($('#album-title'))
    if(volatile) notice('Progression en mémoire seulement. Pense à la sauvegarder.')
    celebrate()
  }
  function toTable(animate=true,target=tile(chosen)) {
    const goBack=animate && page==='sheet' && canFly() && !reduced() && !task
    stop()
    const finish=()=>{
      stop()
      view('table')
      route('table')
      focus(target)
      celebrate()
    }
    if(!goBack)return finish()
    const selected=tile(chosen)
    const transit=task={kind:'return'}
    try {
      sound.paper()
      const frame=$('#frame')
      const bounds=frame.getBoundingClientRect()
      const replica=frame.cloneNode(true)
      view('table')
      $('#table').inert=true
      selected.style.visibility='hidden'
      document.body.classList.add('busy')
      const duration=fly({layer:$('#flight'),shade:$('#shade'),card:selected,frame:replica,returning:true,end:bounds})
      transit.timeout=setTimeout(()=>{if(task===transit)finish()},duration)
    } catch {finish()}
  }

  function celebrate(){
    if(full() && !dismissed && !memory.state.presented && !document.hidden && !task && !cover &&
      (page==='table'||page==='album') && !$('dialog[open]')) envelope(true)
  }
  function envelope(arrive,push=true) {
    if(!full() || cover || task || document.hidden)return
    if(page!=='table')view('table')
    cancelRecap()
    const animated=arrive&&!reduced()
    const visit=cover={}
    voices.links()
    $('#table').inert=true
    $('#table').classList.add('behind')
    const node=$('#ceremony')
    node.hidden=false
    node.scrollTop=0
    document.body.classList.add('busy')
    setText('#final-title',index.closing)
    setText('#open-label',memory.state.read?index.readText:index.openText)
    route('end',push)
    function settle(){
      if(cover!==visit)return
      clearTimeout(visit.timer)
      node.classList.remove('arriving')
      sound.hush(true)
      $('#open-envelope').disabled=false
      $('#final-title').removeAttribute('aria-hidden')
      if(!openingText)focus($('#final-title'))
      if(!memory.state.presented&&!document.hidden)memory.present().catch(()=>{})
    }
    visit.settle=settle
    if(animated){
      $('#open-envelope').disabled=true
      $('#final-title').setAttribute('aria-hidden','true')
      sound.finale(2850)
      try {weave(buttons);node.classList.add('arriving')}catch{settle();return}
      visit.timer=setTimeout(settle,2800)
    }else settle()
  }
  async function readLetter(animate=true,fromHistory=false) {
    if(!full()||openingText||document.hidden||task)return
    if(!cover&&!memory.state.read){envelope(false);return}
    cancelRecap()
    const request=openingText={}
    const fold=cover&&animate&&!reduced()
    $('#open-envelope').disabled=true
    sound.hush(true)
    sound.paper()
    if(fold)$('#ceremony').classList.add('unsealing')
    try{
      const [bytes]=await Promise.all([get(index.end),fold?new Promise(r=>setTimeout(r,640)):null])
      if(openingText!==request||document.hidden||!full())return
      const value=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
      if(!value)throw Error()
      stop()
      view('reading')
      setText('#body-copy',value)
      // Dès que le texte est visible, même si l'historique est indisponible.
      if(!memory.state.read)memory.read().then(links).catch(()=>{})
      voices.prepare(4)
      if(!fromHistory)voices.cue()
      $('.writing').setAttribute('aria-label',index.closing)
      if(!fromHistory)route('reading',true)
      focus($('.writing'))
    }catch{
      if(openingText!==request)return
      openingText=null
      syncRecap()
      $('#ceremony').classList.remove('unsealing')
      $('#open-envelope').disabled=false
      notice('Le courrier n’a pas pu s’ouvrir. Réessaie dans un instant.')
    }
  }
  $('#open-envelope').onclick=()=>readLetter()
  $('#end-back').onclick=()=>toTable(false)
  $('#from-letter').onclick=()=>toTable(false)
  $('#album-link').onclick=$('#end-link').onclick=()=>memory.state.read?readLetter(false):envelope(false)
  // Le portrait décodé reste hors du document jusqu'au dernier plan.
  function interlude(t,part=0) {
    if(task!==t || document.hidden)return
    const lines=cards[t.i].intertitles
    if(!lines || part>=lines.length || reduced() || t.skip){reveal(t);return}
    try {
      scene(t.i,part,lines[part])
      // Laisser le cadran et les deux premiers messages du réveillon respirer.
      if(part===(t.i===3?2:0))cueGift(t)
      setText('#spoken',lines[part])
      // Repartir du geste initial pour éviter d'accumuler le retard des rappels.
      t.timeout=setTimeout(()=>interlude(t,part+1),Math.max(0,t.started+cues[t.i][part+1]-performance.now()))
    } catch {sound.stop();t.still=true;reveal(t)}
  }
  function cueGift(t){
    if(t.cued||!['open','replay'].includes(t.kind))return
    t.cued=true
    voices.cue()
  }
  function reveal(t) {
    if (task!==t || !t.portrait || document.hidden) return
    clearTimeout(t.timeout)
    const c=cards[t.i]
    clearLayer()
    view('sheet')
    cueGift(t)
    $('#sheet').classList.toggle('square',c.width===c.height)
    $('#sheet').classList.toggle('large',t.i===3)
    $('#frame').style.setProperty('--ratio',c.width+'/'+c.height)
    t.portrait.alt=c.alt
    $('#frame').replaceChildren(t.portrait)
    setText('#title',c.title)
    setText('#subtitle',c.subtitle)
    setText('#note',c.note)
    if(t.i===3 && c.intertitles){
      const cut=c.note.indexOf(',')+1
      const closing=document.createElement('span')
      closing.textContent=c.note.slice(cut)
      $('#note').replaceChildren(c.note.slice(0,cut),closing)
    }
    const still=c.intertitles && (reduced() || t.still || !canFly())
    setText('#still',still?c.intertitles.slice(0,2).join('\n'):'')
    if(still && c.intertitles[2]){
      const aside=document.createElement('span')
      aside.textContent='\n'+c.intertitles[2]
      $('#still').append(aside)
    }
    show('#still',!!still)
    show('#action',!!c.url)
    show('#inspect',!!c.voucher)
    if(c.url){
      setText('#action span',c.action)
      $('#action').href=c.url
    }
    setText('#inspect span',c.voucher?'Voir mon bon':'')
    show('#prose',true)
    if(t.started && !reduced() && !t.skip && !t.still){
      // Garder la place du texte sans activer ses commandes sous le fondu.
      $('#sheet').inert=true
      $('#prose').style.visibility='hidden'
      fadeToGift(t.i)
      t.timeout=setTimeout(()=>finishGift(t,true),365)
    }else finishGift(t,false)
  }
  function finishGift(t,animated){
    if(task!==t || document.hidden)return
    $('#sheet').inert=false
    $('#prose').style.visibility=''
    task=null
    voices.links()
    if(t.kind!=='history') route('sheet',t.kind==='direct')
    focus($('#title'))
    if (!opened(t.i)) {
      memory.discover(cards[t.i].id).then(()=>{
        if(voices.slot===t.i&&voices.finished)memory.hear(t.i).catch(()=>{})
        refreshCards()
        if(page==='album') album()
        links()
        celebrate()
        if (!memory.persistent) notice('Progression en mémoire seulement. Sauvegarde-la dans Mes cadeaux.')
      })
    }
    if (animated) {
      for (const [j,el] of [...$('#prose').children].entries()) {
        el.animate?.([{opacity:0,transform:'translateY(9px)'},{opacity:1,transform:'none'}],
          {duration:320,delay:Math.min(3,j)*58,easing:'ease-out',fill:'backwards'})
      }
    }
  }
  function skip() {
    if(!task || task.failed || task.kind==='return') return
    task.skip=true
    sound.stop()
    if(task.portrait) reveal(task)
  }
  async function openCard(i,kind) {
    if (task || !ready(cards[i])) return
    cancelRecap()
    const c=cards[i]
    chosen=i
    const t=task={i,kind,skip:false}
    const direct=kind==='direct'||kind==='history'
    if(kind==='open'&&trail.get(history.state?.n)?.name!=='opening')route('opening',true)
    if (kind==='replay') {
      view('table')
      refreshCards(i)
      await nextFrame()
      if(task!==t) return
    }
    voices.prepare(i)
    voices.links()
    show('#notice',false)
    for(const el of document.querySelectorAll('.slot')) el.classList.remove('arrive')
    $('#'+page).inert=true
    document.body.classList.add('busy')
    function failed(){
      if(task!==t) return
      clearTimeout(t.late)
      show('#skip',false)
      show('#waiting',true)
      setText('#waiting p','La carte n’a pas pu s’ouvrir.')
      show('#retry',true)
      focus($('#retry'))
      t.failed=true
    }
    t.late=setTimeout(()=>{
      if(task!==t)return
      show('#waiting',true)
      show('#retry',false)
      setText('#waiting p','Ouverture en cours…')
      focus($('#cancel'))
    },240)
    t.timeout=setTimeout(failed,4000)
    try {
      const image=await picture(c.image)
      t.portrait=await decode(createImage(image.src))
    } catch {failed();return}
    if(task!==t || t.failed) return
    clearTimeout(t.late)
    clearTimeout(t.timeout)
    show('#waiting',false)
    if(direct || t.skip) {reveal(t);return}
    show('#skip',true)
    focus($('#skip'))
    const btn=tile(i)
    if(reduced() || !canFly()) {
      sound.open(160,i)
      btn.animate?.([{boxShadow:'0 0 0 2px #fff3bd'},{boxShadow:'0 0 20px #f4ce79'}],155)
      t.timeout=setTimeout(()=>reveal(t),160)
      return
    }
    try {
      warmSet(i)
      t.started=performance.now()
      sound.open(durations[i],i)
      fly({layer:$('#flight'),shade:$('#shade'),card:btn,index:i,years:index.years})
      $('#table').style.setProperty('--fade-delay',durations[i]*.06+'ms')
      $('#table').style.setProperty('--fade-time',durations[i]*.30+'ms')
      $('#table').classList.add('depart')
      btn.style.visibility='hidden'
      t.timeout=setTimeout(()=>interlude(t),Math.max(0,t.started+cues[i][0]-performance.now()))
    } catch {
      sound.stop()
      t.still=true
      reveal(t)
    }
  }
  async function enter(audio) {
    if (task) return
    const t=task={kind:'enter'}
    save('silent',audio?'0':'1')
    if(audio) sound.enable()
    else sound.disable()
    const animation=reduced()?null:$('#invite').animate?.(
      [{opacity:1},{opacity:0,transform:'scale(1.055)'}],{duration:320,fill:'forwards'})
    await Promise.all([memory.enter(),animation?.finished.catch(()=>{})])
    animation?.cancel()
    if(task!==t)return
    task=null
    view('table')
    route('table')
    document.querySelectorAll('.slot').forEach(el=>el.classList.add('arrive'))
    focus($('#heading'))
  }

  $('#audible').onclick=()=>enter(true)
  $('#silent').onclick=()=>enter(false)
  // Réessayer dans le geste même si Safari a laissé resume() en attente.
  // Les commandes explicites gardent la priorité, notamment le choix du silence.
  document.addEventListener('click',e=>{
    if(!e.isTrusted||e.target.closest('#sound,#bonus-sound,#audible,#silent,#listening,#bonus-play,#bonus-close'))return
    // Au retour, le navigateur reste silencieux jusqu'à une ouverture explicite.
    const returning=e.target.closest('#collection,#from-letter,#end-back,#back')&&memory.state.read&&!voices.discovered
    if(!sound.requested&&pref('silent')==='0'&&(returning||e.target.closest('.tile,#open-envelope,#replay,#end-link,#album-link'))){
      sound.enable()
    }else sound.retry()
  },true)
  $('#sound').onclick=$('#bonus-sound').onclick=()=>{
    save('silent',sound.active?'1':'0')
    if(sound.active)sound.disable()
    else {
      sound.enable()
      if(voices.idle&&(voices.showing||page==='sheet'||page==='reading'))voices.cue()
    }
  }
  $('#wallet').onclick=()=>{if(!voices.showing&&!locked)toAlbum()}
  $('#collection').onclick=$('#choose').onclick=$('#back').onclick=()=>toTable()
  $('#skip').onclick=skip
  $('#replay').onclick=()=>openCard(chosen,'replay')
  $('#inspect').onclick=()=>panel.open(cards[chosen],chosen)
  $('#retry').onclick=()=>{
    const {i,kind}=task
    stop()
    openCard(i,kind)
  }
  $('#cancel').onclick=()=>toTable(false)
  motionSetting.addEventListener?.('change',()=>{
    comfort()
    if(reduced()){skip();cover?.settle()}
  })
  const dialog=$('#options')
  const forget=$('#forget-check')
  $('#export').onclick=async()=>{
    try {await saveCopy(await memory.backup())}
    catch {setText('#import-status','La sauvegarde n’a pas abouti. Réessaie.')}
  }
  $('#import').onclick=()=>$('#file').click()
  $('#file').onchange=async e=>{
    const f=e.target.files[0]
    if(!f)return
    e.target.value=''
    try{
      if(f.size>65536)throw Error()
      await memory.restore(new Uint8Array(await f.arrayBuffer()))
      album()
      links()
      setText('#import-status',memory.persistent?'Progression restaurée.':'Restauration pour cette visite uniquement.')
    }catch{setText('#import-status','Sauvegarde incompatible ou endommagée. Rien n’a changé.')}
  }
  $('#remember').onclick=async()=>{
    $('#remember').disabled=true
    remembered=await memory.remember(key)
    $('#remember').disabled=false
    updateAccess()
    notice(remembered?'Accès conservé sur cet appareil.':'Accès non conservé. Garde ta carte.')
  }
  function dismiss(dialog){
    dialog.close()
    history.back()
  }
  $('#forget').onclick=()=>{
    forget.showModal()
    route('forget',true)
    focus($('#stay'))
  }
  $('#stay').onclick=()=>dismiss(forget)
  $('#leave').onclick=async()=>{
    if(await memory.forget())lock()
    else {dismiss(forget);notice('Impossible d’oublier l’accès. Réessaie.')}
  }
  function clearCode(){
    $('#code').value=''
    setText('#wrong','')
    setText('#import-status','')
    show('#code-form',true)
    show('#advanced',false)
    show('#confirm',false)
  }
  $('#settings').onclick=()=>{
    clearCode()
    dialog.showModal()
    route('options',true)
    focus($('#code'))
  }
  for(const d of [dialog,forget])d.oncancel=e=>{e.preventDefault();dismiss(d)}
  dialog.onclose=()=>{clearCode();voices.links()}
  $('#options .close').onclick=$('#keep').onclick=()=>dismiss(dialog)
  $('#code-form').onsubmit=e=>{
    e.preventDefault()
    const ok=$('#code').value===index.resetCode
    $('#code').value=''
    if(!ok){setText('#wrong','Code incorrect.');focus($('#code'));return}
    // Marqueur du code réellement exécuté, visible uniquement après le code.
    let version=$('#edition-check')
    if(!version){
      version=document.createElement('small')
      version.id='edition-check'
      $('#advanced').append(version)
    }
    version.textContent='Version Plateau 6 · '+memory.state.order.length+'/4 · '+
      (memory.state.read?'Lettre ouverte':'Lettre fermée')
    show('#code-form',false)
    show('#advanced',true)
    focus($('#export'))
  }
  $('#restart').onclick=()=>{
    show('#advanced',false)
    show('#confirm',true)
    focus($('#keep'))
  }
  $('#reset').onclick=async()=>{
    $('#reset').disabled=true
    cancelRecap()
    voices.reset()
    await memory.reset()
    initial()
    $('#reset').disabled=false
    if(!memory.persistent)notice('Remise à zéro pour cette visite seulement. Le stockage est indisponible.',6500)
  }
  window.onpopstate=e=>{
    if(voices.showing)voices.closeShow(false)
    const prev=trail.get(e.state?.n)
    const target=prev?.zero===zero?prev.name:'table'
    if(panelIsUp()&&target==='sheet'){closeDialogs();return}
    if((dialog.open||forget.open)&&target==='album'){closeDialogs();celebrate();return}
    closeDialogs()
    if(!memory.state.entered){initial();return}
    if(target==='album'||target==='options'||target==='forget'){
      const wasSheet=page==='sheet'
      toAlbum(false)
      if(!cover)focus(wasSheet?$('#items .item[data-pos="'+chosen+'"]'):$('#settings'))
      return
    }
    if(target==='sheet' && opened(prev.chosen)){
      if(page==='sheet'&&chosen===prev.chosen&&!task)return
      stop()
      openCard(prev.chosen,'history')
      return
    }
    if(target==='reading'&&memory.state.read) {stop();readLetter(false,true);return}
    if(target==='end'&&full()) {stop();view('table');envelope(false,false);return}
    toTable(true,page==='album'?$('#wallet'):tile(chosen))
  }
  function panelIsUp(){return $('#panel').open}
  function conceal() {
    document.body.classList.add('away')
    cancelRecap()
    voices.hide()
    sound.suspend()
    if(dialog.open||forget.open){closeDialogs();route('album')}
    if(cover || openingText){stop();view('table');route('table')}
    else if(task?.portrait&&task.started&&!task.failed){
      clearTimeout(task.timeout)
      task.interrupted=true
    }else if(task && task.kind!=='enter')toTable(false)
  }
  function resume() {
    if(!document.hidden&&!locked){
      document.body.classList.remove('away')
      voices.resume()
      sound.resume()
      if(task?.interrupted)skip()
      celebrate()
      syncRecap()
    }
  }
  document.addEventListener('visibilitychange',()=>document.hidden?conceal():resume())
  window.addEventListener('pagehide',conceal)
  window.addEventListener('pageshow',resume)
  window.addEventListener('resize',()=>{if(task?.portrait&&!task.failed)refit()})
  show('#gate',false)
  show('main',true)
  const first=!memory.state.entered?'invite':memory.state.read?'album':'table'
  view(first)
  route(first)
  if(full()&&!memory.state.read)envelope(!memory.state.presented)
  if(volatile)notice('La progression reste en mémoire pour cette visite. Pense à la sauvegarder.',6000)
  for(const c of cards){
    picture(c.image).catch(()=>{})
    if(memory.state.order.includes(c.id))picture(c.thumb).catch(()=>{})
  }
  const endTracking=prepareOffline(meta,ok=>{offlineReady=ok;updateAccess()})
}
