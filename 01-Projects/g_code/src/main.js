import './style.css';
import {TIERS,tierLabel,duel,LAYERS,BASE,W,H,T,FLAV,keyP,placeName,mk} from './world.js';
import {snapshot,restore} from './save.js';
import {checkCustom,decorate,esc,MAX_CUSTOM} from './custom.js';
const SAVE_KEY='g_code.tier-realms.save';
const hero={name:'Aren the Wanderer',hero:1,f:-1,t:10,x:20,y:13,rel:0,col:'#f4f4f4',st:{pow:60,spd:55,dur:50,int:70,cha:65},trait:'Curious',goal:'To see every layer of existence',home:'Unknown'};
let path=[{x:12,y:8,n:'universe'},{x:25,y:14,n:'galaxy cluster'},{x:19,y:9,n:'star'},{x:23,y:12,n:'planet'}],views={},V,ctrl=hero,sel=null,hv=null,fr=0;
const keyOf=n=>keyP(path.slice(0,n)),pn=n=>placeName(5-n,keyOf(n));
function view(){const key=keyOf(path.length),L=5-path.length;return views[key]||(views[key]=mk(L,key))}
const chars=()=>[...V.npcs,hero],col=c=>c.col||V.fac[c.f].c,fn=c=>c.hero?'Wanderer':c.f<0?'Independent':V.fac[c.f].n;
const pick=a=>a[Math.floor(Math.random()*a.length)],of=c=>c.f<0?c.name:c.name+' of the '+fn(c);
function log(s){const d=document.createElement('p');d.textContent=s;$('log').append(d);while($('log').children.length>40)$('log').firstChild.remove();$('log').scrollTop=1e9}
const $=id=>document.getElementById(id),ctx=$('c').getContext('2d');ctx.imageSmoothingEnabled=false;
function enter(x,y){V=view();hero.x=x;hero.y=y;ctrl=hero;sel=null;log(`${hero.name} arrives in ${V.name}, a realm on the scale of a ${LAYERS[V.L].toLowerCase()}. The ${V.fac[0].n}, the ${V.fac[1].n} and the ${V.fac[2].n} all hold claims here, and none trust the others.`);ui()}
function zin(){if(V.L==0)return log('Street is the finest layer in this prototype.');const p=hv||{x:ctrl.x,y:ctrl.y};
 path.push({x:p.x,y:p.y,n:V.g[p.y*W+p.x].n});enter(20,13)}
function zout(){if(!path.length)return log('Already at the topmost layer.');const p=path.pop();enter(p.x,p.y)}
function fight(a,b){const d=a.t-b.t,{aWins,big}=duel(a.t,b.t,Math.random()),w=aWins?a:b,l=w==a?b:a;
 l.hurt=4;l.x=Math.max(0,Math.min(W-1,l.x+Math.round(Math.random()*4-2)));l.y=Math.max(0,Math.min(H-1,l.y+Math.round(Math.random()*4-2)));
 return big?pick([`${of(w)} did not so much fight as end the matter. Across a gulf of ${Math.abs(d)} tiers (${tierLabel(w.t)} against ${tierLabel(l.t)}), ${of(l)} never stood a chance, and ${V.name} fell silent.`,`${of(l)} raised a hand, and ${of(w)} brushed it aside like dust. The difference between ${tierLabel(w.t)} and ${tierLabel(l.t)} was not a contest but a verdict.`]):pick([`${of(w)} and ${of(l)} clashed above ${V.name}, ${tierLabel(w.t)} against ${tierLabel(l.t)}. For a long moment the outcome hung in the balance, until ${w.name} found the opening and drove ${l.name} back.`,`Steel, spell and will collided as ${of(w)} overpowered ${of(l)}. ${l.name} withdrew, bruised but alive, with a grudge to carry.`])}
