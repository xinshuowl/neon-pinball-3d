import {eventsBetween} from '/src/flight-events.js';

export async function scout(count=24000){
 const holder=document.createElement('iframe');holder.style.cssText='position:fixed;left:-9999px;top:0;width:600px;height:440px;opacity:0;pointer-events:none';
 const loaded=new Promise(r=>holder.addEventListener('load',r,{once:true}));holder.src='/classic.html?engine';document.body.append(holder);await loaded;
 const win=holder.contentWindow;let state,prev,guard=0,clock=0;window.captureEngineError='';
 window.cadetFrame=(s,source)=>{if(source!==win)return;s.events=eventsBetween(prev,s);s.on=Array.from(s.on);s.flashing=Array.from(s.flashing);state=s;prev=s};
 window.cadetError=(e,source)=>{if(source===win)window.captureEngineError=String(e)};
 while(!win.__engineTick){if(++guard>600||window.captureEngineError)throw Error('WASM capture engine startup failed: '+window.captureEngineError);await new Promise(r=>setTimeout(r,25))}
 const canvas=win.document.querySelector('canvas'),keys={Space:[' ',32],KeyZ:['z',90],Slash:['/',191],F2:['F2',113]},held=new Set();
 function press(code,down){if(down===held.has(code))return;if(down)held.add(code);else held.delete(code);let [key,keyCode]=keys[code];canvas.dispatchEvent(new win.KeyboardEvent(down?'keydown':'keyup',{key,code,keyCode,which:keyCode,bubbles:true,cancelable:true}))}
 let seed=0x64f1d2;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 const result=[],events={};let aim=.58,charge=0,flip=0,trigger=11.30,dead=0,last;
 for(let frame=0;frame<count;frame++){
  clock=frame;win.__captureNow=10000+frame*1000/120;win.__engineTick();if(!state)continue;
  const s={...state,clockTick:frame,events:state.events.slice(),on:state.on.map((v,i)=>v?i:-1).filter(i=>i>=0),flashing:state.flashing.map((v,i)=>v?i:-1).filter(i=>i>=0)};
  for(const e of s.events){events[e]=(events[e]||0)+1;if(e==='launch')aim=.39+random()*.56}result.push(s);const b=s.ball;
  if(s.status==='over'){if(++dead===25)press('F2',true);else if(dead>27)press('F2',false)}else{dead=0;press('F2',false)}
  if(s.status==='ready'&&b.y>11.60&&b.speed<.62&&charge===0){press('Space',true);charge=1}
  if(charge&&s.pull>=aim){press('Space',false);charge=0}if(s.status==='ready'&&b.y>11.60&&s.pull===0)charge=0;
  const incoming=s.status==='live'&&Math.abs(b.x)<3.25&&b.y>trigger&&b.y<12.87&&last&&b.y>last.ball.y;
  if(incoming&&!flip){press(b.x>0?'KeyZ':'Slash',true);flip=7+Math.floor(random()*9);trigger=10.78+random()*1.46}
  if(flip&&!--flip){press('KeyZ',false);press('Slash',false)}last=s;
  if(frame%4000===3999)await new Promise(r=>setTimeout(r,0));
 }
 for(const k of held)press(k,false);holder.remove();
 const summary={frames:result.length,statuses:result.reduce((a,s)=>(a[s.status]=(a[s.status]||0)+1,a),{}),events,score:Math.max(...result.map(s=>s.score)),balls:Math.max(...result.map(s=>s.ballNo))};
 return {summary,take:result};
}
