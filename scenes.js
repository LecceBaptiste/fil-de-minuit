import {showVerse} from './motion.js'
import {cues} from './timing.js'

const acts=['silhouette','crystal','breath','postscript']
// Césures des deux cartons, en nombre de mots. Les textes eux-mêmes restent chiffrés.
const cuts=[[[2,2],[2,4]],[[1],[2,2]],[[2],[2,3]],[[3,5]]]
const $=s=>document.querySelector(s)
const svg=()=>document.createElementNS('http://www.w3.org/2000/svg','path')
const texture=['drape','prisme','lagon']
export function warmSet(i){
  $('#shade').getAnimations?.().forEach(a=>a.cancel())
  $('#shade').dataset.film=i
  if(!texture[i])return
  const image=new Image()
  image.src='art/'+texture[i]+'.webp'
  image.decode?.().catch(()=>{})
}

function accents(target,count,kind) {
  const box=$(target)
  for(let n=0;n<count;n++){
    const dot=document.createElement('i')
    dot.className=kind
    dot.style.setProperty('--n',n)
    dot.style.setProperty('--s',.42+((n*13)%11)/10)
    const x=(n*31+5)%98
    dot.style.left=(kind==='starlet'&&x>=21&&x<=79?(n%2?7:91):x)+'%'
    dot.style.top=(n*19+13)%98+'%'
    box.append(dot)
  }
}

function crystal() {
  const flower=$('.corolla')
  for(let n=0;n<8;n++){
    const leaf=svg()
    leaf.setAttribute('d','M120 182C97 151 143 151 120 182Z')
    leaf.setAttribute('transform','rotate('+(45*n)+' 120 182)')
    flower.append(leaf)
  }
  accents('.rays',13,'facet')
  // Au contact de la goutte, les pétales s'éloignent du col en spirale.
  const box=$('.petals')
  for(let n=0;n<14;n++){
    const petal=document.createElement('i')
    const left=n%2?-1:1, k=Math.floor(n/2)
    const x=left*(1.16+(k*7%5)*.39), y=-1.24+k*.37
    const scale=.62+(n*7%6)*.125
    const pose=(u,v,a,r)=>'translate3d('+u+'em,'+v+'em,0) rotate('+a+'deg) rotateY('+r+'deg) scale('+scale+')'
    box.append(petal)
    petal.animate([
      {opacity:0,transform:pose(0,0,0,20)},
      {opacity:.95,offset:.29,transform:pose(x,y,n*62,10)},
      {opacity:.93,offset:.72,transform:pose(x*1.35,y+.5,n*62+93,110)},
      {opacity:0,transform:pose(x*1.7,y+1.6,n*62+165,182)}
    ],{duration:2360+k*72,delay:2430+64*k,fill:'both',easing:'cubic-bezier(.18,.48,.54,.88)'})
  }
}

function breath(){
  accents('.fireflies',14,'firefly')
  const flower=$('.lily')
  for(const angle of [-74,74,-53,53,-34,34,-17,17,0]){
    const petal=svg()
    petal.setAttribute('d','M180 160C125 130 158 89 180 49C202 89 235 130 180 160Z')
    petal.setAttribute('fill','url(#water-leaf)')
    const tilt=Math.abs(angle)
    petal.style.setProperty('--angle',angle+'deg')
    petal.style.setProperty('--length',1+tilt/160)
    petal.style.setProperty('--delay',(2.62+tilt*.003)+'s')
    flower.append(petal)
  }
  const rings=$('.rings')
  for(const start of [.18,1.26,2.65,2.85,3.47,4.2]){
    const ring=document.createElement('i')
    ring.style.animationDelay=start+'s'
    rings.append(ring)
  }
}

export function resetStage(){
  const stage=$('#interlude')
  stage.hidden=true
  stage.classList.remove('second')
  stage.removeAttribute('data-act')
  stage.removeAttribute('style')
  $('#shade').removeAttribute('data-film')
  for(const item of ['#intertitle','#stage-art','#interlude .embers'])$(item).replaceChildren()
}

// Le dernier fondu ne commence qu'une fois le film entièrement démonté.
export function fadeToGift(i){
  const shade=$('#shade')
  shade.dataset.film=i
  shade.hidden=false
  const fade=shade.animate([{opacity:1},{opacity:0}],{duration:560,easing:'ease-in-out',fill:'both'})
  fade.onfinish=()=>{
    if(fade.playState!=='finished')return
    shade.hidden=true
    shade.removeAttribute('data-film')
    fade.cancel()
  }
}

export function scene(i,part,text){
  const stage=$('#interlude')
  if(!part){
    // Même fond opaque pendant les transitions entre les messages. Ne pas
    // se contenter de l'opacité du plateau, y compris lors d'une relecture.
    const shade=$('#shade')
    shade.dataset.film=i
    shade.hidden=false
    shade.getAnimations?.().forEach(a=>a.cancel())
    $('#table').hidden=true
    $('#flight').hidden=true
    $('#flight').replaceChildren()
  }
  if(i===3 && part<2){showVerse(stage,text,part);return}
  const when=cues[i]
  const closing=i===3
  if(!part||closing){
    stage.dataset.act=acts[i]
    stage.style.setProperty('--duration',(when.at(-1)-when[part])+'ms')
    $('#stage-art').replaceChildren($('#'+acts[i]).content.cloneNode(true))
    if(i===0)accents('.glints',13,'starlet')
    if(i===1)crystal()
    if(i===2)breath()
    if(closing)$('#interlude .embers').replaceChildren()
  }
  stage.classList.toggle('second',part===1)
  stage.style.setProperty('--line-time',(when[part+1]-when[part])+'ms')
  const words=text.split(' '),title=$('#intertitle')
  title.replaceChildren()
  for(const n of [...cuts[i][closing?0:part],Infinity]){
    const line=document.createElement('span')
    line.textContent=(title.childNodes.length?' ':'')+words.splice(0,n).join(' ')
    title.append(line)
    if(!words.length)break
  }
  stage.hidden=false
}
