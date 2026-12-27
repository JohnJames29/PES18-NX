# PES18-NX web installer

A page that builds the Switch installation in the browser from the player's own Xbox 360 disc: new installation, update, optional mods.
Nothing is uploaded. It needs Chrome or Edge on a computer (it writes a ZIP or straight to the SD card).

    python tools/web_installer/stage.py NRO VERSION out/web-installer    # the site, with the port's files in bundle/
    python tools/web_installer/serve.py out/web-installer                # http://127.0.0.1:8018/, this computer only

- `game.json`: sizes and fingerprints of the original disc's files (SHA-256 of the 4 MiB blocks' SHA-256s). `default.xex` has to match before
  anything starts; every other file is checked while it is copied.
- Mods go to `switch/pes18-nx/mods/NN-name/*.cpk`. The port reads those in place of the game's files of the same name (`game_mods_folder`
  in `pes18.toml`; `[mods]` lines in the log); the folders are read by name and the last one counts. The game's own files never change.
- `deko3d_glsl.bin` (the game's shaders, translated for the Switch) has to be beside the NRO: without it the game shows a black screen. It is
  never part of the site. The page makes it from the player's `default.xex` and `dt15_x36.cpk`, as STREET12-NX's installer does: `shader-worker.js`
  takes the 558 shaders out and translates them to HLSL (XenosRecomp), `shader-compiler.js` runs DXC, SPIRV-Cross and the port's own passes
  (`tools/*.py`, in Pyodide) on each, and `shaders.js` checks every result against `shader-records.json`: positions and SHA-256s, no game data
  (`tools/web_installer/shader_records.py` writes it). An update reads the two files from the card, and leaves a good `deko3d_glsl.bin` alone.
- The WebAssembly tools (`tools/web_installer/shader-tools.json`, with their SHA-256s) are in the site's branch, `gh-pages`, in `shader-tools/`; copy
  `wasm` and `pyodide` from there to `out/shader-tools`. The translator is built from this tree by `tools/web_installer/translator/build_wasm_translator.sh`.
- An update writes the port's files and the chosen mods only: `game_root`, `renut` (saves), `pes18.toml` and the shader cache stay.
- `tools/web_installer/pages/deploy.yml` is the workflow for the site's repository. Publishing is a step of its own.
