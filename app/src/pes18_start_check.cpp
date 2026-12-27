// PES18-NX (2026-12-27): what stops the game from starting, said on the screen before anything of ours runs.
//
// Players reported "endless loading". Started from the Album's homebrew menu (applet mode, about 400 MB) the port took
// the whole console down; without deko3d_glsl.bin, or with a game file missing or empty, the game runs on a black
// screen for ever, with no error. libnx calls userAppInit at the end of its own start (the SD card is mounted, the
// services are open), before our constructors: nothing of ours holds memory or a thread yet, so leaving is safe.
// Only the start from the Album is refused. Everything else is said and the game starts all the same (the user: not
// strict): a file may be changed on purpose. Smaller files are said once, not at every start.
// Every start also writes pes18_start.txt beside the NRO: a few lines a player can send with a report.
#if defined(__SWITCH__)
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include <switch.h>

extern "C" u32 __nx_applet_exit_mode;
extern "C" void NX_NORETURN __libnx_exit(int rc);

static const struct {
  const char* name;
  u32 size;
} kGameFiles[] = {
#include "pes18_game_files.inc"
};
#define GAME_FILES (sizeof(kGameFiles) / sizeof(kGameFiles[0]))

// Only an application may use the application error screen (another program type is stopped by the system for it).
static void Say(bool application, u32 number, const char* text, const char* details) {
  static ErrorApplicationConfig app;
  static ErrorSystemConfig sys;
  if (application) {
    if (R_SUCCEEDED(errorApplicationCreate(&app, text, details))) {
      errorApplicationSetNumber(&app, number);
      errorApplicationShow(&app);
    }
  } else if (R_SUCCEEDED(errorSystemCreate(&sys, text, details))) {
    errorSystemSetCode(&sys, errorCodeCreate(2018, number));
    errorSystemShow(&sys);
  }
}

// The folder of the NRO, with its last '/', from the loader's command line ("sdmc:/switch/pes18-nx/pes18.nro ...").
static bool Folder(char* out, size_t size) {
  const char* argv = envHasArgv() ? (const char*)envGetArgv() : NULL;
  if (argv) {
    while (*argv == '"' || *argv == ' ') ++argv;
    const char* nro = strstr(argv, ".nro");
    const char* end = nro;
    while (end && end > argv && *end != '/') --end;
    if (end && end > argv && (size_t)(end - argv) + 2 < size) {
      memcpy(out, argv, end - argv + 1);
      out[end - argv + 1] = 0;
      return true;
    }
  }
  snprintf(out, size, "sdmc:/switch/pes18-nx/");  // an emulator may give no command line
  struct stat st;
  return stat("sdmc:/switch/pes18-nx", &st) == 0;
}

// The player's settings name another folder for the game: its files are not looked for here.
static bool OtherGameFolder(const char* folder) {
  char line[512];
  snprintf(line, sizeof(line), "%spes18.toml", folder);
  FILE* f = fopen(line, "r");
  bool found = false;
  while (f && !found && fgets(line, sizeof(line), f)) {
    const char* p = line + strspn(line, " \t");
    found = strncmp(p, "game_data_root", 14) == 0;
  }
  if (f) fclose(f);
  return found;
}

// deko3d_glsl.bin: "BDKG", version, count, dictionary size, table and data offsets; 56 bytes an entry (hash, offset,
// size in the file, ...). 0 whole, 1 not there, 2 not one, 3 cut short.
static int ShaderFile(const char* folder, long* length) {
  char path[320];
  snprintf(path, sizeof(path), "%sdeko3d_glsl.bin", folder);
  *length = 0;
  FILE* f = fopen(path, "rb");
  if (!f) return 1;
  u32 h[8] = {0}, last[14] = {0};
  int result = 2;
  fseek(f, 0, SEEK_END);
  *length = ftell(f);
  fseek(f, 0, SEEK_SET);
  if (fread(h, sizeof(h), 1, f) == 1 && memcmp(h, "BDKG", 4) == 0 && (h[1] == 1 || h[1] == 2) && h[2] != 0) {
    result = 3;
    u64 end = 0;
    if (fseek(f, h[4], SEEK_SET) == 0) {
      u32 i = 0;
      for (; i < h[2] && fread(last, sizeof(last), 1, f) == 1; ++i)
        if (end < (u64)last[2] + last[3]) end = (u64)last[2] + last[3];
      if (i == h[2] && (u64)h[5] + end <= (u64)*length) result = 0;
    }
  }
  fclose(f);
  return result;
}

