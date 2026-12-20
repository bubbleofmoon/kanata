import * as T from 'three';
import { V, rng, PI, TAU, sin, cos } from './mesh.js';

// The sky strip is painted in three bands, each cloud has a lavender underside,
// soft warm high edge and small ragged outriders.
function skyStrip() {
  const canvas = document.createElement('canvas'),
    w = (canvas.width = 4096);
  canvas.height = 640;
  const g = canvas.getContext('2d'),
    r = rng(214);
  const oval = (x, y, rx, ry, c) => {
    g.fillStyle = c;
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, TAU);
    g.fill();
  };
  for (let i = 0; i < 49; i++) {
    const x = r(0, w),
      y = r(284, 615),
      size = r(12, 65);
    for (let j = 0; j < 4; j++) oval(x + r(-44, 44), y + r(-8, 8), r(1, 3) * size, r(1, 8), '#fffbf8a0');
  }
  for (let i = 0; i < 35; i++) {
    const x = ((i + 0.2) * w) / 35,
      y = r(408, 610),
      size = r(25, 110);
    const puffs = [];
    for (let j = 0; j < 14; j++) {
      const u = r(-1, 1),
        s = size * r(0.16, 0.56);
      puffs.push([x + u * size * 1.4, y - size * (1 - u * u) * r(0.3, 1.32), s]);
    }
    for (let j = 0; j < 3; j++)
      for (const [xx, yy, s] of puffs) {
        oval(xx, yy + j * s * 0.32, s * 1.36, s, ['#fffdf4', '#fff8ee', '#dfe7fa'][j]);
        if (j === 0)
          for (let k = 0; k < 13; k++) {
            const a = r(PI, TAU);
            oval(
              xx + cos(a) * s * 1.29,
              yy + sin(a) * s * 0.96,
              s * r(0.05, 0.25),
              s * r(0.03, 0.19),
              '#fffdf4'
            );
          }
      }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.wrapS = T.RepeatWrapping;
  return texture;
}
function noiseMap() {
  const r = rng(109),
    s = 512,
    data = new Uint8Array(s * s * 4);
  for (let i = 0; i < data.length; i++) data[i] = r(0, 256);
  const map = new T.DataTexture(data, s, s);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipMapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}
