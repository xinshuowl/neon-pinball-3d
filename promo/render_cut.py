"""Render the 38.5-second 1080p30 Bilibili feature from live, verified project code and actual WASM telemetry."""
from pathlib import Path
import base64,gzip,json,subprocess,math,os
ROOT=Path(__file__).resolve().parents[1];WORK=ROOT/'promo/work';DEST=ROOT/'promo/release';FPS=30;DURATION=38.5
CUTS=[
 ('opening',3.5,'hero',492,2,False,'FIELD REPORT / 03','THE ORBITAL ARCADE IS BACK.','那张熟悉的球台，回来了。','LIVE WASM  ·  120 HZ'),
 ('showcase',3.5,'hero',988,2,False,'REBUILT FROM THE PLAYFIELD UP','YOUR ARCADE. NOW IN THREE DIMENSIONS.','逐针脚重建。每一颗灯，都由实时规则驱动。','ORIGINAL 3D REBUILD'),
 ('training',3.5,'play',2600,0,False,'MISSION SELECTION','HIT. SELECT. DEPLOY.','击中任务靶。锁定你的飞行任务。','MISSION SELECT'),
 ('physics',3.5,'play',7940,0,False,'A STEEL BALL. A REAL ENGINE.','EVERY COLLISION COUNTS.','每次碰撞、每次反弹，都在实时发生。','REAL-TIME COLLISIONS'),
 ('elevated',3.5,'play',3075,1,True,'ELEVATED ROUTE / FIELD 02','FOLLOW THE LIGHTS. TAKE THE HIGH ROAD.','冲上紫色高架，穿梭真实三维球道。','PURPLE RAMP  ·  3D TRACKING'),
 ('mission',5.0,'play',9740,1,False,'MISSION IN PROGRESS','LOCK ON. STAY IN FLIGHT.','锁定目标。寻找航线。继续执行任务。','TARGET PRACTICE  ·  LIVE RUN'),
 ('completion',4.0,'play',11915,0,False,'TRAINING COMPLETE','ONE FLIGHT. ONE REAL MISSION.','「靶场训练通过」——一次真实的任务完成。','MISSION CLEARED  ·  WASM LIVE'),
 ('classic',3.0,'still2d',0,0,False,'CLASSIC 2D / HD RESTORATION','THE ORIGINAL FEELING.','熟悉的球台，经典的手感。','CLASSIC 2D  ·  HD RESTORE'),
 ('neon',3.5,'stillneon',0,0,False,'NEON CIRCUIT / ORIGINAL 3D','THEN, SWITCH ON THE NEON.','还有一台，从零开始打造的霓虹街机。','NEON CIRCUIT'),
 ('mobile',2.5,'mobile',0,0,False,'DESKTOP / PHONE / DUAL TOUCH','ARCADE, WHEREVER YOU ARE.','键盘、触控——随时开局。','DUAL-TOUCH MOBILE'),
 ('outro',3.0,'endcard',0,0,False,'OPEN CADET · AN INDEPENDENT PROJECT','PRESS START','太空军校生','MIT ENGINE  ·  CC0 ART  ·  NOT AFFILIATED'),
]
TOTAL_FRAMES=round(sum(s[1]for s in CUTS)*FPS);W=1920;H=1080
DURATION=TOTAL_FRAMES/FPS

