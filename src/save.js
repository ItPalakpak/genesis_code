// Save format v1: only what changes during play. Maps, names, factions and dossiers are rebuilt from seeds,
// so a save file can only move characters and change their numbers, never inject text.
import {TIERS,W,H,gen,keyP,mk} from './world.js';
export const SAVE_VERSION=1;
const STATS=['pow','spd','dur','int','cha'],MAX_DEPTH=5;
const body=c=>({x:c.x,y:c.y,t:c.t,st:{...c.st}});

export function snapshot(path,hero,views){const vs={};
 for(const k in views)vs[k]=views[k].npcs.map(n=>({...body(n),rel:n.rel,tx:n.tx,ty:n.ty}));
 return{version:SAVE_VERSION,path:path.map(p=>({x:p.x,y:p.y})),hero:body(hero),views:vs}}

const fail=m=>{throw new Error('Save rejected: '+m+'.')};
const obj=(v,what)=>v&&typeof v=='object'&&!Array.isArray(v)?v:fail(what+' is missing or not an object');
const int=(v,lo,hi,what)=>Number.isInteger(v)&&v>=lo&&v<=hi?v:fail(what+' must be a whole number from '+lo+' to '+hi);
const cell=(p,what)=>(obj(p,what),{x:int(p.x,0,W-1,what+'.x'),y:int(p.y,0,H-1,what+'.y')});
const readBody=(b,what)=>({...cell(b,what),t:int(b.t,0,TIERS.length-1,what+'.t'),
 st:Object.fromEntries(STATS.map(k=>[k,int(obj(b.st,what+'.st')[k],0,99,what+'.st.'+k)]))});
const target=(n,what)=>n.tx==null&&n.ty==null?{tx:null,ty:null}:{tx:int(n.tx,0,W-1,what+'.tx'),ty:int(n.ty,0,H-1,what+'.ty')};

function readPath(p){if(!Array.isArray(p)||p.length>MAX_DEPTH)fail('path must be a list of up to '+MAX_DEPTH+' steps');
 const path=p.map((s,i)=>cell(s,'path['+i+']'));
 // Tile names are recomputed from the parent map, not read from the file.
 path.forEach((s,i)=>{s.n=gen(MAX_DEPTH-i,keyP(path.slice(0,i)))[s.y*W+s.x].n});return path}

function readViewKey(key){if(key=='root')return 0;
 if(!/^\d+,\d+(\/\d+,\d+){0,4}$/.test(key))fail('view key "'+key.slice(0,40)+'" is not a zoom path');
 key.split('/').forEach((s,i)=>{const [x,y]=s.split(',').map(Number);cell({x,y},'view key step '+i)});return key.split('/').length}

// Throws before touching anything, so a bad file never half-loads.
export function restore(data){obj(data,'save');
 if(data.version!==SAVE_VERSION)fail('unknown save version '+data.version);
 const path=readPath(data.path),hero=readBody(obj(data.hero,'hero'),'hero'),views={};
 for(const [key,npcs] of Object.entries(obj(data.views,'views'))){const v=mk(MAX_DEPTH-readViewKey(key),key);
  if(!Array.isArray(npcs)||npcs.length!=v.npcs.length)fail('view '+key+' must list '+v.npcs.length+' characters');
  npcs.forEach((n,i)=>{const what='view '+key+' character '+i;obj(n,what);
   Object.assign(v.npcs[i],readBody(n,what),{rel:int(n.rel,-3,3,what+'.rel')},target(n,what))});
  views[key]=v}
 return{path,hero,views}}
