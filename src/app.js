import * as T from 'three'
import {icon} from './icons'
import {createGlobe,reduce} from './globe'
import {street} from './street'
import {clamp,length,along,grade,distances,rad} from './route'
import {random} from './geometry'
import map from '../data/kamakura.json'

const $=id=>document.getElementById(id)
const stage=$('stage')
const help=document.querySelector('dialog')
const place={name:'镰仓',map}
$('name').textContent=place.name
$('region').textContent='日本 · 神奈川县'
$('latin').textContent='KAMAKURA'
$('invitation').textContent='沿着夏日的坡道，走向湘南的海。'
$('distance').max=length
function error(message){
  $('error').hidden=false
  $('error').textContent=message
}
function stars(){
  const canvas=$('stars'),w=canvas.width=innerWidth*1.5,h=canvas.height=innerHeight*1.5
  const c=canvas.getContext('2d'),rnd=random(130)
  for(let i=0;i<14500;i++){
    const x=rnd()*w, y=i<4200?rnd()*h:h*(.9-.72*x/w+(rnd()+rnd()+rnd()-1.5)*.26)
    const size=(rnd()**6+.16)*(i<4200?1.55:.78)
    c.fillStyle='rgba(198,224,255,'+(i<4200?rnd()*.8:.22)+')'
    c.beginPath();c.arc(x,y,size,0,Math.PI*2);c.fill()
    if(i%521===0){
      const r=16+rnd()*28
      const glow=c.createRadialGradient(x,y,0,x,y,r)
      glow.addColorStop(0,'#a2d4ffac');glow.addColorStop(.1,'#5396ff44');glow.addColorStop(1,'#529fff00')
      c.fillStyle=glow;c.fillRect(x-r,y-r,2*r,2*r)
      c.fillStyle='#effaffba'
      c.fillRect(x-6,y-.51,12,1);c.fillRect(x-.51,y-6,1,12)
    }
  }
}
function start(){
  const renderer=new T.WebGLRenderer({canvas:stage,alpha:true,antialias:true,powerPreference:'high-performance'})
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  renderer.setClearColor(0,0)
  function resize(){
    renderer.setPixelRatio(Math.min(1.65,devicePixelRatio,Math.sqrt(2400000/(innerWidth*innerHeight))))
    renderer.setSize(innerWidth,innerHeight,false)
    stars()
  }
  resize()
  let mode='earth',world,meters=0,yaw=0,pitch=0,clay=false,clock=0
  const keys=new Set()
  let pointerDir=0, pointerStart=0, previous=0
  const globe=createGlobe(renderer,[place],()=>globe.focus(0))
  globe.focus(0,false)
  addEventListener('resize',()=>{resize();if(mode==='earth')globe.render()})
  const reset=()=>{yaw=-5; pitch=-.09}
  const displayMode=()=>{
    $('world').hidden=mode!=='earth'
    $('style').hidden=$('street').hidden=mode!=='street'
    stage.ariaLabel=mode==='street'?'拖动环看镰仓':'拖动探索地球'
    $('flight').style.opacity=0
  }
  const stop=()=>{keys.clear();pointerDir=0}
  function enter(){
    if(mode!=='earth')return
    mode='enter'
    displayMode()
    stop()
    reset()
    meters=0
    clock=0
    const earth=globe.fly()
    const begin=performance.now()
    function step(now){
      if(mode!=='enter')return
      const t=reduce()?1:clamp((now-begin)/3300,0,1)
      if(t<.46) earth(t/.46)
      else{
        if(!world)world=street(renderer)
        globe.active=false
        $('space').hidden=true
        const f=(1-t)/.54
        world.draw(meters,yaw,pitch,clock,f*f*(3-2*f))
      }
      $('flight').style.opacity=clamp(1.15-Math.abs(t-.46)*7,0,1)
      if(t<1)requestAnimationFrame(step)
      else{
        mode='street'
        displayMode()
        previous=performance.now()
        requestAnimationFrame(loop)
      }
    }
    requestAnimationFrame(step)
  }
  function exit(){
    if(mode==='earth')return
    mode='earth'
    stop()
    $('space').hidden=false
    globe.active=true
    globe.focus(0,false)
    displayMode()
    $('enter').focus({preventScroll:true})
  }
  function toggleStyle(){
    if(mode!=='street')return
    clay=!clay
    world.style(clay)
    $('style').textContent=clay?'切换夏日':'切换白模'
  }
  function move(delta){meters=clamp(meters+delta,0,length)}
  function loop(now){
    if(mode!=='street')return
    const dt=clamp((now-previous)/1000,0,.075)
    previous=now
    const has=(a,b)=>Number(keys.has(a)||keys.has(b))
    if(!help.open) {
      clock+=dt
      move((pointerDir||has('KeyW','ArrowUp')-has('KeyS','ArrowDown'))*dt*5)
      yaw+=(has('KeyD','ArrowRight')-has('KeyA','ArrowLeft'))*dt*87
    }
    const j=distances.reduce((n,d,i)=>Math.abs(meters-d)<Math.abs(meters-distances[n])?i:n,0)
    $('placeName').textContent='镰仓  /  KAMAKURA'
    $('viewName').textContent=['日坂','坡道上段','沿海下坡','电车小径','道口前'][j]
    const alt=grade(along(meters)[1])
    $('viewCount').textContent='海拔 '+alt.toFixed(1)+' m  ·  朝向 '+Math.round(((180+yaw)%360+360)%360)%360+'°'
    $('distance').value=meters
    $('meter').textContent=meters.toFixed(1)+' / '+length.toFixed(1)+' m'
    $('prev').disabled=meters<=0
    $('next').disabled=meters>=length
    world.draw(meters,yaw,pitch,clock)
    requestAnimationFrame(loop)
  }
  function zoom(scale){
    const factor=globe.zoom(scale)
    if(factor>=2.79 && scale>1)enter()
  }
  $('plus').onclick=()=>zoom(1.42)
  $('minus').onclick=()=>zoom(.74)
  $('center').onclick=()=>globe.focus(0)
  $('enter').onclick=enter
  $('back').onclick=exit
  $('face').onclick=reset
  $('style').onclick=toggleStyle
  $('distance').oninput=e=>{meters=Number(e.target.value)}
  for(const [id,dir] of [['prev',-1],['next',1]]){
    const el=$(id)
    el.onpointerdown=e=>{
      if(e.button!==0)return
      el.setPointerCapture(e.pointerId)
      pointerDir=dir;pointerStart=meters
    }
    el.onpointerup=()=>{
      if(pointerDir===dir&&Math.abs(pointerStart-meters)<1.7) meters=clamp(pointerStart+dir*1.7,0,length)
      pointerDir=0
    }
    el.onpointercancel=el.onlostpointercapture=()=>{pointerDir=0}
    el.onclick=e=>{if(e.detail===0)move(dir*1.7)}
  }
  const touches=new Map()
  const spread=()=>{
    const [a,b]=[...touches.values()]
    return Math.hypot(a.x-b.x,a.y-b.y)
  }
  stage.onpointerdown=e=>{
    stage.setPointerCapture(e.pointerId)
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY})
  }
  stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=e=>touches.delete(e.pointerId)
  stage.onpointermove=e=>{
    const p=touches.get(e.pointerId)
    if(!p)return
    const dx=e.clientX-p.x,dy=e.clientY-p.y
    const before=touches.size===2?spread():0
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY})
    if(mode==='earth'){
      if(before) zoom(clamp(spread()/before,.8,1.25))
      else globe.drag(dx,dy)
    }else if(mode==='street'){
      yaw-=dx*.22
      pitch=clamp(pitch+dy*.0034,-1.21,1.25)
    }
  }
  stage.onwheel=e=>{
    e.preventDefault()
    if(mode==='earth')zoom(Math.exp(-clamp(e.deltaY,-200,200)*.0026))
    else if(mode==='street')move(-clamp(e.deltaY,-200,200)*.018)
  }
  addEventListener('keydown',e=>{
    if(help.open || e.ctrlKey || e.metaKey || e.altKey)return
    if(e.code==='Escape')exit()
    if(e.code==='Enter'&&mode==='earth'&&e.target===document.body)enter()
    if(mode!=='street')return
    if(e.code==='KeyR')reset()
    if(e.code==='KeyB'&&!e.repeat)toggleStyle()
    if(e.target=== $('distance')&&e.key.startsWith('Arrow'))e.preventDefault()
    keys.add(e.code)
  })
  addEventListener('keyup',e=>keys.delete(e.code))
  addEventListener('blur',stop)
  $('help').onclick=()=>{stop();help.showModal()}
  $('close').onclick=()=>help.close()
  if(!document.fullscreenEnabled)$('full').hidden=true
  $('full').onclick=async()=>{
    if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }
  document.onfullscreenchange=()=>{
    icon($('full'),document.fullscreenElement?'exit':'full')
    $('full').ariaLabel=$('full').title=document.fullscreenElement?'退出全屏':'全屏'
  }
}
if(!stage.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance'})){
  error('本演示需要 WebGL 2。请使用支持硬件加速的现代浏览器。')
} else start()
