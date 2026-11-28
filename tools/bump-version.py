# 版本号提到 1.1.0，并把「几合一」的说法统一成四合一
import io, json, os

root = r'D:\pickcat\PickDen'
changed = []

def rw(rel, pairs):
    p = os.path.join(root, rel)
    s = io.open(p, encoding='utf-8').read()
    for a, b in pairs:
        if a not in s:
            print('MISS', rel, a[:40])
        s = s.replace(a, b)
    io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
    changed.append(rel)

rw('pickden/manifest.json', [('"version": "1.0.0"', '"version": "1.1.0"')])

rw('README.md', [
    ('版本：V1.0.0', '版本：V1.1.0'),
    ('PickDen-v1.0.0.zip', 'PickDen-v1.1.0.zip'),
    ('先说个数：**4 个能装的扩展 + 1 份概念设计稿 = 5 个来源，合成 1 个**。',
     '先说个数：**四个扩展合成一个，就是四合一**。'),
    ('原因是四个帖子里，三个是带仓库的真扩展，加上我原来那个通知扩展，正好四个；剩下那个「Pickcat 概念设计」只有设计图、没有代码，所以只能借风格。对外叫「四合一」也行，说「五个来源合一个」更准。',
     '四个帖子里，三个是带仓库的真扩展，加上我原来那个通知扩展，正好四个；剩下那份「Pickcat 概念设计」只有设计图、没有代码，只借它的圆角和浮层方向，不算一份扩展。'),
])

rw('宣传文案.md', [
    ('PickDen 猫窝 1.0.0', 'PickDen 猫窝 1.1.0'),
    ('PickDen-v1.0.0.zip', 'PickDen-v1.1.0.zip'),
    ('先说清楚几合一：**4 个真扩展 + 1 份概念设计稿 = 5 个来源，合成 1 个**（叫「四合一」也行）。',
     '先说清楚几合一：**四个扩展合成一个，就是四合一**。'),
])

rw('pickden/安装说明.md', [('安装说明（V1.0.0）', '安装说明（V1.1.0）')])

print('done:', ', '.join(changed))
