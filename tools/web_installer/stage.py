#!/usr/bin/env python3
"""PES18-NX: makes the web installer's site from web-installer/ and a built NRO. Publishes nothing.

    python tools/web_installer/stage.py NRO VERSION OUTPUT_FOLDER [SHADER_TOOLS]

OUTPUT_FOLDER/bundle holds what the page installs (the NRO as gzip: one file under GitHub's 100 MB) and bundle.json its sizes and
SHA-256s. No original game file, no translated shader, no shader cache, no Lossless Scaling file goes in: only the files named here.

A release NRO has no game shader inside (BANJO_RENUT_RELEASE_SHADERS) and draws nothing without deko3d_glsl.bin beside it: v0.98.0 went
out without it, and every new installation stayed on a black screen. The page makes that file from the player's own game (shader-worker.js).
The site is not made unless web-installer/shader-records.json fits the shader table the NRO was built with.

SHADER_TOOLS (out/shader-tools unless given): the WebAssembly tools of shader-tools.json (the installer's gh-pages branch has them in
shader-tools/), each checked. The Python passes and shader_common.h come from this tree, so the page's shaders are the native build's.
"""
import gzip
import hashlib
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def check_records():
    """Stops unless the page makes exactly the shaders of the release build's table (tools/renut_release_shaders.py)."""
    records = json.loads((ROOT / 'web-installer/shader-records.json').read_text('utf-8'))
    text = (ROOT / 'app/out/renut_switch_release/shader_cache_switch.cpp').read_text('utf-8')
    wanted = {int(h, 16) for h in re.findall(r'^\t\{ (0x[0-9A-F]+), ', text, re.M)}
    made = {int(r[0][3:], 16) for r in records['shaders']}
    if not wanted or wanted != made or not records['accepted']:
        sys.exit(f'the page makes {len(made)} shaders, the build\'s table has {len(wanted)}: not the same set, or no accepted file')


def add_tools(source, out):
    for name, sha in json.loads((Path(__file__).parent / 'shader-tools.json').read_text('utf-8')).items():
        data = (source / name).read_bytes()
        if hashlib.sha256(data).hexdigest() != sha:
            sys.exit(f'{source / name} is not the tested file')
        (out / name).parent.mkdir(parents=True, exist_ok=True)
        (out / name).write_bytes(data)
    passes = re.findall(r"'([\w.]+\.(?:py|txt))'", (ROOT / 'web-installer/vendor/ultimate/py.js').read_text('utf-8').split('];')[0])
    (out / 'py').mkdir()
    for path in [ROOT / 'tools' / n for n in passes] + [ROOT / 'app/thirdparty/reblue-XenosRecomp/XenosRecomp/shader_common.h']:
        (out / ('' if path.suffix == '.h' else 'py') / path.name).write_bytes(path.read_bytes().replace(b'\r\n', b'\n'))


def main():
    nro, version, out = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
    check_records()
    if nro.read_bytes()[0x10:0x14] != b'NRO0':
        sys.exit(f'{nro} is not an NRO')
    if out.exists() and any(out.iterdir()) and not (out / 'bundle.json').exists():
        sys.exit(f'{out} is not an installer folder: not touched')
    shutil.rmtree(out, ignore_errors=True)
    shutil.copytree(ROOT / 'web-installer', out, ignore=shutil.ignore_patterns('test*', 'README.md'))
    shutil.copy(ROOT / 'LICENSE', out / 'LICENSE')
    add_tools(Path(sys.argv[4]) if len(sys.argv) > 4 else ROOT / 'out/shader-tools', out / 'shader-tools')
    files = []
    for path, source in (('pes18.nro', nro), ('README.txt', ROOT / 'dist/switch/README.txt'), ('LICENSE.txt', ROOT / 'LICENSE'),
                         ('THIRD_PARTY_NOTICES.md', ROOT / 'THIRD_PARTY_NOTICES.md'),
                         ('configs/pes18_docked1080.toml', ROOT / 'dist/switch/configs/pes18_docked1080.toml')):
        data = source.read_bytes()
        entry = dict(path=path, size=len(data), sha256=hashlib.sha256(data).hexdigest())
        packed = path == 'pes18.nro'
        target = out / 'bundle' / (path + ('.gz' if packed else ''))
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(gzip.compress(data, 9, mtime=0) if packed else data)
        if packed:
            entry.update(gzip=True, parts=[path + '.gz'])
            if target.stat().st_size > 95_000_000:
                sys.exit('the packed NRO is too large for one file on GitHub')
        files.append(entry)
    (out / 'bundle.json').write_text(json.dumps(dict(version=version, files=files), indent=1) + '\n', encoding='utf-8', newline='\n')
    (out / '.nojekyll').write_text('')
    if any(f.read_bytes()[:4] == b'BDKG' for f in out.rglob('*') if f.is_file()):
        sys.exit('a translated shader package is in the site: it must not be')
    print(out, sum(f.stat().st_size for f in out.rglob('*') if f.is_file()) // 2**20, 'MiB')


main()
