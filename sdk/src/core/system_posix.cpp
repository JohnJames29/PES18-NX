/**
 * @file        core/system_posix.cpp
 * @brief       POSIX implementations of rex/system.h platform helpers.
 *
 * @copyright   Copyright (c) 2026 Tom Clay
 * @license     BSD 3-Clause License
 */

#include <cstdio>

#include <rex/system.h>

#if defined(__SWITCH__)
#include <cstring>
#include <string>

#include <switch.h>
#endif

#line 13  // pgo_keep_lines
namespace rex {

// TODO(tomc): add linux support for showing a native message box
void ShowSimpleMessageBox(SimpleMessageBoxType type, std::string_view message) {
  const char* level = "INFO";
  switch (type) {
    case SimpleMessageBoxType::Help:
      level = "INFO";
      break;
    case SimpleMessageBoxType::Warning:
      level = "WARNING";
      break;
    case SimpleMessageBoxType::Error:
      level = "ERROR";
      break;
  }
  std::fprintf(stderr, "[%s] %.*s\n", level, static_cast<int>(message.size()), message.data());
  std::fflush(stderr);
#if defined(__SWITCH__)
  // PES18-NX (2026-12-27): on the screen too: a start that failed was only a black screen. An application only: the
  // system stops any other program that asks for this screen.
  if (type == SimpleMessageBoxType::Error && (appletGetAppletType() == AppletType_Application ||
                                              appletGetAppletType() == AppletType_SystemApplication)) {
    static ErrorApplicationConfig config;
    const std::string text = "PES18-NX could not start.\n\n" + std::string(message.substr(0, 1500));
    if (R_SUCCEEDED(errorApplicationCreate(&config, text.c_str(), nullptr))) {
      errorApplicationSetNumber(&config, 5);
      errorApplicationShow(&config);
    }
  }
#endif
#line 31  // pgo_keep_lines
}

}  // namespace rex
