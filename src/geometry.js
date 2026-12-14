import * as T from 'three'

// The demo batches static surfaces by material. All input positions are in metres.
export function batch() {
  const xyz=[],colors=[]
  const palette=new Map()
  function tri(a,b,c,color) {
    if(!palette.has(color)) palette.set(color,new T.Color(color).toArray())
    xyz.push(...a,...b,...c)
    const rgb=palette.get(color)
    colors.push(...rgb,...rgb,...rgb)
  }
  function quad(a,b,c,d,color) {
    tri(a,b,c,color);tri(c,d,a,color)
  }
  function box(x,y,z,w,h,d,color,angle=0) {
    const u=Math.cos(angle),v=Math.sin(angle)
    const p=(i,j,k)=>[x+i*w*u/2-k*d*v/2,y+j*h/2,z+i*w*v/2+k*d*u/2]
    const a=p(-1,-1,-1),b=p(1,-1,-1),c=p(1,-1,1),e=p(-1,-1,1)
    const f=p(-1,1,-1),g=p(1,1,-1),k=p(1,1,1),l=p(-1,1,1)
    quad(a,b,c,e,color);quad(f,l,k,g,color)
    quad(a,f,g,b,color);quad(b,g,k,c,color);quad(c,k,l,e,color);quad(e,l,f,a,color)
  }
  function rod(a,b,r,color,sides=6,r2=r) {
    const v=new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a)).normalize()
    const u=new T.Vector3(Math.abs(v.y)>.95?1:0,Math.abs(v.y)>.95?0:1,0).cross(v).normalize()
    const w=v.clone().cross(u)
    function p(t,base,radius) {
      const s=t*Math.PI*2/sides
      return new T.Vector3(...base).addScaledVector(u,Math.cos(s)*radius).addScaledVector(w,Math.sin(s)*radius).toArray()
    }
    for(let i=0;i<sides;i++){
      const c=p(i,a,r),d=p(i+1,a,r),e=p(i+1,b,r2),f=p(i,b,r2)
      quad(c,d,e,f,color)
      tri(b,f,e,color)
    }
  }
  function build(material) {
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    geo.computeVertexNormals()
    const mesh=new T.Mesh(geo,material)
    mesh.castShadow=true
    mesh.receiveShadow=true
    return mesh
  }
  return {tri,quad,box,rod,build}
}
export function random(seed){
  return ()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
}
