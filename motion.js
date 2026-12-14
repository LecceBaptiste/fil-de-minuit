import {cues} from './timing.js'

const node = (parent, css) => {
  const item = document.createElement('div')
  item.className = css
  parent.append(item)
  return item
}
const px = v => v + 'px'
const center = r => [r.x + r.width / 2, r.y + r.height / 2]
export const durations = [1850,2250,2350,2550]
export const revealAt = cues.map(points=>points[0])
const edge = .395

// La césure et la hiérarchie sont propres à chaque intertitre. Les textes
// viennent du catalogue déchiffré, un seul est présent à la fois.
export function showVerse(stage, text, part) {
  const title=stage.querySelector('#intertitle')
  const words=text.split(' ')
  const mark=words.pop()
  const first=words.splice(0,2).join(' ')
  const middle=part?words.splice(0,2).join(' '):null
  title.replaceChildren()
  for (const [style,value] of [['lead',first],['bridge',middle],['promise',words.join(' ')],['jewel',mark]]) {
    if(!value)continue
    const line=document.createElement('span')
    line.className=style
    line.textContent=(style==='lead'?'':' ')+value
    title.append(line)
  }
  stage.classList.toggle('second',part===1)
  if(!part) {
    const sky=stage.querySelector('.embers')
    for(let i=0;i<32;i++){
      const spark=node(sky,'spark')
      // Laisser le centre libre pour la lecture.
      const x=(i*37)%101
      const y=x>11&&x<89 ? 7+(i*13)%21+(i%2)*52 : 15+(i*23)%74
      const size=i%7===0?5:1+i%3
      Object.assign(spark.style,{left:x+'%',top:y+'%',width:px(size),height:px(size),
        animationDelay:-(i*17%35)/10+'s',animationDuration:(2.6+i%5*.42)+'s'})
    }
    stage.hidden=false
  }
}

export function canFly() {
  return typeof Element.prototype.animate === 'function' && CSS.supports('transform-style','preserve-3d') &&
    CSS.supports('backface-visibility','hidden') && CSS.supports('transform','perspective(1000px) rotateY(180deg)')
}