const vertex = `
  attribute vec3 pigment;
  attribute vec2 ink;
  varying vec3 wp, norm, col;
  varying vec2 coord, kind;
  uniform float tick;
  void main(){
    wp=(modelMatrix*vec4(position,1.)).xyz;
    norm=normalize(mat3(modelMatrix)*normal);
    col=pigment;coord=uv;kind=ink;
    if(ink.y!=0.){
      float gust=sin(wp.x*.65+wp.z*.48+tick*1.81)+.42*sin(tick*3.03+wp.z*2.4+wp.y*1.4);
      wp.x+=ink.y*gust;
      wp.y+=ink.y*.4*cos(wp.x+tick*2.+wp.y);
    }
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
  }
`;
const common = `
  varying vec3 wp,norm,col;
  varying vec2 coord,kind;
  uniform sampler2D atlas;
  uniform float tick;
  uniform vec3 lightDir;
  bool cutout(){return floor(kind.x+.5)==1. || floor(kind.x+.5)==2. || floor(kind.x+.5)==6. || floor(kind.x+.5)==8. || floor(kind.x+.5)==10.;}
`;
const fragment =
  common +
  `
  uniform sampler2D grain;
  uniform sampler2D shadowMap;
  uniform mat4 lightMatrix;
  uniform float white,trainX;
  float shadow(vec3 N){
    vec3 sc=(lightMatrix*vec4(wp+N*.024,1.)).xyz*.5+.5;
    if(max(abs(sc.x-.5),abs(sc.y-.5))>.498)return .8;
    float depth=sc.z-.00034;
    vec2 size=vec2(textureSize(shadowMap,0));
    vec2 base=floor(sc.xy*size-.5)+.5;
    vec2 f=sc.xy*size-base;
    vec4 depths=vec4(texture2D(shadowMap,base/size).r,
        texture2D(shadowMap,(base+vec2(1,0))/size).r,
        texture2D(shadowMap,(base+vec2(0,1))/size).r,
        texture2D(shadowMap,(base+vec2(1))/size).r);
    vec4 s=step(vec4(depth),depths);
    return mix(mix(s.x,s.y,f.x),mix(s.z,s.w,f.x),f.y);
  }
  void main(){
    vec3 base=col;
    float m=floor(kind.x+.5);
    if(cutout()){
      vec4 pic=texture2D(atlas,coord);
      if(pic.a<.42)discard;
      base*=mix(pic.rgb,min(vec3(1.),pic.rgb/max(.41,pic.a)),(m==2.||m==8.)?1.:0.);
    }
    vec3 view=normalize(cameraPosition-wp);
    vec3 N=normalize(norm);
    if(dot(N,view)<0.)N=-N;
    float distanceToEye=length(cameraPosition-wp);
    vec2 paintUV=wp.xz*.3+wp.yy*vec2(.11,.27);
    vec4 fleck=texture2D(grain,paintUV);
    vec4 wash=texture2D(grain,paintUV*.033);
    float ndl=dot(N,lightDir);
    float lit=shadow(N);
    float up=max(0.,N.y);
    if(wp.y<.39 && abs(wp.z)<3.){
      float axis=clamp(wp.x-trainX-.3,0.,30.401);
      float trainShade=(1.-smoothstep(14.48,15.13,abs(axis-15.2)))*(1.-smoothstep(1.33,1.9,abs(wp.z+.34)));
      lit*=1.-trainShade;
      base*=1.-trainShade*.38;
    }
    float light=smoothstep(-.05,.12,ndl)*(.68+.32*max(ndl,0.))*lit;
    if(m==2. || m==8.){
      light=.34+.18*lit+.34*smoothstep(3.4,6.5,wp.y)+.16*(texture2D(grain,wp.xz*.0025+wp.y*.003).y-.5);
      up=.74;
    }
    if(m==3.){ // fine-grain asphalt
      base*=.95+.12*fleck.g+.09*(wash.g-.5)+.075*(texture2D(grain,wp.xz*.002).x-.5);
    }else if(m==4.){ // cedar and painted boards
      float stripe=texture2D(grain,vec2(wp.x+wp.z,wp.y*25.)*.008).y;
      base*=.91+.14*stripe+.035*wash.g;
    }else if(m==5.){
      base*=.93+.08*wash.x+.06*fleck.r;
    }
    base=mix(base,vec3(.927,.929,.914),white);
    vec3 sky=vec3(.635,.696,.825)+up*vec3(.09,.086,.08)+min(0.,N.y)*.095;
    vec3 ambient=base*sky+vec3(.032,.029,.056);
    vec3 sun=base*vec3(1.054,1.006,.945)+vec3(.024,.018,.015);
    vec3 color=mix(ambient,sun,light);
    if(m==2.)color+=vec3(.075,.047,.052)*light;
    if(m==8.)color+=vec3(.022,.051,.026)*light;
    if(m==6. || m==7.)color=mix(color,base*1.06,.88);
    if(m==9. || m==10.)color=mix(color,base*.9+vec3(.10,.07,.05),.56);
    // Warm bounce around the six lantern pools in the two walk-in shops.
    float side=abs(wp.x)-5.88;
    float local=wp.z-(wp.x>0.?24.:25.);
    if(side>-.32 && side<5.59 && abs(local)<3.9 && wp.y<3.38){
      float mask=smoothstep(-.32,.21,side);
      vec2 lamp=vec2(min(abs(local),abs(abs(local)-2.27)),min(abs(side-1.22),abs(side-3.76)));
      float area=1.-smoothstep(.2,1.93,length(lamp));
      float wall=wp.x>0.?.69:1.;
      vec3 fill=base*vec3(1.065,.924,.766)+vec3(.034,.024,.009);
      color=mix(color,fill,wall*mask*.59);
      color+=mask*vec3(.135,.088,.044)*area*(.33+.67*up);
    }
    if(N.y>.81&&abs(wp.x)<3.11&&wp.z>6.){
      // Reflected sky softens the long shadows stretched across the street.
      color+=vec3(.045,.04,.041)*(1.-smoothstep(.05,.6,light))*(.35+.65*wash.y);
    }
    float mist=1.-exp(-.0039*distanceToEye-.00004*distanceToEye*distanceToEye);
    color=mix(color,vec3(.875,.875,.953),mist);
    gl_FragColor=vec4(color,1.);
  }
`;

