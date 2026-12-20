import * as T from 'three';
import { TAU, rng } from './mesh.js';
import { grade, curb, trees, deck } from './world.js';

// Each petal is a folded, notched fan. Its wind phase depends on where it
// started, so neighboring flowers move together without matching each spin.
export function petalWind(scene, shared) {
  const rand = rng(4589);
  const outline = [
    [0, -0.98],
    [-0.51, -0.32],
    [-0.57, 0.28],
    [-0.28, 0.84],
    [0, 0.546],
    [0.32, 0.84],
    [0.61, 0.24],
    [0.52, -0.31],
  ];
  const pos = [],
    index = [],
    seed = [],
    props = [];
  function add(x, y, z, size, drift, ground) {
    const start = pos.length / 3,
      phase = rand(0, TAU),
      speed = rand(0.48, 1.07);
    for (const [u, v] of [[0, 0], ...outline]) {
      pos.push(u, v, u * u * 0.69);
      seed.push(x, y, z, size);
      props.push(phase, speed, drift, ground);
    }
    for (let i = 1; i <= 8; i++) index.push(start, start + i, start + (i % 8) + 1);
  }
  for (let j = 0; j < 2300; j++) {
    const x = rand(-16, 6.3),
      z = rand(-5.2, 39.5);
    if (x < -5.5 && z > 20.4) continue;
    const y =
      x < -4.5 && z > 1.8 && z < 6.58 ? deck : z < 2 ? 0.036 : grade(z) + (Math.abs(x) > 3.19 ? curb : 0);
    add(x, rand(0, 1), z, rand(0.017, 0.043), 1, y);
  }
  for (let i = 0; i < 170; i++) {
    const z = rand(-1.43, 1.443);
    add(rand(-29, 21), rand(0, 1), z, rand(0.017, 0.044), 2, 0.223);
  }
  for (let j = 0; j < 320; j++) {
    const x = rand(-5.74, 5.74),
      z = rand(3.51, 38);
    add(x, rand(0, 1), z, rand(0.019, 0.036), 1, grade(z) + (Math.abs(x) > 3.19 ? curb : 0));
  }
  const moving = index.length;
  const scattered = (x, z, count, spread, along) => {
    for (let j = 0; j < count; j++) {
      const xx = x + rand(-spread, spread) * rand(),
        zz = z + rand(-along, along);
      let h = grade(zz) + (Math.abs(xx) > 3.16 ? curb : 0);
      if (zz < 2) h = zz < 1.18 ? 0.093 : 0.023;
      if (zz < 6.6 && zz > 1.76 && xx < -4.6) h = deck;
      if (xx < -4.3 && zz < 10 && zz > 6.6) continue;
      add(xx, h + 0.014, zz, rand(0.011, 0.035), 0, h);
    }
  };
  for (const [x, z] of trees) if (z > 0) scattered(x, z, 158, 2.523, 2.121);
  for (const s of [-1, 1]) {
    for (let j = 0; j < 56; j++)
      scattered(
        s * rand(2.875, 3.25),
        rand(4, 37),
        Math.floor(rand(5, 33)),
        rand(0.087, 0.56),
        rand(0.321, 1.123)
      );
    for (let j = 0; j < 53; j++) scattered(rand(-3, 3), rand(3.1, 35.9), 4, 0.83, 0.911);
  }
  for (let j = 0; j < 23; j++) scattered(rand(-17.7, -4.8), rand(2, 6.4), 18, 0.442, 0.716);

  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('seed', new T.Float32BufferAttribute(seed, 4));
  g.setAttribute('props', new T.Float32BufferAttribute(props, 4));
  g.setIndex(index);
  const u = { tick: shared.tick, trainX: shared.trainX, white: shared.white, trainSpeed: { value: 0 } };
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: u,
    vertexShader: `
    attribute vec4 seed,props;
    uniform float tick,trainX,trainSpeed,white;
    varying vec3 petal;
    void main(){
      float phase=props.x;
      vec3 p=seed.xyz,off=position;
      float a=phase,b=1.57;
      float light=.79+.18*sin(phase*6.);
      if(props.z>.5){
        float t=tick*props.y;
        float f=fract(seed.y-t*.145);
        float w=t*1.23+phase;
        float depth=props.z>1.5?.38:5.38;
        p.y=props.w+.015+f*depth;
        p.x+=.37*sin(t*.98+seed.z)+.312*sin(w)+1.412*(1.-f);
        p.z+=.279*sin(w*.83)+.343*cos(t*.932+seed.x);
        a+=t*2.7;
        b=.42+t*3.31+phase+sin(t*.44);
        light=.94+.093*sin(a+.7);
        if(abs(p.z)<2.4){
          float d=p.x-trainX;
          float gust=(1.-smoothstep(0.,5.,abs(d)))*trainSpeed*.125;
          p.y+=gust*(1.31+.4*cos(w*4.));
          p.x-=gust*1.24;
          p.z+=sign(p.z)*gust*1.13;
          b+=gust*4.;
        }
      }
      // Wind is confined to the exterior and the open station platform.
      if((abs(p.x)>5.72 && p.z>20.19) ||
        (p.x>5.72 && p.z>13.) || (p.x< -4.25 && p.x> -12.7 && p.z>6.24 && p.z<10.47) ||
        (props.z>.5 && p.x< -4.55 && p.z>1.73 && p.z<6.1 && p.y<4.12) ||
        (abs(p.z)<1.42 && p.x>trainX && p.x<trainX+29.5 && p.y<3.22)){
        gl_Position=vec4(-3.,0.,0.,1.);return;
      }
      off.yz=mat2(cos(b),sin(b),-sin(b),cos(b))*off.yz;
      off.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*off.xz;
      p+=off*seed.w*smoothstep(.19,1.48,length(cameraPosition-p));
      petal=mix(vec3(1.,.588,.731),vec3(1.,.927,.941),.5+.44*sin(phase*5.))*light;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    fragmentShader: `varying vec3 petal;void main(){gl_FragColor=vec4(petal,1.);}`,
  });
  const mesh = new T.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.userData.dynamic = true;
  scene.add(mesh);
  return (state, light) => {
    u.trainSpeed.value = state.speed;
    mesh.visible = u.white.value === 0;
    const skip = light ? Math.floor(moving / 54) * 27 : 0;
    g.setDrawRange(
      skip,
      (light ? moving + Math.floor((index.length - moving) / 54) * 27 : index.length) - skip
    );
  };
}