// À l'aller, le dos pivote vers le centre de la scène, sans aucun recto.
// Au retour seulement, la photographie repart de la fiche vers le plateau.
function openingBox(){
  const top=document.querySelector('header').getBoundingClientRect().bottom
  const width=Math.min(innerWidth*.67,(innerHeight-top)*.44,396)
  const height=width*1.4
  return {x:(innerWidth-width)/2,y:(top+innerHeight-height)/2,width,height}
}
function position(travel,box){
  Object.assign(travel.style,{left:px(box.x),top:px(box.y),width:px(box.width),height:px(box.height)})
}
export function refit(){
  const travel=document.querySelector('#flight .travel')
  if(travel)position(travel,openingBox())
}
export function fly({layer, shade, card, frame, returning=false, end=openingBox(), index=0, years=['','']}) {
  const start = card.getBoundingClientRect()
  const [sx,sy] = center(start)
  const [ex,ey] = center(end)
  const dx = sx-ex, dy = sy-ey
  const w = end.width, h = end.height
  const rx = start.width / w, ry = start.height / h
  const sign = dx < 0 ? 1 : -1
  const total = durations[index]
  const duration = returning ? 490 : revealAt[index]
  const animate = (element,frames,ms,delay=0,easing='linear') =>
    element.animate(frames,{duration:ms,delay,easing,fill:'both'})
  layer.replaceChildren()
  layer.hidden = shade.hidden = false
  const travel = node(layer,'travel')
  position(travel,end)
  const spin = node(travel,'spin')
  // Une transformation complète par face, sans aplatissement d’un ancêtre 3D.
  // Les coordonnées de chaque pose sont échantillonnées sur la même courbe.
  const transform = (x,y,z,u,v,tilt,angle,offset) => {
    return 'translate3d('+px(x)+','+px(y)+','+px(z)+') perspective('+px(1150-z)+
      ') scale('+u+','+v+') rotateZ('+tilt*sign+'deg) rotateY('+angle+'deg) translateZ('+px(offset)+')'
  }
  if (returning) {
    // Le passe-partout rejoint le format du jeu, la photo garde ses proportions.
    const face=frame.cloneNode(true)
    face.removeAttribute('id')
    face.querySelector('img').alt=''
    spin.append(face)
    face.classList.add('tucked')
    const cover=Array.from({length:13},(_,i)=>{
      const t=i/12, u=1+(rx-1)*t, v=1+(ry-1)*t
      return {offset:t,transform:'scale('+Math.min(1,v/u)+','+Math.min(1,u/v)+')'}
    })
    animate(face.querySelector('img'),cover,duration,0,'cubic-bezier(.26,.65,.25,1)')
    animate(face,[{transform:transform(0,0,0,1,1,0,0,0)},{transform:transform(dx,dy,0,rx,ry,0,0,0)}],
      duration,0,'cubic-bezier(.26,.65,.25,1)')
    animate(shade,[{opacity:1},{opacity:0}],duration)
    return duration
  }
  const back=card.querySelector('.back').cloneNode(true)
  back.querySelector('.glint')?.remove()
  spin.append(back)
  for(let i=0;i<2;i++) {
    const side=node(spin,'side')
    Object.assign(side.style,{width:'3px',marginLeft:'-1.5px'})
  }
  // Temps relatif, distance restante, profondeur, échelles, inclinaison et angle.
  // Après le passage sur la tranche, seule la trajectoire des reflets continue.
  const lift = [1.35,1.28,1.19,1.30][index]
  const peak = [1.033,1.025,1.017,1.048][index]
  const a = Math.min(1.02,Math.max(.814,ry*lift+.06))
  const b = Math.max(.87,a+.02)
  const keys = [
    [0,1,0,rx,ry,0,0],
    [.038,.993,4,rx*.986,ry*.986,-.16,1.8],
    [.216,[.54,.59,.65,.56][index],90,rx*lift,ry*lift,[-3.3,-4.8,2.1,-1.35][index],[40,36,31,34][index]],
    [.344,.19,166,a*rx/ry,a,-1.7,[79,77,74,78][index]],
    [edge,.105,185,b,b,-1,90],
    [.435,.048,201,Math.max(.93,b),Math.max(.93,b),-.33,[114,110,106,120][index]],
    [.527,.003,228,1.012,1.012,.58,159],
    [.590,0,235,peak,peak,.69,172],
    [.665,0,129,1.008,1.008,.08,179.6],
    [.720,0,0,1,1,0,180]
  ].map(([t,d,z,u,v,tilt,angle])=>{
    const arc=t>=.590 ? 0 : Math.sin(t/.590*Math.PI)**2
    const x=dx*d+sign*arc*[0,-.076,.034,0][index]*w
    const y=dy*d-arc*[0,.092,.057,.024][index]*h
    return [t*total,x,y,z,u,v,tilt,angle]
  })
  const settle=keys.at(-1)[0]
  const poses=[]
  for(let ms=0;ms<settle;ms+=15) poses.push([ms,...sample(keys,ms).slice(1)])
  poses.push(keys.at(-1))
  function track(element,angleOffset,distance) {
    animate(element,poses.map(([ms,x,y,z,u,v,tilt,angle])=>({
      offset:ms/settle,transform:transform(x,y,z,u,v,tilt,sign*angle+angleOffset,distance)
    })),settle)
  }
  track(back,0,1)
  spin.querySelectorAll('.side').forEach((side,i)=>{
    track(side,i?90:-90,w/2-.55)
    animate(side,[{opacity:0},{opacity:0,offset:.46},{opacity:1,offset:.53},
      {opacity:1,offset:.55},{opacity:0,offset:.61},{opacity:0}],settle)
  })
  // Le trait de lumière prend le relais du dos. Le décor est continu jusque
  // sous les fondus des intertitres, indépendamment de la cadence de rendu.
  animate(back,[{opacity:1},{opacity:1,offset:.97},{opacity:0}],edge*total)
  animate(shade,[{opacity:0},{opacity:0,offset:.31},{opacity:.72,offset:.65},{opacity:1}],duration)
  const [,offsetX,offsetY]=sample(keys,edge*total)
  const x=ex+offsetX,y=ey+offsetY
  const touch=axis=> {
    const n=parseFloat(card.style.getPropertyValue('--'+axis))
    return Number.isFinite(n) ? n/100 : .5
  }
  const pointer=[start.x+touch('x')*start.width,start.y+touch('y')*start.height]
  function place(css,cx,cy,width,height=width,above=false) {
    const item=node(layer,css)
    if (!above) layer.insertBefore(item,travel)
    Object.assign(item.style,{left:px(cx-width/2),top:px(cy-height/2),width:px(width),height:px(height)})
    return item
  }
  // Chaque effet est borné par l’arrivée du titre. Aucune minuterie secondaire.
  const cue=(el,from,to,frames,easing)=>animate(el,frames,(to-from)*total,from*total,easing)
  const halo=place('halo aura-'+index,x,y,w*2,h*1.58)
  cue(halo,.24,duration/total,[{opacity:0,transform:'scale(.42)'},{opacity:.87,offset:.23},
    {opacity:0,transform:'scale(1.36)'}])
  const flare=place('flare',x,y,2,h*1.04,true)
  cue(flare,.335,.446,[{opacity:0,transform:'scaleY(.5)'},{opacity:1,offset:.55},
    {opacity:0,transform:'scaleY(1.12)'}])
  const glow=node(back,'foil-pass')
  cue(glow,.035,.37,[{opacity:0,transform:'translateX(-84%)'},{opacity:.7,offset:.5},
    {opacity:0,transform:'translateX(84%)'}],'ease-in-out')
  const decorate=[satin,amber,ripple,dial][index]
  decorate({place,cue,x,y,w,h,ex,ey,pointer,years,poses,total})
  return duration
}

