(()=>{'use strict';
const canvas=document.querySelector('#game');
const gl=canvas.getContext('webgl',{antialias:false,powerPreference:'low-power'});
if(!gl){document.body.innerHTML='WebGL is required to play.';return;}
const $=id=>document.getElementById(id);
const ui={overlay:$('overlay'),result:$('resultOverlay'),play:$('playBtn'),rematch:$('rematchBtn'),attack:$('attackBtn'),action:$('actionCaption'),timer:$('timer'),pHealth:$('playerHealth'),cHealth:$('cpuHealth'),pText:$('playerHpText'),cText:$('cpuHpText'),pScore:$('playerScore'),cScore:$('cpuScore'),round:$('roundNum'),toast:$('toast'),sound:$('soundBtn'),soundIcon:$('soundIcon'),ring:$('cooldownRing')};

const vsrc='attribute vec3 p;attribute vec3 n;uniform mat4 mvp;uniform mat4 model;varying vec3 N;void main(){N=mat3(model)*n;gl_Position=mvp*vec4(p,1.);}';
const fsrc='precision mediump float;uniform vec3 color;varying vec3 N;void main(){vec3 n=normalize(N);float l=.38+.42*max(n.y,0.)+.42*max(dot(n,normalize(vec3(-.4,.9,.5))),0.);gl_FragColor=vec4(color*l,1);}';
function compile(t,s){const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(x));return x;}
const prog=gl.createProgram();gl.attachShader(prog,compile(gl.VERTEX_SHADER,vsrc));gl.attachShader(prog,compile(gl.FRAGMENT_SHADER,fsrc));gl.linkProgram(prog);gl.useProgram(prog);
const L={p:gl.getAttribLocation(prog,'p'),n:gl.getAttribLocation(prog,'n'),m:gl.getUniformLocation(prog,'mvp'),model:gl.getUniformLocation(prog,'model'),color:gl.getUniformLocation(prog,'color')};
function mesh(v,n,ix){const g={};g.v=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,g.v);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(v),gl.STATIC_DRAW);g.n=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,g.n);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(n),gl.STATIC_DRAW);g.i=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,g.i);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(ix),gl.STATIC_DRAW);g.count=ix.length;return g;}
function makeSphere(){const v=[],n=[],ix=[];const ys=8,xs=12;for(let y=0;y<=ys;y++)for(let x=0;x<=xs;x++){const q=y*Math.PI/ys,t=x*2*Math.PI/xs,X=Math.sin(q)*Math.cos(t),Y=Math.cos(q),Z=Math.sin(q)*Math.sin(t);v.push(X,Y,Z);n.push(X,Y,Z);}for(let y=0;y<ys;y++)for(let x=0;x<xs;x++){const q=y*(xs+1)+x;ix.push(q,q+xs+1,q+1,q+1,q+xs+1,q+xs+2);}return mesh(v,n,ix);}
function makeCube(){const v=[],n=[],ix=[];const f=[
[[0,0,1],[[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]],[[0,0,-1],[[1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1]]],
[[1,0,0],[[1,-1,1],[1,-1,-1],[1,1,-1],[1,1,1]]],[[-1,0,0],[[-1,-1,-1],[-1,-1,1],[-1,1,1],[-1,1,-1]]],
[[0,1,0],[[-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1]]],[[0,-1,0],[[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1]]]];
for(const [normal,verts] of f){const q=v.length/3;n.push(...normal,...normal,...normal,...normal);for(const p of verts)v.push(...p);ix.push(q,q+1,q+2,q,q+2,q+3);}return mesh(v,n,ix);}
const meshes={s:makeSphere(),c:makeCube()};

const mul=(a,b)=>{const o=Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[r+4]*b[c*4+1]+a[r+8]*b[c*4+2]+a[r+12]*b[c*4+3];return o;};
function perspective(f,a,n,z){const t=1/Math.tan(f/2),q=1/(n-z);return[t/a,0,0,0,0,t,0,0,0,0,(z+n)*q,-1,0,0,2*z*n*q,0];}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>{const l=Math.hypot(...a)||1;return a.map(x=>x/l);};
function look(e,c,u){const z=unit([e[0]-c[0],e[1]-c[1],e[2]-c[2]]),x=unit(cross(u,z)),y=cross(z,x);return[x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,e),-dot(y,e),-dot(z,e),1];}
function identity(){return[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];}
function trs(p,s,r=0){const c=Math.cos(r),sn=Math.sin(r);return[c*s[0],0,-sn*s[2],0,0,s[1],0,0,sn*s[0],0,c*s[2],0,p[0],p[1],p[2],1];}

