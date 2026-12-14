import * as T from 'three'
import {random} from './geometry'

// Layered noise, sampled with the world-space direction so turning never slides the sky.
const noise=`
  uniform sampler2D noiseMap;
  float n(vec2 p){return texture2D(noiseMap,p/256.).r;}
  float fbm(vec2 p){
    float f=0.;
    float a=.54;
    for(int i=0;i<6;i++){
      f+=n(p)*a;
      p=mat2(1.77,1.08,-1.08,1.77)*p+vec2(12.4,4.2);
      a*=.49;
    }
    return f;
  }
`
const vertexShader=`
  varying vec3 world;
  void main(){
    vec4 pos=modelMatrix*vec4(position,1.);
    world=pos.xyz;
    gl_Position=projectionMatrix*viewMatrix*pos;
  }`
export function environment(scene){
  const randomN=random(533)
  const tex=new T.DataTexture(Uint8Array.from({length:256*256},()=>randomN()*256),256,256,T.RedFormat)
  tex.magFilter=tex.minFilter=T.LinearFilter
  tex.wrapT=tex.wrapS=T.RepeatWrapping
  tex.needsUpdate=true
  const uniforms={noiseMap:{value:tex},time:{value:0},clay:{value:false}}
  const sky=new T.Mesh(new T.SphereGeometry(1600,64,32),new T.ShaderMaterial({
    uniforms,side:T.BackSide,depthWrite:false,vertexShader,
    fragmentShader:noise+`
      varying vec3 world;
      void main(){
        vec3 d=normalize(world-cameraPosition);
        float h=max(d.y,0.);
        vec3 sky=mix(vec3(.77,.93,1.),vec3(.03,.48,.95),smoothstep(0.,.48,h));
        sky=mix(sky,vec3(.037,.213,.69),smoothstep(.28,1.,h));
        vec2 p=vec2(atan(d.x,d.z),h)*vec2(6.,9.);
        float ridge=fbm(p+vec2(12.,1.));
        float layer=fbm(p*vec2(1.,1.45)+vec2(ridge*1.3,3.));
        float local=exp(-pow(abs(d.x-.24)*4.1,2.))*max(0.,d.z);
        float c=layer-(h*.88)+.35*local+ridge*.34-.596;
        float rim=fbm((p+vec2(.065,.23))*vec2(1.,1.45)+vec2(ridge*1.3,3.));
        float shade=smoothstep(.41,.46,rim-.13*ridge);
        vec3 cloud=mix(vec3(.65,.78,.987),vec3(.89,.94,1.),1.-shade);
        cloud=mix(cloud,vec3(1.),1.-smoothstep(.04,.17,c));
        cloud=mix(cloud,vec3(1.),smoothstep(.06,.5,h)*.48);
        float coverage=smoothstep(.025,.048,c)*smoothstep(.0,.06,h);
        vec3 outColor=mix(sky,cloud,coverage);
        outColor+=vec3(.38,.3,.12)*pow(max(dot(d,normalize(vec3(-.69,.62,.5))),0.),10.);
        gl_FragColor=vec4(outColor,1.);
      }`
  }))
  sky.renderOrder=-10
  scene.add(sky)
  const sea=new T.Mesh(new T.PlaneGeometry(2400,1200),new T.ShaderMaterial({
    uniforms,vertexShader,
    fragmentShader:noise+`
      varying vec3 world;
      uniform float time;
      uniform bool clay;
      void main(){
        vec2 p=world.xz;
        vec3 dir=normalize(world-cameraPosition);
        float dist=length(world-cameraPosition);
        float coast=p.y-.155*p.x;
        float wave=fbm(p*vec2(.31,1.6)+vec2(0.,time*.74));
        float ripple=n(p*vec2(.6,2.46)+vec2(.62,-.92)*time);
        float depth=smoothstep(46.,145.,coast);
        vec3 water=mix(vec3(.1,.87,.8),vec3(.018,.42,.798),depth);
        water=mix(water,vec3(.33,.74,.99),smoothstep(150.,800.,dist));
        float flash=pow(max(dot(normalize(dir.xz),normalize(vec2(.13,1.))),0.),104.);
        water+=vec3(.04,.14,.12)*smoothstep(.41,.64,wave);
        water+=vec3(.94,.91,.79)*smoothstep(.89,.97,wave+.31*ripple+.13*flash)*(.27+flash*.73)*(1.-smoothstep(90.,530.,dist));
        float foam=sin(coast*1.13+time*1.32+wave*4.);
        water=mix(water,vec3(.92,1.,1.),smoothstep(.83,1.,foam)*(1.-smoothstep(56.,79.,coast)));
        gl_FragColor=vec4(clay?vec3(.75,.81,.85):water,1.);
      }`
  }))
  sea.rotation.x=-Math.PI/2
  sea.position.set(0,.65,619)
  scene.add(sea)
  return {sky,sea,uniforms}
}