export function engine(canvas, atlas, low) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
    preserveDrawingBuffer: false,
  });
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(55, 1, 0.048, 230);
  const sun = V(-0.56, 1.06, 0.3).normalize(),
    target = V(-2, 2, 16);
  const light = new T.OrthographicCamera(-38, 38, 35, -35, 0.1, 145);
  light.position.copy(target).addScaledVector(sun, 70);
  light.lookAt(target);
  light.updateMatrixWorld();
  const matrix = new T.Matrix4().multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse);
  const mapSize = Math.min(low ? 2048 : 4096, renderer.capabilities.maxTextureSize);
  const depth = new T.WebGLRenderTarget(mapSize, mapSize, {
    depthTexture: new T.DepthTexture(mapSize, mapSize, T.UnsignedIntType),
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
  });
  const u = {
    atlas: { value: atlas.texture },
    grain: { value: noiseMap() },
    tick: { value: 0 },
    lightMatrix: { value: matrix },
    shadowMap: { value: depth.depthTexture },
    lightDir: { value: sun },
    trainX: { value: 100 },
    white: { value: 0 },
    clouds: { value: skyStrip() },
  };
  const material = (fs, options = {}) =>
    new T.ShaderMaterial({
      uniforms: u,
      vertexShader: vertex,
      fragmentShader: fs,
      side: T.DoubleSide,
      ...options,
    });
  const materials = {
    paint: material(fragment),
    shade: material(
      common +
        `
      void main(){
        float d=length(coord*2.-1.);
        gl_FragColor=vec4(.130,.104,.205,(1.-smoothstep(0.,1.,d))*col.r);
      }`,
      { transparent: true, depthWrite: false, forceSinglePass: true }
    ),
    glass: material(
      common +
        `
      void main(){
        vec3 V=normalize(cameraPosition-wp);
        vec3 n=normalize(norm);
        float fres=pow(1.-abs(dot(V,n)),2.);
        float sky=smoothstep(-.36,.54,reflect(-V,n).y);
        vec3 color=mix(vec3(.43,.56,.65),vec3(.89,.963,1.),sky);
        float k=fract((wp.x+wp.z)*.27-wp.y*.24+V.x*.23);
        float glint=(step(.46,k)-step(.57,k)+step(.6,k)-step(.624,k))*.11;
        gl_FragColor=vec4(color,.12+.24*sky+.37*fres+glint);
      }`,
      { transparent: true, depthWrite: false, forceSinglePass: true }
    ),
  };
  const depthMat = material(
    common +
      `
    void main(){
      if(cutout() && texture2D(atlas,coord).a<.47)discard;
      gl_FragColor=vec4(1.);
    }`,
    { colorWrite: false }
  );
  const sky = new T.Mesh(
    new T.SphereGeometry(185, 48, 32),
    new T.ShaderMaterial({
      uniforms: u,
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
      }`,
      fragmentShader: `varying vec3 ray; uniform sampler2D clouds;
      uniform vec3 lightDir;uniform float tick;
      void main(){
        vec3 v=normalize(ray);
        float h=max(v.y,0.);
        vec3 rgb=mix(vec3(1.,.937,.891),vec3(.406,.764,.98),smoothstep(-.06,.41,h));
        rgb=mix(rgb,vec3(.167,.485,.863),smoothstep(.32,1.,h));
        vec2 uv=vec2(atan(v.z,v.x)/6.283185+.5+tick*.00019,h*1.29);
        vec4 c=texture2D(clouds,uv);
        rgb=mix(rgb,c.rgb,c.a*(1.-smoothstep(.69,.765,h))*.92);
        rgb+=vec3(.39,.232,.086)*pow(max(dot(v,lightDir),0.),7.);
        gl_FragColor=vec4(rgb,1.);
      }`,
    })
  );
  sky.renderOrder = -2;
  sky.frustumCulled = false;
  scene.add(sky);
  const staticWorld = new T.Group();
  scene.add(staticWorld);
  function bake() {
    const old = [];
    scene.traverse((o) => {
      if ((o.isMesh && o.userData.layer !== 'paint') || o.userData.dynamic) {
        if (o.visible) old.push(o);
        o.visible = false;
      }
    });
    scene.overrideMaterial = depthMat;
    renderer.setRenderTarget(depth);
    renderer.render(scene, light);
    renderer.setRenderTarget(null);
    scene.overrideMaterial = null;
    for (const o of old) o.visible = true;
  }
  return { renderer, scene, camera, materials, u, staticWorld, bake };
}
