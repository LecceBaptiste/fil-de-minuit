import {tracks} from './tracks.js'

// Correction de niveau à la lecture, en dB. Les fichiers restent intacts.
// Niveau intégré visé autour de -19 LUFS avant le volume général.
const trims=[2.6,2.4,2.5,2.9,2.4,2.6,-1.2]
const $=id=>document.getElementById(id)
const clock=seconds=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0')
const labels={
  idle:'Écouter',loading:'Chargement',playing:'Pause',paused:'Reprendre',
  blocked:'Activer le son',error:'Réessayer',ended:'Réécouter'
}
function ease(param,level,tau,at){
  if(param.cancelAndHoldAtTime)param.cancelAndHoldAtTime(at)
  else {
    const current=param.value
    param.cancelScheduledValues(at)
    param.setValueAtTime(current,at)
  }
  param.setTargetAtTime(level,at,tau)
}

// Une courbe en S sur l'horloge audio. Une pause ou une reprise peut
// l'interrompre à tout moment sans saut de volume.
function bonusFade(param,target,now,duration){
  const start=param.value
  param.cancelScheduledValues(now)
  param.setValueAtTime(start,now)
  for(let i=1;i<=24;i++){
    const x=i/24
    const weight=x*x*(3-2*x)
    param.linearRampToValueAtTime(start*(1-weight)+target*weight,now+duration*x)
  }
}

