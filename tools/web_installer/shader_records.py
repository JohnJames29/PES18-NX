#!/usr/bin/env python3
"""web-installer/shader-records.json: where the game's shaders are in the player's files, and the SHA-256 of each before and after
translation. No game data. Needs the shader dump, its positions and the native build's GLSL (all under out/).

    python tools/web_installer/shader_records.py POSITIONS.json BLOCK_POSITIONS.json [SHA256_OF_A_GOOD_FILE...]
"""
import hashlib
import json
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sha = lambda b: hashlib.sha256(b).hexdigest()
plain, packed = json.load(open(sys.argv[1]))['found'], json.load(open(sys.argv[2]))
raws = [(at, n) for where, at, n in plain.values() if where != 'image']
first, last = min(at for at, _ in raws), max(at + n for at, n in raws)
block, = {at for _, at, _, _ in packed.values()}
with open(ROOT / 'app/assets/dt15_x36.cpk', 'rb') as f:
    f.seek(block)
    head = f.read(16)
assert head[3:8] == b'WESYS'
rows = []
for name, place in sorted({**plain, **packed}.items()):
    data = (ROOT / f'out/renut_shader_dump/{name}.bin').read_bytes()
    title = name[:3] + name[3:].upper()
    glsl = (ROOT / f'out/deko3d_shaders/glsl_opt/{title}.glsl').read_bytes().replace(b'\r\n', b'\n')
    where, at, n = ('block', place[2], place[3]) if len(place) == 4 else ('exe', *place[1:]) if place[0] == 'image' else ('raw', place[1] - first, place[2])
    assert n == len(data), name
    rows.append([title, where, at, n, sha(data), sha(glsl)])
out = dict(raw=[first, last - first], block=[block, 16 + struct.unpack('>I', head[8:12])[0]], accepted=sys.argv[3:], shaders=rows)
text = json.dumps(out)[:-1].replace('"shaders": [[', '"shaders": [\n[').replace('], ["', '],\n["') + '}\n'
(ROOT / 'web-installer/shader-records.json').write_text(text, 'utf-8', newline='\n')
print(len(rows), 'shaders', out['raw'], out['block'], len(text))
