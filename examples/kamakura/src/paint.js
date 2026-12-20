import * as T from 'three';
import { V, rng, TAU, sin, cos } from '../../sakura/src/mesh.js';

// A cylindrical sky painting with stratified cumulus and a clear band at
// the sea horizon. The SSW bank is composed for the downhill view.
function skyStrip() {
  const canvas = document.createElement('canvas'),
    w = (canvas.width = 6144);
  canvas.height = 880;
  const g = canvas.getContext('2d'),
    r = rng(8342);
  function puff(x, y, rx, ry, c) {
    g.fillStyle = c;
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, TAU);
    g.fill();
  }
  function cloud(x, y, size) {
    const ratios = [
      [0.97, 0.89],
      [0.98, 0.78],
      [1.08, 0.51],
      [1.25, 0.32],
    ];
    const shape = [];
    for (let j = 0; j < 63; j++) {
      const f = r(-1, 1),
        k = Math.sqrt(1 - f * f);
      const a = size * r(0.18, 0.54) * k;
      shape.push([x + size * 1.91 * f, y - r(0.28, 0.94) * size * k * k, a]);
    }
    shape.sort((a, b) => a[1] - b[1]);
    for (let k = 0; k < 4; k++) {
      for (const [xx, yy, a] of shape) {
        const color = ['#fffaf4', '#fffdf9', '#e8effb', '#d2e2f6'][k];
        const cy = yy + k * size * 0.126;
        puff(xx, cy, a * ratios[k][0], a * ratios[k][1], color);
        for (let n = 0; n < 9; n++) {
          const theta = r(0, TAU);
          puff(
            xx + cos(theta) * a * 0.91,
            cy + sin(theta) * a * ratios[k][1] * 0.92,
            r(0.06, 0.29) * a,
            r(0.03, 0.19) * a,
            color
          );
        }
      }
    }
    for (let i = 0; i < 43; i++) {
      const d = r(-2.46, 2.46);
      puff(
        x + size * d,
        y + size * r(-0.03, 0.19),
        r(0.18, 0.79) * size,
        r(0.009, 0.053) * size,
        i % 3 ? '#f4f7ffbe' : '#fcf9effa'
      );
    }
  }
  for (let i = 0; i < 210; i++) puff(r(0, w), r(310, 816), r(6, 132), r(0.37, 3.2), '#fffcf557');
  for (let i = 0; i < 27; i++) {
    const x = ((i + 0.18) * w) / 27;
    if (Math.abs(x - 4608) > 853) cloud(x, r(603, 799), r(42, 170));
  }
  for (const [x, y, s] of [
    [3890, 797, 123],
    [4100, 786, 88],
    [4213, 704, 179],
    [4433, 779, 31],
    [4694, 812, 26],
    [4822, 753, 68],
    [4979, 742, 196],
    [5202, 805, 111],
  ])
    cloud(x, y, s);
  const tex = new T.CanvasTexture(canvas);
  tex.wrapS = T.RepeatWrapping;
  return tex;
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
    #ifdef DEPTH_PASS
    if(ink.x==12.)wp+=norm*WIRE_PAD;
    #endif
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
  uniform float white,trainX,spring;
  float shadow(vec3 N){
    vec3 sc=(lightMatrix*vec4(wp+N*.024,1.)).xyz*.5+.5;
    if(max(abs(sc.x-.5),abs(sc.y-.5))>.498)return .8;
    float depth=sc.z-.00017;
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
    if(wp.y<10.71){
      vec2 d=wp.xz-vec2(trainX,trainX*.156);
      float under=(1.-smoothstep(14.8,16.95,abs(d.x)))*(1.-smoothstep(1.23,2.35,abs(d.y-d.x*.156+.49)));
      lit*=1.-under;base*=1.-.38*under;
    }
    float light=smoothstep(-.05,.12,ndl)*(.68+.32*max(ndl,0.))*lit;
    if(m==2. || m==8.){
      light=.19+.47*lit+.127*abs(ndl)+.16*(texture2D(grain,wp.xz*.0025+wp.y*.003).y-.5);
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
    vec3 sky=vec3(.595,.683,.813)+up*vec3(.09,.086,.08)+min(0.,N.y)*.095;
    vec3 ambient=base*sky+vec3(.036,.04,.077);
    vec3 sun=base*vec3(1.054,1.006,.945)+vec3(.024,.018,.015);
    vec3 color=mix(ambient,sun,light);
    if(m==2.)color+=vec3(.075,.047,.052)*light;
    if(m==8.)color+=vec3(.022,.051,.026)*light;
    if(m==6. || m==7.)color=mix(color,base*1.06,.88);
    if(m==9. || m==10.)color=mix(color,base*.9+vec3(.10,.07,.05),.56);
    if (m==2. && spring<.5){
      // Use the same branch structure and shadow cutouts for both seasons.
      float hue=clamp((base.g-.43)*1.86,0.,1.);
      vec3 green=mix(vec3(.089,.29,.23),vec3(.628,.815,.267),hue);
      color=mix(green*vec3(.66,.812,.881),green*1.137,light);
    }
    if(m==11.){
      float wet=texture2D(grain,wp.xz*.018+wp.y*.039).y;
      color*=.93+.085*wet+.075*wash.x;
    }
    if(white>.5)color=vec3(.93,.935,.935)*mix(vec3(.67,.72,.81),vec3(1.),light);
    float mist=1.-exp(-.00298*distanceToEye-.000006*distanceToEye*distanceToEye);
    color=mix(color,vec3(.76,.855,.961),mist*.94);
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
    camera = new T.PerspectiveCamera(56, 1, 0.074, 5200);
  const sun = V(-0.64, 1.08, 0.47).normalize(),
    target = V(0, 16, -49);
  const light = new T.OrthographicCamera(-70, 70, 63, -63, 0.1, 248);
  light.position.copy(target).addScaledVector(sun, 122);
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
    spring: { value: 0 },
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
    { colorWrite: false, defines: { DEPTH_PASS: 1, WIRE_PAD: (65 / mapSize).toFixed(6) } }
  );
  const sky = new T.Mesh(
    new T.SphereGeometry(4680, 48, 32),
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
      uniform vec3 lightDir;uniform float tick,white;
      void main(){
        vec3 v=normalize(ray);
        float h=max(v.y,0.);
        vec3 rgb=mix(vec3(.983,.971,.888),vec3(.438,.793,.983),smoothstep(-.081,.176,h));
        rgb=mix(rgb,vec3(.095,.431,.871),smoothstep(.06,.56,h));
        vec2 uv=vec2(atan(v.z,v.x)/6.283185+.5+tick*.00019,h*1.02);
        vec4 c=texture2D(clouds,uv);
        rgb=mix(rgb,c.rgb/max(.1,c.a),c.a*(1.-smoothstep(.78,.96,h))*.868);
        rgb=mix(vec3(.849,.925,.984),rgb,smoothstep(.0,.043,h));
        rgb+=vec3(.22,.135,.068)*pow(max(dot(v,lightDir),0.),7.);
        rgb=mix(rgb,vec3(.872,.904,.94),white);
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
