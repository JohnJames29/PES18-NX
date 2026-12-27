#!/usr/bin/env python3
"""The version an NRO shows in the homebrew menu, changed in its NACP only: python set_version.py NRO VERSION OUT
Everything the console runs (the NRO's own size) stays byte for byte the same; this stops if it would not."""
import struct
import sys
from pathlib import Path

old = Path(sys.argv[1]).read_bytes()
version = sys.argv[2].encode()
code = struct.unpack_from('<I', old, 0x18)[0]
if old[0x10:0x14] != b'NRO0' or old[code:code + 4] != b'ASET' or len(version) > 15:
    sys.exit('not an NRO with a NACP, or the version is too long')
nacp = code + struct.unpack_from('<Q', old, code + 24)[0]
data = bytearray(old)
data[nacp + 0x3060:nacp + 0x3070] = version.ljust(16, b'\0')
assert data[:code] == old[:code] and len(data) == len(old)
Path(sys.argv[3]).write_bytes(data)
print(old[nacp + 0x3060:nacp + 0x3070].rstrip(b'\0').decode(), '->', sys.argv[2])