const state={started:false,ended:false,paused:false,time:60,round:1,pScore:0,cScore:0,pHealth:100,cHealth:100,p:{x:-2.6,z:0,angle:Math.PI/2,cool:0,hit:0},c:{x:2.6,z:0,angle:-Math.PI/2,cool:0,hit:0},keys:{},touch:{x:0,y:0},attackFlash:0,sound:true,last:performance.now(),shake:0};

function drawMesh(g,p,s,color,r=0){const model=trs(p,s,r),mvp=mul(VP,model);gl.uniformMatrix4fv(L.model,false,new Float32Array(model));gl.uniformMatrix4fv(L.m, false,new Float32Array(mvp));gl.uniform3fv(L.color,new Float32Array(color));gl.bindBuffer(gl.ARRAY_BUFFER,g.v);gl.enableVertexAttribArray(L.p);gl.vertexAttribPointer(L.p,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,g.n);gl.enableVertexAttribArray(L.n);gl.vertexAttribPointer(L.n,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,g.i);gl.drawElements(gl.TRIANGLES,g.count,gl.UNSIGNED_SHORT,0);}

let VP=identity(),P=identity();
function resize(){const dpr=Math.min(devicePixelRatio||1,1.5),w=Math.floor(canvas.clientWidth*dpr),h=Math.floor(canvas.clientHeight*dpr);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}gl.viewport(0,0,w,h);P=perspective(Math.PI/4,w/h,.1,80);const eye=[state.shake? (Math.random()*-.08):0,8.7,11.5];VP=mul(P,look(eye,[0,0,0],[0,1,0]));}

function floor(){drawMesh(meshes.c,[0,-.55,0],[10,.12,8],[.43,.66,.39]);
for(let i=-9;i<=9;i+=2)for(let j=-6;j<=6;j+=2){drawMesh(meshes.c,[i,.0,j],[.96,.025,.96],((i+j)/2&1)?[.67,.78,.54]:[.61,.73,.49]);}}
function fence(){for(let i=-9;i<=9;i+=1.5){drawMesh(meshes.c,[i,.42,-7.6],[.08,.5,.08],[.62,.49,.34]);drawMesh(meshes.c,[i,.42,7.6],[.08,.5,.08],[.62,.49,.34]);}
for(let i=-7;i<=7;i+=1.5){drawMesh(meshes.c,[-9.2,.42,i],[.08,.5,.08],[.62,.49,.34]);drawMesh(meshes.c,[9.2,.42,i],[.08,.5,.08],[.62,.49,.34]);}
for(const z of [-7.25,7.25]){drawMesh(meshes.c,[0,.55,z],[9.3,.09,.07],[.78,.65,.43]);drawMesh(meshes.c,[0,.95,z],[9.3,.05,.05],[.86,.73,.50]);}}
function bush(x,z,c){drawMesh(meshes.s,[x,.55,z],[.7,.55,.7],[.22,.51,.31]);drawMesh(meshes.s,[x-.45,.38,z+.1],[.38,.38,.38],c);drawMesh(meshes.s,[x+.45,.38,z-.1],[.38,.38,.38],c);}
function flower(x,z,c){drawMesh(meshes.c,[x,.12,z],[.035,.22,.035],[.25,.56,.24]);for(let i=0;i<5;i++){const a=i*Math.PI*2/5;drawMesh(meshes.s,[x+Math.cos(a)*.12,.42,z+Math.sin(a)*.12],[.11,.11,.11],c);}drawMesh(meshes.s,[x,.43,z],[.055,.055,.055],[1,.78,.25]);}
function decor(){for(const [x,z,c] of [[-8,-5,[.9,.35,.42]],[-7,5,[.95,.65,.28]],[-5,-6,[.55,.38,.82]],[7,-5,[.95,.65,.28]],[8,4,[.9,.35,.42]],[5,6,[.55,.38,.82]]])flower(x,z,c);for(const p of [[-8,-2],[8,-2],[-8,6],[8,6]])bush(p[0],p[1],[.25,.58,.34]);}

