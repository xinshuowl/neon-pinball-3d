"""Create an original 98-BPM cinematic space-arcade score and mix the project's own synthesized game SFX."""
from pathlib import Path
import base64,json,math,wave
import numpy as np
from scipy.signal import butter,sosfilt
ROOT=Path(__file__).resolve().parents[1];WORK=ROOT/'promo/work';OUT=ROOT/'promo/release'
RATE=48000;DUR=38.5;N=int(RATE*DUR);rng=np.random.default_rng(43083);music=np.zeros((2,N),np.float32)
beat=60/98;bar=4*beat
# D minor / Bb / F / C; repeat into G minor / Bb / C / D minor for a resolved final lift.
chords=[(146.83,[293.66,349.23,440.00]),(116.54,[233.08,293.66,349.23]),(87.31,[174.61,220.00,261.63]),(130.81,[261.63,329.63,392.00]),(98.00,[196.00,233.08,293.66]),(116.54,[233.08,293.66,349.23]),(130.81,[261.63,329.63,392.00]),(146.83,[293.66,349.23,440.00])]
def add(t,dur,freq,amp=.1,kind='sine',pan=0,decay=5,phase=0):
 start=max(0,int(t*RATE));end=min(N,int((t+dur)*RATE));
 if end<=start:return
 x=np.arange(end-start,dtype=np.float32)/RATE
 fade=np.minimum(1,x/.018)*np.minimum(1,np.maximum(0,(dur-x)/.08))
 env=fade*np.exp(-np.maximum(0,x-.025)*decay)
 if kind=='triangle': signal=(2/np.pi)*np.arcsin(np.sin(2*np.pi*freq*x+phase))
 elif kind=='saw':signal=(2/np.pi)*np.arctan(np.tan(np.pi*freq*x+phase))
 else:signal=np.sin(2*np.pi*freq*x+phase)
 # Warm analog unison, a quiet octave, and soft-saturated transistor edge.
 if kind in ('saw','triangle'):signal=.69*signal+.19*np.sin(2*np.pi*freq*2*x+phase*.7)+.11*np.sin(2*np.pi*freq*.997*x+phase)
 signal=np.tanh(signal*1.27).astype(np.float32)*env*amp
 l=math.sqrt((1-pan)*.5);r=math.sqrt((1+pan)*.5)
 music[0,start:end]+=signal*l;music[1,start:end]+=signal*r
