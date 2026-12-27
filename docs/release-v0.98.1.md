# PES18-NX v0.98.1

A hotfix for v0.98.0's black screen or endless loading on new installations.

- **Cause:** `deko3d_glsl.bin`, which holds the game's shaders translated for the Switch, was left out of the installer. The program has no
  shaders of its own, so it could draw nothing. Every console and emulator it was tested on still had the file from an earlier version.
- **Fix:** the installer now makes the file in the browser from the player's own `default.xex` and `dt15_x36.cpk`, for new installations and for
  updates (which read the game already on the card). The file itself is not distributed. Every one of the 558 shaders is checked against the
  native build's. The program is v0.98.0's: only its version number changed.
- `tools/web_installer/stage.py` now refuses to make an installer whose shaders do not fit the build, or one with a translated shader file in it.
- **Tested on a real Switch (2026-12-27):** a new installation into a match; a v0.98.0 installation after the update, to the language menu. The build with the start check: a normal start to the first question, a start without `deko3d_glsl.bin` (message, then it goes on) and a start from the Album (message, then back to the menu). Missing and smaller game files were tested in Ryujinx. The installer has not written to a real SD card in our tests.
- **Start check (`app/src/pes18_start_check.cpp`):** only a start from the Album is refused; anything else is said on screen and the game starts. Each start writes `pes18_start.txt`.
- The README and the installer show what the SD card should look like.
