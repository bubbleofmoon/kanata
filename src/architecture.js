import * as T from 'three'
import dataset from '../data/plateau.json'
import map from '../data/kamakura.json'
import {local,ground,center,grade,mix} from './route'
import {random} from './geometry'

export function architecture(g){
  const {box,tri,quad}=g, rng=random(984)
  const pick=a=>a[Math.floor(rng()*a.length)]
  for (const {footprint:p,height,base} of dataset.buildings) {
    const h=base+height
    const wall=pick([0xffeed5,0xdfd9d0,0xe9c7ac,0xf5f4e7,0xc6d5d9])
    const roof=pick([0x34415c,0x324b59,0x594748,0x394555])
    const trim=pick([0x443742,0x574c52,0x775e4e])
    const floors=Math.max(1,Math.round(height/3.3))
    const centerX=p.reduce((s,a)=>s+a[0],0)/p.length
    const centerZ=p.reduce((s,a)=>s+a[1],0)/p.length
    const detailed=Math.abs(centerX)<65 && centerZ>-148
    const peak=height<12 && p.length<10 && detailed
    const top=h-(peak?1:0)
    const sign=Math.sign(T.ShapeUtils.area(p.map(([x,z])=>new T.Vector2(x,z))))
    for(const [i,j,k] of T.ShapeUtils.triangulateShape(p.map(([x,z])=>new T.Vector2(x,z)),[])){
      tri(...[i,j,k].map(n=>[p[n][0],top,p[n][1]]),roof)
    }
    for(let i=0;i<p.length;i++){
      const [x,z]=p[i], [X,Z]=p[(i+1)%p.length]
      const w=Math.hypot(X-x,Z-z)
      if (w<.01) continue
      const a=Math.atan2(Z-z,X-x)
      const bottom=Math.min(base-1,ground(x,z)-2,ground(X,Z)-2)
      quad([x,bottom,z],[X,bottom,Z],[X,top,Z],[x,top,z],wall)
      if(peak) tri([x,top,z],[X,top,Z],[centerX,h+.75,centerZ],roof)
      if(!detailed) continue
      function panel(u,y,offset,b,l,d,c){
        box(x+Math.cos(a)*u+sign*Math.sin(a)*offset,y,z+Math.sin(a)*u-sign*Math.cos(a)*offset,b,l,d,c,a)
      }
      panel(w/2,top,.12,w+.45,.26,.58,roof)
      panel(w/2,top-.23,.06,w+.24,.12,.3,trim)
      panel(w/2,base+.16,.02,w,.32,.1,0x8c8584)
      if (w<2) continue
      panel(.11,(top+base)/2,.06,.13,top-base,.14,trim)
      const bays=Math.max(1,Math.floor(w/2.7))
      for(let j=0;j<floors;j++){
        const y=base+(j+.53)*(top-base)/floors
        const balcony=j>0 && w>4 && rng()<.45
        if (balcony) {
          panel(w/2,y-1.07,.44,w-.3,.2,1,wall)
          panel(w/2,y-.55,.88,w-.3,.84,.13,trim)
          panel(w/2,y-.08,.88,w-.24,.06,.15,0xcdd5d5)
        }
        for(let k=0;k<bays;k++){
          const m=(k+.5)*w/bays, width=Math.min(1.78,w/bays-.4)
          const glass=pick([0x446482,0x7398a8,0x2d4156,0x314b64,0x88b4c4])
          panel(m,y,.035,width,1.48,.12,trim)
          panel(m,y,.102,width-.16,1.31,.025,glass)
          panel(m,y,.126,.065,1.35,.04,trim)
          panel(m,y+.49,.13,width-.12,.06,.05,trim)
          panel(m,y+.81,.22,width+.25,.085,.48,roof)
          panel(m,y-.72,.145,width+.1,.1,.28,wall)
        }
      }
    }
  }
}