function cat(x,z,angle,hit){const bob=state.started?Math.sin(performance.now()/180+x)*.04:0;drawMesh(meshes.s,[x,bob+.75,z],[.58,.62,.52],[1-hit*.35,.55,.36],angle);drawMesh(meshes.s,[x,bob+1.18,z],[.58,.58,.58],[.95,.58,.42],0);drawMesh(meshes.s,[x-.34,bob+1.52,z-.02],[.22,.38,.18],[.95,.58,.42],-.25);drawMesh(meshes.s,[x+.34,bob+1.52,z-.02],[.22,.38,.18],[.95,.58,.42],.25);drawMesh(meshes.s,[x-.2,bob+1.13,z+.52],[.09,.09,.09],[.12,.13,.13]);drawMesh(meshes.s,[x+.2,bob+1.13,z+.52],[.09,.09,.09],[.12,.13,.13]);drawMesh(meshes.s,[x,bob+.98,z+.58],[.09,.07,.07],[.28,.14,.12]);for(const s of [-1,1]){drawMesh(meshes.c,[x+s*.38,bob+.12,z],[.15,.25,.15],[.92,.47,.29]);drawMesh(meshes.c,[x+s*.55,bob+.76,z-.42],[.12,.12,.38],[.95,.58,.42],angle);}}
function dog(x,z,angle,hit){const bob=state.started?Math.sin(performance.now()/180+x+1)*.04:0;drawMesh(meshes.s,[x,bob+.72,z],[.65,.68,.58],[hit?1:.88,.56,.28],angle);drawMesh(meshes.s,[x,bob+1.16,z],[.68,.62,.62],[.92,.65,.38],0);drawMesh(meshes.s,[x-.52,bob+1.08,z-.05],[.16,.42,.12],[.55,.32,.18],-.2);drawMesh(meshes.s,[x+.52,bob+1.08,z-.05],[.16,.42,.12],[.55,.32,.18],.2);drawMesh(meshes.s,[x-.22,bob+1.17,z+.58],[.1,.1,.1],[.09,.09,.09]);drawMesh(meshes.s,[x+.22,bob+1.17,z+.58],[.1,.1,.1],[.09,.09,.09]);drawMesh(meshes.s,[x,bob+.98,z+.68],[.18,.14,.14],[.16,.12,.09]);for(const s of [-1,1]){drawMesh(meshes.c,[x+s*.42,bob+.12,z],[.17,.25,.17],[.78,.44,.25]);drawMesh(meshes.c,[x+s*.54,bob+.72,z-.48],[.13,.13,.42],[.92,.65,.38],angle);}}

let audioCtx=null;
function beep(freq,duration=.07,type='sine',gain=.035){if(!state.sound)return;try{audioCtx ||= new(window.AudioContext||window.webkitAudioContext)();const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(gain,audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+duration);o.connect(g);g.connect(audioCtx.destination);o.start();o.stop(audioCtx.currentTime+duration);}catch(e){}}

function toast(text){ui.toast.textContent=text;ui.toast.style.opacity='1';ui.toast.style.transform='translateX(-50%) translateY(0)';clearTimeout(toast.t);toast.t=setTimeout(()=>{ui.toast.style.opacity='0';ui.toast.style.transform='translateX(-50%) translateY(-8px)'},1000);}
function updateHud(){ui.pText.textContent=state.pHealth;ui.cText.textContent=state.cHealth;ui.pHealth.style.width=state.pHealth+'%';ui.cHealth.style.width=state.cHealth+'%';ui.pScore.textContent=state.pScore;ui.cScore.textContent=state.cScore;ui.round.textContent=String(state.round).padStart(2,'0');ui.timer.innerHTML=Math.max(0,Math.ceil(state.time))+'<span>s</span>';const pct=Math.max(0,1-state.p.cool/.75);ui.ring.style.setProperty('--cooldown',pct*360+'deg');ui.action.textContent=state.p.cool>0?'RECHARGING…':'READY TO POUNCE';}

function resetRound(){state.p.x=-2.6;state.p.z=0;state.c.x=2.6;state.c.z=0;state.pHealth=100;state.cHealth=100;state.time=60;state.p.cool=0;state.c.cool=0;state.paused=false;toast('ROUND '+state.round);updateHud();}
function endRound(winner){if(state.paused)return;state.paused=true;if(winner==='p')state.pScore++;else state.cScore++;updateHud();beep(winner==='p'?520:180,.25,'triangle',.06);setTimeout(()=>{if(state.pScore>=3||state.cScore>=3)showMatchResult();else{state.round++;resetRound();}},1500);}
function showMatchResult(){state.ended=true;const win=state.pScore>=3;ui.result.classList.remove('hidden');$('resultIcon').textContent=win?'🏆':'🐾';$('resultKicker').textContent=win?'GARDEN CHAMPION':'BARKLEY TAKES IT';$('resultTitle').textContent=win?'Purrfect victory!':'Good fight!';$('resultCopy').textContent=win?'Barkley never saw that coming.':'Barkley claimed the garden. Try again!';}
function attack(attacker,defender){if(attacker.cool>0)return false;attacker.cool=.75;const dx=defender.x-attacker.x,dz=defender.z-attacker.z;const dist=Math.hypot(dx,dz);if(dist<2.05){const dmg=12+Math.floor(Math.random()*8);if(attacker===state.p){state.cHealth=Math.max(0,state.cHealth-dmg);state.c.hit=.18;state.attackFlash=.12;beep(290,.09,'square',.04);}else{state.pHealth=Math.max(0,state.pHealth-dmg);state.p.hit=.18;state.shake=.12;beep(170,.12,'sawtooth',.035);}updateHud();return true;}return false;}

