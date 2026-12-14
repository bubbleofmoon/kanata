import * as T from 'three'
import {center,grade,ground,mix} from './route'
import {batch,random} from './geometry'

function wires(g,a,b,sag,n=10) {
  let prev=a
  for(let i=1;i<=n;i++){
    const t=i/n
    const next=a.map((v,j)=>mix(v,b[j],t)-(j===1?4*sag*t*(1-t):0))
    g.rod(prev,next,.019,0x273142,4)
    prev=next
  }
}
export function crossing(g){
  const {box,rod}=g
  const angle=Math.atan(.155)
  for(let x=-144;x<144;x+=.75) {
    box(x,10.303,.155*x, .22,.112,2.14,0x4d4144,angle)
  }
  for(const s of [-1,1]){
    box(0,10.4,s*.58,300,.14,.12,0x4e5661,angle)
    box(0,10.481,s*.58,300,.024,.08,0xc6c6cb,angle)
    box(0,10.38,1.6*s,8,.08,.22,0xf2b923,angle)
    const x=s*3.93,z=-2.74+.155*x
    rod([x,10.3,z],[x,14.5,z],.115,0x222732)
    for(let i=0;i<10;i++){
      rod([x,10.3+.4*i,z],[x,10.5+.4*i,z],.121,0xffc139)
    }
    for (const j of [-1,1]) {
      for(let k=-3;k<=3;k++){
        boxSign(g,x+k*.21,14.33+j*k*.158,z+j*.11,.282,.19,.16,j*.645,k%2?0x262733:0xffc22a)
      }
      const y=13.12+j*.217
      rod([x,y,z-.08],[x,y,z-.32],.218,0x242831,12)
      rod([x,y,z-.32],[x,y,z-.34],.154,0xb32528,12)
      rod([x-s*.42,10.38,z],[x-s*.42,15.46,z+s*.35],.053,0xffce4b)
    }
    box(x,11.02,z-.01,.58,1,.48,0xffb32a)
    for(let n=0;n<32;n++){
      const u=s*(5+n*3)
      for(const t of [-3.6,3.6]) {
        box(u,10.85,u*.155+t,.09,1.25,.11,0x555c61)
        box(u+s*1.5,11.4,(u+s*1.5)*.155+t,3.12,.08,.095,0x62676b,angle)
      }
    }
  }
  for(let x=-115;x<=115;x+=23){
    rod([x+6,10,3+(x+6)*.155],[x+6,18.43,3+(x+6)*.155],.14,0x616573)
    box(x+6,17.2,.155*(x+6),.14,.14,6.8,0x444f59,angle)
    for(let j=0;j<3;j++){
      wires(g,[x+6,16.36+j*.4,(x+6)*.155+j],[x+29,16.36+j*.4,(x+29)*.155+j],j===0?.015:.46)
    }
  }
  for(const [side,start] of [[-1,-102],[1,-112]]){
    let last
    for(let z=start;z<=-5;z+=24){
      const x=center(z)+side*3.93, y=grade(z)
      rod([x,y-.1,z],[x,y+9.3,z],.16,0x77777a,9,.101)
      box(x,y+8.7,z,2.7,.13,.12,0x51555d)
      box(x,y+6.43,z,.54,.86,.51,0x656878)
      for(let j=0;j<5;j++){
        rod([x,y+.13+j*.26,z],[x,y+.26+j*.26,z],.17,j%2?0x282833:0xffb73c)
        const dx=x+side*((j%3)-1)*1.14,dy=y+(j<3?9:6.82)
        rod([dx,dy-.3,z],[dx,dy,z],.065,0xc6cfcd)
        if(last)wires(g,[last.x+dx-x,last.y+dy-y,last.z],[dx,dy,z],.54+j*.07)
      }
      last={x,y,z}
    }
  }
  // Roadside vending machine, original graphic panels.
  const x=center(-55)-3.83, z=-55, y=grade(z)
  box(x,y+1,z,.84,2,1.43,0xe83d31)
  box(x+.43,y+1.42,z,.04,.86,1.29,0xdeebf3)
  box(x+.432,y+.43,z,.055,.24,.87,0x323547)
  box(x+.431,y+.81,z+.39,.055,.3,.29,0x42424a)
  for(let i=0;i<3;i++){
    box(x+.46,y+1.04+i*.27,z,.03,.05,1.25,0x364056)
    for(let j=0;j<10;j++){
      box(x+.471,y+1.17+i*.27,z-.55+j*.122,.03,.181,.091,[0xe63321,0x178684,0x248ee1,0xffc957][(i*7+j)%4])
    }
  }
}
function boxSign(g,x,y,z,w,h,d,a,c){
  const p=(u,v,t)=>[x+u*Math.cos(a)-v*Math.sin(a),y+u*Math.sin(a)+v*Math.cos(a),z+t]
  for(const s of [-1,1]){
    g.quad(p(-w/2,-h/2,s*d/2),p(w/2,-h/2,s*d/2),p(w/2,h/2,s*d/2),p(-w/2,h/2,s*d/2),c)
    g.quad(p(-w/2,s*h/2,-d/2),p(w/2,s*h/2,-d/2),p(w/2,s*h/2,d/2),p(-w/2,s*h/2,d/2),c)
  }
}