const BARS=[['pow','Power'],['spd','Speed'],['dur','Durability'],['int','Intellect'],['cha','Charisma']];
function sheet(c){const bars=BARS.map(([k,l])=>'<div class="bar"><span class="bar__label">'+l+'</span><i style="width:'+c.st[k]+'px"></i>'+c.st[k]+'</div>').join('');
 return '<b style="color:'+col(c)+'">'+esc(c.name)+'</b> · '+fn(c)+'<br>'+tierLabel(c.t)+' · '+(c.hero?'protagonist':'relation '+c.rel)+'<br><span class="muted">Trait: '+esc(c.trait)+'<br>Goal: '+esc(c.goal)+'<br>Home: '+esc(c.home)+'</span>'+bars+(c.f<0?'':'<em class="muted">“'+V.fac[c.f].m+'”</em>')}
function ui(){const ls=[];for(let i=0;i<=path.length;i++)ls.push(i==path.length?'<b>'+pn(i)+'</b>':pn(i));
 $('crumb').innerHTML=ls.join(' ▸ ');
 let h='Controlling: <b>'+esc(ctrl.name)+'</b> ('+tierLabel(ctrl.t)+')';const d=ctrl.t-BASE[V.L];
 h+='<br><span class="muted">'+(d<-1?'Tiny at this scale.':d>3?'Towers over this layer.':'Fits this layer.')+'</span><hr class="card__rule">';
 h+=sel?sheet(sel):'Click or hover a character to read their dossier.';
 $('card').innerHTML=h}
function tick(){const s=+$('sp').value;fr++;if(!s)return;const cs=chars();
 for(const c of V.npcs){if(c.hurt>0){c.hurt--;continue}
  if(c.rel<=-2){c.tx=ctrl.x;c.ty=ctrl.y}
  if(c.tx!=null){c.x+=Math.sign(c.tx-c.x);c.y+=Math.sign(c.ty-c.y);if(c.x==c.tx&&c.y==c.ty)c.tx=null}
  else if(Math.random()<.4){c.x=Math.max(0,Math.min(W-1,c.x+Math.floor(Math.random()*3-1)));c.y=Math.max(0,Math.min(H-1,c.y+Math.floor(Math.random()*3-1)))}}
 for(let i=0;i<cs.length;i++)for(let j=i+1;j<cs.length;j++){const a=cs[i],b=cs[j];
  if(Math.abs(a.x-b.x)<=1&&Math.abs(a.y-b.y)<=1&&(a.f!=b.f||a.f<0||(a.rel<=-2&&b==hero)||(b.rel<=-2&&a==hero))&&Math.random()<.2*s)log(fight(a,b))}
 if(Math.random()<.07*s)log(`Elsewhere in ${V.name}, the ${pick(V.fac).n} ${pick(FLAV[V.L])}.`)}
function draw(){const L=V.L;
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){ctx.fillStyle=V.g[y*W+x].c;ctx.fillRect(x*T,y*T,T,T)}
 if(hv){ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.strokeRect(hv.x*T+.5,hv.y*T+.5,T-1,T-1)}
 for(const c of chars()){const px=c.x*T,py=c.y*T,big=Math.max(0,Math.min(6,c.t-BASE[L])),cc=col(c);
  ctx.globalAlpha=.55;ctx.strokeStyle=cc;ctx.lineWidth=2;ctx.beginPath();ctx.arc(px+8,py+8,7+big*1.5,0,6.3);ctx.stroke();ctx.globalAlpha=1;
  ctx.fillStyle=c.hurt?'#ff3030':'#f1c9a0';ctx.fillRect(px+6,py+2,4,4);
  ctx.fillStyle=cc;ctx.fillRect(px+5,py+6,6,6);ctx.fillStyle='#222';const w=(fr+c.x)%2;ctx.fillRect(px+5+w,py+12,2,3);ctx.fillRect(px+9-w,py+12,2,3);
  if(c==sel){ctx.strokeStyle='#ffe34a';ctx.lineWidth=1;ctx.strokeRect(px,py,T,T)}
  if(c==ctrl){ctx.fillStyle='#fff';ctx.fillRect(px+6,py-3-(fr%2),4,2)}
  if(c==sel||c==ctrl){ctx.font='bold 10px monospace';ctx.fillStyle='#fff';ctx.strokeStyle='#000';ctx.lineWidth=3;const t=c.name+' · '+TIERS[c.t].name;ctx.strokeText(t,px-6,py-6);ctx.fillText(t,px-6,py-6)}}
 requestAnimationFrame(draw)}
