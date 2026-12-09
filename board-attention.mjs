// Dense self-attention over occupied friendly board positions only.
// Weights are row-major [input,output]; cross-attention consumes the residual Y.
export const WIDTH=10, HEADS=2, DK=4, DV=5;
const Q=HEADS*DK,V=HEADS*DV,SCALE=1/Math.sqrt(DK);
export const BQ=0,BK=WIDTH*Q,BV=BK+WIDTH*Q,BO=BV+WIDTH*V,EXTRA=BO+V*WIDTH;
export function initializeBoard(w,start,random){
 // Zero output projection gives an exact identity on migration; Q/K/V break symmetry.
 for(let i=0;i<BO;i++)w[start+i]=(random()-.5)*.6;
}
const zeros=(n,width)=>Array.from({length:n},()=>new Float64Array(width));
function project(w,offset,width,x){
 const y=new Float64Array(width);
 for(let d=0;d<x.length;d++){const b=offset+d*width;for(let k=0;k<width;k++)y[k]+=x[d]*w[b+k];}
 return y;
}
function backProject(w,offset,x,dy,dx,dw){
 for(let d=0;d<x.length;d++){
  const b=offset+d*dy.length;let sum=0;
  for(let k=0;k<dy.length;k++){dw[b+k]+=x[d]*dy[k];sum+=w[b+k]*dy[k];}
  dx[d]+=sum;
 }
}
export function boardForward(w,start,x){
 const n=x.length,q=x.map(e=>project(w,start+BQ,Q,e)),k=x.map(e=>project(w,start+BK,Q,e)),v=x.map(e=>project(w,start+BV,V,e));
 const c=zeros(n,V),a=Array.from({length:HEADS},()=>zeros(n,n));
 for(let h=0;h<HEADS;h++)for(let i=0;i<n;i++){
  const row=a[h][i],qs=h*DK,vs=h*DV;let mx=-Infinity,z=0;
  for(let j=0;j<n;j++){let s=0;for(let d=qs;d<qs+DK;d++)s+=q[i][d]*k[j][d];row[j]=s*SCALE;mx=Math.max(mx,row[j]);}
  for(let j=0;j<n;j++)z+=(row[j]=Math.exp(row[j]-mx));
  for(let j=0;j<n;j++){const p=(row[j]/=z);for(let d=vs;d<vs+DV;d++)c[i][d]+=p*v[j][d];}
 }
 const y=c.map((ci,i)=>{const out=project(w,start+BO,WIDTH,ci);for(let d=0;d<WIDTH;d++)out[d]+=x[i][d];return out;});
 return {x,q,k,v,a,c,y};
}
export function boardBackward(w,start,{x,q,k,v,a,c},dy,dw){
 const n=x.length,dx=dy.map(g=>g.slice()),dc=zeros(n,V),dq=zeros(n,Q),dk=zeros(n,Q),dv=zeros(n,V);
 for(let i=0;i<n;i++)backProject(w,start+BO,c[i],dy[i],dc[i],dw);
 for(let h=0;h<HEADS;h++)for(let i=0;i<n;i++)for(let j=0;j<n;j++){
  const p=a[h][i][j],vs=h*DV,qs=h*DK;let s=0;
  for(let d=vs;d<vs+DV;d++){dv[j][d]+=p*dc[i][d];s+=dc[i][d]*(v[j][d]-c[i][d]);}
  const ds=p*s*SCALE;
  for(let d=qs;d<qs+DK;d++){dq[i][d]+=ds*k[j][d];dk[j][d]+=ds*q[i][d];}
 }
 for(let i=0;i<n;i++){backProject(w,start+BQ,x[i],dq[i],dx[i],dw);backProject(w,start+BK,x[i],dk[i],dx[i],dw);backProject(w,start+BV,x[i],dv[i],dx[i],dw);}
 return dx;
}
