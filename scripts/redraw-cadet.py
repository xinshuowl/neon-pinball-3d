from pathlib import Path
from struct import unpack_from
from PIL import Image,ImageDraw,ImageFont
import math,random
BASE=Path(__file__).resolve().parents[1]
b=bytearray((BASE/'vendor/cadet/assets/PINBALL.DAT').read_bytes()); groups=[];p=183
while p<len(b):
 n=b[p];p+=1;entries=[];name=''
 for _ in range(n):
  t=b[p];p+=1
  if t in (0,2,13):size=0 if t==13 else 2
  else:size=unpack_from('<I',b,p)[0];p+=4
  entries.append((t,p,size))
  if t==3:name=b[p:p+size-1].decode('latin1')
  p+=size
 groups.append((name,entries))
assert p==len(b)
def entry(name,t):return next(e for k,es in groups if k==name for e in es if e[0]==t)
_,offset,_=entry('background',5)
old=[tuple(b[offset+i:offset+i+3][::-1]) for i in range(0,1024,4)]
# The engine owns the first/last system colours. Preserve their indices and all sprite geometry.
pal=old[:]; clamp=lambda v:max(0,min(255,round(v)))
for i in range(10,246):pal[i]=tuple(clamp((v/255)**.72*265) for v in old[i])
ramps=[('#1b2032','#bccadd'),('#291c28','#e8483d'),('#251f1d','#ffcf62'),('#071c3e','#6dc7ff'),('#182e2a','#9bf3a4'),('#28242d','#e9d6b9')]
for j,(a,z) in enumerate(ramps):
 a=bytes.fromhex(a[1:]);z=bytes.fromhex(z[1:]);
 for k in range(9):pal[180+j*9+k]=tuple(round(v+(w-v)*k/8) for v,w in zip(a,z))
