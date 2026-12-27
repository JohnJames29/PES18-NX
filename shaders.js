// PES18-NX installer: deko3d_glsl.bin, the game's shaders for the Switch, made on this computer from the player's own game.
// SPDX-License-Identifier: GPL-3.0-only
import { fingerprint } from './core.js';

export const SHADERS = 'deko3d_glsl.bin';
const TIMEOUT = 180_000;
const sha256 = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2, '0')).join('');

// Whether the card already has a complete file: then an update leaves it alone.
export async function installedShaders(port, records) {
  const file = await port.getFileHandle(SHADERS).then(h => h.getFile()).catch(() => null);
  return !!file && file.size < 64 << 20 && records.accepted.includes(await sha256(await file.arrayBuffer()));
}

// The two game files the shaders are in, from the game that is already on the card.
export async function installedGame(port, game) {
  const dir = await port.getDirectoryHandle('game_root');
  const open = name => dir.getFileHandle(name).then(h => h.getFile()).catch(() => null);
  const exe = await open('default.xex'), archive = await open('dt15_x36.cpk');
  if (!archive || !exe || await fingerprint(exe) !== game.files.find(e => e.path === 'default.xex').fingerprint)
    throw new Error('The game on this card is incomplete or changed. Choose your original game under “Your game”, then try again.');
  return { exe, archive };
}

export function discGame(disc) {
  const file = name => disc.find(e => e.path === 'game_root/' + name).file;
  return { exe: file('default.xex'), archive: file('dt15_x36.cpk') };
}

// A worker as ask(message) -> its answer. The page starts them all: some browsers refuse a worker started by another one.
function open(script) {
  const worker = new Worker(new URL(script, import.meta.url), { type: 'module' });
  const answer = () => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('no answer')), TIMEOUT);
    const end = act => value => { clearTimeout(timer); act(value); };
    worker.onmessage = ({ data }) => data.error ? end(reject)(new Error(data.error)) : end(resolve)(data);
    worker.onerror = event => { event.preventDefault?.(); end(reject)(new Error(event.message || 'stopped')); };
  });
  return { answer, stop: () => worker.terminate(), ask: (message, moved = []) => { const result = answer(); worker.postMessage(message, moved); return result; } };
}

async function startCompiler() {
  const compiler = open('./shader-compiler.js');
  try { await compiler.answer(); } catch (error) { compiler.stop(); throw error; }
  return compiler;
}

// A compiler that fails is not used again; every result is checked against the native build's.
async function compile(jobs, expected, workers, onProgress) {
  const queue = [...jobs], out = new Map();
  let last;
  async function slot(compiler = null) {
    try {
      while (queue.length) {
        const job = queue.shift();
        for (let attempt = 0; ; attempt++) {
          try {
            compiler ??= await startCompiler();
            const { glsl } = await compiler.ask(job);
            if (await sha256(glsl) !== expected.get(job.name)) throw new Error('different result');
            out.set(job.name, glsl);
            break;
          } catch (error) {
            last = `${job.name}: ${error.message}`;
            compiler?.stop();
            compiler = null;
            if (attempt === 2) { queue.push(job); return; }  // another worker, or the single one below, takes it
            await new Promise(resolve => setTimeout(resolve, 1000));
          }
        }
        onProgress(out.size, jobs.length);
      }
    } finally { compiler?.stop(); }
  }
  // The first one alone: the others then find the tools in the browser's cache instead of downloading them again.
  const first = await startCompiler().catch(() => null);
  await Promise.all(Array.from({ length: workers }, (_, i) => slot(i ? null : first)));
  if (queue.length) await slot();  // a computer short of memory: the rest one at a time
  if (out.size !== jobs.length) throw new Error(`The game's shaders could not be prepared (${last}). Close other tabs and programs, reload the page and try again.`);
  return out;
}

// { exe, archive } -> the file as an entry to write. onProgress(done, total): total 0 while the tools are downloaded.
export async function makeShaders({ exe, archive }, records, onProgress = () => {}) {
  const read = async (file, [at, length]) => {
    const bytes = await file.slice(at, at + length).arrayBuffer();
    if (bytes.byteLength !== length) throw new Error('dt15_x36.cpk is not the original disc\'s. Choose your original game under “Your game”, then try again.');
    return bytes;
  };
  const input = { exe: await exe.arrayBuffer(), raw: await read(archive, records.raw), block: await read(archive, records.block) };
  onProgress(0, 0);
  const worker = open('./shader-worker.js');
  try {
    const { jobs } = await worker.ask({ ...input, records }, Object.values(input)).catch(error => {
      throw error.message === 'stopped' ? new Error('The shader tools did not load. Check your connection, reload the page and try again.') : error;
    });
    onProgress(0, jobs.length);
    const cpu = navigator.hardwareConcurrency || 2, memory = navigator.deviceMemory || 4;
    const shaders = await compile(jobs, new Map(records.shaders.map(r => [r[0], r[5]])), Math.max(1, Math.min(4, cpu - 1, Math.floor(memory / 2))), onProgress);
    const { output } = await worker.ask({ shaders, records });
    return { path: SHADERS, size: output.length, file: new Blob([output]) };
  } finally { worker.stop(); }
}
