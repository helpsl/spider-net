// node Montage.js out.png cols scale in1.png in2.png ... (our own RGB, filter-0 PNGs)
const fs=require('fs'),zlib=require('zlib');
const [out,colsS,scS,...ins]=process.argv.slice(2);const cols=+colsS,sc=+scS;
const rd=f=>{const b=fs.readFileSync(f);let o=8,w,h,idat=[];while(o<b.length){const L=b.readUInt32BE(o),t=b.toString('ascii',o+4,o+8),d=b.slice(o+8,o+8+L);if(t==='IHDR'){w=d.readUInt32BE(0);h=d.readUInt32BE(4);}if(t==='IDAT')idat.push(d);o+=12+L;}
const raw=zlib.inflateSync(Buffer.concat(idat)),bpp=(raw.length/h-1)/w;return {w,h,bpp,px:(x,y)=>{const i=y*(w*bpp+1)+1+x*bpp;return [raw[i],raw[i+1],raw[i+2]];}};};
const ims=ins.map(rd).map(im=>process.env.CROPW?{...im,w:+process.env.CROPW}:im),W0=Math.floor(ims[0].w/sc),H0=Math.floor(ims[0].h/sc),rows=Math.ceil(ims.length/cols),W=W0*cols,H=H0*rows;
const rawO=Buffer.alloc((W*3+1)*H);
ims.forEach((im,k)=>{const ox=(k%cols)*W0,oy=Math.floor(k/cols)*H0;for(let y=0;y<H0;y++)for(let x=0;x<W0;x++){let r=0,g=0,b=0;for(let j=0;j<sc;j++)for(let i=0;i<sc;i++){const p=im.px(x*sc+i,y*sc+j);r+=p[0];g+=p[1];b+=p[2];}const n=sc*sc,o=(oy+y)*(W*3+1)+1+(ox+x)*3;rawO[o]=r/n;rawO[o+1]=g/n;rawO[o+2]=b/n;}});
const crc=(()=>{const t=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0;}return b=>{let c=0xffffffff;for(const x of b)c=t[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;};})();
const chunk=(t,d)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(t),d]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([l,td,c]);};
const ih=Buffer.alloc(13);ih.writeUInt32BE(W,0);ih.writeUInt32BE(H,4);ih[8]=8;ih[9]=2;
fs.writeFileSync(out,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(rawO)),chunk('IEND',Buffer.alloc(0))]));
