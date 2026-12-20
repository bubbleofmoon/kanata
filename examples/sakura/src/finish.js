import * as T from 'three';

// Use the camera depth of the actual scene to shade small crevices in the
// architecture and to ground objects. No baked image or per-view sprites.
export function finishing(renderer, scene, camera) {
  const res = new T.Vector2();
  const screen = new T.Scene(),
    ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const target = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    samples: Math.min(renderer.capabilities.maxSamples, 4),
  });
  const material = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      colorMap: { value: target.texture },
      depthMap: { value: target.depthTexture },
      res: { value: res },
      nearZ: { value: camera.near },
      farZ: { value: camera.far },
      focal: { value: 1 },
    },
    vertexShader: `varying vec2 tc;
    void main(){tc=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
    varying vec2 tc;
    uniform sampler2D colorMap,depthMap;
    uniform vec2 res;
    uniform float nearZ,farZ,focal;
    float z(vec2 p){
      float d=texture2D(depthMap,p).r;
      return nearZ*farZ/(farZ-d*(farZ-nearZ));
    }
    vec3 over(vec2 uv){return max(texture2D(colorMap,uv).rgb-.703,0.);}
    void main(){
      vec3 col=texture2D(colorMap,tc).rgb;
      vec2 px=1./res;
      float d=z(tc),units=max(.0001,d/focal);
      float strength=0.;
      if(d<35.){
        // Paired taps cancel the slope on smooth floors and painted walls.
        float radius=clamp(.26/units,3.,39.);
        vec2 dir=vec2(.78,.62578);
        mat2 spin=mat2(-.73737,.67549,-.67549,-.73737);
        for(int j=0;j<6;j++){
          float l=(float(j)+.61)/6.;
          float r=1.+radius*l*l;
          vec2 uv=dir*px*r;
          float a=d-z(tc-uv),b=d-z(tc+uv);
          float reach=r*units;
          float weight=1.-smoothstep(.16,.71,max(a,b));
          vec2 pair=vec2(a,b)/reach;
          pair=pair*inversesqrt(pair*pair+1.);
          strength+=max(0.,pair.x+pair.y-.084)*weight;
          dir=spin*dir;
        }
      }
      col*=1.-min(.319,strength*.076);
      vec3 glow=vec3(0.);
      for(int i=1;i<=2;i++){
        vec2 offset=px*float(i)*vec2(3.,2.);
        glow+=over(tc+offset)+over(tc-offset)+over(tc+vec2(-offset.x,offset.y))+over(tc+vec2(offset.x,-offset.y));
      }
      col+=glow*vec3(.036,.025,.0215);
      float lum=dot(col,vec3(.28,.62,.10));
      col=mix(vec3(lum),col,1.087);
      col=(col-.48)*1.069+.482;
      col+=vec3(.021,.006,.0)*smoothstep(.37,.907,lum);
      vec2 q=tc-.5;
      col*=1.-dot(q,q)*.19;
      gl_FragColor=vec4(col,1.);
    }`,
  });
  screen.add(new T.Mesh(new T.PlaneGeometry(2, 2), material));
  return function render(simple) {
    if (simple) {
      renderer.render(scene, camera);
      return;
    }
    renderer.getDrawingBufferSize(res);
    target.setSize(res.x, res.y);
    material.uniforms.focal.value = 0.5 * res.y * camera.projectionMatrix.elements[5];
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(screen, ortho);
  };
}
