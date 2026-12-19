from PIL import Image, ImageDraw, ImageFont
import sys, os
base='/Users/mac/Desktop/AI/YangCloud/yangcloud/.research/audit'
names=sys.argv[1:]
W=800; H=425
cols=2; rows=(len(names)+1)//2
sheet=Image.new('RGB',(W*cols,H*rows),'#111111')
d=ImageDraw.Draw(sheet)
for i,n in enumerate(names):
    im=Image.open(os.path.join(base,n+'.jpeg')).convert('RGB')
    im.thumbnail((W,H))
    x=(i%cols)*W; y=(i//cols)*H
    sheet.paste(im,(x,y))
    d.rectangle((x+8,y+8,x+220,y+34),fill='#111111')
    d.text((x+14,y+13),n,fill='#ffffff')
sheet.save(os.path.join(base,'sheet-'+str(abs(hash(tuple(names)))%10000)+'.jpg'),quality=88)
print(sheet.size)
