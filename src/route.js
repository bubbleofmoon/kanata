import map from '../data/kamakura.json'
import terrain from '../data/terrain.json'

export const clamp = (a,b,c) => Math.max(b,Math.min(a,c))
export const mix = (a,b,t) => a+(b-a)*t
export const rad = Math.PI/180
// Local tangent approximation within this one block. X east, Z south.
export function local([lon,lat]){
  const x=(lon-map.origin[0])*90945, z=(map.origin[1]-lat)*110946
  return [x-.0034*z,z+.0034*x]
}
export const path = map.path.map(local)
export const distances=[0]
for (let i=1;i<path.length;i++){
  distances.push(distances[i-1]+Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]))
}
export const length=distances.at(-1)
export function along(meters) {
  const s=clamp(meters,0,length)
  const i=distances.findIndex((d,i)=>i>0 && d>=s)
  const t=(s-distances[i-1])/(distances[i]-distances[i-1])
  const [x,z]=path[i-1], [u,v]=path[i]
  return [mix(x,u,t),mix(z,v,t)]
}
export function center(z) {
  let i=path.findIndex((p,i)=>i>0 && p[1]>=z)
  if (i===-1) i=path.length-1
  const [x0,z0]=path[i-1],[x1,z1]=path[i]
  return mix(x0,x1,(z-z0)/(z1-z0))
}
export function height(x,z) {
  const row=terrain.decimetres
  const u=clamp((x-terrain.xmin)/terrain.step,0,row[0].length-1.001)
  const v=clamp((z-terrain.zmin)/terrain.step,0,row.length-1.001)
  const i=Math.floor(u), j=Math.floor(v)
  const sample=y=>mix(row[y][i]??0,row[y][i+1]??0,u-i)
  return mix(sample(j), sample(j+1),v-j)/10
}
// Smooth the road bed between observations, keeping the seaside railway level.
const grades=path.map(([x,z])=>[z,height(x,z)])
grades.push([-2,10.27],[2,10.27])
export function grade(z) {
  if(z>=2) return 10.27
  const i=grades.findIndex(([v],i)=>i>0 && v>=z)
  const [a,b]=grades[i-1],[c,d]=grades[i]
  return mix(b,d,(z-a)/(c-a))
}
export function ground(x,z) {
  const track=z-.155*x
  const near = clamp((Math.abs(x-center(z))-5.5)/2.5,0,1)
  const sea = Math.max(0, Math.min(3.2,(54-track)*.102))
  if(track>16.4) return sea
  if(track>=-2) return 10.22
  const hills = mix(height(x,z),10.22,clamp((track+6)/4,0,1))
  return mix(grade(z)-.08,hills,near)
}