// Interpolation cubique, tangente nulle à chaque changement de sens.
function sample(keys,time) {
  const j=keys.findIndex(row=>row[0]>=time)
  if(!j)return keys[0]
  const a=keys[j-1], b=keys[j], before=keys[j-2]||a, after=keys[j+1]||b
  const length=b[0]-a[0], t=(time-a[0])/length
  return a.map((v,k)=>{
    const m0=(v-before[k])*(b[k]-v)>0 ? length*(b[k]-before[k])/(b[0]-before[0]) : 0
    const m1=(after[k]-b[k])*(b[k]-v)>0 ? length*(after[k]-v)/(after[0]-a[0]) : 0
    return v+(b[k]-v)*t*t*(3-2*t)+m0*t*(1-t)*(1-t)-m1*t*t*(1-t)
  })
}

const drift=(dx,dy,scale=1,angle=0)=>'translate('+px(dx)+','+px(dy)+') rotate('+angle+'deg) scale('+scale+')'

function satin({place,cue,x,y,w,h,ex,ey}) {
  for(const sign of [-1,1]) {
    const width=Math.min(w*.55,200)
    const band=place('satin',x,y,width,Math.min(innerHeight*2.1,h*4))
    cue(band,.355,.726,[
      {opacity:0,transform:'translateX(0) rotate(0) scaleX(.01)'},
      {opacity:.85,offset:.26,transform:'translateX('+px(sign*w*.36)+') rotate('+sign*9+'deg) scaleX(.55)'},
      {opacity:0,transform:'translateX('+px(sign*(w*.95+90))+') rotate('+sign*20+'deg) scaleX(1.32)'}
    ],'cubic-bezier(.27,.49,.35,.98)')
  }
  const rim=place('flare',ex+w/2,ey-h/3,2,h/3,true)
  cue(rim,.56,.742,[{opacity:0,transform:'translateY(0)'},{opacity:.9,offset:.45},
    {opacity:0,transform:'translateY(200%)'}])
  for(let i=0;i<18;i++) {
    const dy=(Math.random()-.5)*h*.88
    const sign=i%2===0 ? -1 : 1
    const fleck=place('dust',x,y+dy,1+Math.random()*2)
    fleck.style.animation='none'
    cue(fleck,.36+Math.random()*.056,.615+Math.random()*.12,[
      {opacity:0,transform:drift(0,0)},{opacity:1,offset:.24},
      {opacity:0,transform:drift((w*.55+Math.random()*90)*sign,dy*.27-28)}
    ],'ease-out')
  }
}

