import io
p = r'D:\pickcat\PickDen\pickden\ui.css'
s = io.open(p, encoding='utf-8').read()
marker = '/* ---------- 卡片：实底'
first = s.find(marker)
second = s.find(marker, first + 1)
print('first', first, 'second', second, 'len', len(s))
if second > 0:
    head = s[:second].rstrip()
    tail = """

/* ---------- 减少动态效果时只留状态变化 ---------- */

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    transition-duration: .01ms !important;
    animation-duration: .01ms !important;
  }
}
"""
    s = head + tail
    io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('now len', len(s), 'braces', s.count('{'), s.count('}'))
