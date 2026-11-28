# 生成 PickDen 图标：品牌红圆角底 + 白色「猫头窝」剪影
# 三档：icon（常规）/ hot（有未读，底部亮点）/ idle（置灰）
import os, sys
from PIL import Image, ImageDraw

OUT = r'D:\pickcat\PickDen\pickden\icons'
SIZES = [16, 24, 32, 48, 64, 96, 128, 192, 256]
SS = 8  # 超采样

def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))

def base(size, top, bottom, radius_ratio=0.235):
    n = size * SS
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    # 渐变底
    grad = Image.new('RGBA', (1, n))
    gd = ImageDraw.Draw(grad)
    for y in range(n):
        gd.point((0, y), fill=lerp(top, bottom, y / (n - 1)) + (255,))
    grad = grad.resize((n, n))
    mask = Image.new('L', (n, n), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, n - 1, n - 1], radius=int(n * radius_ratio), fill=255)
    img.paste(grad, (0, 0), mask)
    return img, n

def cat(img, n, color=(255, 255, 255, 255), eye_color=(226, 36, 32, 255)):
    """白色猫头：圆脸 + 两只尖耳；底部一道「窝」的碗沿"""
    d = ImageDraw.Draw(img)
    cx, cy = n * 0.5, n * 0.455
    r = n * 0.235           # 脸的半径
    # 耳朵：两个三角形，压在脸后面
    ear = n * 0.115
    for sx in (-1, 1):
        ex = cx + sx * r * 0.78
        pts = [(ex - ear * 0.85, cy - r * 0.62),
               (ex + ear * 0.85, cy - r * 0.62),
               (ex + sx * ear * 0.10, cy - r * 0.62 - ear * 1.35)]
        d.polygon(pts, fill=color)
    # 脸
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=color)
    # 眼睛（挖空，露出底下的红）
    eye_r = max(1, int(r * 0.145))
    for sx in (-1, 1):
        ex = cx + sx * r * 0.36
        ey = cy - r * 0.10
        d.ellipse([ex - eye_r, ey - eye_r, ex + eye_r, ey + eye_r], fill=eye_color)
    # 窝：脸下方一道半圆弧碗沿
    bowl_top = cy + r * 0.70
    d.arc([cx - r * 0.95, bowl_top - r * 1.05, cx + r * 0.95, bowl_top + r * 1.05],
          start=18, end=162, fill=color, width=max(2, int(n * 0.030)))

def dot(img, n, color=(255, 214, 10, 255)):
    """有未读时右下角一颗亮点"""
    d = ImageDraw.Draw(img)
    r = n * 0.088
    cx, cy = n * 0.795, n * 0.795
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=color)

def render(size, kind):
    if kind == 'hot':
        img, n = base(size, (250, 74, 62), (208, 26, 24))
    elif kind == 'idle':
        img, n = base(size, (150, 152, 160), (104, 106, 114))
    else:
        img, n = base(size, (250, 74, 62), (214, 30, 26))
    cat(img, n)
    if kind == 'hot':
        dot(img, n)
    return img.resize((size, size), Image.LANCZOS)

os.chdir(OUT)
for kind in ('icon', 'hot', 'idle'):
    for s in SIZES:
        render(s, kind).save(f'{kind}{s}.png')
        print('saved', f'{kind}{s}.png')