extern "C" void userAppInit(void) {
  const AppletType type = appletGetAppletType();
  const bool application = type == AppletType_Application || type == AppletType_SystemApplication;
  const u64 heap = envHasHeapOverride() ? envGetHeapOverrideSize() : 0;
  u64 cores = 0, space = 0, total = 0;
  svcGetInfo(&cores, InfoType_CoreMask, CUR_PROCESS_HANDLE, 0);
  svcGetInfo(&space, InfoType_AslrRegionSize, CUR_PROCESS_HANDLE, 0);
  svcGetInfo(&total, InfoType_TotalMemorySize, CUR_PROCESS_HANDLE, 0);

  char folder[256], text[1024], names[400] = "";
  const bool has_folder = Folder(folder, sizeof(folder));
  unsigned missing = 0, shorter = 0;
  long shader_length = 0;
  int shaders = 0;
  bool other = false, said = false;
  if (has_folder) {
    shaders = ShaderFile(folder, &shader_length);
    other = OtherGameFolder(folder);
    for (size_t i = 0; !other && i < GAME_FILES; ++i) {
      struct stat st;
      snprintf(text, sizeof(text), "%sgame_root/%s", folder, kGameFiles[i].name);
      const bool there = stat(text, &st) == 0 && st.st_size != 0;
      if (there && (u64)st.st_size >= kGameFiles[i].size) continue;
      if (!there) {  // a compressed stand-in counts (rex/filesystem/lz4_blocks.h)
        strncat(text, ".lz4b", sizeof(text) - strlen(text) - 1);
        if (stat(text, &st) == 0 && st.st_size != 0) continue;
      }
      there ? ++shorter : ++missing;
      if (strlen(names) + strlen(kGameFiles[i].name) + 24 < sizeof(names)) {
        strcat(names, kGameFiles[i].name);
        strcat(names, there ? " (smaller)\n" : " (missing)\n");
      }
    }
    snprintf(text, sizeof(text), "%spes18_start.txt", folder);
    FILE* f = fopen(text, "r");  // the last start's: the same smaller files were said then
    if (f) {
      static char before[2048];
      before[fread(before, 1, sizeof(before) - 1, f)] = 0;
      fclose(f);
      said = shorter && strstr(before, names) != NULL;
    }
    f = fopen(text, "w");
    if (f) {
      const u32 v = hosversionGet();
      fprintf(f, "PES18-NX v0.98.1 start\nfirmware %u.%u.%u%s\nstarted as %s (type %d)\n", HOSVER_MAJOR(v), HOSVER_MINOR(v),
              HOSVER_MICRO(v), hosversionIsAtmosphere() ? " Atmosphere" : "", application ? "a game" : "an applet: too little memory", (int)type);
      fprintf(f, "memory %llu MB, for the game %llu MB\naddress space %s\nprocessor cores %X\nfolder %s\n",
              (unsigned long long)(total >> 20), (unsigned long long)(heap >> 20), space > (1ull << 36) ? "39-bit" : "36-bit",
              (unsigned)cores, folder);
      fprintf(f, "deko3d_glsl.bin %s, %ld bytes\n", shaders == 0 ? "good" : shaders == 1 ? "MISSING" : shaders == 2 ? "NOT VALID" : "INCOMPLETE",
              shader_length);
      if (other) fprintf(f, "game files: another folder in pes18.toml, not checked\n");
      else fprintf(f, "game files: %u of %u good\n%s", (unsigned)(GAME_FILES - missing - shorter), (unsigned)GAME_FILES, names);
      fclose(f);
    }
  }

  if (!application) {
    Say(false, 1,
        "PES18-NX cannot start from the Album menu: it does not get enough memory there.\n\n"
        "Make a forwarder for PES18-NX with 4 CPU cores and a 39-bit address space, and start the game from the HOME menu.",
        NULL);
    __nx_applet_exit_mode = 0;  // back to the menu it came from
    __libnx_exit(0);
  }
  if (shaders != 0) {
    snprintf(text, sizeof(text),
             "deko3d_glsl.bin is %s, so the screen will probably stay black.\n\n"
             "To fix it, open the PES18-NX web installer and choose \"Update or add mods\", then \"Write to SD card\". Your saves are kept.",
             shaders == 1 ? "missing" : "damaged");
    Say(true, 2, text, NULL);
  }
  if (missing) {
    snprintf(text, sizeof(text),
             "%u of the %u game files are missing or empty, so the game may show a black screen or load for ever.\n\n"
             "If it does, install the game again with the PES18-NX web installer. Your saves are kept.",
             missing, (unsigned)GAME_FILES);
    Say(true, 3, text, names);
  } else if (shorter && !said) {
    snprintf(text, sizeof(text),
             "%u of the game files are smaller than on the disc. That is fine if you changed them yourself.\n\n"
             "If not, the copy is probably unfinished and the game may load for ever: install it again with the PES18-NX web "
             "installer. Your saves are kept.",
             shorter);
    Say(true, 4, text, names);
  }
}
#endif
