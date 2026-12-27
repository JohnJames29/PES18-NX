// One shader at a time: HLSL -> SPIR-V (DXC) -> GLSL (SPIRV-Cross) -> the port's own passes (tools/deko3d_glsl*.py in Pyodide).
// SPDX-License-Identifier: GPL-3.0-only
import createDxc from './shader-tools/wasm/dxc.mjs';
import createCross from './shader-tools/wasm/spirv_cross.mjs';
import { loadPyodide } from './shader-tools/pyodide/pyodide.mjs';
import { loadPython } from './vendor/ultimate/py.js';

const at = path => new URL('./shader-tools/' + path, import.meta.url);
const get = async path => { const r = await fetch(at(path)); if (!r.ok) throw new Error(`${path} did not load`); return r; };
// Compiled in full before it is started: the browser's quick first compiler makes these large modules much slower.
const start = async (create, path) => {
  const module = await WebAssembly.compile(await (await get(path)).arrayBuffer());
  return create({ print() {}, printErr() {}, instantiateWasm(imports, done) { const i = new WebAssembly.Instance(module, imports); done(i, module); return i.exports; } });
};

const ready = Promise.all([start(createDxc, 'wasm/dxc.wasm'), start(createCross, 'wasm/spirv_cross.wasm'),
  loadPython(loadPyodide, at('pyodide/').href, async name => (await get('py/' + name)).text())]);
ready.then(() => postMessage({ ready: true }), error => postMessage({ error: error.message }));

self.onmessage = async ({ data: { name, hlsl } }) => {
  try {
    const [dxc, cross, py] = await ready;
    const pixel = name.startsWith('ps_'), stage = pixel ? 'frag' : 'vert';
    dxc.FS.writeFile('/s.hlsl', pixel ? py.earlyAlpha([[name, hlsl]])[0][1] : hlsl);
    if (dxc.ccall('compile', 'number', ['string', 'string', 'number'], ['/s.hlsl', '/s.spv', pixel ? 0 : 1])) throw new Error('DXC refused it');
    cross.FS.writeFile('/s.spv', dxc.FS.readFile('/s.spv'));
    if (cross.callMain(['/s.spv', '--version', '460', '--vulkan-semantics', '--relax-nan-checks', '--output', '/s.glsl'])) throw new Error('SPIRV-Cross refused it');
    const text = py.convert(cross.FS.readFile('/s.glsl', { encoding: 'utf8' }), stage);
    const glsl = new TextEncoder().encode(py.optimise(text, stage, name.slice(3)));
    postMessage({ glsl }, [glsl.buffer]);
  } catch (error) { postMessage({ error: String(error.message).slice(0, 200) }); }
};
