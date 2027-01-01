// Canvas drawings of the golden home, taken over from the approved sample. Compact on purpose: pure drawing maths.
// @ts-nocheck
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || !!document.querySelector('[data-ui-motion="reduced"]');

/**
 * The golden core, drawn over `box` on a canvas that may be bigger than it. Asleep its particles float everywhere;
 * wake() swirls them together, closes the rings and sends one wave out; sleep() lets them go again. `target` (0 to 1)
 * is how lively she is right now.
 */
export class WakeCore {
  el: HTMLCanvasElement; box: HTMLElement; c: CanvasRenderingContext2D;
  level = 0.15; target = 0.15; t = 0; form = 0; goal = 0; wave = 9; spin = 0; p: any[] = []; on = false; still = false; o?: ResizeObserver;
constructor(el: HTMLCanvasElement, box: HTMLElement, awake: boolean){this.el=el;this.box=box;this.c=el.getContext('2d')!;this.form=awake?1:0;this.goal=this.form;let s=11;const R=()=>(s=(s*16807)%2147483647)/2147483647,n=1500,g=Math.PI*(3-Math.sqrt(5));
for(let i=0;i<n;i++){const y=1-2*(i+.5)/n,r=Math.sqrt(1-y*y);this.p.push({h:[Math.cos(g*i)*r,y,Math.sin(g*i)*r],r:(i*7919%100)/100,x:R()*2-1,y:R()*2-1,d:R(),w:R()*6.28,q:null})}}
start(){if(calm()){this.still=true;this.t=2;this.draw(0);this.o=new ResizeObserver(()=>this.draw(0));this.o.observe(this.el);return}this.on=true;let last=0;const f=n=>{if(!this.on)return;requestAnimationFrame(f);if(n-last<30)return;const d=last?Math.min(.1,(n-last)/1000):.03;last=n;this.t+=d;this.level+=(this.target-this.level)*d*5;this.wave+=d;
if(this.form<this.goal){this.form=Math.min(1,this.form+d/3);if(this.form===1)this.wave=0}else if(this.form>this.goal)this.form=Math.max(0,this.form-d/1.8);this.spin+=d*(1+5*Math.sin(Math.PI*this.form));this.draw(d)};requestAnimationFrame(f)}
stop(){this.on=false;if(this.o)this.o.disconnect()}
wake(){this.goal=1;if(this.still){this.form=1;this.draw(0)}}
sleep(){this.goal=0;if(this.still){this.form=0;this.draw(0)}}
draw(){const e=this.el,w=e.clientWidth,h=e.clientHeight,b=e.getBoundingClientRect(),box=this.box;if(!w||!b.width||!box)return;const q=Math.min(devicePixelRatio||1,2),z=w/b.width,a=box.getBoundingClientRect(),W=Math.round(w*q),H=Math.round(h*q);if(e.width!==W||e.height!==H){e.width=W;e.height=H}
const c=this.c,T=Math.PI*2,t=this.t,F=this.form,cx=((a.left+a.right)/2-b.left)*z,cy=((a.top+a.bottom)/2-b.top)*z,k=a.width*z/720||1;c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,W,H);c.setTransform(k*q,0,0,k*q,cx*q,cy*q);c.globalCompositeOperation='lighter';
const cl=x=>Math.max(0,Math.min(1,x)),sm=x=>{x=cl(x);return x*x*(3-2*x)},flash=this.wave<1.1?Math.pow(1-this.wave/1.1,2):0;
/* glow: an ember while asleep */
const G=sm(F*1.3-.2),gr=260+40*G+flash*420;let g=c.createRadialGradient(0,0,0,0,0,gr);g.addColorStop(0,'rgba(255,190,90,'+Math.min(1,.10+.05*Math.sin(t*1.5)+G*(.28+this.level*.5)+flash*.6)+')');g.addColorStop(.25,'rgba(255,120,20,'+(.05+.17*G+flash*.25)+')');g.addColorStop(1,'rgba(255,90,0,0)');c.fillStyle=g;c.fillRect(-gr,-gr,gr*2,gr*2);
/* rings close one after the other, from wide to their place */
const s=this.spin;const ring=(o,f)=>{const u=sm((F-.45-o*.06)/.3);if(!u)return;c.save();const m=1+(1-u)*.55;c.scale(m,m);c.globalAlpha=u;f(u);c.restore()},arc=(r,A,S,l,col,d)=>{c.beginPath();c.setLineDash(d||[]);c.lineWidth=l;c.strokeStyle=col;c.arc(0,0,r,A,A+S);c.stroke()};
ring(0,u=>{for(let i=0;i<5;i++){arc(206,s*.3+i*T/5,.85*u,7,'#ff9d2e');arc(206,s*.3+i*T/5+.9,.25*u,2,'#ffd79a')}});ring(1,u=>{for(let i=0;i<3;i++)arc(222,-s*.5+i*T/3,1.2*u,2.5,'#ffc46b')});ring(2,u=>{arc(238,-T/4,T*u,12,'rgba(255,157,46,.3)',[2,5]);arc(252,s*.15,T*.62*u,1.5,'#ff9d2e');arc(252,s*.15+T*.7,T*.2*u,5,'#ffe2b3')});ring(3,u=>{arc(290,T/4,T*u,1,'rgba(255,180,90,.4)');arc(290,-t*.1,T*u,7,'rgba(255,180,90,.4)',[1,T*290/60-1])});ring(4,u=>{for(let i=0;i<4;i++)arc(312,s*.08+i*T/4,.5*u,3,'#c96f12')});c.setLineDash([]);
/* particles */
const A=t*.35,ca=Math.cos(A),sa=Math.sin(A),L=-cx/k,Rr=(w-cx)/k,Tp=-cy/k,Bt=(h-cy)/k,pts=[];
for(const p of this.p){const[x,y,v]=p.h,wv=Math.sin(x*4+t*2)*Math.cos(y*5-t*1.6)+Math.sin(v*6+t*2.4)*.5,R=150*(1+wv*(.06+this.level*.16)),hx=(x*ca+v*sa)*R,hz=v*ca-x*sa,hy=(y*.95+hz*.18)*R,f=sm((F*1.45-p.d*.45));let X=hx,Y=hy;
if(f<1){const fx=L+(p.x+1)/2*(Rr-L)+Math.sin(t*.35+p.w)*26,fy=Tp+(p.y+1)/2*(Bt-Tp)+Math.cos(t*.28+p.w*2)*26,r0=Math.hypot(fx,fy),a0=Math.atan2(fy,fx),r1=Math.hypot(hx,hy);let da=Math.atan2(hy,hx)-a0;da=((da%T)+T)%T;if(f>0&&p.a!=null)da+=T*Math.round((p.a-da)/T);p.a=da;da+=T*.35*p.r;const rr=r0+(r1-r0)*f,aa=a0+da*f;X=Math.cos(aa)*rr;Y=Math.sin(aa)*rr;if(f>0&&p.q&&this.goal>F||f>0&&p.q&&this.goal<F){c.globalAlpha=.5*Math.sin(Math.PI*f);c.strokeStyle='#ff9d2e';c.lineWidth=1.2;c.beginPath();c.moveTo(p.q[0]-(X-p.q[0])*1.2,p.q[1]-(Y-p.q[1])*1.2);c.lineTo(X,Y);c.stroke()}}
p.q=[X,Y];pts.push([X,Y,hz]);const d=(hz+1)/2,al=.18+d*.82,tw=.22+.3*(.5+.5*Math.sin(t*1.3+p.w*3));c.globalAlpha=al*f+tw*(1-f);c.fillStyle=p.r>.8?'#fff3dd':p.r>.4?'#ffb85a':'#ff8418';const S=.8+d*2.2;c.fillRect(X-S/2,Y-S/2,S,S)}
const net=sm((F-.8)/.2);if(net){c.globalAlpha=.28*net;c.strokeStyle='#ffb85a';c.lineWidth=.7;c.beginPath();for(let i=0;i<pts.length-34;i+=3){if(pts[i][2]<.1)continue;for(const j of[i+21,i+34]){c.moveTo(pts[i][0],pts[i][1]);c.lineTo(pts[j][0],pts[j][1])}}c.stroke()}
c.globalAlpha=1;const cr=8+52*G+this.level*40*G+flash*90;g=c.createRadialGradient(0,0,0,0,0,cr);g.addColorStop(0,'rgba(255,250,235,.95)');g.addColorStop(.3,'rgba(255,200,110,.5)');g.addColorStop(1,'rgba(255,140,30,0)');c.fillStyle=g;c.beginPath();c.arc(0,0,cr,0,T);c.fill();
if(this.wave<1.1)for(const[o,l]of[[0,5],[.12,2]]){const u=cl((this.wave-o)/.95);if(!u)continue;c.globalAlpha=(1-u)*.9;c.strokeStyle='#ffe2b3';c.lineWidth=l*(1-u)+.5;c.beginPath();c.arc(0,0,60+u*820,0,T);c.stroke()}
c.globalAlpha=1;c.globalCompositeOperation='source-over'}}

