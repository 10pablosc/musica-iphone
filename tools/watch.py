"""Watches ~/Music/Canciones and runs tools/sync.py when songs are added, changed or removed.

Only reads the source folder. Waits until the folder has been quiet for a while (copies in progress) before syncing.
Run hidden at logon with pythonw (see tools/instalar-vigilante.ps1). Log: tools/watch.log
"""
from __future__ import annotations

import io
import sys
import time
from contextlib import redirect_stdout
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import sync  # noqa: E402

SRC = Path.home() / "Music" / "Canciones"
DEST = Path("G:/Mi unidad/MusicaIphone")
LOG = Path(__file__).parent / "watch.log"
POLL, QUIET = 20, 45  # seconds


def log(msg: str) -> None:
    with LOG.open("a", encoding="utf-8") as f:
        f.write(f"{datetime.now():%Y-%m-%d %H:%M:%S} {msg}\n")
    if LOG.stat().st_size > 200_000:  # keep it small
        LOG.write_text(LOG.read_text(encoding="utf-8")[-50_000:], encoding="utf-8")


def snapshot() -> frozenset:
    try:
        return frozenset((p.name, p.stat().st_size, int(p.stat().st_mtime)) for p in SRC.iterdir()
                         if p.is_file() and p.suffix.lower() in sync.AUDIO)
    except OSError:
        return frozenset()


def run_sync() -> bool:
    if not DEST.parent.exists():
        log("Drive (G:) no disponible; se reintenta")
        return False
    buf = io.StringIO()
    try:
        with redirect_stdout(buf):
            code = sync.main([])
    except Exception as e:  # noqa: BLE001 - keep the watcher alive
        log(f"ERROR {e!r}")
        return False
    log("sync " + (buf.getvalue().strip().splitlines() or ["sin salida"])[-1])
    return code == 0


def main() -> None:
    log("vigilante iniciado")
    done = frozenset()  # snapshot already synced
    last, changed_at = snapshot(), 0.0
    while True:
        cur = snapshot()
        if cur != last:
            last, changed_at = cur, time.time()
        elif cur != done and time.time() - changed_at >= QUIET:
            if run_sync():
                done = cur
            else:
                changed_at = time.time() + 120  # retry later
        time.sleep(POLL)


if __name__ == "__main__":
    main()
