"""One-way copy of the PC music folder to a PRIVATE Google Drive folder, plus library.json and cover thumbnails.

The originals are only read, never modified or deleted. Files already in Drive with the same size are skipped.

Usage:
  py -3.13 tools/sync.py --dry-run
  py -3.13 tools/sync.py
Env/args: --source (default ~/Music/Canciones), --data (default ~/Music/datos-musica), --dest (default G:/Mi unidad/MusicaIphone)
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import shutil
import sys
import unicodedata

for _s in (sys.stdout, sys.stderr):  # file names with accents must never crash the printing
    try:
        _s.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
from pathlib import Path

AUDIO = {".mp3", ".m4a", ".flac", ".wav", ".ogg"}
ERAS = [(1990, "old"), (2000, "e90"), (2010, "e00"), (2018, "e10")]
ERA_LABELS = [["old", "Antes de 1990"], ["e90", "Años 90"], ["e00", "2000–2009"], ["e10", "2010–2017"], ["e18", "2018 en adelante"], ["noyear", "Sin año"]]
GENRE_LABELS = [["pop", "Pop en español"], ["rumba", "Rumba y flamenco"], ["rock", "Rock"], ["mestizo", "Ska y fusión"], ["inter", "Pop internacional"], ["urban", "Rap y reggaeton"]]


def era_of(year: int) -> str:
    if not year:
        return "noyear"
    for limit, name in ERAS:
        if year < limit:
            return name
    return "e18"


def genres_of(raw: str) -> list[str]:
    s = unicodedata.normalize("NFD", raw or "")
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    if re.search(r"flamenc|rumba", s):
        return ["rumba"]
    if re.search(r"\bska\b", s):
        return ["mestizo"]
    if "internacional" in s:
        return ["inter"]
    if re.search(r"hip.?hop|\brap\b|urbano|reggaet|trap", s):
        return ["urban"]
    if "pop" not in s and re.search(r"rock|punk|alternativ|metal|grunge", s):
        return ["rock"]
    return ["pop"]


def cover_name(file: str) -> str:
    return hashlib.sha1(file.encode("utf-8")).hexdigest()[:20] + ".jpg"


def read_tags(path: Path) -> dict:
    out = {"title": path.stem, "artist": "", "year": 0, "genre": "", "cover": None}
    try:
        from mutagen.id3 import ID3
        tags = ID3(str(path))
    except Exception:
        return out
    def text(key: str) -> str:
        fr = tags.get(key)
        return str(fr.text[0]).strip() if fr is not None and getattr(fr, "text", None) else ""
    out["title"] = text("TIT2") or out["title"]
    out["artist"] = text("TPE1")
    out["genre"] = text("TCON")
    for key in ("TDOR", "TORY", "TDRC", "TYER"):
        m = re.search(r"(19|20)\d\d", text(key))
        if m:
            out["year"] = int(m.group(0))
            break
    pics = tags.getall("APIC")
    if pics:
        out["cover"] = pics[0].data
    return out


def thumbnail(data: bytes, size: int = 320) -> bytes | None:
    try:
        from PIL import Image
        img = Image.open(io.BytesIO(data)).convert("RGB")
        img.thumbnail((size, size))
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=82)
        return buf.getvalue()
    except Exception:
        return None


def load_json(path: Path, default):
    if not path.exists():
        print(f"AVISO: no existe {path}; las canciones saldrán sin categorías.")
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8-sig"))
    except Exception as exc:  # a corrupt file must not silently wipe the categories in Drive
        raise SystemExit(f"No puedo leer {path}: {exc}. No se escribe nada.")


def main(argv: list[str] | None = None) -> int:
    home = Path.home()
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", default=str(home / "Music" / "Canciones"))
    ap.add_argument("--data", default=str(home / "Music" / "datos-musica"))
    ap.add_argument("--dest", default="G:/Mi unidad/MusicaIphone")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args(argv)

    src, dest = Path(args.source), Path(args.dest)
    if not src.is_dir():
        print(f"No existe la carpeta de origen: {src}")
        return 1
    if dest.resolve() == src.resolve() or src.resolve() in dest.resolve().parents:
        print("El destino no puede estar dentro del origen.")
        return 1
    db = load_json(Path(args.data) / "categories.json", {})
    assign, meta = db.get("assign", {}), db.get("meta", {})

    files = sorted(p for p in src.iterdir() if p.is_file() and p.suffix.lower() in AUDIO)
    to_copy, tracks, covers = [], [], {}
    for p in files:
        tg = read_tags(p)
        m = meta.get(p.name, {})
        year = int(m.get("y") or tg["year"] or 0)
        gen = [m["g"]] if m.get("g") else genres_of(tg["genre"])
        cname = ""
        if tg["cover"]:
            thumb = thumbnail(tg["cover"])
            if thumb:
                cname = cover_name(p.name)
                covers[cname] = thumb
        tracks.append({"file": p.name, "title": tg["title"], "artist": tg["artist"], "year": year,
                       "genre": tg["genre"], "gen": gen, "era": era_of(year), "cats": assign.get(p.name, []), "cover": cname})
        target = dest / p.name
        if not target.exists() or target.stat().st_size != p.stat().st_size:
            to_copy.append(p)

    size_mb = sum(p.stat().st_size for p in to_copy) / 1e6
    print(f"{len(files)} canciones en origen; {len(to_copy)} por copiar ({size_mb:.0f} MB); {len(covers)} carátulas.")
    if args.dry_run:
        print("Modo --dry-run: no se escribe nada.")
        return 0

    (dest / "covers").mkdir(parents=True, exist_ok=True)
    for i, p in enumerate(to_copy, 1):
        shutil.copy2(p, dest / p.name)  # origin only read
        print(f"[{i}/{len(to_copy)}] {p.name}")
    for name, data in covers.items():
        t = dest / "covers" / name
        if not t.exists():
            t.write_bytes(data)
    library = {"version": 1, "cats": db.get("cats", []), "eras": ERA_LABELS, "genres": GENRE_LABELS, "tracks": tracks}
    tmp = dest / "library.json.tmp"
    tmp.write_text(json.dumps(library, ensure_ascii=False), encoding="utf-8")
    tmp.replace(dest / "library.json")
    print(f"Listo: {len(tracks)} canciones en {dest}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
