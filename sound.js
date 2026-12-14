import { cues } from './timing.js'

// « Neige aux fenêtres » · miniature originale en ré majeur, à six croches.
// Chaque mesure contient le voicing de la main gauche puis les entrées
// du chant en couples (croche, note MIDI). Une dernière mesure respire
// sur la dominante avant la reprise. Aucun enregistrement ni son distant.
const score = [
  [[50,57,62,66], [0,69, 3,73, 4,74]],       // Dmaj7
  [[49,57,64,69], [0,76, 2,73, 3,69]],
  [[47,54,62,66], [0,71, 3,69, 5,66]],
  [[42,49,57,64], [0,64, 3,66]],
  [[43,50,59,62], [0,67, 2,69, 3,71, 5,74]],
  [[42,50,57,62], [0,69, 3,66]],
  [[40,47,55,62], [0,64, 2,66, 3,67, 5,71]],
  [[45,52,59,61], [0,69, 4,64]],
  [[50,57,62,66], [0,69, 2,73, 3,74, 5,76]],
  [[49,57,64,69], [0,78, 3,76, 4,73]],
  [[47,54,61,66], [0,74, 2,73, 3,71]],
  [[45,52,60,66], [0,69, 3,66]],
  [[43,50,57,59], [0,71, 2,69, 3,67, 5,62]],
  [[43,50,58,64], [0,64, 3,67]],
  [[45,52,57,61], [0,69, 3,64, 4,61]],
  [[50,57,62,66], [0,62]],
  [[47,54,62,66], [0,66, 1,69, 3,71, 5,73]],
  [[42,49,57,61], [0,73, 3,69, 5,66]],
  [[43,50,59,62], [0,67, 2,71, 3,74]],
  [[50,57,62,66], [0,76, 2,74, 3,69]],
  [[40,47,55,62], [0,71, 2,74, 3,78, 5,76]],
  [[42,49,57,61], [0,73, 3,69]],
  [[43,50,59,66], [0,71, 2,69, 3,67]],
  [[45,52,57,62], [0,64, 3,61, 5,64]],
  [[50,57,62,66], [0,69, 3,73, 4,74]],
  [[49,57,64,69], [0,76, 2,73, 3,69]],
  [[47,54,62,66], [0,71, 3,74, 4,78]],
  [[45,52,60,66], [0,76, 3,72, 5,69]],
  [[43,50,59,62], [0,71, 2,69, 3,67]],
  [[43,50,58,64], [0,64, 3,67, 5,70]],
  [[45,52,57,61], [0,69, 2,64, 3,61, 5,64]],
  [[50,57,62,66], [0,62]]
]
const chimeNotes = new Map([
  [0,[4,86]], [3,[3,78]], [5,[0,81]], [7,[3,76]], [9,[0,90]], [10,[3,83]],
  [15,[1,81]], [18,[3,86]], [21,[3,81]], [24,[4,86]], [26,[3,86]], [29,[3,79]], [31,[2,78]]
])
const hzOf = key => 440 * 2 ** ((key - 69) / 12)

// Piano feutré. Deux cordes légèrement désaccordées, partiels étirés et
// amortissement plus rapide dans l'aigu. Une seule synthèse par touche.
function feltPiano(ac, key) {
  const hz = hzOf(key), rate = 24000
  const buffer = ac.createBuffer(1, 4 * rate, rate)
  const data = buffer.getChannelData(0)
  const stretch = .00013 + Math.abs(key - 55) * .000005
  const damping = (hz / 330) ** .34
  for (const [k,level,decay] of [
    [1,.68,.99],[1.0013,.27,.68],[2,.36,1.42],[1.9981,.115,.96],
    [3,.155,2.1],[4,.084,3.8],[5,.058,6],[7,.028,13],[9,.014,19]
  ]) {
    const w = Math.PI * 2 * hz * k * Math.sqrt(1 + stretch * (k*k - 1)) / rate
    const r = Math.exp(-decay * damping / rate)
    const a = 2 * Math.cos(w) * r, b = r * r
    let x = 0, y = -Math.sin(w) * level
    for (let i=0;i<data.length;i++) {
      const z = a*x - b*y
      data[i] += z
      y=x
      x=z
    }
  }
  for (let i=0;i<data.length;i++) {
    data[i] *= Math.min(1,i/140,(data.length-1-i)/2600)
  }
  return buffer
}

