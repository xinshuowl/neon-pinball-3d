from pathlib import Path
from PIL import Image,ImageEnhance,ImageOps,ImageDraw,ImageFont
import struct,math
root=Path(__file__).resolve().parents[1]; b=(root/'public/cadet-restored.dat').read_bytes();p=183;parts={}
while p<len(b):
 n=b[p];p+=1;key='';data={}
 for _ in range(n):
  t=b[p];p+=1
  if t in (0,2,13):size=0 if t==13 else 2
  else:size=struct.unpack_from('<I',b,p)[0];p+=4
  data[t]=b[p:p+size];p+=size
  if t==3:key=data[t].rstrip(b'\0').decode('latin1')
 if key:parts[key]=data
# The original printed deck carries the game's lane, rank and mission markings.
# Preserve it as the base layer; added cabinet hardware belongs in the 3D scene.
raw=parts['table'][1];_,w,h,x,y,size,_=struct.unpack_from('<BhhhhIB',raw)
pal=parts['background'][5];im=Image.frombytes('P',(w,h),raw[14:],'raw','P',size//h,-1)
im.putpalette(b''.join(pal[i:i+3][::-1] for i in range(0,1024,4)))
im=im.convert('RGB');W,H=1024,1792
rows=Image.new('RGB',(W,H))
for j in range(H):
 v=j/(H-1);sy=416*v/(1.66-.66*v);half=103+76*sy/416
 row=min(h-1,round(sy));strip=im.crop((round(180-half),row,round(180+half),row+1))
 rows.paste(strip.resize((W,1),Image.Resampling.BICUBIC),(0,j))
g=ImageOps.grayscale(rows)
deck=ImageOps.colorize(g,'#080e20','#9aa9cc',mid='#36456a',midpoint=94)
d=ImageDraw.Draw(deck)
for side in (0,1):
 for j in range(130):
  x=27 if side==0 else W-39;y=j*14;d.line((x,y,x+10,y-5),fill='#ba458a' if side==0 else '#527ebf',width=3)
deck.save(root/'public/cadet-deck.webp',quality=94)
import json
lamps=[]
for k,es in parts.items():
 if k.startswith('lite') and k[4:].isdigit() and 1 in es:
  _,w,h,x,y,sz,_=struct.unpack_from('<BhhhhIB',es[1]);lamps.append([x+w//2-137,y+h//2-2,int(k[4:])]);
(root/'public/cadet-lamps.json').write_text(json.dumps(lamps))
