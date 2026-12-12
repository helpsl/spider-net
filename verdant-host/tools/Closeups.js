// node Closeups.js <preset> <out.png>: 3x2 sheet of 450px views: whole side, whole
// high, base, densest repro cluster, a crown leaf, age 0.5 (same frame as whole)
const fs=require('fs'), zlib=require('zlib');
const [preset,out]=process.argv.slice(2);
const {plantMesh}=require(__dirname+'/../VerdantMesh.js');
require(__dirname+'/VerdantNode.js').load().then((V)=>{
const cfg=V.flat(preset,{organsAsMesh:true});
const gen=(c)=>{const o=V.build(c);return plantMesh(o.plant,o.templates,{maxTris:2e7});};
const r=gen(cfg), rY=gen({...cfg,ontogenyAge:0.5});
const S=450;
function render(res,ctr,ext,yawD,pitD){
 const img=new Float32Array(S*S*3), zb=new Float32Array(S*S).fill(1e9);
 for(let i=0;i<S*S;i++){const t=Math.floor(i/S)/S; img[i*3]=0.55+0.3*t;img[i*3+1]=0.65+0.25*t;img[i*3+2]=0.8+0.1*t;}
 const yaw=yawD*Math.PI/180,pit=pitD*Math.PI/180,cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pit),sp=-Math.sin(pit);
 const view=(x,y,z)=>{x-=ctr[0];y-=ctr[1];z-=ctr[2];const x1=cy*x-sy*z,z1=sy*x+cy*z;return [S/2+x1/ext*S/2,S/2-(cp*y-sp*z1)/ext*S/2,sp*y+cp*z1];};
 const sun=[0.4,0.8,0.45].map(v=>v/Math.hypot(0.4,0.8,0.45));
 for(const m of [res.wood,res.leaves,res.repro]){const P=m.pos,N=m.norm,C=m.col,I=m.idx,A=m.ao;
  for(let t=0;t<I.length;t+=3){const ids=[I[t],I[t+1],I[t+2]];const v=ids.map(i=>view(P[i*3],P[i*3+1],P[i*3+2]));
   if(v.some(q=>q[2]<-ext*3))continue;
   const x0=Math.max(0,Math.floor(Math.min(v[0][0],v[1][0],v[2][0]))),x1=Math.min(S-1,Math.ceil(Math.max(v[0][0],v[1][0],v[2][0])));
   const y0=Math.max(0,Math.floor(Math.min(v[0][1],v[1][1],v[2][1]))),y1=Math.min(S-1,Math.ceil(Math.max(v[0][1],v[1][1],v[2][1])));
   if(x1<x0||y1<y0)continue;
   const den=(v[1][1]-v[2][1])*(v[0][0]-v[2][0])+(v[2][0]-v[1][0])*(v[0][1]-v[2][1]); if(Math.abs(den)<1e-9)continue;
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const px=x+0.5,py=y+0.5;
    const a=((v[1][1]-v[2][1])*(px-v[2][0])+(v[2][0]-v[1][0])*(py-v[2][1]))/den,b=((v[2][1]-v[0][1])*(px-v[2][0])+(v[0][0]-v[2][0])*(py-v[2][1]))/den,c=1-a-b;
    if(a<0||b<0||c<0)continue;const z=a*v[0][2]+b*v[1][2]+c*v[2][2];const o=y*S+x;if(z>=zb[o])continue;zb[o]=z;
    const w=[a,b,c];let n=[0,0,0],col=[0,0,0],ao=0;for(let k=0;k<3;k++){const i=ids[k];for(let q=0;q<3;q++){n[q]+=w[k]*N[i*3+q];col[q]+=w[k]*C[i*3+q];}ao+=w[k]*(A?A[i]:1);}
    const d=Math.abs((n[0]*sun[0]+n[1]*sun[1]+n[2]*sun[2])/(Math.hypot(...n)||1));const sh=(0.35+0.75*d)*(0.55+0.45*ao);
    for(let q=0;q<3;q++)img[o*3+q]=col[q]*sh;}}}
 return img;
}
let mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];
for(const m of [r.wood,r.leaves,r.repro].concat(r.support?[r.support]:[]))for(let i=0;i<m.pos.length;i+=3)for(let k=0;k<3;k++){mn[k]=Math.min(mn[k],m.pos[i+k]);mx[k]=Math.max(mx[k],m.pos[i+k]);}
const size=Math.max(mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2]);
const ctr=[(mn[0]+mx[0])/2,(mn[1]+mx[1])/2,(mn[2]+mx[2])/2], ext=size*0.6+0.05;
// sampled
function densest(P,R){const n=P.length/3;if(!n)return null;const st=Math.max(1,Math.floor(n/1500));let best=-1,bi=0;
 for(let i=0;i<n;i+=st){let c=0;for(let j=0;j<n;j+=st){const dx=P[i*3]-P[j*3],dy=P[i*3+1]-P[j*3+1],dz=P[i*3+2]-P[j*3+2];if(dx*dx+dy*dy+dz*dz<R*R)c++;}if(c>best){best=c;bi=i;}}
 return [P[bi*3],P[bi*3+1],P[bi*3+2]];}
const views=[];
views.push(['whole',render(r,ctr,ext,30,10)]);
views.push(['high',render(r,ctr,ext,120,45)]);
const baseExt=Math.max(0.25,Math.min(size*0.18,(cfg.trunkRadius||0.1)*8));
views.push(['base',render(r,[0,baseExt*0.55,0],baseExt,30,8)]);
const rc=densest(r.repro.pos,size*0.06);
views.push(['repro',rc?render(r,rc,Math.max(0.06,size*0.07),30,5):null]);
// a leaf on the crown's sunny outside, at its height median
let lp=null;{const P=r.leaves.pos,n=P.length/3;if(n){let best=-1e9;for(let i=0;i<n;i+=Math.max(1,Math.floor(n/4000))){const s=P[i*3]*0.5+P[i*3+2]*0.8+P[i*3+1]*0.3;if(s>best){best=s;lp=[P[i*3],P[i*3+1],P[i*3+2]];}}}}
views.push(['leaf',lp?render(r,lp,Math.max(0.08,size*0.11),210,15):null]);
views.push(['age0.5',render(rY,ctr,ext,30,10)]);
const W=S*3,H=S*2,raw=Buffer.alloc((W*3+1)*H);
views.forEach(([name,img],k)=>{const ox=(k%3)*S,oy=Math.floor(k/3)*S;for(let y=0;y<S;y++){raw[(oy+y)*(W*3+1)]=0;for(let x=0;x<S;x++)for(let q=0;q<3;q++){let v=img?Math.round(Math.pow(Math.max(0,img[(y*S+x)*3+q]),1/1.6)*255):200;if(x==0||y==0)v=255;raw[(oy+y)*(W*3+1)+1+(ox+x)*3+q]=Math.max(0,Math.min(255,v));}}});
const crcT=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;crcT[n]=c>>>0;}
const crc=(b)=>{let c=0xffffffff;for(const x of b)c=crcT[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
const chunk=(t,d)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(t),d]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([l,td,c]);};
const ih=Buffer.alloc(13);ih.writeUInt32BE(W,0);ih.writeUInt32BE(H,4);ih[8]=8;ih[9]=2;
fs.writeFileSync(out,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]));
console.log(preset,'size',size.toFixed(2),'repro',rc?rc.map(v=>v.toFixed(2)).join(','):'none','leaf',lp?lp.map(v=>v.toFixed(2)).join(','):'none');
});