function amber({place,cue,x,y,w,h,ex,ey}) {
  const size=Math.max(24,Math.min(49,w*.16))
  const lens=place('cut-glass',x,y,size,size*1.13,true)
  cue(lens,.278,.449,[
    {opacity:0,transform:drift(0,-h*.43,.08)},
    {opacity:.94,transform:drift(0,-h*.08,.85),offset:.57},
    {opacity:1,transform:drift(0,0,1.1),offset:.7},
    {opacity:0,transform:drift(0,h*.27,.06)}
  ])
  const base=ey+h/2+17
  for(const d of [-1,0,1]){
    const bead=place('cut-glass',x,y,size*.55)
    const dx=d*w*.62
    const dy=base-y
    cue(bead,.392,.659+Math.abs(d)*.036,[
      {opacity:0,transform:drift(0,0,.2)},
      {opacity:1,offset:.15,transform:drift(dx*.67,-h*.09,.95)},
      {opacity:1,offset:.44,transform:drift(dx,dy*.38,.7)},
      {opacity:.96,offset:.76,transform:drift(dx*.85,dy,.42)},
      {opacity:0,transform:drift(ex-x+d*14,dy,0)}
    ])
  }
  const stem=place('liquid-gold',ex,base,w*.55,1.5)
  cue(stem,.565,.744,[{opacity:0,transform:'scaleX(.1)'},{opacity:1,offset:.42,transform:'scaleX(1)'},
    {opacity:0,transform:'scaleX(.04)'}])
  const petal=place('petal',ex+w*.54,ey,size*.87,size*1.09)
  cue(petal,.33,.735,[
    {opacity:0,transform:drift(-w*.21,-h*.52,.5,-65)},
    {opacity:.92,offset:.32,transform:drift(w*.048,-h*.21,1,-11)},
    {opacity:.78,offset:.68,transform:drift(-w*.018,h*.14,.83,97)},
    {opacity:0,transform:drift(w*.14,h*.36,.44,172)}
  ])
  for(const d of [-1,1]){
    const prism=place('prism',ex+d*w*.51,ey,w*.42,h*.79)
    cue(prism,.418,.69,[{opacity:0,transform:drift(-w*.4*d,0,.5,-18*d)},
      {opacity:.8,transform:drift(0,0,1,-8*d),offset:.45},
      {opacity:0,transform:drift(w*.16*d,0,1.14,8*d)}])
  }
}

function ripple({place,cue,w,h,ex,ey,pointer}) {
  const span=Math.min(760,Math.max(w,h)*1.6)
  for(const t of [.014,.107]) {
    const wave=place('wavelet',...pointer,span,span*.81)
    cue(wave,t,t+.56,[
      {opacity:0,transform:'scale(.012)'},
      {opacity:.92,offset:.21,transform:'scale(.35)'},
      {opacity:.57,offset:.56,transform:'scale(.72)'},
      {opacity:0,transform:'scale(1)'}
    ])
  }
  for(const d of [-1,1]) {
    for(let i=0;i<3;i++) {
      const veil=place('mist',ex,ey+h*(.29-i*.2),w*.61,h*.92)
      cue(veil,.35+i*.038,.657+i*.042,[
        {opacity:0,transform:drift(0,h*.04,.29,0)},
        {opacity:.68,offset:.46,transform:drift(d*w*.52,-h*.064,1,d*14)},
        {opacity:0,transform:drift(d*w*.81,-h*.29,1.38,d*-9)}
      ],'ease-out')
    }
    const current=place('current',ex,ey,w*.54,h*.93)
    cue(current,.413,.72,[{opacity:0,transform:drift(0,0,.7,d*14)},
      {opacity:.63,offset:.51,transform:drift(d*w*.31,0,1,d*7)},
      {opacity:0,transform:drift(d*w*.61,-h*.09,1.1,d*-9)}])
  }
}