def write_sidecars():
    DEST.mkdir(parents=True,exist_ok=True)
    subs=[
     (0,3.5,'那张熟悉的球台，回来了。'),(3.5,7,'逐针脚重建，每一颗灯都由实时规则驱动。'),(7,10.5,'击中任务靶，锁定你的飞行任务。'),(10.5,14,'每次碰撞、每次反弹，都在实时发生。'),(14,17.5,'冲上紫色高架，穿梭真实三维球道。'),(17.5,22.5,'锁定目标。寻找航线。继续执行任务。'),(22.5,26.5,'靶场训练通过 · 真实任务结算。'),(26.5,29.5,'经典 2D 高清重绘版。'),(29.5,33,'切换至原创霓虹 3D 弹球街机。'),(33,35.5,'Z / / 控制挡板 · SPACE 蓄力发射。'),(33,35.5,'手机支持双指触控。'),(35.5,38.5,'独立创作 · 非官方项目。')]
    def ts(x):
        ms=round(x*1000);h,ms=divmod(ms,3600000);m,ms=divmod(ms,60000);s,ms=divmod(ms,1000);return f'{h:02}:{m:02}:{s:02},{ms:03}'
    (DEST/'太空军校生-B站字幕.srt').write_text('\n\n'.join(f'{i}\n{ts(a)} --> {ts(b)}\n{text}'for i,(a,b,text)in enumerate(subs,1))+'\n',encoding='utf8')
    (DEST/'B站投稿文案.txt').write_text('''【标题建议】\n把《太空军校生》做成真正的 3D 弹球机！这个高架球道是活的\n\n【简介】\n还记得那台《太空军校生》吗？这次，让钢球真正跑上三维球台。\n\n项目包含原版玩法规则的实时 3D 重制、经典 2D 高清重绘，以及原创 NEON CIRCUIT 霓虹街机。3D 游戏运行在原生 WASM 规则引擎上：碰撞、钢球位置、任务进度、计分和军衔均直接来自实际游戏；球台高架与入口通道均按实时物理表现。游戏同时支持移动端双指操控。\n\n键盘：Z / / 控制左右挡板；按住空格蓄力，松开发射；C 切换视角，M 静音。\n入口：主页面为实时 3D；经典 2D 与 NEON CIRCUIT 可在项目内切换。\n\n本片的对局轨迹录自本地 WASM 游戏规则引擎。配乐为本项目原创合成，撞击、挡板与坡道效果使用项目内合成音色。本项目非 Microsoft、Maxis 或 Cinematronics 官方作品，与上述公司无关联。开源代码、上游 MIT 引擎及 Open Cadet CC0 素材致谢及许可，详见项目 README。\n\n#3D弹球 #独立游戏 #太空军校生 #Threejs #开源项目\n''',encoding='utf8')