/** Living nerve fibres from the core's buttons ([data-node]) to the dashboards ([data-to]). They grow once, then carry pulses. */
export class NeuronWeb {
  el: HTMLCanvasElement; c: CanvasRenderingContext2D; t = 0; hot = -1; r: number[] = []; on = false; still = false; o?: ResizeObserver;
constructor(el: HTMLCanvasElement){this.el=el;this.c=el.getContext('2d')!;let s=7;for(let i=0;i<900;i++){s=(s*16807)%2147483647;this.r.push(s/2147483647)}}
start(){if(calm()){this.t=9;this.still=true;this.draw();this.o=new ResizeObserver(()=>this.draw());this.o.observe(this.el);return}this.on=true;let last=0;const f=n=>{if(!this.on)return;requestAnimationFrame(f);if(n-last<32)return;this.t+=last?Math.min(.1,(n-last)/1000):.03;last=n;this.draw()};requestAnimationFrame(f)}
stop(){this.on=false;if(this.o)this.o.disconnect()}
draw(){const e=this.el,b=e.getBoundingClientRect(),w=e.clientWidth,h=e.clientHeight;if(!w||!b.width)return;const q=Math.min(devicePixelRatio||1,2),z=w/b.width,c=this.c;if(e.width!==Math.round(w*q)||e.height!==Math.round(h*q)){e.width=Math.round(w*q);e.height=Math.round(h*q)}
c.setTransform(q,0,0,q,0,0);c.clearRect(0,0,w,h);c.globalCompositeOperation='lighter';c.lineCap='round';
const box=x=>{const a=x.getBoundingClientRect();return{l:(a.left-b.left)*z,r:(a.right-b.left)*z,t:(a.top-b.top)*z,b:(a.bottom-b.top)*z,x:((a.left+a.right)/2-b.left)*z,y:((a.top+a.bottom)/2-b.top)*z}};
const root=e.parentNode,cards=[...root.querySelectorAll('[data-to]')],wide=w>1100;let prev=null;
cards.forEach((card,k)=>{const d=box(card),i=+card.dataset.to,n=root.querySelector('[data-node="'+i+'"]');if(!n)return;const m=box(n),left=d.x<w/2;let p;
if(wide){const nr=(m.r-m.l)/2,ex=left?d.r:d.l,sg=left?-1:1,a=[m.x+sg*nr*.9,m.y],gap=Math.max(40,Math.abs(ex-a[0]));p=[a,[a[0]+sg*gap*.55,a[1]],[ex-sg*gap*.55,d.y],[ex,d.y]]}
else{const from=prev||{x:w/2,b:box(root.querySelector('.core')).b};p=[[from.x,from.b],[from.x,from.b+10],[d.x,d.t-10],[d.x,d.t]];prev=d}
this.fibre(p,i,k,this.hot===i)});c.globalCompositeOperation='source-over'}
fibre(p,i,k,hot){const c=this.c,t=this.t,R=this.r,g=Math.max(0,Math.min(1,(t-.15-k*.22)/.9));if(!g)return;const ease=1-(1-g)*(1-g);
const at=u=>{const v=1-u,f=[v*v*v,3*v*v*u,3*v*u*u,u*u*u];return[f[0]*p[0][0]+f[1]*p[1][0]+f[2]*p[2][0]+f[3]*p[3][0],f[0]*p[0][1]+f[1]*p[1][1]+f[2]*p[2][1]+f[3]*p[3][1]]};
const S=5,N=26,len=Math.hypot(p[3][0]-p[0][0],p[3][1]-p[0][1]),am=Math.min(26,len*.16);
const pt=(s,u)=>{const a=at(u),q=at(Math.min(1,u+.02)),o=at(Math.max(0,u-.02)),dx=q[0]-o[0],dy=q[1]-o[1],l=Math.hypot(dx,dy)||1,env=Math.sin(Math.PI*u),off=(Math.sin(u*(5+s)+s*2.1+i+t*.5)*.6+(s-2)*.42)*am*env;return[a[0]-dy/l*off,a[1]+dx/l*off]};
for(let s=0;s<S;s++){c.beginPath();for(let j=0;j<=N;j++){const u=j/N*ease,a=pt(s,u);j?c.lineTo(a[0],a[1]):c.moveTo(a[0],a[1])}c.strokeStyle=s===2?'#ffb85a':'#d9791a';c.globalAlpha=(s===2?.85:.4)*(hot?1.15:1)>1?1:(s===2?.85:.4)*(hot?1.15:1);c.lineWidth=s===2?(hot?2.6:1.8):1;c.stroke()}
/* side branches with small cells */
for(let j=0;j<11;j++){const r=i*40+j*5,u=.1+R[r]*.8;if(u>ease)continue;const a=pt(j%S,u),an=R[r+1]*6.283+Math.sin(t*.6+j)*.12,l=14+R[r+2]*34,x=a[0]+Math.cos(an)*l,y=a[1]+Math.sin(an)*l*.8;c.globalAlpha=.42;c.strokeStyle='#d9791a';c.lineWidth=.9;c.beginPath();c.moveTo(a[0],a[1]);c.quadraticCurveTo(a[0]+Math.cos(an+.6)*l*.5,a[1]+Math.sin(an+.6)*l*.5,x,y);c.stroke();
for(let f=-1;f<2;f+=2){c.beginPath();c.moveTo(x,y);c.lineTo(x+Math.cos(an+f*.7)*l*.35,y+Math.sin(an+f*.7)*l*.35);c.stroke()}
c.globalAlpha=.55+.35*Math.sin(t*2+r);c.fillStyle='#ffd08a';c.beginPath();c.arc(x,y,1.3+R[r+3]*1.5,0,7);c.fill()}
/* cell bodies at both ends and one in the middle */
for(const[u,z]of[[0,4],[.5,5.5],[1,5]]){if(u>ease)continue;const a=pt(2,u),z2=z*(hot?1.35:1),gr=c.createRadialGradient(a[0],a[1],0,a[0],a[1],z2*4);gr.addColorStop(0,'rgba(255,225,170,.95)');gr.addColorStop(.25,'rgba(255,170,70,.55)');gr.addColorStop(1,'rgba(255,120,20,0)');c.globalAlpha=1;c.fillStyle=gr;c.beginPath();c.arc(a[0],a[1],z2*4,0,7);c.fill()}
/* pulses, both ways */
if(!this.still&&g===1)for(let j=0;j<(hot?5:3);j++){let u=(t*(.28+.07*j)+R[i*40+200+j])%1;if(j%2)u=1-u;for(let q=0;q<7;q++){const v=u-(j%2?-1:1)*q*.014;if(v<0||v>1)continue;const a=pt(j%S,v);c.globalAlpha=(1-q/7)*.95;c.fillStyle='#fff3dd';c.beginPath();c.arc(a[0],a[1],2.6-q*.3,0,7);c.fill()}}c.globalAlpha=1}}