export function land(g){
  const {quad,box}=g
  // Grid slopes, a retaining wall and beach. Approach and crossing stay unobstructed.
  function p(x,t,lower=false){
    const z=t+.155*x
    return [x,lower?Math.min(3.2,(54-t)*.102):ground(x,z),z]
  }
  for(let x=-270;x<270;x+=2){
    for(let t=Math.abs(x)>116?-5.6:-201.6;t<16.3;t+=2){
      const col=t>-5?0xb6b1a5:0x88b265
      quad(p(x,t),p(x+2,t),p(x+2,t+2),p(x,t+2),col)
    }
    quad(p(x,16.4),p(x+2,16.4),p(x+2,16.4,true),p(x,16.4,true),0x92918b)
    quad(p(x,16.4,true),p(x+2,16.4,true),p(x+2,60,true),p(x,60,true),0xf6d392)
  }
  for(const f of map.features.filter(f=>f.type==='road'&&!map.ways.includes(f.id))){
    const w=({service:3,tertiary:5,residential:4,unclassified:4,footway:1.5})[f.kind]||0
    if(!w) continue
    const points=f.points.map(local)
    for(let i=1;i<points.length;i++){
      const [x,z]=points[i-1], [X,Z]=points[i], n=Math.ceil(Math.hypot(X-x,Z-z)/2)
      const a=Math.atan2(Z-z,X-x)
      function at(t,d){
        const u=mix(x,X,t)+Math.sin(a)*d,v=mix(z,Z,t)-Math.cos(a)*d
        return [u,ground(u,v)+.09,v]
      }
      for(let j=0;j<n;j++){
        const [u,,v]=at(j/n,0)
        if(v-.155*u> -4 || v< -186 || Math.abs(u)>110 || Math.abs(u-center(v))<4)continue
        quad(at(j/n,w/2),at(j/n,-w/2),at((j+1)/n,-w/2),at((j+1)/n,w/2),0xa4aaae)
      }
    }
  }
  function strip(x,z,offset=0){return [center(z)+x,grade(z)+offset,z]}
  const rng=random(1365)
  for(let z=-175;z<10;z++){
    const band=(a,b,c,y=0)=>quad(strip(a,z,y),strip(b,z,y),strip(b,z+1,y),strip(a,z+1,y),c)
    band(-3.65,3.65,0x939ba8)
    for(const s of [-1,1]){
      band(s*3.65,s*4.28,0xc2bfb3,.04)
      band(s*3.4,s*3.53,0xfff7d8,.018)
      if(z<-6) {
        band(s*3.73,s*3.76,0x676b78,.05)
        if(z%5===0){
          for(let k=0;k<6;k++) box(center(z)+s*3.95,grade(z)+.06-k*.006,z+k*.06,.42,.02,.027,0x4d535b)
        }
      }
      if(z> -15 || (s===1&&z> -50&&z< -41)) continue
      const h=s===-1?1.45:2.2
      const x=center(z+.5)+s*4.4, y=grade(z+.5)
      const a=-Math.atan(center(z+1)-center(z))
      box(x,y+h/2-.5,z+.5,.32,h+1,1.05,0x73777b,a)
      for(let j=0;j<Math.floor(h/.32);j++){
        box(x-.17*s,y+.15+j*.32,z+.5,.05,.307,.98,rng()>.5?0x9f9994:0x89878a,a)
      }
      box(x,y+h,z+.5,.52,.13,1.08,0xd2cebf,a)
    }
  }
  // Coastal road and markings.
  const coast=(x,t,h)=>[x,h,.155*x+t]
  for(const [a,b,c,h] of [[5,15,0x858896,10.32],[5.6,5.76,0xfff4dc,10.34],[10,10.18,0xffb552,10.34],[14.4,14.56,0xfff4dc,10.34]]){
    quad(coast(-135,a,h),coast(135,a,h),coast(135,b,h),coast(-135,b,h),c)
  }
  for(let x=-260;x<260;x+=3){
    box(x,10.63,15.5+.155*x,.11,1.05,.11,0xf0ece3)
    box(x+1.5,10.99,15.5+.155*(x+1.5),3.09,.15,.1,0xf7f3ec,.154)
  }
}