export function train(material){
  const g=batch()
  const {box,rod}=g
  for(const x of [-7,7]){
    box(x,1.96,0,13.58,2.9,2.47,0xffeaca)
    box(x,.98,0,13.72,1.12,2.51,0x207653)
    box(x,3.37,0,13.7,.2,2.55,0x1d855c)
    box(x,3.6,0,13.52,.27,2.45,0x747d80)
    box(x,3.84,0,7.3,.34,1.65,0xadc4c6)
    box(x,.42,0,12,.55,1.93,0x243042)
    for (const j of [-1,1]){
      box(x+j*6.815,2.34,0,.04,1.33,2.19,0x203342)
      box(x+j*6.86,2.37,0,.04,1.22,.08,0xeee9d9)
      for(const k of [-1,1]){
        rod([x+j*6.8,1.27,k*.84],[x+j*6.92,1.27,k*.84],.144,0xffe6ad,12)
        rod([x+4*j+k*.9,.32,-1],[x+4*j+k*.9,.32,1],.34,0x202633,12)
      }
      for(let k=-5;k<=5;k++){
        const u=x+k*1.2
        if(Math.abs(k)===3)box(u,1.9,j*1.268,1.17,2.61,.064,0x387e67)
        box(u,2.38,j*1.31,1.02,1.24,.055,0x212b37)
        box(u,2.38,j*1.35,.922,1.14,.04,0x41657a)
        box(u,2.67,j*1.38,.91,.049,.02,0x93a1a4)
      }
    }
    for(const s of [-1,1]){
      rod([x-1,3.98,s*.51],[x+.58,4.62,s*.51],.043,0x293241)
      rod([x+.58,4.62,s*.51],[x-.59,5.71,s*.51],.043,0x293241)
    }
    box(x-.59,5.73,0,.18,.07,2,0x232c38)
  }
  const result=g.build(material)
  result.rotation.y=-Math.atan(.155)
  return result
}

export function garden(g,material){
  const rng=random(5531)
  const points=[], greens=[0x244f45,0x3f753c,0x69983b,0x93bb39,0xabca43]
  const cluster=(x,y,z,r,h,c)=>points.push([x,y,z,r,h,c])
  function tree(x,z,size){
    const y=ground(x,z)-.4
    g.rod([x,y,z],[x,y+size*.85,z],size*.043,0x544239,7,size*.021)
    for(let i=0;i<17;i++){
      const a=rng()*6.283,u=(rng()*.29+.02)*size,v=.6+rng()*.38-u/size*.5
      const X=x+u*Math.sin(a),Z=z+u*Math.cos(a)
      if(i%3===0)g.rod([x,y+size*.36,z],[X,y+size*v,Z],.095,0x574334,5,.036)
      cluster(X,y+size*v,Z,size*(.12+rng()*.12),size*.16,greens[Math.max(0,Math.floor(v*6)-2)])
    }
  }
  for (let i=0;i<150;i++) tree((rng()-.5)*220,-150-rng()*72,7+rng()*12)
  for (let i=0;i<90;i++) tree((i%2?1:-1)*(24+rng()*80),-9-rng()*152,5+9*rng())
  for(const s of [-1,1]){
    for(let z=-130;z< -6;z+=.51){
      if(s===1&&((z>-51&&z< -42)||z>-21)) continue
      const x=center(z)+s*(4.75+.53*rng()),y=grade(z)
      if(rng()<.077) tree(x+s*2.2,z,5+rng()*5)
      const h=(s===1?2.1:1.45)+(z> -15?-1:0)
      cluster(x,y+h,z,.82,.73+rng()*.48,greens[1+Math.floor(rng()*3)])
      if(z< -98 || Math.sin(z*.28+s)>.62)continue
      const bushHeight=.49+rng()*.4, bushX=center(z)+s*(3.96+rng()*.19)
      cluster(bushX,y+bushHeight*.54,z,.51,bushHeight*.67,greens[1+Math.floor(rng()*2)])
      for(let k=0;k<13;k++){
        const u=bushX-s*(.22+rng()*.36)
        const v=y+rng()*bushHeight,w=z+rng()*.47
        const size=.08+rng()*.09, tint=greens[Math.floor(4*rng())]
        const a=[u,v,w],b=[u-s*size,v+size*.53,w+.04],c=[u-s*size*1.5,v+size*1.45,w-.04],d=[u-s*size*.3,v+size*.8,w-.09]
        g.tri(a,b,c,tint);g.tri(c,d,a,tint)
      }
      for(let j=0;j<4;j++){
        const u=bushX+s*(rng()*.53-.31),v=y+bushHeight+.24*rng(),w=z+.4*rng()
        const tint=[0x7887ef,0xa399fd,0x8bcaff,0xd5baff,0x717cfa][Math.floor(rng()*5)]
        cluster(u,v,w,.137,.14,tint)
        for(let n=0;n<14;n++){
          const a=rng()*Math.PI*2,r=rng()*.153,b=u+Math.sin(a)*r,c=w+Math.cos(a)*r
          const l=v+Math.sqrt(.024-r*r),d=.045
          const color=n%3?tint:0xdfd9ff
          g.tri([b-d,l,c],[b+d,l,c],[b,l+.037,c+d],color)
          g.tri([b-d,l,c],[b+d,l,c],[b,l+.03,c-d],color)
        }
      }
    }
  }
  const mesh=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),material,points.length)
  const o=new T.Object3D()
  points.forEach(([x,y,z,r,h,c],i)=>{
    o.position.set(x,y,z);o.scale.set(r,h,r*.89);o.rotation.y=i*.671;o.updateMatrix()
    mesh.setMatrixAt(i,o.matrix);mesh.setColorAt(i,new T.Color(c))
  })
  mesh.castShadow=true;mesh.receiveShadow=true
  return mesh
}