for i in range(10,246):b[offset+4*i:offset+4*i+3]=bytes(pal[i][::-1])
def img(name):
 _,p,_=entry(name,1);_,w,h,x,y,size,flag=unpack_from('<BhhhhIB',b,p);im=Image.frombytes('P',(w,h),bytes(b[p+14:p+14+size]),'raw','P',size//h,-1);im.putpalette(sum(map(list,old),[]));return im.convert('RGB')
def save(name,im):
 _,p,_=entry(name,1);_,w,h,x,y,size,flag=unpack_from('<BhhhhIB',b,p);stride=size//h
 # Map into the writable palette range only; no accidental transparent key.
 colors=Image.new('P',(1,1));colors.putpalette(sum(map(list,pal[10:246]+[pal[10]]*20),[]));data=im.quantize(palette=colors,dither=Image.Dither.NONE).point([10+(i if i<236 else 0) for i in range(256)]).tobytes()
 for i in range(h):b[p+14+(h-1-i)*stride:p+14+(h-1-i)*stride+w]=data[i*w:(i+1)*w]
def font(size,bold=True):return ImageFont.truetype(str(Path('C:/Windows/Fonts')/('arialbd.ttf' if bold else 'arial.ttf')),size)
im=img('table');px=im.load()
for y in range(im.height):
 for x in range(im.width):
  r,g,bl=px[x,y];v=(r*.27+g*.45+bl*.28);metal=(max(r,g,bl)-min(r,g,bl)<v*.59 or v>65);warm=(x<149 and 130<y<220) or (219<x<291 and 34<y<136)
  if max(px[x,y])<8:continue
  tint=(1.08,1.09,1.12) if metal else ((1.55,1.02,.48) if warm else (.78,.87,1.13));px[x,y]=tuple(clamp((v/255)**.76*277*t) for t in tint)
d=ImageDraw.Draw(im)
def plate(x,y,text,col='#edcb79'):
 f=font(7);w=round(d.textlength(text,font=f));d.rounded_rectangle((x-w//2-3,y-1,x+w//2+3,y+8),2,fill='#182032',outline='#69717e');d.text((x,y+3),text,font=f,fill=col,anchor='mm')
# Print unlit inserts at the exact centres of their corresponding live lamps.
for name,es in groups:
 if not(name.startswith('lite') and name[4:].isdigit() and any(e[0]==1 for e in es)):continue
 _,q,_=next(e for e in es if e[0]==1);_,w,h,x,y,_,_=unpack_from('<BhhhhIB',b,q);x+=w//2-137;y+=h//2-2;i=int(name[4:]);r=max(2,min(5,w//3));c=('#b59550','#ad5548','#528fbe','#62977c')[i//5%4];d.ellipse((x-r-1,y-r,x+r+1,y+r+2),fill='#171a24',outline='#868894');d.ellipse((x-r+1,y-r+1,x+r-1,y+r),fill=c);d.point((x-1,y-1),fill='#eed4ae')
plate(172,205,'MISSION');plate(177,324,'RANK');plate(111,235,'LAUNCH');plate(244,150,'HYPERSPACE');plate(175,367,'SPACE CADET','#e4e4d8');
for x,y in [(144,349),(152,337),(210,349),(202,337)]:d.polygon([(x,y-4),(x+4,y+3),(x,y+1),(x-4,y+3)],fill='#ba864e')
save('table',im)
im=img('background');d=ImageDraw.Draw(im);rng=random.Random(95)
# A painted mission patch sits above the engine-owned numeric and message rectangles.
d.rounded_rectangle((8,5,194,138),radius=9,fill='#101a32',outline='#7c8898',width=2)
for i in range(145):
 x=rng.randrange(13,189);y=rng.randrange(10,134);d.point((x,y),fill=rng.choice(['#57647c','#afbac8','#395578']))
for r in range(32,0,-1):
 t=(32-r)/32;d.ellipse((102-r-7*t,50-r-7*t,102+r-7*t,50+r-7*t),fill=(int(46+153*t),int(69+124*t),int(102+90*t)))
d.arc((45,30,156,67),3,169,fill='#e3bd73',width=3);d.arc((48,32,158,70),12,157,fill='#a58b64');
# An enamel delta-wing insignia with separate shaded facets.
for pts,col in [([(74,77),(121,21),(110,58)],'#f5e8cc'), ([(74,77),(110,58),(118,66)],'#92a9c2'), ([(87,68),(115,36),(104,58)],'#b54c43')]:d.polygon(pts,fill=col)
d.text((101,87),'SPACE CADET',anchor='mm',font=font(22),fill='#eee1be',stroke_width=1,stroke_fill='#17233a');d.line((30,103,173,103),fill='#b09969');d.text((101,115),'S T A R   C O M M A N D',font=font(8),anchor='mm',fill='#b2c4d8')
for x,y,text in [(12,145,'BALL IN PLAY'),(49,171,'SCORE'),(12,277,'MISSION CONTROL')]:d.text((x,y),text,font=font(8),fill='#d8b874')
save('background',im)
# Redraw moving assets frame-by-frame, without touching the z-map or positions.
source=(BASE/'vendor/cadet/assets/PINBALL.DAT').read_bytes()
remap={i:min(range(130,180),key=lambda j:sum((v-w)**2 for v,w in zip(old[i],old[j]))) for i in range(180,234)}
active='';frame=0
for gi,(name,es) in enumerate(groups):
 if name:active=name;frame=0
 for t,p,z in es:
  if t!=1 or name in ('table','background'):continue
  _,w,h,x,y,sz,flag=unpack_from('<BhhhhIB',b,p);stride=sz//h
  if 5<=gi<=14:
   glyph=Image.new('L',(w,h));dr=ImageDraw.Draw(glyph);dr.text((w/2,h/2),str(gi-5),font=font(20),anchor='mm',fill=255)
  for row in range(h):
   for col in range(w):
    pos=p+14+row*stride+col;orig=source[pos];yy=h-1-row
    if 5<=gi<=14:b[pos]=206 if glyph.getpixel((col,yy))>=100 else 0;continue
    if orig==0:continue
    b[pos]=remap.get(orig,orig)
    u=(col+.5-w/2)/(w/2);v=(yy+.5-h/2)/(h/2);r=math.hypot(u,v);light=clamp(4-3*u-4*v)
    if active=='ball':b[pos]=188 if math.hypot(u+.32,v+.42)<.32 else 180+max(1,min(7,round(7-4*r-2*u-2*v)))
    elif active.startswith('a_bump'):
     b[pos]=(180+min(8,light)) if r>.74 else ((198 if frame%2 else 189)+min(8,max(1,round(7-3*r-2*u-3*v)))) if r>.31 else 187
    elif active in ('a_flip1','a_flip2'):b[pos]=180+max(2,min(8,round(2+sum(old[orig])/64)))
  frame+=1
out=BASE/'public/cadet-restored.dat';out.write_bytes(b)

# Tiny, chrome-coloured registration pixels let the optional GPU renderer recover
# the original animation pose from SDL's composited frame without touching physics.
import json
pose={'flips':[[],[]],'caps':[]};active='';frame=0
for marker in range(234,243):
 rgb=(173,179+marker-234,194); b[offset+4*marker:offset+4*marker+3]=bytes(rgb[::-1])
for name,es in groups:
 if name:active=name;frame=0
 for t,p,z in es:
  if t!=1:continue
  _,w,h,x,y,sz,flag=unpack_from('<BhhhhIB',b,p);stride=sz//h;start=p+14
  for k in range(sz):
   if 234<=b[start+k]<=242:b[start+k]=min(range(10,234),key=lambda j:sum((c-d)**2 for c,d in zip(pal[b[start+k]],pal[j])))
  if active=='ball' or active.startswith('a_bump') or active in ('a_flip1','a_flip2'):
   xx=w//2;yy=h//2;ox=x-137;oy=y-2
   if active=='ball':mark=234+frame
   elif active.startswith('a_bump'):
    mark=242 if frame%2 else 241
    if frame==0:pose['caps'].append([ox+xx,oy+yy,w*.42,h*.39])
   else:
    mark=241;left=active=='a_flip1';cols=[6,w-5] if left else [w-7,4]
    def mid(col):
     ys=[row for row in range(h) if b[start+(h-1-row)*stride+col]];return (min(ys)+max(ys))/2
    xx=cols[1];yy=round(mid(xx));pose['flips'][0 if left else 1].append([ox+xx,oy+yy,ox+cols[0]+.5,oy+mid(cols[0])+.5,ox+xx+.5,oy+yy+.5]);
   b[start+(h-1-yy)*stride+xx]=mark
  frame+=1
(BASE/'public/hd/poses.json').write_text(json.dumps(pose));out.write_bytes(b)