function clampPlayer(p){p.x=Math.max(-8.5,Math.min(8.5,p.x));p.z=Math.max(-6.7,Math.min(6.7,p.z));}
function loop(now){const dt=Math.min(.033,(now-state.last)/1000||0);state.last=now;resize();gl.clearColor(.53,.78,.63,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);floor();fence();decor();
if(state.started&&!state.ended&&!state.paused){state.time-=dt;if(state.time<=0){endRound(state.pHealth>=state.cHealth?'p':'c');}const p=state.p,c=state.c;p.cool=Math.max(0,p.cool-dt);c.cool=Math.max(0,c.cool-dt);p.hit=Math.max(0,p.hit-dt);c.hit=Math.max(0,c.hit-dt);state.attackFlash=Math.max(0,state.attackFlash-dt);state.shake=Math.max(0,state.shake-dt);
let mx=(state.keys.ArrowRight||state.keys.d?1:0)-(state.keys.ArrowLeft||state.keys.a?1:0)+state.touch.x,my=(state.keys.ArrowDown||state.keys.s?1:0)-(state.keys.ArrowUp||state.keys.w?1:0)+state.touch.y;
const ml=Math.hypot(mx,my);if(ml>.05){mx/=Math.max(1,ml);my/=Math.max(1,ml);p.x+=mx*3.4*dt;p.z+=my*3.4*dt;p.angle=Math.atan2(mx,my);clampPlayer(p);}
const dx=p.x-c.x,dz=p.z-c.z,dist=Math.hypot(dx,dz);const cd=Math.max(.01,dist);if(dist>1.25&&c.cool<=0){c.x+=-dx/cd*1.7*dt;c.z+=-dz/cd*1.7*dt;}else c.x+=-dz/cd*.7*dt,c.z+=dx/cd*.7*dt;c.angle=Math.atan2(p.x-c.x,p.z-c.z);clampPlayer(c);if(dist<1.55&&Math.random()<dt*.9)attack(c,p);if(Math.random()<dt*.06&&dist<3.2)attack(c,p);if(state.pHealth<=0)endRound('c');if(state.cHealth<=0)endRound('p');}
cat(state.p.x,state.p.z,state.p.angle,state.p.hit);dog(state.c.x,state.c.z,state.c.angle,state.c.hit);
if(state.attackFlash>0){const a=state.attackFlash/.12;drawMesh(meshes.s,[state.c.x,1.05,state.c.z],[1+a*.7,1+a*.7,1+a*.7],[1,.85,.25]);}
updateHud();requestAnimationFrame(loop);}

window.addEventListener('keydown',e=>{const k=e.key.length===1?e.key.toLowerCase():e.key;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' ','w','a','s','d','W','A','S','D'].includes(k)||['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)){e.preventDefault();}state.keys[k]=true;if(e.code==='Space'||e.key===' ')attack(state.p,state.c);});window.addEventListener('keyup',e=>{state.keys[e.key.length===1?e.key.toLowerCase():e.key]=false;});
ui.attack.addEventListener('pointerdown',e=>{e.preventPrevent?e.preventPrevent():e.preventDefault();attack(state.p,state.c);});
for(const b of document.querySelectorAll('.pad-btn')){const dir=b.dataset.dir;const on=e=>{e.preventDefault();if(dir==='up')state.touch.y=-1;if(dir==='down')state.touch.y=1;if(dir==='left')state.touch.x=-1;if(dir==='right')state.touch.x=1;};const off=e=>{e.preventDefault();if(dir==='up'||dir==='down')state.touch.y=0;if(dir==='left'||dir==='right')state.touch.x=0;};b.addEventListener('pointerdown',on);b.addEventListener('pointerup',off);b.addEventListener('pointercancel',off);b.addEventListener('pointerleave',off);}
ui.play.addEventListener('click',()=>{state.started=true;state.ended=false;state.paused=false;ui.overlay.style.opacity='0';setTimeout(()=>ui.overlay.style.display='none',350);toast('FIRST TO 3 WINS');beep(440,.12,'triangle',.05);});
ui.rematch.addEventListener('click',()=>{state.pScore=0;state.cScore=0;state.round=1;state.ended=false;ui.result.classList.add('hidden');resetRound();state.started=true;toast('REMATCH!');});
ui.sound.addEventListener('click',()=>{state.sound=!state.sound;ui.soundIcon.textContent=state.sound?'♫':'×';ui.sound.setAttribute('aria-pressed',String(state.sound));if(state.sound)beep(520,.07,'sine',.035);});
window.addEventListener('resize',resize);
updateHud();requestAnimationFrame(loop);
})();