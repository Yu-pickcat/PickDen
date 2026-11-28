# 用真实界面截图做封面：右下角压一层渐变，叠标题，不伪造效果
import sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

src, dst = sys.argv[1], sys.argv[2]
img = Image.open(src).convert('RGB')
W, H = 1520, 800

# 截图本身是 16:9 左右，先裁成 1.9:1
ratio = W / H
sw, sh = img.size
if sw / sh > ratio:
    nw = int(sh * ratio)
    img = img.crop(((sw - nw) // 2, 0, (sw - nw) // 2 + nw, sh))
else:
    nh = int(sw / ratio)
    img = img.crop((0, 0, sw, nh))
img = img.resize((W, H), Image.LANCZOS)

# 底部渐变遮罩，让文字有落脚点
overlay = Image.new('RGBA', (W, H), (0, 0, 0, 0))
grad = Image.new('L', (1, H), 0)
for y in range(H):
    a = 0 if y < H * 0.40 else int(225 * ((y - H * 0.40) / (H * 0.60)) ** 1.2)
    grad.putpixel((0, y), a)
grad = grad.resize((W, H))
black = Image.new('RGBA', (W, H), (12, 13, 17, 255))
black.putalpha(grad)
overlay = Image.alpha_composite(overlay, black)
img = Image.alpha_composite(img.convert('RGBA'), overlay)

draw = ImageDraw.Draw(img)

def font(size, bold=False):
    path = r'C:\Windows\Fonts\msyhbd.ttc' if bold else r'C:\Windows\Fonts\msyh.ttc'
    return ImageFont.truetype(path, size)

# 文字压在实底面板上，不跟网页正文打架
panel = Image.new('RGBA', (W, H), (0, 0, 0, 0))
pd = ImageDraw.Draw(panel)
pd.rounded_rectangle([40, H - 280, W - 40, H - 32], radius=26, fill=(15, 16, 21, 246))
img = Image.alpha_composite(img, panel)
draw = ImageDraw.Draw(img)

# 左上角品牌块
draw.rounded_rectangle([64, 56, 250, 100], radius=22, fill=(250, 50, 45))
draw.text((84, 66), 'PickDen', font=font(24, True), fill=(255, 255, 255))

draw.text((76, H - 258), '猫窝', font=font(70, True), fill=(255, 255, 255))
draw.text((232, H - 250), '把四套扩展合成一个窝', font=font(36, True), fill=(255, 255, 255))
draw.text((78, H - 158), '通知 · 站点皮肤 · 右侧小组件 · 甩不掉的工牌', font=font(27), fill=(206, 209, 216))
draw.text((78, H - 104), 'V1.0.0 ｜ 非官方 · 开源 · 免费', font=font(22), fill=(146, 150, 159))

img.convert('RGB').save(dst, quality=92)
print('cover saved', dst, img.size)