const pos=e=>{const r=$('c').getBoundingClientRect();return{x:Math.max(0,Math.min(W-1,Math.floor((e.clientX-r.left)/r.width*W))),y:Math.max(0,Math.min(H-1,Math.floor((e.clientY-r.top)/r.height*H)))}};
$('c').addEventListener('mousemove',e=>{hv=pos(e);const t=V.g[hv.y*W+hv.x].n,c=chars().find(c=>c.x==hv.x&&c.y==hv.y),tp=$('tip');
 $('hint').textContent=t+(V.L?' – double-click or Z to enter '+placeName(V.L-1,keyP(path.concat([hv]))):' – finest layer');
 if(c){tp.innerHTML=sheet(c);tp.style.display='block';tp.style.left=Math.min(e.clientX+14,innerWidth-240)+'px';tp.style.top=e.clientY+14+'px'}else tp.style.display='none'});
$('c').addEventListener('mouseleave',()=>{hv=null;$('hint').textContent='';$('tip').style.display='none'});
$('c').addEventListener('click',e=>{const p=pos(e),c=chars().find(c=>c.x==p.x&&c.y==p.y);
 if(c)sel=c;else if(sel&&sel!=ctrl&&!sel.hero){if(sel.rel>=2){sel.tx=p.x;sel.ty=p.y;log(`${sel.name} nods and strides off, trusting ${ctrl.name}’s word.`)}else log(`${sel.name} studies ${ctrl.name} coldly and does not move. Trust has not yet been earned.`)}else sel=null;ui()});
$('c').addEventListener('dblclick',e=>{hv=pos(e);zin()});
function mv(dx,dy){ctrl.x=Math.max(0,Math.min(W-1,ctrl.x+dx));ctrl.y=Math.max(0,Math.min(H-1,ctrl.y+dy))}
addEventListener('keydown',e=>{if($('add-dlg').open)return;const k=e.key.toLowerCase(),m={w:[0,-1],arrowup:[0,-1],s:[0,1],arrowdown:[0,1],a:[-1,0],arrowleft:[-1,0],d:[1,0],arrowright:[1,0]}[k];
 if(m){mv(...m);e.preventDefault()}else if(k=='z')zin();else if(k=='x')zout()});
document.querySelectorAll('.pad button').forEach(b=>b.onclick=()=>mv(...b.dataset.d.split(',').map(Number)));
$('zi').onclick=zin;$('zo').onclick=zout;
const need=f=>()=>{if(!sel||sel==ctrl)return log('Select another character first.');f();ui()};
$('talk').onclick=need(()=>{sel.rel=Math.min(3,sel.rel+1);log(`${ctrl.name} sat down with ${sel.name} and spoke of ${pick(['old wars','the stars above','debts owed','a shared enemy','the price of power'])}.`+(sel.rel>=2?` By the end, ${sel.name} called them an ally, and the ${fn(sel)} would remember it.`:' A thread of trust formed between them.'))});
$('prov').onclick=need(()=>{sel.rel=Math.max(-3,sel.rel-1);log(`${ctrl.name} mocked ${sel.name} in front of the whole ${fn(sel)}.`+(sel.rel<=-2?` ${sel.name} swore revenge and now hunts them across ${V.name}.`:' The insult stung, and was not forgotten.'))});
$('chal').onclick=need(()=>{log(fight(ctrl,sel));sel.rel=Math.max(-3,sel.rel-1)});
$('emp').onclick=need(()=>{sel.t=Math.min(TIERS.length-1,sel.t+1);for(const k in sel.st)sel.st[k]=Math.min(99,sel.st[k]+3);log(`Power surged through ${sel.name}. When the light faded, they stood at ${tierLabel(sel.t)}, and the balance of ${V.name} shifted.`)});
$('pos').onclick=need(()=>{ctrl=sel;log(`The story’s gaze turns to ${sel.name}. For now, their will is the one that moves the world.`)});
$('rel').onclick=()=>{ctrl=hero;log(`The gaze returns to ${hero.name}.`);ui()};
$('sp').oninput=()=>{$('spv').textContent=$('sp').value};
// Add character: a player-made character joins the current view on the controlled character's tile.
function openAdd(){if(V.npcs.filter(c=>c.custom).length>=MAX_CUSTOM)return log(`${V.name} already holds ${MAX_CUSTOM} characters of your making.`);
 const f=$('add-form'),b=BASE[V.L];
 f.elements.t.replaceChildren(...TIERS.map((_,i)=>new Option(tierLabel(i),i,i==b,i==b)));
 f.elements.f.replaceChildren(...V.fac.map((x,i)=>new Option(x.n,i)),new Option('Independent',-1));
 f.reset();$('add-err').textContent='';$('add-dlg').showModal()}