export function createSound(onChange = () => {}) {
  let context, output, bed, foley, noise
  let requested = false, hidden = false, active = false, hushed = false
  let timer, pause, lastTick, silentSince, stuck=false
  let nextBar=0, bar=0, filmEnd=0
  const keys = new Map()
  const music = new Set()
  const effects = new Set()

  function prepare() {
    const Audio = window.AudioContext || window.webkitAudioContext
    const ac = new Audio()
    output = ac.createGain()
    output.gain.value = 0
    output.connect(ac.destination)
    bed = ac.createGain()
    foley = ac.createGain()
    bed.connect(output)
    foley.connect(output)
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
    bed.connect(room)
    foley.connect(room)
    room.connect(output)
  }

  // Les enveloppes et les départs suivent la même horloge audio.
  function voice(group, start, length, hz, level, attack, type = 'sine', endHz = hz, sustain = false) {
    const gain = context.createGain()
    const finish = start + length
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(level, start + attack)
    if (sustain) gain.gain.linearRampToValueAtTime(0, finish)
    else gain.gain.exponentialRampToValueAtTime(0.00001, finish)
    gain.connect(group === music ? bed : foley)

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

  function piano(t, midi, level, hold) {
    if (!keys.has(midi)) keys.set(midi, feltPiano(context, midi))
    const source = context.createBufferSource(), gain = context.createGain()
    source.buffer = keys.get(midi)
    gain.gain.setValueAtTime(level, t)
    gain.gain.setTargetAtTime(0, t + hold, .13)
    source.connect(gain)
    gain.connect(bed)
    source.onended = () => {
      music.delete(source)
      source.disconnect()
      gain.disconnect()
    }
    music.add(source)
    source.start(t)
  }

  function schedule() {
    if (!active || hushed) return
    const now = context.currentTime
    if (nextBar > now + .65) return
    const t = Math.max(nextBar, now + .034)
    const [left, right] = score[bar]
    const ending = bar % 8 === 7
    const tick = ending ? .354 : [.314,.32,.316,.329][bar % 4]
    const weight = [1,.93,1.04,.89][Math.floor(bar/8)]
    // Un léger décalage entre les mains. La pédale se lève au changement d'accord.
    const pattern = ending ? [0,1.14,2.1,2.19] : bar % 2 ? [0,1.01,2.06,4.07] : [0,1.06,2.08,3.98]
    left.forEach((key,i) => {
      const dt = tick * pattern[i]
      piano(t+dt, key, [.074,.045,.043,.038][i]*weight, tick*5.96-dt)
    })
    for(let i=0;i<right.length;i+=2){
      const offset=right[i], at=t+offset*tick+(offset===0 ? .016 : .008)
      const beats=(right[i+2] ?? 6.35)-offset
      piano(at,right[i+1],weight*(offset===0 ? .116 : offset===3 ? .102 : .087), beats*tick+.21)
    }
    // Les cordes ne doublent que les notes tenues. Deux petites cloches
    // se répondent par touches, avec une résonance plus longue que le piano.
    if(bar%4!==3 && bar!==31){
      voice(music,t,2.94,hzOf(left[2]),.014,.77,'triangle',hzOf(left[2]),true)
      voice(music,t+.07,3.06,hzOf(left[1])*1.002,.013,.87,'sine',hzOf(left[1]),true)
    }
    if (chimeNotes.has(bar)) {
      const [beat,key] = chimeNotes.get(bar)
      const hz=hzOf(key), at=t+beat*tick+.066
      voice(music,at,3.65,hz,.035,.014)
      voice(music,at,2.93,hz*1.0018,.014,.025)
      voice(music,at,1.48,hz*2.013,.007,.006)
      voice(music,at,.53,hz*2.71,.003,.009)
    }
    nextBar=t+tick*6
    bar=(bar+1)%score.length
  }

  function cancel(group) {
    for (const source of group) {
      try { source.stop() } catch { /* Déjà terminée. */ }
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

  function stop() {
    filmEnd=0
    cancel(effects)
    if (bed) transition(bed.gain,hushed?0:1,.21)
  }

  function setQuiet(quiet,delay=0) {
    if (quiet===hushed) return
    hushed=quiet
    if (!active) return
    transition(bed.gain,quiet ? 0 : 1,quiet ? .065 : .32,delay)
    if (!quiet) schedule()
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
    nextBar=0
    context=output=bed=foley=noise=null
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
    const remaining=(filmEnd-performance.now())/1000
    transition(bed.gain,hushed ? 0 : remaining>0 ? .035 : 1,.075)
    if (remaining>0 && !hushed) bed.gain.setTargetAtTime(1,context.currentTime+remaining,.35)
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
    const end = cues[slot].at(-1)
    if (!active && durationMs>=500) filmEnd = performance.now() + end
    play(t => {
      rustle(t)
      if (durationMs < 500) return
      const d = durationMs / 1000
      const [start, turn, coda] = cues[slot].map(ms => t + ms / 1000)
      filmEnd = performance.now() + end
      if (!hushed) {
        bed.gain.setTargetAtTime(0.22, t, 0.055)
        bed.gain.setTargetAtTime(0.035, t + d * 0.34, 0.026)
        bed.gain.setTargetAtTime(1, t + end / 1000 - 0.12, 0.36)
      }
      const signature = [satin, glass, tide, chimes][slot]
      const interlude = [couture, blossom, lotus, midnight][slot]
      signature(t, d)
      interlude(start, turn, coda)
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
      pluck(effects, at, 587.33, 0.129, scale ? 2.35 : 0.76)
      voice(effects, at, scale ? 1.95 : 0.55, 293.66, 0.068, 0.042)
      voice(effects, at, scale ? 2.12 : 0.47, 588.54, 0.036, 0.073)
    })
  }

  return {
    get active() { return active },
    enable() { requested = true; return wake(true) },
    retry() { if (requested && !active) return wake(true) },
    disable() { requested = false; rest() },
    suspend() { hidden = true; rest() },
    resume() { hidden = false; return wake() },
    open, stop, finale,
    hush(quiet) { setQuiet(Boolean(quiet)) },
    paper() { play(rustle) }
  }
}
