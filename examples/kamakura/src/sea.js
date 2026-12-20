import * as T from 'three';
import { rng, PI, sin, cos } from '../../sakura/src/mesh.js';
import { coastZ, smooth } from './geo.js';

// Shoreline is sampled from the same OSM polyline as the beach. Animate
// surface colour in metres so the wave pattern stays put during a pan.
export function sea(b, scene, u) {
  const g = new T.BufferGeometry(),
    ps = [],
    uv = [],
    ix = [];
  for (let i = 0; i <= 400; i++) {
    const x = (i - 200) * 17,
      z = coastZ(x),
      a = 2 * i;
    ps.push(x, 0.145, z - 3.6, x, 0.145, 3600);
    uv.push(x, -3.6, x, 3600 - z);
    if (i > 0) ix.push(a - 2, a - 1, a, a, a - 1, a + 1);
  }
  g.setAttribute('position', new T.Float32BufferAttribute(ps, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  const water = new T.Mesh(
    g,
    new T.ShaderMaterial({
      uniforms: u,
      side: T.DoubleSide,
      vertexShader: `varying vec3 world;varying vec2 st;
   void main(){world=position;st=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
      fragmentShader: `
    varying vec3 world;varying vec2 st;
    uniform sampler2D grain;uniform float tick,white,spring;
    vec2 noise(vec2 q){return texture2D(grain,q/512.).xy;}
    void main(){
      vec2 p=world.xz;
      float d=distance(cameraPosition,world);
      vec3 ray=normalize(world-cameraPosition);
      float m=st.y;
      float time=tick*.63;
      vec2 swell=noise(p*vec2(.12,.64)+vec2(time*.23,time*.44));
      vec2 chop=noise(p*vec2(.75,3.3)+vec2(-time*.35,time*1.19)+swell);
      vec2 bands=noise(p*vec2(.042,.149)+vec2(time*.074,time*.317));
      float wave=.45*swell.x+.31*chop.y+.24*bands.y;
      vec3 shallow=vec3(.095,.835,.804);
      vec3 surf=mix(shallow,vec3(.027,.524,.793),smoothstep(34.,188.,m+46.*bands.x));
      surf=mix(surf,vec3(.086,.416,.709),smoothstep(140.,500.,m));
      surf+=vec3(.112,.166,.139)*(wave-.49)*1.86;
      surf+=vec3(.101,.103,.099)*smoothstep(.588,.613,wave)*(.42+.58*smoothstep(.095,.68,swell.y));
      float focus=pow(max(0.,dot(normalize(ray.xz),normalize(vec2(-.33,1.)))),24.);
      float sparkle=pow(smoothstep(.55,.94,.59*swell.y+.41*chop.g+.085*focus),2.);
      float foam=sin(.81*m+time*1.33+bands.x*4.7+swell.x*1.269);
      surf=mix(surf,vec3(.911,1.,.996),smoothstep(.735,.872,foam)*(1.-smoothstep(6.,27.,m))*.766);
      surf=mix(surf,vec3(1.,.979,.895),sparkle*(.63+.56*focus));
      vec2 projected=vec2(atan(ray.x,ray.z)*150.,-ray.y*760.);
      vec2 lightRipple=textureLod(grain,(projected+vec2(.78,-.75)*time)/512.,0.).xy;
      float sheen=smoothstep(.598,.868,lightRipple.x*.67+wave*.33+.068*focus);
      float edge=1.-smoothstep(245.,720.,d);
      surf+=vec3(.113,.115,.105)*(lightRipple.y-.449)*edge;
      surf+=vec3(.145,.113,.055)*focus+vec3(.78,.68,.51)*sheen*edge*(.49+.65*focus);
      float haze=1.-exp(-.00095*max(0.,d-103.));
      surf=mix(surf,vec3(.594,.812,.927),haze*.847);
      gl_FragColor=vec4(mix(surf,vec3(.78,.842,.88),white),1.);
    }
   `,
    })
  );
  water.userData.dynamic = true;
  scene.add(water);
  const r = rng(256);
  // Distant silhouettes are deliberately separate from measured terrain.
  for (let i = 0; i < 170; i++) {
    const turn = (i - 85) * 0.009;
    const shape = (q) => [
      2050 * sin(q),
      Math.max(0.1, 46 + 24 * cos(q * 18 - 2) + 14 * cos(q * 34 + 2) + 8 * cos(q * 62 - 1) + 4 * sin(q * 174)) *
        smooth(Math.abs(q), q < 0 ? 0.398 : 0.294, 0.53) *
        (1 - smooth(Math.abs(q), 0.68, 0.758)),
      2050 * cos(q),
    ];
    if (turn > -0.39 && turn < 0.28) continue;
    const a = shape(turn),
      d = shape(turn + 0.009);
    b.quad([a[0], -0.7, a[2]], a, d, [d[0], -0.7, d[2]], 0x6391aa);
  }
  // The island and its light are only visible looking west.
  for (let i = 0; i < 68; i++) {
    const a = i / 67,
      h = 5 + Math.sin(a * PI) * 35 + sin(a * 17) * 3;
    b.cyl(-510 + a * 124, h / 2, 131 + a * 164, 11, h, 0x49746b, 7, null, 0.486);
  }
  b.cyl(-435, 51, 229, 1.82, 29, 0xe7f3f5);
  b.cyl(-435, 66, 229, 3.8, 6, 0xf9fbfa);
  b.flush('distant shore');
  const sailboats = [];
  for (const [x, z, s] of [
    [55, 238, 0.935],
    [-102, 265, 0.89],
    [148, 312, 1.24],
    [-20, 331, 0.68],
    [-212, 274, 0.83],
  ]) {
    const obj = new T.Group();
    obj.userData.dynamic = true;
    scene.add(obj);
    b.box(0, 0.46, 0, 6, 0.732, 1.949, 0xf1ede3);
    b.rod([0, 0.78, 0], [0, 10, 0], 0.077, 0xdad9df, 5);
    b.tri([-0.19, 1.49, 0], [-0.19, 9.9, 0], [-3.246, 1.5, 0], 0xfffae6);
    b.tri([0.18, 1.296, 0], [0.18, 8.746, 0], [2.034, 1.464, 0], 0xe4e6eb);
    b.box(0, 0.397, 0, 6.022, 0.145, 2.06, 0x408aa6);
    b.ball(4, 0.182, 0, 5.9, 0.021, 0.554, 0xa8e1e4, 7);
    b.flush('sail', obj);
    obj.scale.setScalar(s);
    sailboats.push({ obj, x, z });
  }
  const gulls = [];
  for (let i = 0; i < 9; i++) {
    const holder = new T.Group();
    holder.userData.dynamic = true;
    scene.add(holder);
    b.ball(0, 0, 0, 0.29, 0.092, 0.099, 0x5c6672, 7);
    b.flush('seabird', holder);
    const wings = [];
    for (const s of [-1, 1]) {
      const wing = new T.Group();
      holder.add(wing);
      b.tri([0.234, 0, 0], [0.063, 0.123, s * 0.52], [-0.178, 0, 0], 0xfdfcf4);
      b.tri([0.063, 0.123, s * 0.52], [-0.223, -0.036, s * 0.928], [-0.178, 0, 0], 0x657888);
      b.flush('wing', wing);
      wings.push(wing);
    }
    gulls.push({ holder, wings, x: r(-77, 39), z: r(38, 91), y: r(13, 32) });
  }
  return (t) => {
    for (const { x, z, obj } of sailboats) {
      obj.position.set(x + sin(t * 0.016 + z) * 21, sin(t * 1.37 + x) * 0.092, z + cos(t * 0.05 + x) * 1.416);
      obj.rotation.z = sin(t * 1.51 + z) * 0.054;
    }
    for (const [i, { holder, wings, x, z, y }] of gulls.entries()) {
      const a = t * 0.086 + i * 2.6;
      holder.position.set(x + sin(a) * 49, y + cos(a * 2.23) * 1.47, z + cos(a) * 13.7);
      holder.rotation.y = Math.atan2(13.7 * sin(a), 49 * cos(a));
      const tilt = 0.16 + 0.42 * sin(t * 5.8 + i) * Math.max(0, cos(a * 4));
      wings[0].rotation.x = tilt;
      wings[1].rotation.x = -tilt;
    }
  };
}
