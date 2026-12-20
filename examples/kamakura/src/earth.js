import * as T from 'three';
import { V, rng, PI } from '../../sakura/src/mesh.js';
import { origin, clamp, mix, smooth } from './geo.js';
import globeImage from '../assets/earth.webp';

const rad = PI / 180;
export function earth(renderer) {
  const stage = new T.Scene(),
    cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 80);
  cam.position.z = 28;
  const r = rng(3045);
  const group = new T.Group();
  stage.add(group);
  const L = origin[0] * rad,
    B = origin[1] * rad;
  const spot = V(Math.sin(L) * Math.cos(B), Math.sin(B), Math.cos(L) * Math.cos(B));
  const texture = new T.TextureLoader().load(globeImage);
  texture.anisotropy = 4;
  const globe = new T.Mesh(
    new T.SphereGeometry(1, 176, 96),
    new T.ShaderMaterial({
      uniforms: { globe: { value: texture } },
      vertexShader: `varying vec3 n;varying vec2 coord;void main(){n=normalMatrix*normal;coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform sampler2D globe;varying vec3 n;varying vec2 coord;
   void main(){
     vec3 v=normalize(n);
     float light=dot(v,normalize(vec3(.62,.7,.6)));
     vec3 tex=texture2D(globe,coord).rgb;
     vec3 c=tex*mix(vec3(.061,.104,.22),vec3(1.,1.054,1.045),smoothstep(-.389,.613,light));
     c+=vec3(.021,.036,.06);
     c=mix(c,vec3(.118,.521,.97),pow(1.-max(v.z,0.),2.632)*.74);
     c+=vec3(.68,.921,1.)*pow(1.-max(v.z,0.),7.)*max(0.,light+.471);
     gl_FragColor=vec4(c,1.);
   }`,
    })
  );
  globe.rotation.y = -PI / 2;
  group.add(globe);
  const center = { value: new T.Vector2() },
    radius = { value: 1 },
    shape = { value: 1 };
  const bg = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      uniforms: { center, radius, shape },
      vertexShader: `varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `uniform vec2 center;uniform float radius,shape;varying vec2 coord;
     void main(){
       vec2 p=(coord-center)*vec2(shape,1.);
       float x=max(0.,length(p)/radius-1.);
       vec3 c=vec3(.018,.048,.092)+vec3(.035,.078,.138)*coord.y;
       c+=vec3(.06,.133,.25)*exp(-x*2.9)+vec3(.318,.69,1.)*exp(-x*37.);
       gl_FragColor=vec4(c,1.);
     }`,
    })
  );
  bg.frustumCulled = false;
  bg.renderOrder = -12;
  stage.add(bg);
  const spots = [];
  for (let i = 0; i < 2400; i++) spots.push(r(-1, 1), r(-1, 1), r(0.25, 1));
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(spots, 3));
  const stars = new T.Points(
    geometry,
    new T.ShaderMaterial({
      depthWrite: false,
      transparent: false,
      vertexShader: `varying float strength;void main(){gl_Position=vec4(position.xy,.98,1.);strength=position.z;gl_PointSize=1.+2.*pow(position.z,13.);}`,
      fragmentShader: `varying float strength;void main(){if(distance(gl_PointCoord,vec2(.5))>.5)discard;gl_FragColor=vec4(vec3(.78,.915,1.)*strength*.83,1.);}`,
    })
  );
  stars.frustumCulled = false;
  stars.renderOrder = -11;
  stage.add(stars);
  const pin = document.getElementById('pin');
  let lon, lat, zoom;
  function focus() {
    lon = origin[0] - 13;
    lat = origin[1] - 12;
    zoom = 1;
  }
  focus();
  return {
    focus,
    pan(dx, dy) {
      const f = 148 / Math.min(innerWidth, innerHeight) / zoom;
      lon -= dx * f;
      lat = clamp(lat + dy * f, -82, 82);
    },
    zoomBy(k) {
      zoom = clamp(zoom * k, 0.66, 2.8);
      return zoom;
    },
    draw(f = 0) {
      const w = innerWidth,
        h = innerHeight,
        tall = w / h < 0.8;
      const rr = tall ? Math.min(w * 0.444, h * 0.267) : Math.min(h * 0.424, w * 0.292);
      const x = mix(w * (tall ? 0.5 : 0.659), w / 2, f),
        y = mix(h * (tall ? 0.311 : 0.493), h / 2, f);
      const size = rr * zoom * Math.pow(13 / zoom, f * f);
      cam.left = -x / rr;
      cam.right = (w - x) / rr;
      cam.top = y / rr;
      cam.bottom = (y - h) / rr;
      cam.updateProjectionMatrix();
      const t = smooth(f, 0, 0.68);
      const delta = T.MathUtils.euclideanModulo(origin[0] - lon + 180, 360) - 180;
      group.rotation.set(mix(lat, origin[1], t) * rad, -(lon + t * delta) * rad, 0, 'XYZ');
      group.scale.setScalar(size / rr);
      center.value.set(x / w, 1 - y / h);
      shape.value = w / h;
      radius.value = size / h;
      const point = spot.clone().applyQuaternion(group.quaternion);
      const px = x + point.x * size,
        py = y - point.y * size;
      pin.hidden = point.z < 0.061 || px < 0 || px > w || py < 0 || py > h;
      pin.style.left = px + 'px';
      pin.style.top = py + 'px';
      renderer.render(stage, cam);
    },
  };
}
