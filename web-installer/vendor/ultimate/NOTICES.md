# Third-party code in this installer

- `xex.js` and `py.js` (Xbox 360 program reader; the port's Python passes in Pyodide), from the same project: GPL-3.0.
- `zip.js` (ZIP writer, by way of nfsmw-nx-installer by StevensND and renut-nx-webinstaller by ChanseyIsTheBest) and `xiso.js`
  (Xbox disc image reader, by way of banjo-nx-installer by ChanseyIsTheBest), from renut_nx_ultimate_installer: GPL-3.0 (`LICENSE`).

## The shader tools (`shader-tools/`)

They run in the browser to translate the player's own shaders, the way STREET12-NX's installer does.

| Component | Where | License |
|---|---|---|
| [XenosRecomp](https://github.com/hedge-dev/XenosRecomp) by hedge-dev and contributors, in [reNut](https://github.com/masterspike52/reNut)'s version as PES18-NX has it, with [xxHash](https://github.com/Cyan4973/xxHash) and [{fmt}](https://github.com/fmtlib/fmt) | `wasm/renut_hlsl.*`, `shader_common.h` | MIT; BSD-2-Clause; MIT |
| [DirectXShaderCompiler](https://github.com/microsoft/DirectXShaderCompiler) 1.8.2407 with SPIRV-Tools and SPIRV-Headers, as built for STREET12-NX | `wasm/dxc.*` | NCSA (LLVM); Apache-2.0; MIT; the wrapper: GPL-3.0 |
| [SPIRV-Cross](https://github.com/KhronosGroup/SPIRV-Cross), unmodified, as built by renut_nx_ultimate_installer | `wasm/spirv_cross.*` | Apache-2.0 |
| [libmspack](https://www.cabextract.org.uk/libmspack/) by Stuart Caie: the LZX decoder | `wasm/lzx.*` | LGPL-2.1 |
| [Zstandard](https://github.com/facebook/zstd) 1.5.7 by Meta Platforms, Inc. and affiliates | `wasm/zstd.*` | BSD-3-Clause |
| [Pyodide](https://pyodide.org) 0.27.7 (CPython 3.12) and its numpy 2.0.2, unmodified | `pyodide/` | MPL-2.0; PSF License; BSD-3-Clause |
| PES18-NX's own shader passes, from renut_nx_ultimate_base and the ports it gathers | `py/` | GPL-3.0 |
| [Emscripten](https://emscripten.org) runtime | `wasm/*` | MIT and NCSA |

Sources: PES18-NX's repository for the translator (`tools/web_installer/translator`) and the passes, the linked projects for the rest, and
[renut_nx_ultimate_installer](https://github.com/ChanseyIsTheBest/renut_nx_ultimate_installer) for the build scripts of `lzx`, `zstd` and `spirv_cross`.