function dial({place,cue,x,y,w,h,ex,ey,poses,total,years}) {
  const size=Math.min(w*1.48,innerWidth*.96)
  const ring=place('clock-rim',ex,ey,size)
  const hands=place('clock-center',ex,ey,size,size,true)
  const poseFrames=poses.map(([ms,dx,dy])=>({offset:ms/poses.at(-1)[0],transform:drift(dx,dy)}))
  for(const target of [ring,hands]) cue(target,0,poses.at(-1)[0]/total,poseFrames)
  const marks=node(ring,'ticks')
  cue(marks,.073,.636,[
    {opacity:0,transform:'rotate(-19deg) scale(.5)'},
    {opacity:1,transform:'rotate(0) scale(1)',offset:.52},
    {opacity:.91,transform:'scale(1)',offset:.595},
    {opacity:0,transform:'scale(1.28)'}
  ])
  cue(hands,.103,edge,[{opacity:0},{opacity:.92,offset:.19},{opacity:1,offset:.97},{opacity:0}])
  for(const [type,degree] of [['short-hand',-6],['long-hand',-73]]){
    const hand=node(hands,type)
    cue(hand,.105,edge,[
      {transform:'rotate('+degree+'deg)'},
      {transform:'rotate('+degree*.41+'deg)',offset:.47},
      {transform:'rotate(0deg)'}
    ],'cubic-bezier(.21,.52,.49,.99)')
  }
  const star=place('polar-star',x,y-size*.47,size*.243)
  cue(star,.344,.556,[{opacity:0,transform:'scale(.1) rotate(-12deg)'},{opacity:1,offset:.25},
    {opacity:0,transform:'scale(1.62) rotate(20deg)'}])
  for(const d of [-1,1]) {
    const cx=ex+d*(w/2+Math.min(51,Math.max(18,ex-w/2)*.49))
    const cy=ey+h*(d===1 ? -.23 : .12)
    const delay=d===1 ? .395 : .455
    const span=Math.min(230,w*.72)
    const glow=place('starfall',cx,cy,span)
    cue(glow,delay,delay+.31,[{opacity:0,transform:'scale(.02)'},{opacity:1,offset:.28},
      {opacity:.74,offset:.58},{opacity:0,transform:'scale(1.28)'}],'ease-out')
    const windowLight=place('lantern',cx,ey+h*.37,18,24)
    cue(windowLight,delay+.094,.864,[{opacity:0},{opacity:.67,offset:.23},{opacity:.78,offset:.64},{opacity:0}])
  }
  if(!years?.[0]||!years?.[1])return
  const band=place('turn-year',ex,ey,Math.min(292,innerWidth*.83),82)
  const old=String(years[0]), next=String(years[1])
  let pivot=0
  while(pivot<old.length && old[pivot]===next[pivot])pivot++
  node(band,'common').textContent=old.slice(0,pivot)
  const roll=node(band,'turn-digit')
  const before=node(roll,'previous')
  before.textContent=old.slice(pivot)
  const after=node(roll,'next')
  after.textContent=next.slice(pivot)
  cue(band,.624,.884,[
    {opacity:0,transform:drift(0,9,.93)},
    {opacity:1,offset:.21,transform:drift(0,0)},
    {opacity:1,offset:.79,transform:drift(0,0)},
    {opacity:0,transform:drift(0,-8,1.03)}
  ])
  for(const [digit,from,to] of [[before,0,-1],[after,1,0]]){
    cue(digit,.703,.786,[{transform:'translateY('+from*100+'%)'},{transform:'translateY('+to*100+'%)'}],
      'cubic-bezier(.5,0,.25,1)')
  }
}
