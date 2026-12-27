// The two ends of making deko3d_glsl.bin (shaders.js): the shaders out of the game's files into HLSL, and the finished ones into the file.
// SPDX-License-Identifier: GPL-3.0-only
import createTranslator from './shader-tools/wasm/renut_hlsl.mjs';
import createLzx from './shader-tools/wasm/lzx.mjs';
import createZstd from './shader-tools/wasm/zstd.mjs';
import { readXexImage } from './vendor/ultimate/xex.js';

const quiet = () => ({ print() {}, printErr() {} });
const sha256 = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2, '0')).join('');

async function decodeExe(bytes) {
  const lzx = await createLzx(quiet());
  const { image } = await readXexImage(new Uint8Array(bytes), async (packed, bits, size) => {
    lzx.FS.writeFile('/in', packed);
    if (lzx.callMain(['/in', '/out', String(bits), String(size)])) throw new Error('default.xex could not be read.');
    return lzx.FS.readFile('/out');
  });
  return image;
}

// Records: [name, where, offset, length, SHA-256 in the game, SHA-256 translated].
async function extract({ exe, raw, block, records }) {
  const unpacked = new Response(new Blob([new Uint8Array(block, 16)]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  const from = { exe: await decodeExe(exe), raw: new Uint8Array(raw), block: new Uint8Array(await unpacked.catch(() => new ArrayBuffer(0))) };
  const out = new Map();
  for (const [name, where, at, length, hash] of records.shaders) {
    const bytes = from[where].slice(at, at + length);
    if (await sha256(bytes) !== hash) throw new Error(`${where === 'exe' ? 'default.xex' : 'dt15_x36.cpk'} is not the original disc's. Choose your original game under “Your game”, then try again.`);
    out.set(name, bytes);
  }
  return out;
}

async function translate(containers) {
  const common = await fetch(new URL('./shader-tools/shader_common.h', import.meta.url));
  if (!common.ok) throw new Error('The shader tools did not load. Reload the page and try again.');
  const tool = await createTranslator(quiet());
  tool.FS.mkdir('/in');
  tool.FS.writeFile('/common.h', new Uint8Array(await common.arrayBuffer()));
  for (const [name, bytes] of containers) tool.FS.writeFile(`/in/${name}.bin`, bytes);
  if (tool.callMain(['/in', '/out', '/common.h'])) throw new Error('The shaders could not be translated. Reload the page and try again.');
  return [...containers.keys()].map(name => ({ name, hlsl: tool.FS.readFile(`/out/${name}.hlsl`, { encoding: 'utf8' }) }));
}

// "BDKG" version 1 (app/src/renut_engine/gpu/banjo_renut_deko3d.cpp): header, table sorted by hash, one zstd frame per shader.
async function pack(shaders) {
  const zstd = await createZstd(quiet());
  if (zstd._zs_dict(0, 0, 19)) throw new Error('The shaders could not be packed. Reload the page and try again.');
  const entries = [...shaders].map(([name, glsl]) => {
    const from = zstd._zs_malloc(glsl.length), room = zstd._zs_bound(glsl.length), to = zstd._zs_malloc(room);
    zstd.HEAPU8.set(glsl, from);
    const size = zstd._zs_compress(to, room, from, glsl.length);
    if (!size) throw new Error(`${name} could not be packed. Reload the page and try again.`);
    const frame = zstd.HEAPU8.slice(to, to + size);
    zstd._zs_free(from);
    zstd._zs_free(to);
    const mask = new Uint32Array(8);
    for (const [, id] of new TextDecoder().decode(glsl).matchAll(/#define SPIRV_CROSS_CONSTANT_ID_(\d+) /g))
      if (id >= 1000 && id < 1256) mask[(id - 1000) >> 5] |= 1 << ((id - 1000) & 31);
    return { hash: BigInt('0x' + name.slice(3)), stage: name.startsWith('ps_') ? 4 : 0, size: glsl.length, frame, mask };
  }).sort((a, b) => a.hash < b.hash ? -1 : 1);
  const start = 32 + 56 * entries.length;
  let length = 0;
  for (const e of entries) { e.at = length; length = (length + e.frame.length + 7) & ~7; }
  const out = new Uint8Array(start + length), view = new DataView(out.buffer);
  out.set(new TextEncoder().encode('BDKG'));
  [1, entries.length, 0, 32, start].forEach((n, i) => view.setUint32(4 + 4 * i, n, true));
  entries.forEach((e, i) => {
    const at = 32 + 56 * i;
    view.setBigUint64(at, e.hash, true);
    [e.at, e.frame.length, e.size, e.stage, ...e.mask].forEach((n, j) => view.setUint32(at + 8 + 4 * j, n, true));
    out.set(e.frame, start + e.at);
  });
  return out;
}

// The page asks twice: { exe, raw, block, records } -> { jobs }, then { shaders, records } -> { output }.
self.onmessage = async ({ data }) => {
  try {
    if (!data.shaders) return postMessage({ jobs: await translate(await extract(data)) });
    const output = await pack(data.shaders);
    if (data.records.accepted.length && !data.records.accepted.includes(await sha256(output))) throw new Error('The shader file came out different from the tested one. Reload the page and try again.');
    postMessage({ output }, [output.buffer]);
  } catch (error) { postMessage({ error: error.message }); }
};
