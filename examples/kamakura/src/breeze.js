import * as T from 'three';
import { TAU, rng } from '../../sakura/src/mesh.js';
import { center, grade } from './geo.js';

export function petals(scene, u) {
  const geom = new T.BufferGeometry(),
    r = rng(675);
  const pos = [],
    seed = [],
    profile = [],
    ix = [];
  const rim = [
    [0, -1],
    [-0.53, -0.4],
    [-0.63, 0.35],
    [-0.28, 0.87],
    [0, 0.638],
    [0.36, 0.87],
    [0.61, 0.32],
    [0.54, -0.31],
  ];
  for (let i = 0; i < 3540; i++) {
    const z = r(-112, -7.16),
      x = center(z) + r(-4.07, 4.07),
      h = grade(z);
    const phase = r(0, TAU),
      start = pos.length / 3,
      sz = r(0.015, 0.042);
    const f = r(0, 1),
      vel = r(0.108, 0.234);
    const rest = i > 1300;
    const xx = rest ? center(z) + r(2.83, 3.86) * (r() > 0.5 ? -1 : 1) : x;
    for (const [a, b] of [[0, 0], ...rim]) {
      pos.push(a, b, a * a * 0.73);
      seed.push(xx, h, z, sz);
      profile.push(phase, f, vel, rest ? 0 : 1);
    }
    for (let j = 1; j <= 8; j++) ix.push(start, start + j, start + (j % 8) + 1);
  }
  geom.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geom.setAttribute('seed', new T.Float32BufferAttribute(seed, 4));
  geom.setAttribute('bloom', new T.Float32BufferAttribute(profile, 4));
  geom.setIndex(ix);
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: u,
    vertexShader: `attribute vec4 seed,bloom;uniform float tick;varying vec3 flower;
  void main(){
    vec3 w=seed.xyz,off=position;
    float a=bloom.x,b=1.579;
    float t=tick*bloom.z;
    if(bloom.w>.5){
      float f=fract(bloom.y-t);
      float q=t*8.+a;
      w.y+=.036+f*6.31;
      w.x+=.247*cos(q)+.34*sin(t*4.+w.z)+.716*(1.-f);
      w.z+=.24*sin(q*.67)+.495*cos(t*7.+w.x);
      a+=t*14.;b+=q*2.;
    }else w.y+=.032;
    off.yz=mat2(cos(b),sin(b),-sin(b),cos(b))*off.yz;
    off.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*off.xz;
    w+=off*seed.w*smoothstep(.207,1.34,distance(w,cameraPosition));
    flower=mix(vec3(.981,.474,.623),vec3(1.,.923,.965),.7+.3*cos(bloom.x*5.4));
    gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
  }`,
    fragmentShader: `varying vec3 flower;void main(){gl_FragColor=vec4(flower,1.);}`,
  });
  const mesh = new T.Mesh(geom, mat);
  mesh.frustumCulled = false;
  mesh.userData.dynamic = true;
  scene.add(mesh);
  return (low) => {
    geom.setDrawRange(0, low ? 1820 * 24 : ix.length);
    mesh.visible = Boolean(u.spring.value) && !u.white.value;
  };
}