$('add-form').onsubmit=e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.target)),num=k=>Number(d[k]);let c;
 try{c=checkCustom({name:d.name,col:d.col,f:num('f'),t:num('t'),st:Object.fromEntries(BARS.map(([k])=>[k,num(k)]))})}
 catch(err){$('add-err').textContent=err.message;return}
 decorate(Object.assign(c,{x:ctrl.x,y:ctrl.y,rel:0,tx:null,ty:null}),V.name);V.npcs.push(c);sel=c;$('add-dlg').close();
 log(`${of(c)} steps into ${V.name} at ${tierLabel(c.t)}.`);ui();saveNow()};
$('add').onclick=openAdd;$('add-cancel').onclick=()=>$('add-dlg').close();
// Saving: localStorage can throw (blocked storage, private windows); the game must keep running without it.
let saveOff=false;
function stopSaving(e){saveOff=true;log('Saving is off: '+e.message)}
function saveNow(){if(saveOff)return;try{localStorage.setItem(SAVE_KEY,JSON.stringify(snapshot(path,hero,views)))}catch(e){stopSaving(e)}}
function load(data){const r=restore(data);path=r.path;views=r.views;Object.assign(hero,r.hero);V=view();ctrl=hero;sel=null;ui()}
function boot(){let raw=null;try{raw=localStorage.getItem(SAVE_KEY)}catch(e){stopSaving(e)}
 if(raw)try{load(JSON.parse(raw));return log(`Your story continues in ${V.name}.`)}
  catch(e){try{localStorage.setItem(SAVE_KEY+'.broken',raw)}catch(e2){stopSaving(e2)}log('Your save could not be read ('+e.message+') It was kept as a backup; starting a new story.')}
 V=view();log(`Our story opens in ${V.name}. Move with WASD, dive with Z, climb with X, and the world will write itself around you.`);ui()}
$('exp').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(snapshot(path,hero,views),null,1)],{type:'application/json'})),a=document.createElement('a');
 a.href=url;a.download='g-code-save.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);log('A copy of the story was saved as g-code-save.json.')};
$('imp').onclick=()=>$('imp-file').click();
$('imp-file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
 try{load(JSON.parse(await f.text()));saveNow();log(`Imported ${f.name}. The story resumes in ${V.name}.`)}catch(err){log('Import failed: '+err.message)}};
$('new').onclick=()=>{if(!confirm('Start a new world? This deletes the saved story in this browser. Export first if you want to keep it.'))return;
 saveOff=true;try{localStorage.removeItem(SAVE_KEY)}catch(e){log('Could not delete the save: '+e.message)}location.reload()};
boot();setInterval(tick,450);draw();
setInterval(ui,700);setInterval(saveNow,5000);addEventListener('pagehide',saveNow);
