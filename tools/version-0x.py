# 版本线改成 0.x：V0.1.0 作为第一个公开版本
import io, os, json

root = r'D:\pickcat\PickDen'

def rw(rel, pairs):
    p = os.path.join(root, rel)
    s = io.open(p, encoding='utf-8').read()
    for a, b in pairs:
        if a not in s:
            print('MISS', rel, '|', a[:50])
        s = s.replace(a, b)
    io.open(p, 'w', encoding='utf-8', newline='\n').write(s)

rw('pickden/manifest.json', [
    ('"version": "1.1.0"', '"version": "0.1.0"'),
    ('"version_name": "V1.1.0"', '"version_name": "V0.1.0"'),
])

rw('README.md', [
    ('版本：V1.1.0', '版本：V0.1.0'),
    ('PickDen-v1.1.0.zip', 'PickDen-v0.1.0.zip'),
])

rw('宣传文案.md', [
    ('PickDen 猫窝 1.1.0', 'PickDen 猫窝 0.1.0'),
    ('PickDen-v1.1.0.zip', 'PickDen-v0.1.0.zip'),
])

rw('pickden/安装说明.md', [('安装说明（V1.1.0）', '安装说明（V0.1.0）')])

rw('CHANGELOG.md', [
    ('## V1.1.0 · 2026-11-28\n\n第二个版本：界面也收进一个窝，图标换成自己的。',
     '## V0.1.0 · 2026-11-28\n\n第一个公开版本：把四套扩展合成一个窝，界面和图标一起收进来。'),
    ('## V1.0.0 · 2026-11-28\n\n第一个版本：把社区里散着的几套扩展合进一个窝。',
     '## V0.0.1 · 2026-11-28\n\n内部试装版（早先误编成 1.0.0，已收回重发）：把社区里散着的几套扩展合进一个窝。'),
    ('**基座（来自 pickcat-notify 2.8.6，原样保留）**', '**基座（通知那条链路，原样保留）**'),
])

print('ok')
print(json.load(io.open(os.path.join(root, 'pickden/manifest.json'), encoding='utf-8'))['version'])
