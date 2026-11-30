#!/usr/bin/env python3
"""For .github/workflows/engines.yml, on 64-bit ELF files (the Android engines).

  check-pages.py FILE...   Fails unless every loaded segment allows 16 KB pages, so the binary runs on
                           devices with 4 KB and with 16 KB pages.
"""

import struct
import sys

PAGE = 16 * 1024
PT_LOAD = 1


def check(paths):
    failed = False
    for path in paths:
        with open(path, 'rb') as f:
            data = f.read()
        if data[:4] != b'\x7fELF' or data[4] != 2:
            raise SystemExit(f'{path}: not a 64-bit ELF file')
        phoff = struct.unpack_from('<Q', data, 0x20)[0]
        phentsize, phnum = struct.unpack_from('<HH', data, 0x36)
        for i in range(phnum):
            kind, _, offset, vaddr, _, _, _, align = struct.unpack_from('<IIQQQQQQ', data, phoff + i * phentsize)
            if kind != PT_LOAD:
                continue
            if align < PAGE or offset % PAGE != vaddr % PAGE:
                print(f'{path}: a segment is aligned to {align} bytes, not 16 KB')
                failed = True
                break
        else:
            print(f'{path}: 16 KB aligned')
    if failed:
        sys.exit(1)


if __name__ == '__main__':
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    check(sys.argv[1:])
