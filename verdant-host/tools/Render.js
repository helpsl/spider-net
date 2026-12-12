// node Render.js <preset> <out.png> [jsonOverrides] [yawDeg] [pitchDeg]
// Software z-buffer render of wood+leaves+repro with vertex colours and a sun term; PNG via zlib.
// The plant is built by the module in src/verdant-viewer/package.
const fs=require('fs'), zlib=require('zlib');
const [preset,out,ovr,yawS,pitchS]=process.argv.slice(2);
// instances at their finest level, or coarser past 20M triangles; LOD=n draws all at level n
require(__dirname+'/VerdantNode.js').load().then((V)=>{
const cfg=V.flat(preset,{...(ovr?JSON.parse(ovr):{}),organsAsMesh:true});
const out0=V.build(cfg);
const r=require(__dirname+'/../VerdantMesh.js').plantMesh(out0.plant,out0.templates,process.env.LOD?{lod:+process.env.LOD}:{maxTris:2e7});
if(r.lod)console.error('(instances drawn at level '+r.lod+')');
r.stats=out0.plant.stats;
const W=900,H=900, img=new Float32Array(W*H*3), zb=new Float32Array(W*H).fill(1e9);
for(let i=0;i<W*H;i++){const t=Math.floor(i/W)/H; img[i*3]=0.55+0.3*t;img[i*3+1]=0.65+0.25*t;img[i*3+2]=0.8+0.1*t;}
const yaw=(+yawS||35)*Math.PI/180, pit=(+pitchS||12)*Math.PI/180;
const meshes=[r.wood,r.leaves,r.repro].concat(r.support?[r.support]:[]);
let mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];
for(const m of meshes)for(let i=0;i<m.pos.length;i+=3)for(let k=0;k<3;k++){mn[k]=Math.min(mn[k],m.pos[i+k]);mx[k]=Math.max(mx[k],m.pos[i+k]);}
const ctr=[(mn[0]+mx[0])/2,(mn[1]+mx[1])/2,(mn[2]+mx[2])/2], ext=Math.max(mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2])*0.6+0.05;
const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pit),sp=-Math.sin(pit);
const view=(p)=>{let x=p[0]-ctr[0],y=p[1]-ctr[1],z=p[2]-ctr[2];const x1=cy*x-sy*z,z1=sy*x+cy*z;const y2=cp*y-sp*z1,z2=sp*y+cp*z1;return [W/2+x1/ext*W/2, H/2-y2/ext*H/2, z2];};
const sun=[0.4,0.8,0.45];const sl=Math.hypot(...sun);sun.forEach((v,i)=>sun[i]=v/sl);
for(const m of meshes){const P=m.pos,N=m.norm,C=m.col,I=m.idx,A=m.ao;
 for(let t=0;t<I.length;t+=3){const ids=[I[t],I[t+1],I[t+2]];const v=ids.map(i=>view([P[i*3],P[i*3+1],P[i*3+2]]));
  const x0=Math.max(0,Math.floor(Math.min(v[0][0],v[1][0],v[2][0]))),x1=Math.min(W-1,Math.ceil(Math.max(v[0][0],v[1][0],v[2][0])));
  const y0=Math.max(0,Math.floor(Math.min(v[0][1],v[1][1],v[2][1]))),y1=Math.min(H-1,Math.ceil(Math.max(v[0][1],v[1][1],v[2][1])));
  const den=(v[1][1]-v[2][1])*(v[0][0]-v[2][0])+(v[2][0]-v[1][0])*(v[0][1]-v[2][1]); if(Math.abs(den)<1e-9)continue;
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const px=x+0.5,py=y+0.5;
   const a=((v[1][1]-v[2][1])*(px-v[2][0])+(v[2][0]-v[1][0])*(py-v[2][1]))/den,b=((v[2][1]-v[0][1])*(px-v[2][0])+(v[0][0]-v[2][0])*(py-v[2][1]))/den,c=1-a-b;
   if(a<0||b<0||c<0)continue;const z=a*v[0][2]+b*v[1][2]+c*v[2][2];const o=y*W+x;if(z>=zb[o])continue;zb[o]=z;
   const w=[a,b,c];let n=[0,0,0],col=[0,0,0],ao=0;for(let k=0;k<3;k++){const i=ids[k];for(let q=0;q<3;q++){n[q]+=w[k]*N[i*3+q];col[q]+=w[k]*C[i*3+q];}ao+=w[k]*(A?A[i]:1);}
   const nl=Math.hypot(...n)||1;const d=Math.abs((n[0]*sun[0]+n[1]*sun[1]+n[2]*sun[2])/nl);const sh=(0.35+0.75*d)*(0.55+0.45*ao);
   for(let q=0;q<3;q++)img[o*3+q]=col[q]*sh;}}}
const raw=Buffer.alloc((W*3+1)*H);for(let y=0;y<H;y++){raw[y*(W*3+1)]=0;for(let x=0;x<W;x++)for(let q=0;q<3;q++)raw[y*(W*3+1)+1+x*3+q]=Math.max(0,Math.min(255,Math.round(Math.pow(Math.max(0,img[(y*W+x)*3+q]),1/1.6)*255)));}
const crc=(b)=>{let c,crcT=[];for(let n=0;n<256;n++){c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;crcT[n]=c>>>0;}c=0xffffffff;for(const x of b)c=crcT[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
const chunk=(t,d)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(t),d]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([l,td,c]);};
const ih=Buffer.alloc(13);ih.writeUInt32BE(W,0);ih.writeUInt32BE(H,4);ih[8]=8;ih[9]=2;
fs.writeFileSync(out,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]));
console.log(preset,JSON.stringify(r.stats),'extent',(mx[0]-mn[0]).toFixed(2),(mx[1]-mn[1]).toFixed(2),(mx[2]-mn[2]).toFixed(2));
});