def write_sound_cues(take):
    samples=json.loads((WORK/'project-fx.json').read_text(encoding='utf8'));bank={}
    for item in samples:bank.setdefault(item['name'],[]).append(item['index'])
    cues=[];cool={};events={'launch':'launch','flip':'flip','return':'return','bumper':'bumper','target':'target','portal':'portal','ramp':'ramp','kick':'kick','sling':'sling','flag':'flag','drain':'drain','select':'select','accept':'accept','complete':'complete'}
    for si,cut in enumerate(CUTS):
        if cut[2] not in ('hero','play'):continue
        start=sum(x[1] for x in CUTS[:si]);duration=cut[1]
        for frame in range(round(start*FPS),round((start+duration)*FPS)):
            tick=min(len(take)-1,cut[3]+round((frame/FPS-start)*120));first=max(cut[3],tick-3)
            # Video samples are 30 fps but the genuine rule engine runs at 120 Hz.
            # Search the complete four-tick interval so short native events are not lost.
            found={}
            for event_tick in range(first,tick+1):
                for event in take[event_tick]['events']:
                    if event in events and event not in found:found[event]=event_tick
            for event,event_tick in found.items():
                name=events[event];last_frame=cool.get(event,-999)
                if name not in bank or frame-last_frame<round(8*FPS/120):continue
                cool[event]=frame
                gains={'launch':.73,'flip':.35,'return':.38,'bumper':.68,'target':.65,'portal':.53,'ramp':.56,'kick':.53,'sling':.46,'flag':.28,'drain':.29,'select':.41,'accept':.53,'complete':.76}
                cue_time=start+(event_tick-cut[3])/120
                pan=max(-.43,min(.43,take[event_tick]['ball']['x']*.07))
                cues.append({'time':cue_time,'name':name,'variant':int(event_tick//7)%len(bank[name]),'pan':pan,'gain':gains.get(name,.45)})
    cues.sort(key=lambda x:x['time'])
    (WORK/'sound-cues.json').write_text(json.dumps(cues,separators=(',',':')),encoding='utf8')
    return len(cues)

def run(page,url):
    DEST.mkdir(parents=True,exist_ok=True);write_sidecars()
    with gzip.open(WORK/'flight-replay.json.gz','rt',encoding='utf8')as f:take=json.load(f)
    frame_limit=int(os.environ.get('PROMO_MAX_FRAMES',TOTAL_FRAMES));start_frame=int(os.environ.get('PROMO_START_FRAME',0))
    if not 1<=frame_limit<=TOTAL_FRAMES or not 0<=start_frame or start_frame+frame_limit>TOTAL_FRAMES:raise ValueError('The selected preview frame range must be inside TOTAL_FRAMES.')
    if len(take)<20000:raise RuntimeError('Refusing to render without the full 120 Hz WASM game capture.')
    import numpy as np
    import PIL.Image
    if not (WORK/'project-fx.json').exists():
        from record import export_bank
        export_bank(page)
    cue_count=write_sound_cues(take)
    print(f'Editorial sound design: {cue_count} genuine, gameplay-synchronized project sound cues.',flush=True)
    print(f'Recording {frame_limit} native 1080p frames · 1920 × 1080 · {FPS} fps · H.264 main · authentic 120 Hz WASM replay.',flush=True)
    supported=page.evaluate("""async()=>{const c={codec:'avc1.64002A',width:1920,height:1080,bitrate:14000000,framerate:30,hardwareAcceleration:'prefer-hardware',latencyMode:'quality',avc:{format:'annexb'}};return(await VideoEncoder.isConfigSupported(c)).supported}""")
    if not supported:raise RuntimeError('The required H.264 encoder is unavailable; refusing to make a low-quality substitute.')
    cuts_json=json.dumps(CUTS,ensure_ascii=False,separators=(',',':'))
    full_render=frame_limit==TOTAL_FRAMES and start_frame==0;raw=WORK/('cinematic-master.h264'if full_render else 'cinematic-review.h264');mp4=DEST/'太空军校生-B站宣传片-1080p.mp4' if full_render else WORK/'preview-frame-test.mp4'
    with raw.open('wb')as sink:
      for start in range(start_frame,start_frame+frame_limit,60):
        end=min(start_frame+frame_limit,start+60)
        part=page.evaluate("""async({start,end,cutList})=>{
          const F=document.querySelector('#film'),cx=F.getContext('2d',{alpha:false}),W=1920,H=1080,FPS=30,DURATION=cutList.reduce((len,c)=>len+c[1],0);
          const image=async src=>{const i=new Image();i.src=src;await i.decode();return i};
          const [sky,logo,classImage,neonImage,mobileImage]=await Promise.all([image('/public/orbital-sky.webp'),image('/public/flight-logo.svg'),image('/artifacts/classic-hd-live.png'),image('/artifacts/game-desktop.png'),image('/artifacts/flight-mobile.png')]);
          await Promise.all([document.fonts.load('700 64px OrbitSC'),document.fonts.load('700 64px OrbitDIN'),document.fonts.load('32px OrbitMono')]);
          const {guidance,ranks}=await import('/src/flight-text.js');
          window.__replay??=await(await fetch('/promo/take.json')).json();
          const gameWindow=document.querySelector('#game').contentWindow,app=gameWindow.orbit,items=cutList.map((a,i)=>Object.assign([...a],{at:cutList.slice(0,i).reduce((n,x)=>n+x[1],0),index:i}));
          function lim(x){return Math.max(0,Math.min(1,x))}function smooth(x){x=lim(x);return x*x*(3-2*x)}
          function round(x,y,w,h,r){cx.beginPath();cx.roundRect(x,y,w,h,r)}
          function type(s,x,y,z,color,font='OrbitSC',weight=600,align='left'){cx.save();cx.font=`${weight} ${z}px ${font}`;cx.fillStyle=color;cx.textAlign=align;cx.textBaseline='alphabetic';cx.fillText(s,x,y);cx.restore()}
          function line(x,y,w,alpha=.44){cx.save();cx.globalAlpha=alpha;cx.strokeStyle='#9cb3d0';cx.lineWidth=1;cx.beginPath();cx.moveTo(x,y);cx.lineTo(x+w,y);cx.stroke();cx.restore()}
          function tag(s,x,y,w,color='#ffb76e'){cx.save();round(x,y,w,33,3);cx.fillStyle='#091528df';cx.fill();cx.strokeStyle=color+'7a';cx.stroke();cx.font='600 13px OrbitMono';cx.fillStyle=color;cx.textBaseline='middle';cx.fillText(s,x+13,y+17);cx.restore()}
          function stars(t){cx.drawImage(sky,0,0,W,H);let g=cx.createLinearGradient(0,0,W,0);g.addColorStop(0,'#04091555');g.addColorStop(.57,'#05091712');g.addColorStop(1,'#02061050');cx.fillStyle=g;cx.fillRect(0,0,W,H);for(let i=0;i<40;i++){cx.globalAlpha=.22+.12*Math.sin(t*.8+i*1.27);cx.fillStyle='#ecf2ff';let x=(i*617.29+31)%W,y=(i*283.17+54)%H;cx.fillRect(x,y,i%5===0?2:1,i%5===0?2:1)}cx.globalAlpha=1}
          function hud(c,s,time,progress){
            let g=cx.createRadialGradient(268,513,25,300,532,490);g.addColorStop(0,'#071225ec');g.addColorStop(.7,'#071225b8');g.addColorStop(1,'#07122500');cx.fillStyle=g;cx.fillRect(35,230,610,580);
            cx.drawImage(logo,83,65,68,40);type('SPACE CADET',166,96,19,'#f2f4f9','OrbitDIN',700);type('太 空 军 校 生',168,119,12,'#a5b8cd');type('ORBIT / 03',1831,89,12,'#dae8f8','OrbitMono',400,'right');line(86,145,456,.40);type(c[6],92,190,14,'#ffb26b','OrbitMono',600);type(`FLIGHT LOG   /   ${String(c.index).padStart(2,'0')}`,526,190,11,'#8ea6bf','OrbitMono',400,'right');
            type('SCORE',96,247,12,'#90a5c0','OrbitMono',400);type(String(Math.min(99999999,Math.floor(s.score||0))).padStart(8,'0'),92,327,65,'#ffc17a','OrbitDIN',700);cx.save();cx.shadowBlur=16;cx.shadowColor='#ffb75a77';cx.fillStyle='#ffbf75';cx.fillRect(96,344,Math.max(18,390*progress),2);cx.restore();
            type('BALL',96,388,11,'#90a5c0','OrbitMono',400);type(`${s.ballNo} / ${s.total}`,160,390,18,'#ecf2fb','OrbitDIN',600);type(`×${s.multiplier}`,494,390,14,'#ffac61','OrbitDIN',700,'right');line(94,415,402,.4);
            type('CADET RANK',96,454,11,'#98abc0','OrbitMono',400);type(ranks[s.rank]||'军校生',96,494,26,'#f2f3f8','OrbitSC',700);type(`${s.progress} / 18`,494,491,14,'#c4d1dd','OrbitDIN',500,'right');for(let i=0;i<18;i++){cx.fillStyle=i<s.progress?(i>14?'#ffc371':'#87e7d8'):'#29384d';cx.fillRect(96+i*21.7,513,15,4)}line(94,546,402,.38);
            type('CURRENT MISSION',96,578,11,'#ffae62','OrbitMono',400);const [missionName,instruction]=guidance(s);type(missionName,96,618,26,'#f3f5fb','OrbitSC',650);type(instruction,96,650,15,'#adbed0','OrbitSC',450);line(94,681,402,.38);
            type('FUEL / 燃料',96,713,12,'#81ddd9','OrbitMono',400);for(let i=0;i<6;i++){cx.fillStyle=i<Math.ceil(s.fuel/2)?'#78e2dc':'#25364c';cx.fillRect(96+i*65,731,54,8)}type('Z  /  /',98,795,16,'#eef4ff','OrbitDIN',700);type('翻转挡板',188,795,14,'#9fb1c6');type('SPACE',98,825,13,'#ffbe78','OrbitMono',600);type('蓄力并释放',188,825,14,'#9fb1c6');
            type('THREE.JS   /   WEBGL   /   MIT ENGINE',91,951,11,'#91a6bf','OrbitMono',400);type('INDEPENDENT PROJECT · ORBIT 03',1832,951,11,'#91a6bf','OrbitMono',400,'right');
            if(c[2]!=='endcard'){const appear=smooth(Math.min((time-c.at)/.4,(c[1]-(time-c.at))/.25,1));cx.save();cx.globalAlpha=appear;cx.shadowColor='#020713';cx.shadowBlur=14;type(c[7],621,874,43,'#faf4ed','OrbitSC',750);cx.shadowBlur=0;type(c[8],621,914,19,'#c2cedd','OrbitSC',500);cx.restore();tag(c[9],1500,995,335,'#e9bd89')}
          }
          async function capture(start,end){
            const parts=[];let encodeError='';const enc=new VideoEncoder({output(chunk){const b=new Uint8Array(chunk.byteLength);chunk.copyTo(b);parts.push(b)},error(e){encodeError=String(e)}});
            enc.configure({codec:'avc1.64002A',width:W,height:H,bitrate:14000000,framerate:FPS,hardwareAcceleration:'prefer-hardware',latencyMode:'quality',avc:{format:'annexb'}});
            for(let n=start;n<end;n++){
              const t=n/FPS;let ci=items.findLastIndex(q=>t>=q.at);if(ci<0)ci=0;const c=items[ci],d=t-c.at,progress=lim(d/c[1]);
              let s=null;
              if(c[2]==='play'||c[2]==='hero'){
                let k=Math.min(window.__replay.length-1,Math.max(0,Math.floor(c[3]+d*120)));s=window.__replay[k];
                const targetMode=c[4];app.__filmMode??=0;
                while(app.__filmMode!==targetMode){app.camera.cycle();app.__filmMode=(app.__filmMode+1)%3}
                if(c[5]&&c[2]==='play'&&s.ball.visible){let focus=app.table.localToWorld(new app.T.Vector3(-s.ball.x,s.ball.height,s.ball.y));app.cam.position.copy(focus).add(new app.T.Vector3(2.8,3.1,4.0));app.cam.lookAt(focus);app.cam.fov=43;app.cam.updateProjectionMatrix();app.cam.updateMatrixWorld()}
                let on=new Uint8Array(323),flashing=new Uint8Array(323);for(const id of s.on)on[id]=1;for(const id of s.flashing)flashing[id]=1;s={...s,on,flashing};gameWindow.orbitCapture(s,200000+n*1000/FPS);
              }
              stars(t);
              if(c[2]==='hero'||c[2]==='play'){
                const st=app.stage,r=st.getBoundingClientRect();cx.save();cx.shadowColor='#84c8ff50';cx.shadowBlur=52;cx.drawImage(st,0,0,st.width,st.height,Math.round(r.left),0,Math.round(r.width),H);cx.restore();
                const fade=cx.createLinearGradient(0,0,940,0);fade.addColorStop(0,'#040a17e8');fade.addColorStop(.59,'#040a17a5');fade.addColorStop(1,'#040a1700');cx.fillStyle=fade;cx.fillRect(42,0,1000,H);hud(c,s,t,progress);
              }else if(c[2]==='still2d'||c[2]==='stillneon'||c[2]==='mobile'){
                const img=c[2]==='still2d'?classImage:c[2]==='stillneon'?neonImage:mobileImage;let box=c[2]==='mobile'?{x:1040,y:57,w:460,h:969}:{x:540,y:146,w:1180,h:745};
                if(c[2]==='still2d')box={x:650,y:142,w:970,h:754};cx.save();cx.shadowBlur=47;cx.shadowColor='#000a';cx.fillStyle='#07111e';round(box.x-7,box.y-7,box.w+14,box.h+14,12);cx.fill();cx.restore();round(box.x,box.y,box.w,box.h,8);cx.save();cx.clip();let z=1.008+.022*progress;if(c[2]==='still2d')cx.drawImage(img,272,8,1376,1066,box.x-(z-1)*box.w*.5,box.y-(z-1)*box.h*.5,box.w*z,box.h*z);else cx.drawImage(img,box.x-(z-1)*box.w*.5,box.y-(z-1)*box.h*.5,box.w*z,box.h*z);cx.restore();cx.save();round(box.x,box.y,box.w,box.h,8);cx.strokeStyle=c[2]==='stillneon'?'#73deff88':'#e4bd8280';cx.lineWidth=1.4;cx.stroke();cx.restore();
                const fade=cx.createLinearGradient(0,0,890,0);fade.addColorStop(0,'#040a17c6');fade.addColorStop(.86,'#040a1722');fade.addColorStop(1,'#040a1700');cx.fillStyle=fade;cx.fillRect(20,0,930,H);cx.drawImage(logo,86,72,64,39);type('SPACE CADET',166,99,18,'#f1f4f8','OrbitDIN',700);type(c[6],94,213,13,'#ffb36b','OrbitMono',600);type(c[7],92,318,39,'#f6f4ef','OrbitSC',730);type(c[8],94,365,17,'#bbcbdc');line(94,405,351);type(c[9],94,450,15,'#99b0c8');type('3D  /  2D  /  MOBILE',94,966,12,'#8fa4bd','OrbitMono',400);
              }else{
                cx.drawImage(logo,98,253,161,93);type('SPACE CADET',95,437,76,'#f4f5f9','OrbitDIN',700);type('太空军校生',99,532,51,'#f7eee1','OrbitSC',750);type('FLIGHT SYSTEM  /  ORBIT 03',102,588,14,'#ffb66d','OrbitMono',500);line(101,620,738,.58);type('独立制作 · 开源引擎 · 原创 3D 机台',103,687,23,'#c5d3e2','OrbitSC',500);tag('MIT ENGINE  ·  CC0 ARTWORK  ·  NOT AFFILIATED',103,741,582,'#ffbc77');type('PRESS',1620,564,14,'#abbdcf','OrbitMono',500);type('START',1615,620,41,'#ffd49b','OrbitDIN',700);cx.strokeStyle='#ffc27d';cx.lineWidth=1.5;cx.strokeRect(1557,495,263,173);type('PLAY THE REBUILD.',104,908,16,'#f0f2f4','OrbitDIN',600);type('3D  /  CLASSIC 2D  /  NEON CIRCUIT',104,943,13,'#98abc3','OrbitMono',400);
              }
              if(n===0){cx.fillStyle='#02040b';cx.fillRect(0,0,W,H)}let intro=smooth(Math.min(t/.48,(DURATION-t)/.64,1));if(intro<1){cx.fillStyle=`rgba(2,4,11,${1-intro})`;cx.fillRect(0,0,W,H)}
              const fr=new VideoFrame(F,{timestamp:Math.round(n*1e6/FPS),duration:Math.round(1e6/FPS)});enc.encode(fr,{keyFrame:n===0||n%120===0});fr.close();
              if((n-start+1)%30===0)await new Promise(r=>setTimeout(r,0));
            }
            await enc.flush();enc.close();if(encodeError)throw Error(encodeError);let len=parts.reduce((s,b)=>s+b.length,0),all=new Uint8Array(len),at=0;for(const b of parts){all.set(b,at);at+=b.length}let bin='';for(let i=0;i<len;i+=24576)bin+=String.fromCharCode(...all.subarray(i,i+24576));return{h264:btoa(bin),bytes:len,frames:end-start}
          }
          return await capture(start,end);
        }""",{'start':start,'end':end,'cutList':CUTS})
        sink.write(base64.b64decode(part['h264']));sink.flush()
        print(f"  {start/FPS:05.1f}–{end/FPS:05.1f} / {TOTAL_FRAMES/FPS:.1f}s   {part['bytes']/1048576:5.1f} MB   —  NVIDIA H.264",flush=True)
    from make_cover import make
    make()
    audio=WORK/'master-audio.wav'
    if not audio.exists():raise RuntimeError('The original musical master was not generated.')
    proc=subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-r',str(FPS),'-f','h264','-i',str(raw),'-ss',str(start_frame/FPS),'-i',str(audio),'-map','0:v:0','-map','1:a:0','-c:v','copy','-c:a','aac','-b:a','256k','-ar','48000','-movflags','+faststart','-t',str(frame_limit/FPS),str(mp4)],capture_output=True,text=True,timeout=900)
    if proc.returncode:raise RuntimeError('MP4 finalization failed: '+proc.stderr[-1500:])
    info=subprocess.run(['ffprobe','-v','error','-show_entries','format=duration,size,bit_rate','-show_entries','stream=codec_name,codec_type,width,height,r_frame_rate,pix_fmt,sample_rate,channels,bit_rate','-of','json',str(mp4)],capture_output=True,text=True,check=True)
    metadata=json.loads(info.stdout);spec=(DEST/'视频技术规格.json') if full_render else (WORK/'preview-技术规格.json');spec.write_text(json.dumps(metadata,ensure_ascii=False,indent=2),encoding='utf8')
    print('\nDONE:',mp4,'\n1920 × 1080 · H.264 · 30fps · original project impact sounds · bespoke synth soundtrack · native 120Hz WASM gameplay.',flush=True)
