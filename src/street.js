import * as T from 'three'
import {along,grade,rad,mix} from './route'
import {architecture,land} from './architecture'
import {garden,crossing,train} from './details'
import {batch} from './geometry'
import {environment} from './sky'

export function street(renderer){
  const scene=new T.Scene()
  const camera=new T.PerspectiveCamera(61,1,.08,2400)
  const g=batch()
  land(g)
  architecture(g)
  crossing(g)
  // Distant island. Artistic silhouette and lighthouse only.
  for(let i=0;i<44;i++){
    const t=i/43
    const h=4+Math.sin(t*Math.PI)*29+Math.sin(t*16)*3
    g.rod([-400+t*230,0,510],[-400+t*230,h,510],35,0x52848a,9,12)
  }
  g.rod([-284,27,510],[-284,56,510],2.6,0xfff5ec)
  g.rod([-284,51,510],[-284,56,510],4,0x51647a)
  const hemi=new T.HemisphereLight(0xb5d7ff,0xffe4d8,1.82)
  const sun=new T.DirectionalLight(0xfff1ce,2.65)
  sun.position.set(-32,92,-7)
  sun.target.position.set(0,0,-43)
  sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-74,right:74,top:74,bottom:-74,near:1,far:220})
  sun.shadow.mapSize.set(2048,2048)
  sun.shadow.normalBias=.026
  sun.shadow.bias=-.0014
  scene.add(sun,sun.target,hemi)
  const ramp=new T.DataTexture(new Uint8Array([40,112,185,235,255]),5,1,T.RedFormat)
  ramp.minFilter=ramp.magFilter=T.NearestFilter
  ramp.needsUpdate=true
  const paint=new T.MeshToonMaterial({vertexColors:true,side:T.DoubleSide,gradientMap:ramp})
  const leaves=new T.MeshToonMaterial({gradientMap:ramp})
  const white=new T.MeshLambertMaterial({color:0xf2eee5,side:T.DoubleSide,flatShading:true})
  const foliage=garden(g,leaves)
  const city=g.build(paint)
  const car=train(paint)
  const env=environment(scene)
  for(const mat of [leaves,paint]) {
    mat.onBeforeCompile=shader=>{
      shader.uniforms.paper=env.uniforms.noiseMap
      shader.vertexShader='varying vec3 brush;\n'+shader.vertexShader.replace('#include <project_vertex>',
       '#include <project_vertex>\nbrush=(modelMatrix*'+(mat===leaves?'instanceMatrix*':'')+'vec4(transformed,1.)).xyz;')
      shader.fragmentShader='uniform sampler2D paper; varying vec3 brush;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 uv1=brush.xz+brush.y*vec2(.51,.73);
        float a=texture2D(paper,uv1*.066).r;
        float b=texture2D(paper,uv1*.14).r;
        float c=texture2D(paper,uv1*.009).r;
        float d=texture2D(paper,uv1*.48).r;
        ${mat===leaves?`
          float clusters=a*.47+b*.25+c*.28;
          diffuseColor.rgb*=vec3(.7,.84,.95)+.26*step(.44,clusters)+vec3(.44,.38,.19)*step(.65,clusters)
            +.17*(d-.5)-.19*step(clusters,.32);
        `:`
          diffuseColor.rgb*=1.+(a+b+c+d-2.)*.11;
        `}`)
    }
    mat.customProgramCacheKey=()=>mat===leaves?'leaf':'solid'
  }
  const blueFog=new T.FogExp2(0x9cd9ff,.0021)
  const greyFog=new T.FogExp2(0xd5dbe6,.0037)
  scene.add(city,foliage,car)
  const trees=foliage.instanceColor
  function style(clay) {
    scene.background=clay?new T.Color(0xc1d0df):null
    scene.fog=clay?greyFog:blueFog
    env.sky.visible=!clay
    env.uniforms.clay.value=clay
    foliage.material=clay?white:leaves
    foliage.instanceColor=clay?null:trees
    city.material=car.material=clay?white:paint
    sun.shadow.needsUpdate=true
  }
  style(false)
  car.castShadow=false
  sun.shadow.autoUpdate=false
  function draw(position,yaw,pitch,seconds,flight=0){
    const [x,z]=along(position)
    camera.aspect=innerWidth/innerHeight
    camera.fov=mix(camera.aspect<1?78:56,Math.min(56,72/camera.aspect),flight)
    camera.updateProjectionMatrix()
    const h=grade(z)+1.64
    camera.position.set(mix(x,-19,flight),mix(h,92,flight),mix(z,-104,flight))
    camera.rotation.set(mix(pitch,-.94,flight),Math.PI-mix(yaw,12,flight)*rad,0,'YXZ')
    env.sky.position.copy(camera.position)
    env.uniforms.time.value=seconds
    const offset=((seconds*8+51)%164)-82
    car.position.set(offset,10.48,offset*.155)
    renderer.render(scene,camera)
  }
  return {draw,style}
}
