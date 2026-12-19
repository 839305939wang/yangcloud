from PIL import Image, ImageDraw
import sys, os
out=sys.argv[1]; names=sys.argv[2:]
W=800; H=425; cols=2; rows=(len(names)+1)//2
sheet=Image.new('RGB',(W*cols,H*rows),'#111111'); d=ImageDraw.Draw(sheet)
for i,p in enumerate(names):
    im=Image.open(p).convert('RGB'); im.thumbnail((W,H)); x=(i%cols)*W; y=(i//cols)*H; sheet.paste(im,(x,y))
    d.rectangle((x+8,y+8,x+300,y+34),fill='#111111'); d.text((x+14,y+13),os.path.basename(p),fill='#ffffff')
sheet.save(out,quality=88); print(out,sheet.size)
