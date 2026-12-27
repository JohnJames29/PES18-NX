// PES18-NX installer: the page.
// SPDX-License-Identifier: GPL-3.0-only
import { indexDisc } from './disc.js';
import { checkGame, fetchRelease, fmtSize, indexFolder, installedMods, modConflicts, modEntries, portFolder, readMod, writeFolder, writeZip } from './core.js';
import { discGame, installedGame, installedShaders, makeShaders } from './shaders.js';

const $ = id => document.getElementById(id);
const say = (el, text, kind = '') => { el.textContent = text; el.className = 'note ' + kind; };
const updating = () => document.querySelector('input[name=mode]:checked').value === 'update';
let game, release, records, disc = null, mods = [], busy = false;

function refresh() {
  $('game-new').hidden = updating();
  $('game-update').hidden = !updating();
  const ready = release && !busy;
  $('to-sd').disabled = !ready || !(updating() || disc) || !window.showDirectoryPicker;
  $('to-zip').disabled = !ready || !disc || !window.showSaveFilePicker;
  $('form').classList.toggle('busy', busy);
  for (const input of document.querySelectorAll('#form input')) input.disabled = busy;
  $('mod-list').replaceChildren(...mods.map((mod, i) => {
    const li = document.createElement('li'), text = document.createElement('div'), small = document.createElement('small');
    text.textContent = mod.name;
    small.textContent = `${mod.files.map(e => e.name).join(', ')} (${fmtSize(mod.files.reduce((n, e) => n + e.size, 0))})`;
    text.append(small);
    li.append(text);
    const add = (label, title, act) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: label, disabled: busy });
      b.setAttribute('aria-label', `${title} ${mod.name}`);
      b.addEventListener('click', () => { act(); modNotes(); refresh(); });
      li.append(b);
    };
    if (i > 0) add('Up', 'Move up', () => mods.splice(i - 1, 2, mod, mods[i - 1]));
    add('Remove', 'Remove', () => mods.splice(i, 1));
    return li;
  }));
}

function modNotes() {
  const notes = mods.flatMap(mod => mod.notes);
  for (const { file, winner } of modConflicts(mods)) notes.push(`More than one mod has ${file}. The one lowest in the list counts: ${winner}.`);
  say($('mod-status'), notes.join('\n'));
}

async function working(el, task) {
  busy = true;
  refresh();
  try { await task(); }
  catch (error) { $('progress').hidden = true; say(el, error.name === 'AbortError' ? 'Cancelled.' : error.message, error.name === 'AbortError' ? '' : 'bad'); }
  busy = false;
  refresh();
}

async function chooseGame(makeIndex) {
  disc = null;
  await working($('game-status'), async () => {
    say($('game-status'), 'Checking your game…');
    disc = await checkGame(await makeIndex(), game);
    say($('game-status'), `Your game is the right version (${fmtSize(disc.reduce((n, e) => n + e.size, 0))}).`, 'good');
  });
}
$('folder').addEventListener('change', e => { const files = [...e.target.files]; e.target.value = ''; if (files.length) chooseGame(async () => indexFolder(files)); });
$('iso').addEventListener('change', e => { const file = e.target.files[0]; e.target.value = ''; if (file) chooseGame(() => indexDisc(file)); });

$('mods').addEventListener('change', e => {
  const files = [...e.target.files];
  e.target.value = '';
  if (!files.length) return;
  working($('mod-status'), async () => {
    say($('mod-status'), 'Checking the mods…');
    const zips = files.filter(f => /\.zip$/i.test(f.name)), loose = files.filter(f => !/\.zip$/i.test(f.name));
    const added = [];
    for (const zip of zips) added.push(await readMod(zip.name, [zip], game));
    if (loose.length) added.push(await readMod(loose.length === 1 ? loose[0].name : 'my mod', loose, game));
    for (const mod of added) {
      const base = mod.name;
      for (let n = 2; mods.some(m => m.name.toLowerCase() === mod.name.toLowerCase()); n++) mod.name = `${base} ${n}`;
      mods.push(mod);
    }
    modNotes();
  });
});

for (const radio of document.querySelectorAll('input[name=mode]')) radio.addEventListener('change', () => { say($('status'), ''); refresh(); });

// source: the game files deko3d_glsl.bin is made from, or null when the card has a good one.
async function build(taken, source, write) {
  const parts = [...(updating() ? [] : disc)];
  const extra = modEntries(mods, taken);
  let done = 0, shown = 0;
  $('progress').hidden = false;
  $('progress').removeAttribute('value');  // no value: the bar moves by itself
  say($('status'), 'Downloading PES18-NX…');
  const own = await fetchRelease(release, './bundle/');
  if (source) own.push(await makeShaders(source, records, (made, all) => {
    if (!all) return say($('status'), 'Downloading the shader tools (about 35 MB)…');
    $('progress').value = made / all;
    say($('status'), `Preparing the game’s graphics from your game: ${made} of ${all}. This takes a few minutes. Please keep this page open.`);
  }));
  const entries = [...own, ...parts, ...extra], total = entries.reduce((n, e) => n + e.size, 0);
  const result = await write(entries, (bytes, path) => {
    done += bytes;
    $('progress').value = done / total;
    // The last bytes are handed over, but the browser still writes, checks and renames the file: minutes for a ZIP of the whole game.
    if (done >= total) {
      $('progress').removeAttribute('value');
      return say($('status'), 'Finishing. Please keep this page open: this can take several minutes. It says “Done” when it is ready.');
    }
    if (performance.now() - shown < 200) return;
    shown = performance.now();
    say($('status'), `${fmtSize(done)} of ${fmtSize(total)}: ${path.split('/').pop()}`);
  });
  $('progress').value = 1;
  return result;
}

$('to-zip').addEventListener('click', () => working($('status'), async () => {
  const name = `PES18-NX-${release.version}${updating() ? '-update' : ''}.zip`;
  const handle = await showSaveFilePicker({ suggestedName: name, types: [{ description: 'ZIP file', accept: { 'application/zip': ['.zip'] } }] });
  const size = await build([], discGame(disc), async (entries, progress) => writeZip(await handle.createWritable(), entries, progress));
  say($('status'), `Done (${fmtSize(size)}). Extract the ZIP to the top folder of your SD card and replace files when asked.${updating() ? ' Do not delete the old folder: your game and saves are in it.' : ''}`, 'good');
}));

$('to-sd').addEventListener('click', () => working($('status'), async () => {
  const picked = await showDirectoryPicker({ id: 'pes18-nx-sd', mode: 'readwrite' });
  const port = await portFolder(picked, !updating());
  say($('status'), 'Checking the card…');
  const source = await installedShaders(port, records) ? null : disc ? discGame(disc) : await installedGame(port, game);
  const kept = await build(await installedMods(port), source, (entries, progress) => writeFolder(port, entries, progress));
  say($('status'), `Done. PES18-NX ${release.version} is on the card${kept ? `; ${kept} game files were already there` : ''}. Eject the card before you take it out.`, 'good');
}));

try {
  const load = async name => { const r = await fetch(name, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${name} did not load. Reload the page.`); return r.json(); };
  [game, release, records] = await Promise.all([load('game.json'), load('bundle.json'), load('shader-records.json')]);
  $('version').textContent = release.version;
  if (!window.showSaveFilePicker) say($('status'), 'Use Chrome or Edge on a computer: this browser can’t write the files.', 'bad');
} catch (error) { say($('status'), error.message, 'bad'); }
refresh();
