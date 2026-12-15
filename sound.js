import { cues } from './timing.js'

// Ding Dong © 2026 Shane Ivers · CC BY 4.0 · montage et percussions maison.
// https://www.silvermansound.com/free-music/ding-dong
// L'enregistrement fait 52 mesures à 6/4. Les deux poignées de montage
// permettent d'exclure l'amorce et le rembourrage de l'encodeur MP3.
const pulse=60/192, measure=6*pulse, loopLength=52*measure
const hzOf = key => 440 * 2 ** ((key - 69) / 12)

// Montée de grelots et petit orchestre de secours. Ils jouent dès le
// geste, même si le réseau ou le décodeur ne répondent pas.
const pickup=[
  [43, [83,86,83,79,81,83]], [40, [88,86,83,81,79,78]],
  [36, [79,83,84,88,86,84]], [38, [81,78,81,86,81,78]],
  [43, [83,86,91,90,86,83]], [40, [88,86,83,88,86,83]],
  [36, [84,83,79,81,83,84]], [38, [86,81,78,74,78,81]]
]
// Coda originale en ré. Les cordes s'ouvrent sous le motif de boîte
// à musique qui répond à la dernière cloche de l'enveloppe.
const coda=[
  [[50,57,62,66],[74,81,78]], [[47,54,62,69],[71,74]],
  [[43,55,59,66],[79,78,74]], [[45,52,61,64],[76,73]],
  [[42,54,57,62],[78,81,86]], [[47,54,62,69],[83,81]],
  [[40,55,59,66],[79,76,71]], [[45,57,61,64],[73,69,76]]
]

function instrument(ac,kind) {
  const rate=24000
  const length={kick:.34,snap:.24,sleigh:.33,bass:1.55,bell:2.05}[kind]
  const buffer=ac.createBuffer(1,Math.ceil(rate*length),rate)
  const samples=buffer.getChannelData(0)
  const sine=x=>Math.sin(2*Math.PI*x)
  const exp=Math.exp
  let low=0,mid=0
  // Plusieurs petits grains métalliques décalés produisent le mouvement
  // d'une seule poignée de grelots.
  if(kind==='sleigh'||kind==='bell'){
    const ringing=kind==='bell'
    const taps=ringing?[0,.002,.003,.006,.009]:[0,.008,.021,.029,.038,.045,.054,.072,.089]
    taps.forEach((delay,k)=>{
      const start=Math.round(delay*rate)
      const freq=ringing ? hzOf(86)*[1,1.0014,2.025,2.74,4.11][k]
                         : [3920,2460,5320,6810,2890,6170,4035,3540,7260][k]
      const a=ringing?[.68,.23,.17,.09,.045][k]:.18
      const decay=ringing?[2.5,3.2,5.9,7,12][k]:18+(k%4)*7
      for(let i=start;i<samples.length;i++){
        const t=(i-start)/rate
        const metal=ringing?sine(freq*t):sine(freq*t)+.43*sine(freq*1.013*t)+.13*(Math.random()*2-1)
        samples[i]+=a*metal*exp(-t*decay)*Math.min(t*680,1)
      }
    })
  }else for(let i=0;i<samples.length;i++){
    const t=i/rate
    const white=Math.random()*2-1
    low+=.18*(white-low)
    mid+=.64*(white-mid)
    const top=white-mid, air=mid-low
    if(kind==='kick'){
      const phase=55*t+1.86*(1-exp(-72*t))
      samples[i]=.87*sine(phase)*exp(-14*t)+.21*sine(phase*2)*exp(-26*t)+.19*air*exp(-190*t)
    }else if(kind==='snap'){
      const hands=[0,.009,.019,.032].reduce((sum,d)=>sum+(t>=d?exp(-(t-d)*(d===.032?24:160)):0),0)
      samples[i]=.46*sine(201*t+.14*(1-exp(-100*t)))*exp(-34*t)+.84*air*hands+.28*top*exp(-24*t)
    }else if(kind==='bass'){
      const p=hzOf(41)*t+.041*(1-exp(-64*t))
      samples[i]=(.71*sine(p)+.37*sine(2*p)*exp(-2*t)+.22*sine(3*p)*exp(-5*t)
        +.095*sine(4.01*p)*exp(-9*t)+.08*air*exp(-95*t))*exp(-1.6*t)
    }
  }
  for(let i=0;i<samples.length;i++)
    samples[i]*=Math.min(1,i/(kind==='bass'?86:20),(samples.length-1-i)/340)
  return buffer
}