// Une seule prise décodée à la fois. La lecture d'une source arrêtée ne peut
// jamais être validée par l'événement ended envoyé ensuite par le navigateur.
export function createVoices({sound,get,memory,canPresent,reduced,enable,onArrival}) {
  const panel=$('postlude')
  let current=null,page='',tick,closing,intro,interrupted,firstVisit=null
  // L'interface ne dépend pas du temps de réponse du stockage chiffré.
  let seen=0
  const progress=()=>Math.max(seen,memory.state.encore)
  let asleep=document.hidden
  const lines=$('listening-line')
  for(let i=0;i<41;i++){
    const v=document.createElement('i')
    lines.append(v)
  }
  // Silhouette sonore du bonus, calculée après déchiffrement uniquement.
  // Il ne reste que 41 hauteurs dans l'interface pendant l'écoute.
  function waveform(buffer){
    const data=buffer.getChannelData(0)
    const span=data.length/lines.childElementCount
    for(const [j,bar] of Array.from(lines.children).entries()){
      let sum=0
      for(let k=Math.floor(j*span);k<Math.floor((j+1)*span);k+=16)sum+=data[k]**2
      const rms=Math.sqrt(16*sum/span)
      bar.style.setProperty('--length',Math.round(4+Math.min(33,79*Math.sqrt(rms)))+'px')
    }
  }
  const position=t=>t.node ? Math.max(t.offset,Math.min(t.buffer.duration,t.offset+t.ctx.currentTime-t.start)) : t.offset
  function display(){
    const t=current
    const button=panel.open ? $('bonus-play') : $('listening')
    $('listening').hidden=!(t&&t.i<=4&&!panel.open&&
      (page==='reading'&&t.i===4||page==='sheet'&&t.i<4))
    if(!t)return
    const status=t.status
    const time=position(t)
    const duration=t.buffer?.duration||0
    const pct=(status==='ended'?100:duration?100*time/duration:0)
    if(button.dataset.state!==status){
      button.dataset.state=status
      button.setAttribute('aria-label',labels[status]+' · message vocal')
    }
    const label=button.querySelector('.listen-label')
    const caption=status==='playing'
      ? (panel.open?'Pause · ':'')+clock(Math.ceil(duration-time)):labels[status]
    if(label.textContent!==caption)label.textContent=caption
    button.style.setProperty('--progress',pct+'%')
    if(panel.open){
      lines.classList.toggle('live',status==='playing')
      lines.style.setProperty('--level',pct+'%')
    }
  }
  function links(){
    const level=progress()
    const visible=level>0&&page!=='invite'&&!panel.open&&canPresent()
    $('extras').hidden=!visible
    $('encore').hidden=!visible
    $('outtakes').hidden=!visible||level!==2
  }
  function restore(t){
    if(!t.mix)return
    const now=t.ctx.currentTime
    if(t.i>=5)bonusFade(t.mix.duck.gain,1,now,1.35)
    else ease(t.mix.duck.gain,1,.34,now)
    ease(t.mix.presence.gain,1,.16,now)
  }
  function detach(t,fade=true){
    clearInterval(tick)
    if(!t?.node)return
    t.offset=position(t)
    const src=t.node,trim=t.gain,now=t.ctx.currentTime
    t.node=null
    src.onended=()=>{src.disconnect();trim.disconnect()}
    const tail=fade&&t.ctx.state==='running'&&now>t.start
    if(tail)ease(trim.gain,0,.007,now)
    try{src.stop(now+(tail ? .042 : 0))}catch{}
    restore(t)
  }
  function release(){
    clearTimeout(closing)
    clearTimeout(intro)
    detach(current)
    current=null
    display()
  }
  // Une fenêtre de 260 ms anticipe la prochaine syllabe. Le relâchement
  // plus long évite les remontées entre deux mots. Un film est déjà atténué.
  function balance(t){
    const samples=t.buffer.getChannelData(0),rate=t.buffer.sampleRate
    const from=Math.floor(position(t)*rate)
    const end=Math.min(samples.length,from+Math.round(.26*rate))
    let power=0
    for(let i=from;i<end;i+=8)power+=samples[i]*samples[i]
    const rms=Math.sqrt(power*8/Math.max(1,end-from))
    const amount=Math.min(1,rms*21)
    if(t.i>=5&&!reduced())lines.style.setProperty('--volume',.66+.34*amount)
    const now=t.ctx.currentTime
    if(t.i<5){
      const film=t.i<4&&page!=='sheet'
      const level=film ? .84-.19*amount:t.i===4 ? .80-.27*amount:.28-.119*amount
      const param=t.mix.duck.gain
      ease(param,level,level<param.value ? .075:.42,now)
    }
    ease(t.mix.presence.gain,1-.42*amount,.09,now)
  }
  async function complete(t,src){
    if(current!==t||src!==t.node)return
    clearInterval(tick)
    src.disconnect()
    t.gain.disconnect()
    t.node=null
    restore(t)
    if(!sound.active||asleep||t.ctx.currentTime<t.start+t.buffer.duration-t.offset-.04){
      t.offset=0
      t.status='paused'
      t.want=false
      display()
      return
    }
    t.offset=t.buffer.duration
    t.status='ended'
    t.want=false
    display()
    // La sauvegarde d'un cadeau reste subordonnée à sa révélation visuelle.
    if(t.i===5&&panel.open){
      seen=2
      closing=setTimeout(()=>{if(current===t&&t.status==='ended')closeShow()},1350)
    }
    await memory.hear(t.i)
    if(current===t)links()
  }
  function play(t){
    if(current!==t||!t.want||!t.buffer||t.node||!sound.active||asleep)return
    const mix=sound.narration
    const ac=mix.context
    const src=ac.createBufferSource(),trim=ac.createGain()
    src.buffer=t.buffer
    const now=ac.currentTime
    // Pour les deux bonus, atteindre 0,1 % avant la première syllabe
    // et tenir ce niveau même pendant les respirations.
    const bonus=t.i>=5
    const at=now+(bonus ? .54 : .145)
    if(bonus)bonusFade(mix.duck.gain,.001,now,.48)
    trim.gain.value=0
    trim.gain.setTargetAtTime(10**(trims[t.i]/20),at,.009)
    src.connect(trim)
    trim.connect(mix.output)
    if(t.offset>=t.buffer.duration-.01)t.offset=0
    src.onended=()=>complete(t,src).catch(()=>{})
    src.start(at,t.offset)
    Object.assign(t,{ctx:ac,mix,node:src,gain:trim,start:at,status:'playing'})
    balance(t)
    display()
    tick=setInterval(()=>{
      if(current===t&&t.node){balance(t);display()}
    },125)
  }
  function ensure(t){
    if(current!==t||asleep||!sound.active)return
    if(!t.ready){
      const ctx=sound.narration.context
      t.ready=get(tracks[t.i]).then(bytes=>{
        if(current!==t){bytes.fill(0);return}
        // WebKit accepte les rappels même quand decodeAudioData ne
        // renvoie pas de promesse. Aucun élément média ni URL blob.
        let timer
        return new Promise((ok,fail)=>{
          timer=setTimeout(()=>fail(Error()),12000)
          const decode=ctx.decodeAudioData(bytes.buffer,ok,fail)
          decode?.catch(fail)
        }).finally(()=>clearTimeout(timer))
      }).then(buffer=>{
        if(current!==t)return
        if(!buffer?.duration)throw Error()
        t.buffer=buffer
        if(t.i>=5)waveform(buffer)
        play(t)
      }).catch(()=>{
        if(current!==t)return
        t.ready=null
        t.status='error'
        t.want=false
        display()
      })
    }else if(t.buffer)play(t)
  }
  function prepare(i){
    release()
    current={i,offset:0,status:'idle',want:false}
    if(sound.active)ensure(current)
    display()
  }
  function cue(force=false){
    const t=current
    if(!t||t.node||t.status==='ended'&&!force)return
    t.want=force||sound.requested
    if(t.want){
      t.status=sound.active?'loading':'blocked'
      if(sound.active)ensure(t)
    }
    display()
  }
  function toggle(){
    const t=current
    if(!t)return
    clearTimeout(intro)
    clearTimeout(closing)
    if(t.node||t.status==='loading'){
      t.want=false
      detach(t)
      t.status='paused'
    }else{
      if(t.status==='ended')t.offset=0
      if(!sound.active)enable()
      cue(true)
    }
    display()
  }
  function activity(active){
    const t=current
    if(!t)return
    if(!active&&t.want){
      detach(t,!asleep)
      t.status='blocked'
    }else if(active&&t.want){
      t.status='loading'
      ensure(t)
    }
    display()
  }

  function screen(next){
    page=next
    links()
    display()
  }
  function closeShow(navigate=true){
    if(!panel.open)return
    const end=current?.i
    const arrival=firstVisit&&navigate
    firstVisit=null
    if(panel.classList.contains('first'))sound.stop()
    release()
    if(panel.dataset.inline){
      panel.removeAttribute('open')
      delete panel.dataset.inline
      panel.style.removeProperty('z-index')
      document.querySelector('main').inert=false
    }else panel.close()
    // Garder le texte et la position de défilement, avec reprise manuelle
    // de la voix interrompue.
    if(interrupted){
      current=interrupted
      interrupted=null
      display()
    }
    for(const bar of lines.children)bar.removeAttribute('style')
    lines.removeAttribute('style')
    if(arrival)return onArrival()
    links()
    const target=end===5?$('encore'):$('outtakes')
    if(!target.hidden)target.focus({preventScroll:true})
  }
  function show(i,gesture=null){
    if(panel.open)return false
    const first=!!gesture
    if(!first&&(!canPresent()||progress()<(i===5?1:2)))return false
    const long=i===5&&!reduced()
    panel.classList.toggle('first',long)
    panel.classList.toggle('last',i===6)
    $('postlude-kicker').textContent=i===5?'Après minuit':'Dernière prise'
    $('postlude-name').textContent=i===5?'Tu croyais que c’était fini ?':'Le bêtisier'
    try{panel.showModal()}catch{
      // Repli si le navigateur refuse l'ouverture modale.
      panel.dataset.inline='1'
      panel.style.zIndex='1000'
      document.querySelector('main').inert=true
      panel.setAttribute('open','')
    }
    if(first){
      const visit=firstVisit={x:gesture.clientX,y:gesture.clientY,at:gesture.timeStamp}
      seen=1
      memory.encore(()=>true,true).then(won=>{
        // Deux onglets ont pu recevoir le geste au même instant.
        if(!won&&firstVisit===visit&&memory.state.encore)closeShow()
      }).catch(()=>{})
    }
    if(!first&&current&&current.i<=4){
      const {i,status}=current
      interrupted={i,offset:position(current),want:false,
        status:current.want||current.node?'paused':status}
    }
    links()
    prepare(i)
    if(!first&&!sound.active)enable()
    if(long)try{sound.wink()}catch{/* La voix reste prioritaire. */}
    cue(!first)
    $('bonus-play').hidden=long&&sound.active
    if($('bonus-play').hidden)intro=setTimeout(()=>{$('bonus-play').hidden=false},2350)
    $('postlude-name').focus({preventScroll:true})
    return true
  }
  function hide(){
    if(asleep)return
    asleep=true
    activity(false)
  }
  function resume(){
    if(!asleep)return
    asleep=false
    links()
    if(sound.active)activity(true)
  }
  function reset(){
    seen=0
    interrupted=null
    closeShow(false)
    release()
    $('extras').hidden=$('encore').hidden=$('outtakes').hidden=true
  }
  $('listening').onclick=$('bonus-play').onclick=toggle
  $('outtakes').onclick=()=>show(6)
  $('encore').onclick=()=>show(5)
  $('bonus-close').onclick=e=>{
    // Sur mobile la croix peut se trouver exactement sous le second tap.
    const v=firstVisit
    if(v&&e.detail&&e.timeStamp-v.at<450&&Math.hypot(e.clientX-v.x,e.clientY-v.y)<24)return
    closeShow()
  }
  panel.oncancel=e=>{e.preventDefault();closeShow()}
  return {activity,prepare,cue,screen,release,hide,resume,reset,links,closeShow,
    firstRecap:gesture=>page==='reading'&&!progress()&&show(5,gesture),
    get discovered(){return progress()>0},
    get showing(){return panel.open},
    get idle(){return current?.status==='idle'},
    get slot(){return current?.i},
    get finished(){return current?.status==='ended'}}
}
