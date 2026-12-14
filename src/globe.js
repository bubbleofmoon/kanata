import * as T from 'three'
import earth from '../assets/earth.webp'

const rad = Math.PI / 180
const mix = T.MathUtils.lerp
const ease = t => t*t*(3-2*t)
const clamp = T.MathUtils.clamp
export const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches

function place([lon, lat]) {
  const a = lat*rad, b = lon*rad
  return new T.Vector3(Math.sin(b)*Math.cos(a), Math.sin(a), Math.cos(b)*Math.cos(a))
}

// Orthographic projection makes HTML pins follow the mesh even during a flight.
export function createGlobe(renderer, destinations, choose) {
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-1,1,1,-1,0.01,100)
  camera.position.z = 40
  const body = new T.Group()
  const texture = new T.TextureLoader().load(earth, () => render())
  texture.anisotropy = 4
  const globe = new T.Mesh(new T.SphereGeometry(1,192,128), new T.ShaderMaterial({
    uniforms: { surface: { value: texture } },
    vertexShader: `
      varying vec2 st;
      varying vec3 n;
      void main() {
        st=uv; n=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D surface;
      varying vec2 st;
      varying vec3 n;
      void main() {
        vec3 N=normalize(n);
        vec3 color=texture2D(surface,st).rgb;
        float sun=dot(N,normalize(vec3(.52,.62,.66)));
        float sky=pow(max(0.,1.-N.z),2.6);
        float light=smoothstep(-.31,.63,sun);
        color*=mix(vec3(.048,.095,.24),vec3(1.05,1.07,1.06),light);
        color+=vec3(.02,.045,.11)*(1.-light);
        color=mix(color,vec3(.05,.37,.98),sky*.75);
        color+=pow(1.-max(0.,N.z),6.)*vec3(.64,.83,.98)*(.32+.68*light);
        color+=sky*vec3(.11,.4,.68)*light;
        gl_FragColor=vec4(color,1.);
      }`
  }))
  globe.rotation.y = -Math.PI/2
  body.add(globe)
  scene.add(body)
  const halo = document.querySelector('#halo')
  const pins = destinations.map((d,i) => {
    const element = document.createElement('button')
    element.className = 'pin'
    element.ariaLabel = '定位' + d.name
    element.innerHTML = '<i></i><span>' + d.name + '</span>'
    element.onclick = () => choose(i)
    document.querySelector('#pins').append(element)
    return { point: place(d.map.path[0]), element }
  })
  let pose = {lon:120,lat:19,zoom:1}, current = 0, motion = 0
  let active = true
  function render(flight=0) {
    if (!active) return
    const w=innerWidth, h=innerHeight, portrait=w/h < .92
    const r=portrait ? Math.min(w*.445,h*.237) : Math.min(w*.294,h*.418)
    const x=mix(portrait ? w*.5 : w*.655,w/2,flight)
    const y=mix(portrait ? h*.325 : h*.487,h/2,flight)
    const size=r*pose.zoom
    camera.left=-x/r
    camera.right=(w-x)/r
    camera.top=y/r
    camera.bottom=(y-h)/r
    camera.updateProjectionMatrix()
    body.rotation.set(pose.lat*rad,-pose.lon*rad,0,'XYZ')
    body.scale.setScalar(pose.zoom)
    halo.style.transform='translate('+x+'px,'+y+'px) scale('+size/500+')'
    for (const [i,{point, element}] of pins.entries()) {
      const p=point.clone().applyQuaternion(body.quaternion)
      const px=x+p.x*size, py=y-p.y*size
      element.hidden=p.z < .055 || px<0 || px>w || py<0 || py>h
      element.style.transform='translate('+px+'px,'+py+'px)'
      element.classList.toggle('selected',current===i)
    }
    renderer.render(scene,camera)
  }
  function target(i) {
    const [lon,lat]=destinations[i].map.path[0]
    return {lon,lat}
  }
  function tween(next,ms) {
    const start=performance.now(), prev={...pose}, id=++motion
    const delta=T.MathUtils.euclideanModulo(next.lon-prev.lon+180,360)-180
    function tick(now) {
      if (id!==motion) return
      const t=reduce()?1:clamp((now-start)/ms,0,1), a=ease(t)
      pose={lon:prev.lon+delta*a,lat:mix(prev.lat,next.lat,a),zoom:mix(prev.zoom,next.zoom,a)}
      render()
      if (t<1) requestAnimationFrame(tick)
    }
    tick(start)
  }
  function focus(i,animate=true) {
    current=i
    const {lon,lat}=target(i)
    const next={lon:lon-15,lat:lat-15,zoom:1}
    if (animate) tween(next,980)
    else { ++motion; pose=next; render() }
  }
  function fly() {
    ++motion
    const from={...pose}, dest=target(current)
    const delta=T.MathUtils.euclideanModulo(dest.lon-from.lon+180,360)-180
    return t=>{
      const a=ease(Math.min(1,t*1.65))
      pose={lon:from.lon+delta*a,lat:mix(from.lat,dest.lat,a),zoom:from.zoom*Math.pow(22/from.zoom,t*t)}
      render(a)
    }
  }
  return {
    focus, fly, render,
    set active(value) { active=value },
    drag(dx,dy) {
      ++motion
      const k=130/Math.min(innerWidth,innerHeight)/pose.zoom
      pose.lon-=dx*k
      pose.lat=clamp(pose.lat+dy*k,-88,88)
      render()
    },
    zoom(factor) {
      ++motion
      pose.zoom=clamp(pose.zoom*factor,.67,2.8)
      render()
      return pose.zoom
    }
  }
}