// Volume général, fréquence de coupure, place de l'orchestre et du carillon.
const spaces={
  invite:[.94,18200,1,0], table:[1,19200,1,0], sheet:[.8,13000,1,0],
  album:[.61,7300,.92,0], reading:[.44,5300,.34,.82], seal:[.30,3400,.38,.84]
}
const movies=[
  {cut:4600,lift:.30,first:.095,turn:.068,release:.28},
  {cut:2400,lift:.23,first:.072,turn:.047,release:.35},
  {cut:1080,lift:.16,first:.043,turn:.032,release:.45},
  {cut:1550,lift:.24,first:.068,turn:.037,release:.37}
]

export function createSound(onChange = () => {}) {
  let context, output, bed, foley, noise, duck, presence
  let requested = false, hidden = false, active = false, hushed = false
  let timer, pause, lastTick, silentSince, stuck=false
  let nextBar=0, bar=0, film=null, place='table'
  let orchestra,curtain,prelude,recording,keepsake,chime
  let band,loading,attempts=0,retryAt=0,firstBeat=0,downbeat=0,nextPage=0,page=0
  const keys = new Map()
  const music = new Set()
  const effects = new Set()
  const envelopes = new WeakMap()

  function prepare() {
    const Audio = window.AudioContext || window.webkitAudioContext
    const ac = new Audio()
    output = ac.createGain()
    output.gain.value = 0
    output.connect(ac.destination)
    bed = ac.createGain()
    foley = ac.createGain()
    // Deux étages séparés pour conserver les automations des films.
    // Le signal vocal va directement au master, sans réverbération.
    duck=ac.createGain()
    presence=ac.createGain()
    bed.connect(duck)
    foley.connect(presence)
    duck.connect(output)
    presence.connect(output)
    bed.gain.value=0
    orchestra=ac.createGain()
    curtain=ac.createBiquadFilter()
    curtain.type='lowpass'
    curtain.Q.value=-3
    curtain.frequency.value=18000
    orchestra.connect(curtain)
    curtain.connect(bed)
    recording=ac.createGain()
    recording.gain.value=0
    recording.connect(orchestra)
    prelude=ac.createGain()
    prelude.connect(orchestra)
    keepsake=ac.createGain()
    keepsake.gain.value=0
    keepsake.connect(bed)
    chime=ac.createGain()
    chime.connect(keepsake)

    context = ac
    ac.onstatechange = () => { if (ac === context) sync() }
  }

  function acoustics(ac) {
    // Grains de papier et frottements, filtrés différemment à chaque geste.
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate)
    const samples = noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

    // Petite pièce feutrée. Deux réponses distinctes donnent une largeur
    // stéréo, sans décaler le son direct ni emprunter d'enregistrement.
    if (!ac.createConvolver) return
    const room = ac.createConvolver()
    const impulse = ac.createBuffer(2, Math.floor(ac.sampleRate * 0.94), ac.sampleRate)
    for (let side = 0; side < 2; side++) {
      const channel = impulse.getChannelData(side)
      for (let i = 0; i < channel.length; i++) {
        const t = i / ac.sampleRate
        if (t > 0.016) channel[i] = samples[(i + 3701 * side) % samples.length] *
          0.007 * Math.sqrt(48000 / ac.sampleRate) * Math.exp(-6 * t)
      }
      channel[Math.round(ac.sampleRate * (0.021 + side * 0.009))] = 0.12
      channel[Math.round(ac.sampleRate * (0.048 - side * 0.004))] = 0.09
    }
    room.normalize = false
    room.buffer = impulse
    duck.connect(room)
    presence.connect(room)
    room.connect(output)
    // Deux réflexions du chant, filtrées et rejouées de part et d'autre
    // de la stéréo. Les bruitages gardent leur espace et leur attaque.
    if(ac.createDelay && ac.createStereoPanner){
      for(const [seconds,pan,level] of [[pulse*1.125,-.53,.157],[pulse*2.25,.51,.083]]){
        const echo=ac.createDelay(1), filter=ac.createBiquadFilter()
        const trim=ac.createGain(), side=ac.createStereoPanner()
        echo.delayTime.value=seconds
        filter.type='lowpass'
        filter.frequency.value=3100
        trim.gain.value=level
        side.pan.value=pan
        chime.connect(echo)
        echo.connect(filter)
        filter.connect(trim)
        trim.connect(side)
        side.connect(keepsake)
      }
    }
  }

  // Les enveloppes et les départs suivent la même horloge audio.
  function voice(group, start, length, hz, level, attack, type = 'sine', endHz = hz, sustain = false) {
    const gain = context.createGain()
    const finish = start + length
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(level, start + attack)
    if (sustain) gain.gain.linearRampToValueAtTime(0, finish)
    else gain.gain.exponentialRampToValueAtTime(0.00001, finish)
    gain.connect(group === music ? keepsake : foley)

    const air = type === 'noise'
    const source = air ? context.createBufferSource() : context.createOscillator()
    const tone = air ? context.createBiquadFilter() : source
    if (air) {
      source.buffer = noise
      source.loop = true
      tone.type = 'bandpass'
      tone.Q.value = 0.85
      source.connect(tone)
    } else {
      source.type = type
    }
    tone.frequency.setValueAtTime(hz, start)
    if (hz !== endHz) tone.frequency.exponentialRampToValueAtTime(endHz, finish)
    tone.connect(gain)
    group.add(source)
    if(group===effects)envelopes.set(source,{start,param:gain.gain})
    source.onended = () => {
      group.delete(source)
      source.disconnect()
      if (air) tone.disconnect()
      gain.disconnect()
    }
    if (air) source.start(start, Math.random() * 0.7)
    else source.start(start)
    source.stop(finish)
  }

  function pluck(group, t, hz, volume, length) {
    voice(group, t, length, hz, volume, 0.007)
    voice(group, t, length * 0.69, hz * 2.003, volume * 0.29, 0.004)
    voice(group, t, length * 0.37, hz * 3.98, volume * 0.11, 0.003)
    voice(group, t, 0.058, 2400, volume * 0.32, 0.002, 'noise', 800)
  }

  function note(bus, kind, t, level, pitch=1, hold, release=.07) {
    if(!keys.has(kind)){
      const buffer=instrument(context,kind)
      keys.set(kind,buffer)
    }
    const source=context.createBufferSource(), gain=context.createGain()
    source.buffer=keys.get(kind)
    if(source.playbackRate)source.playbackRate.value=pitch
    gain.gain.value=level
    if(hold)gain.gain.setTargetAtTime(0,t+hold,release)
    source.connect(gain)
    gain.connect(bus)
    source.onended=()=>{
      music.delete(source)
      source.disconnect()
      gain.disconnect()
    }
    music.add(source)
    source.start(t)
    if(hold)source.stop(t+hold+release*8)
  }

  // Un seul lecteur dans le contexte amorcé par le toucher. Pas de second
  // élément media à déverrouiller, de seek ni de remise à zéro entre écrans.
  function loadBand(ac) {
    if(!ac.decodeAudioData || loading || band || attempts>=3 || ac.currentTime<retryAt)return
    const controller=new AbortController()
    loading=controller
    attempts++
    const timeout=setTimeout(()=>controller.abort(),15000)
    fetch(new URL('./art/noel.mp3',import.meta.url),{
      signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'
    }).then(response=>{
      if(!response.ok)throw Error()
      return response.arrayBuffer()
    }).then(data=>{
      if(context!==ac)throw Error()
      // La forme avec rappels fonctionne aussi sur les anciens WebKit.
      return new Promise((ok,fail)=>ac.decodeAudioData(data,ok,fail))
    }).then(buffer=>{
      if(context!==ac||loading!==controller)return
      if(buffer.numberOfChannels!==2||Math.abs(buffer.duration-loopLength-.5)>.12)throw Error()
      const source=ac.createBufferSource()
      source.buffer=buffer
      source.loop=true
      source.loopStart=(buffer.duration-loopLength)/2
      source.loopEnd=source.loopStart+loopLength
      source.connect(recording)
      // Quantifier l'entrée au premier temps disponible après la levée.
      const now=ac.currentTime
      downbeat=firstBeat+measure*Math.max(0,Math.ceil((now+.036-firstBeat)/measure))
      source.start(downbeat,source.loopStart)
      band=source
      music.add(source)
      prelude.gain.setTargetAtTime(0,downbeat-.023,.057)
      recording.gain.setTargetAtTime(.535,downbeat,.032)
    }).catch(()=>{
      if(context===ac)retryAt=ac.currentTime+attempts*6
    }).finally(()=>{
      clearTimeout(timeout)
      if(loading===controller)loading=null
    })
  }

  function windUp(t){
    const [root,notes]=pickup[bar]
    for(const [i,key] of notes.entries()){
      const at=t+i*pulse
      note(prelude,'sleigh',at,.126-(i%3)*.016,1+(i%3)*.046)
      note(prelude,'bell',at+.01,i%3===0 ? .121 : .074,2**((key-86)/12),.24)
      if(!(i%2)){
        note(prelude,'bass',at,.17,2**((root+(i===2?7:0)-41)/12),.32,.035)
        note(prelude,'kick',at,.195)
      }
    }
    note(prelude,'snap',t+3*pulse,.15)
    note(prelude,'snap',t+3*pulse+.021,.072,1.08)
    bar=(bar+1)%pickup.length
  }

  function lullaby(t) {
    const [chord,line]=coda[page]
    chord.forEach((key,i)=>{
      const hz=hzOf(key)
      voice(music,t+.04*i,3.54,hz,i ? .033 : .059,.56,'triangle',hz*1.001,true)
      voice(music,t+.07*i,3.32,hz*.998,.025,.79,'sine',hz,true)
      note(keepsake,'bell',t+i*.35,.047,2**((key+12-86)/12))
    })
    line.forEach((key,i)=>{
      const at=t+[.08,1.41,2.1][i]
      note(chime,'bell',at,.126-i*.023,2**((key-86)/12))
      note(chime,'bell',at+.018,.025,2**((key-74)/12))
    })
    page=(page+1)%coda.length
  }

  function schedule() {
    if(!active)return
    const now=context.currentTime
    if(!firstBeat){
      const start=now+.043
      firstBeat=nextBar=start+2*pulse
      for(const [i,key] of [74,79,83,86].entries()){
        note(prelude,'bell',start+i*.132,.099,2**((key-86)/12))
        note(prelude,'sleigh',start+i*.145,.085+i*.024,.91+i*.06)
      }
    }
    loadBand(context)
    if(!band && nextBar<=now+.68){
      if(nextBar<now)nextBar+=measure*Math.ceil((now-nextBar+.03)/measure)
      windUp(nextBar)
      nextBar+=measure
    }
    if((hushed||place==='reading') && nextPage<=now+.65){
      const at=Math.max(nextPage,now+.07)
      lullaby(at)
      nextPage=at+9*pulse
    }
  }

  function cancel(group) {
    for (const source of group) {
      try {
        const tail=envelopes.get(source)
        if(tail && context.currentTime>tail.start && active){
          // Conserver l'attaque du geste suivant, sans clic en passant un film.
          transition(tail.param,0,.005)
          source.stop(context.currentTime+.036)
        }else source.stop()
      } catch { /* Déjà terminée. */ }
    }
    group.clear()
  }

  function transition(param, level, tau, delay=0) {
    const now=context.currentTime
    if (typeof param.cancelAndHoldAtTime==='function') param.cancelAndHoldAtTime(now)
    else {
      const current=param.value
      param.cancelScheduledValues(now)
      param.setValueAtTime(current,now)
    }
    param.setTargetAtTime(level,now+delay,tau)
  }

  function sceneMix(tau=.24, delay=0) {
    if(!active)return
    const target=spaces[hushed?'seal':place]
    transition(bed.gain,target[0],tau,delay)
    transition(curtain.frequency,target[1],tau,delay)
    transition(orchestra.gain,target[2],tau,delay)
    transition(keepsake.gain,target[3],tau,delay)
    if(target[3])schedule()
  }

  function scene(name){
    if(!Object.hasOwn(spaces,name))return
    const previous=place
    place=name
    hushed=false
    film=null
    if(previous!==name||name!=='invite'){
      const slow=name==='reading'||previous==='reading'
      sceneMix(slow ? .55 : name==='sheet' ? .36 : .29)
    }
  }

  // Tout est programmé sur la même horloge que les bruitages. En cas de
  // réactivation à mi-film on ne rejoue jamais les accents déjà passés.
  function filmMix(){
    if(!active||!film)return
    const {slot,start}=film, profile=movies[slot]
    const marks=cues[slot].map(ms=>ms/1000)
    const end=marks.at(-1), elapsed=Math.max(0,(performance.now()-start)/1000)
    if(elapsed>=end){film=null;sceneMix();return}
    const now=context.currentTime
    const points=[
      [0,profile.lift,.089],
      [marks[0]*.29,profile.first,.108],
      [marks[0]-.21,profile.first*.66,.075],
      [marks[0]+.54,profile.first,.21],
      [marks[1]-.34,profile.turn,.11]
    ]
    if(slot===3)points.push([marks[2]-.26,.016,.081],[marks[2]+.92,.1,.56])
    const current=points.filter(([at])=>at<=elapsed).at(-1)
    transition(bed.gain,current[1],current[2])
    for(const [at,value,tau] of points){
      if(at>elapsed)bed.gain.setTargetAtTime(value,now+at-elapsed,tau)
    }
    const finish=now+end-elapsed
    bed.gain.setTargetAtTime(spaces[place][0],finish,profile.release)
    transition(orchestra.gain,1,.135)
    transition(keepsake.gain,0,.135)
    transition(curtain.frequency,profile.cut,.154)
    // Dernière respiration sur le contretemps le plus proche. La bande
    // n'est jamais interrompue, même quand les mots prennent le premier plan.
    const upbeat=band?downbeat+Math.round((finish-downbeat)/(3*pulse))*3*pulse:finish
    const release=Math.max(now+.01,Math.min(finish,upbeat))
    curtain.frequency.setTargetAtTime(spaces[place][1],release,profile.release)
  }

  function stop(){
    film=null
    cancel(effects)
    sceneMix(.26)
  }

  function setQuiet(quiet,delay=0){
    if(quiet===hushed)return
    hushed=quiet
    film=null
    sceneMix(quiet ? .43 : .34,delay)
  }

  // Sur iOS, une session de lecture se distingue des sons d'ambiance.
  // Une API absente ou en lecture seule n'empêche jamais le démarrage.
  function session(enabled) {
    try {
      const audio=navigator.audioSession
      if (audio) audio.type=enabled?'playback':'auto'
    } catch { /* Safari antérieur ou préférence du système. */ }
  }

  function discard() {
    const old=context
    if (old) {
      old.onstatechange=null
      try { output.disconnect() } catch {}
      try { old.close().catch(()=>{}) } catch {}
    }
    cancel(music)
    cancel(effects)
    keys.clear()
    loading?.abort()
    loading=band=null
    nextBar=bar=nextPage=page=firstBeat=downbeat=retryAt=attempts=0
    context=output=bed=foley=noise=duck=presence=null
    stuck=false
  }

  function monitor() {
    if (!context || !active) return
    if (context.state!=='running') { sync(); return }
    // Certains retours d'appel laissent "running" avec une horloge figée.
    if (context.currentTime!==lastTick) {
      lastTick=context.currentTime
      silentSince=performance.now()
    } else if (performance.now()-silentSince>1250) {
      stuck=true
      sync()
      session(false)
      return
    }
    schedule()
  }

  function sync() {
    const running=Boolean(requested && !hidden && !stuck && context?.state==='running')
    if (active===running) return
    active=running
    clearInterval(timer)
    onChange(active)
    if (!active) {
      transition(output.gain,0,.009)
      cancel(effects)
      return
    }
    lastTick=context.currentTime
    silentSince=performance.now()
    transition(output.gain,.88,.032)
    if(film)filmMix()
    else sceneMix(.27)
    schedule()
    timer=setInterval(monitor,250)
  }

  function wake(gesture=false) {
    if (!requested || hidden) return
    clearTimeout(pause)
    session(true)
    try {
      if (context?.state==='closed'||stuck) discard()
      if (!context) prepare()
      const ac=context
      // Ne rien attendre entre le toucher, resume() et le départ de la
      // source. Une promesse restée en attente ne bloque pas le prochain geste.
      const playing=ac.resume()
      if (gesture) {
        const first=ac.createBufferSource()
        first.buffer=ac.createBuffer(1,128,ac.sampleRate)
        first.connect(ac.destination)
        first.onended=()=>first.disconnect()
        first.start(0)
      }
      if (!noise) {
        try { acoustics(ac) } catch { /* Conserver le signal direct. */ }
      }
      sync()
      const settle=()=>{ if (ac===context) sync() }
      return Promise.resolve(playing).then(settle,settle)
    } catch {
      // Ne pas effacer l'intention d'écoute si iOS réclame un autre geste.
      if (context) { stuck=true; sync() }
    }
  }

  function rest() {
    clearTimeout(pause)
    sync()
    const ac=context
    const suspend=()=>{
      if (requested && !hidden) return
      try { ac?.suspend().catch(()=>{}) } catch {}
      session(false)
    }
    if (hidden || !ac) suspend()
    else pause=setTimeout(suspend,65)
  }

  // Une panne du périphérique audio ne doit jamais interrompre le geste.
  function play(action) {
    if (!active) return
    try {
      stop()
      action(context.currentTime + 0.008)
    } catch {
      cancel(effects)
    }
  }

  function rustle(t) {
    voice(effects, t, 0.123, 1080, 0.096, 0.012, 'noise', 430)
    voice(effects, t + 0.024, 0.081, 3400, 0.022, 0.019, 'noise', 1500)
  }

  function satin(t, d) {
    // Traction, deux notes ascendantes, puis un vide au passage du chant.
    voice(effects, t + d * 0.04, d * 0.31, 310, 0.105, d * 0.19, 'noise', 1700, true)
    voice(effects, t + d * 0.09, d * 0.19, 293.66, 0.065, d * 0.07, 'sine', 329.63, true)
    voice(effects, t + d * 0.21, d * 0.145, 369.99, 0.054, d * 0.065, 'sine', 440, true)

    // Deux pans de satin, déclic mat, cordes pincées.
    voice(effects, t + d * 0.47, d * 0.19, 2400, 0.077, d * 0.035, 'noise', 390, true)
    voice(effects, t + d * 0.49, d * 0.21, 1500, 0.071, d * 0.04, 'noise', 220, true)
    voice(effects, t + d * 0.535, 0.079, 390, 0.135, 0.002, 'triangle', 120)
    pluck(effects, t + d * 0.56, 587.33, 0.136, d * 0.39)
    pluck(effects, t + d * 0.69, 880, 0.108, d * 0.42)
  }

  function drop(t, hz, level) {
    voice(effects, t, 0.174, hz, level, 0.008, 'sine', hz * 2.45)
    voice(effects, t + 0.022, 0.13, hz * 1.53, level * 0.32, 0.004, 'sine', hz * 3.2)
    voice(effects, t, 0.071, 1750, level * 0.45, 0.003, 'noise', 490)
  }

  function glass(t, d) {
    // Un frôlement du verre avant la goutte, puis trois harmoniques
    // successives dont les battements deviennent de plus en plus fins.
    voice(effects, t + d * 0.05, d * 0.31, 720, 0.045, d * 0.21, 'sine', 880, true)
    voice(effects, t + d * 0.14, d * 0.22, 1740, 0.018, d * 0.13, 'sine', 2086, true)
    voice(effects, t + d * 0.19, d * 0.16, 3200, 0.043, 0.004, 'noise', 820)
    drop(t + d * 0.47, 510, 0.114)
    for (let i = 0; i < 3; i++) {
      const at = t + d * (0.50 + i * 0.078)
      const hz = 293.66 * (2 + i)
      const length = d * (0.52 - i * 0.07)
      voice(effects, at, length, hz, 0.091 - i * 0.017, 0.021)
      voice(effects, at, length, hz + 3 - i, 0.029, 0.044)
      voice(effects, at, length * 0.38, hz * 2.4, 0.009, 0.004)
    }
  }

  function tide(t, d) {
    drop(t + d * 0.06, 184, 0.135)
    voice(effects, t + d * 0.07, d * 0.29, 380, 0.103, d * 0.17, 'noise', 1320, true)
    voice(effects, t + d * 0.12, d * 0.24, 196, 0.051, d * 0.14, 'sine', 220, true)
    voice(effects, t + d * 0.47, d * 0.51, 1350, 0.092, d * 0.10, 'noise', 190, true)
    voice(effects, t + d * 0.51, d * 0.40, 2600, 0.029, d * 0.14, 'noise', 440, true)
    // L'accord s'efface le premier pour ne laisser que le reflux.
    for (const hz of [220, 293.66, 369.99, 659.25]) {
      voice(effects, t + d * 0.48, d * 0.31, hz, 0.041, d * 0.11, 'sine', hz, true)
      voice(effects, t + d * 0.5, d * 0.29, hz * 1.006, 0.018, d * 0.12, 'sine', hz, true)
    }
  }

  function chimes(t, d) {
    for (const offset of [0.07, 0.278]) {
      const at = t + d * offset
      voice(effects, at, 0.168, 155, 0.113, 0.008, 'triangle', 81)
      voice(effects, at, 0.067, 924, 0.052, 0.004, 'sine', 704)
      voice(effects, at, 0.056, 1870, 0.054, 0.005, 'noise', 530)
    }
    // Les partiels de la cloche ont des durées et des rapports inégaux.
    // La frappe est arrondie pour donner l'impression de distance.
    for (const [offset, hz] of [[0.47, 440], [0.71, 293.66]]) {
      const at = t + d * offset
      voice(effects, at, d * 0.55, hz * 0.5, 0.069, 0.036)
      voice(effects, at, d * 0.62, hz, 0.095, 0.025)
      voice(effects, at, d * 0.47, hz * 1.192, 0.016, 0.023)
      voice(effects, at, d * 0.38, hz * 2.011, 0.052, 0.018)
      voice(effects, at, d * 0.26, hz * 2.714, 0.018, 0.013)
    }
  }

  // Deux mesures à quatre temps. Contrebasse et balais marquent le pas,
  // le piano électrique se pose sur la dernière croche du triolet.
  function couture(t, turn) {
    const beat = (turn - t) / 4
    const swing = 2 / 3
    for (const [step, hz] of [[0, 98], [2, 110], [3 + swing, 138.59], [4, 146.83], [6, 110]]) {
      const at = t + step * beat
      voice(effects, at, 0.96, hz * 1.015, 0.105, 0.023, 'triangle', hz)
      voice(effects, at, 0.67, hz * 2, 0.052, 0.017)
    }
    for (const step of [1, 3, 5, 7]) {
      voice(effects, t + step * beat - 0.13, 0.32, 2150, 0.036, 0.13, 'noise', 820, true)
    }
    for (const [step, chord] of [
      [swing, [246.94, 369.99, 587.33]], [1 + swing, [493.88]],
      [2, [277.18, 392, 659.25]], [3, [739.99]],
      [4, [293.66, 369.99, 880]], [5 + swing, [659.25]], [6, [246.94, 440, 587.33]]
    ]) {
      chord.forEach((hz, i) => {
        const at = t + step * beat + i * 0.012
        voice(effects, at, 1.35, hz, 0.069, 0.012)
        voice(effects, at, 0.43, hz * 2.006, 0.018, 0.008)
      })
    }
    // Deux rubans s'écartent sur le premier temps de la seconde mesure.
    voice(effects, turn - 0.48, 0.74, 540, 0.056, 0.44, 'noise', 2950, true)
    voice(effects, turn - 0.09, 0.52, 2300, 0.059, 0.15, 'noise', 420, true)
  }

  function blossom(t, turn) {
    // Bord du flacon frotté, puis une perle traverse le verre.
    for (const [offset, hz] of [[0, 329.63], [0.29, 493.88], [0.7, 739.99]]) {
      voice(effects, t + offset, 1.93 - offset, hz, 0.04, 0.76, 'sine', hz, true)
      voice(effects, t + offset, 1.87 - offset, hz * 2.006, 0.012, 0.87, 'sine', hz * 2, true)
    }
    voice(effects, t + 1.63, 0.31, 1479.98, 0.023, 0.095, 'sine', 740, true)
    drop(t + 1.95, 445, 0.086)

    // Les pétales montent en éventail sur un accord de sol majeur 9.
    const bloom = turn + 0.2
    voice(effects, bloom - 0.39, 1.21, 820, 0.045, 0.44, 'noise', 2930, true)
    voice(effects, bloom, 2.56, 196, 0.049, 0.29, 'triangle', 196, true)
    const petals = [392, 493.88, 587.33, 739.99, 880, 1174.66]
    petals.forEach((hz, i) => {
      const at = bloom + i * (0.06 + i * 0.027)
      voice(effects, at, 2.64 - i * 0.18, hz, 0.07 - i * 0.006, 0.032)
      voice(effects, at, 1.78, hz + 2.2, 0.026, 0.12)
      voice(effects, at, 0.66, hz * 2.41, 0.008, 0.013)
    })
  }

  function lotus(t, turn) {
    // Une inspiration, une expiration. La quinte s'ouvre en même temps que
    // le souffle monte puis le ré grave prolonge la dernière onde.
    const wave = t + 2.65
    voice(effects, t, 2.66, 290, 0.048, 1.98, 'noise', 1350, true)
    voice(effects, turn, 3.03, 1210, 0.049, 0.55, 'noise', 220, true)
    voice(effects, t, 4.67, 220, 0.035, 2.2, 'sine', 220, true)
    voice(effects, t + 0.59, 2.24, 328.6, 0.029, 1.44, 'sine', 329.63, true)
    voice(effects, wave, 3.39, 146.83, 0.045, 0.42, 'sine', 146.83, true)
    drop(wave, 185, 0.051)
    for (const [offset, hz, amplitude] of [[0, 293.66, 0.06], [0.47, 440, 0.037], [1.32, 587.33, 0.022]]) {
      const at = wave + offset
      voice(effects, at, 3.35 - offset, hz, amplitude, 0.093)
      voice(effects, at, 3.35 - offset, hz + 1.37, amplitude * 0.56, 0.27)
    }
  }

  // Après le cadran, deux phrases de 2,40 et 2,60 s. Le même motif de
  // trois notes monte d'abord sur si mineur, puis redescend en ré majeur.
  function midnight(t, turn, coda) {
    for (const [start, chord, melody] of [
      [t, [123.47, 185, 293.66], [369.99, 440, 554.37]],
      [turn, [146.83, 220, 369.99], [880, 739.99, 587.33]]
    ]) {
      // L'archet précède les mots. Le léger battement s'apaise en fin de note.
      chord.forEach((hz, i) => {
        const at = start + i * 0.045
        voice(effects, at, 2.34, hz, 0.035, 0.55, 'triangle', hz, true)
        voice(effects, at, 2.25, hz * 1.004, 0.019, 0.71, 'sine', hz, true)
      })
      melody.forEach((hz, i) => {
        pluck(effects, start + [0.41, 0.76, 1.29][i], hz, [0.098, 0.071, 0.086][i], 1.53)
      })
    }
    // Un souffle relie les deux cartons, puis le dernier ré reste en suspens.
    voice(effects, turn - 0.56, 0.95, 360, 0.051, 0.57, 'noise', 2100, true)
    voice(effects, turn + 1.31, 1.28, 1174.66, 0.023, 0.15)

    // Deux pas furtifs sur le velours.
    for (const [offset, hz] of [[0.19, 369.99], [0.35, 493.88]]) {
      voice(effects, coda + offset, 0.22, hz, 0.035, 0.013, 'sine', hz * 0.98)
      voice(effects, coda + offset, 0.082, 980, 0.029, 0.006, 'noise', 410)
    }
  }

  function open(durationMs = 1850, slotIndex = 0) {
    const slot = cues[slotIndex] ? slotIndex : 0
    const opening=durationMs>=500?{slot,start:performance.now()}:null
    if(!active)film=opening
    play(t => {
      rustle(t)
      if (durationMs < 500) return
      const d = durationMs / 1000
      const [start, turn, coda] = cues[slot].map(ms => t + ms / 1000)
      film=opening
      filmMix()
      const signature = [satin, glass, tide, chimes][slot]
      const interlude = [couture, blossom, lotus, midnight][slot]
      signature(t, d)
      interlude(start, turn, coda)
    })
  }

  // Trois grelots répondent au tracé du fil, sur les temps du morceau.
  // La dernière note se dissipe avant le premier mot du rappel.
  function wink(){
    play(t=>{
      const offset=band?((downbeat-t)%pulse+pulse)%pulse:.08
      for(const [step,pitch,weight] of [[0,86,.079],[2,83,.056],[5,91,.092]]){
        const at=t+offset+step*pulse
        pluck(effects,at,hzOf(pitch),weight,.74)
      }
    })
  }
  function finale(durationMs = 2850) {
    const scale = durationMs < 500 ? 0 : durationMs / 2850
    if (!active) {
      setQuiet(true)
      return
    }
    play(t => {
      setQuiet(true, 0.45 * scale)
      // Le ré manquant termine la phrase. L'octave basse et une résonance
      // légèrement désaccordée disparaissent derrière la lame principale.
      const at = t + 2.45 * scale
      pluck(effects, at, 587.33, 0.093, scale ? 2.35 : 0.76)
      voice(effects, at, scale ? 1.95 : 0.55, 293.66, 0.049, 0.042)
      voice(effects, at, scale ? 2.12 : 0.47, 588.54, 0.026, 0.073)
    })
  }

  return {
    get active() { return active },
    get requested() { return requested },
    get narration() { return context && {context,output,duck,presence} },
    enable() { requested = true; return wake(true) },
    retry() { if (requested && !active) return wake(true) },
    disable() { requested = false; rest() },
    suspend() { hidden = true; rest() },
    resume() { hidden = false; return wake() },
    open, stop, finale, scene, wink,
    hush(quiet) { setQuiet(Boolean(quiet)) },
    paper() { play(rustle) }
  }
}