# A patient, cinematic introduction with forward motion, then an upbeat orbital rhythm.
for bi in range(math.ceil(DUR/bar)):
 t=bi*bar;root,notes=chords[min(7,bi//2) if bi<16 else 7]
 # A wide, slowly blooming four-note analog pad; bright detuned intervals stay clear on phone speakers.
 for j,f in enumerate(notes):
  for octv in (1,2):add(t+.016*j,bar*.96,f*octv,.025 if octv==1 else .009,'triangle',(-.34 if j<2 else .34),.95,phase=j*.43)
 add(t,bar*.94,root,.074,'sine',0,1.25)
# The hook is a distinct 8-note rising/answering motif, repeated with satisfying octave variation.
step=beat/2;hook=[587.33,698.46,880.0,1174.66,1046.5,880,698.46,587.33,523.25,587.33,783.99,880,1046.5,880,698.46,523.25]
for i,t in enumerate(np.arange(0,DUR,step)):
 barindex=int(t/bar);local=(i%16);f=hook[local]
 if barindex in(3,7,11,15): f*=1.122
 add(float(t),.25,f,.065 if t>1.5 else .043,'saw',(-.17 if i%2 else .2),4.1,phase=.22*(i%4))
 if i%4 in(0,3):add(float(t)+.012,.23,f*.5,.027,'triangle',.18,3.6)
 # Rhythmic 1/16 stereo ticks add moving air to the camera passes.
if True:
 sos=butter(3,8500,fs=RATE,output='sos',btype='highpass')
 beatdur=np.ones(N,np.float32);noise=rng.normal(0,1,N).astype(np.float32);noise=sosfilt(sos,noise).astype(np.float32)
 for i,t in enumerate(np.arange(.7,DUR,step)):
  s=int(t*RATE);length=min(N-s,int(.05*RATE));
  if length>0:
   g=np.exp(-np.arange(length,dtype=np.float32)/(RATE*.009))*.016
   music[0,s:s+length]+=noise[s:s+length]*g*(1 if i%2 else .67);music[1,s:s+length]+=noise[s:s+length]*g*(.67 if i%2 else 1)
# Sculpted kicks, uplifting backbeat and quick double-stops; all sound is synthesized from scratch.
for i,t in enumerate(np.arange(0,DUR,beat)):
 s=int(t*RATE);length=min(N-s,int(.28*RATE));
 if length>0:
  x=np.arange(length,dtype=np.float32)/RATE;freq=46+76*np.exp(-x*23);phase=2*np.pi*np.cumsum(freq)/RATE;kick=np.sin(phase)*np.exp(-x*16)*.205
  music[0,s:s+length]+=kick*.72;music[1,s:s+length]+=kick*.72
 if i%4 in (1,3):
  t2=t+beat*.22;s2=int(t2*RATE);l2=min(N-s2,int(.20*RATE));
  if l2>0:
   x=np.arange(l2,dtype=np.float32)/RATE;noise=rng.normal(0,1,l2).astype(np.float32);noise=sosfilt(sos,noise).astype(np.float32)*np.exp(-x*27)*.050;music[0,s2:s2+l2]+=noise*.72;music[1,s2:s2+l2]+=noise*.72
# Transition swells and filmic logo/launch stingers, precisely placed under visual beats.
for t in [3.4,7.0,10.5,14.0,17.5,22.5,26.5,29.5,33.0,35.5]:
 length=int(1.05*RATE);s=int(t*RATE);x=np.arange(length,dtype=np.float32)/RATE
 sweep=rng.normal(0,1,length).astype(np.float32);sweep=sosfilt(butter(2,[240,7400],fs=RATE,output='sos',btype='bandpass'),sweep).astype(np.float32)
 gain=np.sin(np.pi*np.clip(x/1.05,0,1))**2*.046
 music[:,s:s+length]+=np.stack((sweep*gain,sweep*gain))
# Long, deliberate fade—not a sudden edit—behind the ORBIT / PLAY text resolve.
fade=np.ones(N,np.float32);fade[:int(RATE*.22)]=np.linspace(0,1,int(RATE*.22));fade[-int(RATE*1.85):]=np.linspace(1,0,int(RATE*1.85));music*=fade
fx=np.zeros_like(music)
fxfile=WORK/'project-fx.json'
if fxfile.exists():
 samples=json.loads(fxfile.read_text(encoding='utf8'));bank={}
 for s in samples:bank.setdefault(s['name'],[]).append((s['index'],np.frombuffer(base64.b64decode(s['b64']),dtype='<i2').astype(np.float32)/32768))
 timeline=json.loads((WORK/'sound-cues.json').read_text(encoding='utf8'))
 for idx,e in enumerate(timeline):
  name=e['name'];choices=bank.get(name)
  if not choices:continue
  _,pcm=choices[e.get('variant',idx)%len(choices)];start=int(e['time']*RATE);end=min(N,start+len(pcm))
  if end<=start:continue
  fadein=np.minimum(1,np.arange(end-start,dtype=np.float32)/(RATE*.002));x=np.arange(end-start,dtype=np.float32)/RATE
  pan=float(e.get('pan',.18*math.sin(idx*1.618))); amp=float(e.get('gain',.73));tone=pcm[:end-start]*fadein*amp
  fx[0,start:end]+=tone*math.sqrt((1-pan)/2);fx[1,start:end]+=tone*math.sqrt((1+pan)/2)
# Keep the mastering cohesive and unclipped while preserving the original contact transients.
mix=np.tanh(music*.94+fx*.86)*.89
peak=float(np.max(np.abs(mix)));mix*=.94/max(peak,.01)
wavepath=WORK/'master-audio.wav'
with wave.open(str(wavepath),'wb')as w:w.setnchannels(2);w.setsampwidth(2);w.setframerate(RATE);w.writeframes((np.clip(mix.T.reshape(-1),-1,1)*32767).astype('<i2').tobytes())
print(f'Original 98 BPM score + {len(json.loads(fxfile.read_text(encoding="utf8")))} actual project-engine mechanical cues · {DUR:.0f}s · peak {peak:.2f}',flush=True)
