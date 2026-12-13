#!/usr/bin/env python3
"""Motor de análisis de imágenes duplicadas por contenido visual (pHash + dHash).

Lee y actualiza la tabla `imagenes_cache` en SQLite y emite progreso y resultados
en formato NDJSON por stdout para que Node.js los retransmita por SSE.
"""

from __future__ import annotations

import argparse
import json
import os
import sqlite3
import sys
import time
from pathlib import Path

import imagehash
import numpy as np
from PIL import Image, ImageOps

EXTENSIONES = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".gif", ".tiff", ".tif"}
POPCOUNT_LUT = np.array([bin(i).count("1") for i in range(256)], dtype=np.uint8)


def emitir(evento: dict) -> None:
    print(json.dumps(evento, ensure_ascii=False), flush=True)


def inicializar_db(conn: sqlite3.Connection) -> None:
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS imagenes_cache (
            ruta TEXT PRIMARY KEY,
            tamano INTEGER NOT NULL,
            mtime_ns INTEGER NOT NULL,
            ancho INTEGER NOT NULL,
            alto INTEGER NOT NULL,
            formato TEXT NOT NULL,
            phash TEXT NOT NULL,
            dhash TEXT NOT NULL,
            actualizado_en INTEGER NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS pares_ignorados (
            ruta_a TEXT NOT NULL,
            ruta_b TEXT NOT NULL,
            creado_en TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
            PRIMARY KEY (ruta_a, ruta_b)
        )
        """
    )
    conn.commit()


def recolectar_imagenes(carpetas: list[str], recursivo: bool) -> list[Path]:
    rutas: list[Path] = []
    vistas: set[str] = set()
    for carpeta in carpetas:
        base = Path(carpeta).expanduser().resolve()
        if not base.is_dir():
            continue
        if recursivo:
            for raiz, dirs, archivos in os.walk(base):
                # Evitar carpetas ocultas pesadas y cuarentena interna
                dirs[:] = sorted(
                    d for d in dirs if not d.startswith(".") and d != "node_modules"
                )
                for archivo in sorted(archivos):
                    p = Path(raiz) / archivo
                    if p.suffix.lower() in EXTENSIONES:
                        s = str(p)
                        if s not in vistas:
                            vistas.add(s)
                            rutas.append(p)
        else:
            for p in sorted(base.iterdir()):
                if p.is_file() and p.suffix.lower() in EXTENSIONES:
                    s = str(p)
                    if s not in vistas:
                        vistas.add(s)
                        rutas.append(p)
    return rutas


def calcular_hashes(ruta: Path) -> tuple[int, int, str, str, str]:
    with Image.open(ruta) as img:
        formato = (img.format or ruta.suffix.lstrip(".")).upper()
        img_norm = ImageOps.exif_transpose(img)
        ancho, alto = img_norm.size
        if img_norm.mode not in ("RGB", "L"):
            img_norm = img_norm.convert("RGB")
        ph = str(imagehash.phash(img_norm))
        dh = str(imagehash.dhash(img_norm))
    return ancho, alto, formato, ph, dh


def distancia_hamming_vectorizada(arr: np.ndarray, valor: np.uint64) -> np.ndarray:
    xor = np.bitwise_xor(arr, valor)
    bytes_view = xor.view(np.uint8).reshape(-1, 8)
    return POPCOUNT_LUT[bytes_view].sum(axis=1)


def agrupar_similares(
    registros: list[dict],
    similitud_min: int,
    pares_ignorados: set[tuple[str, str]] | None = None,
) -> list[dict]:
    n = len(registros)
    if n < 2:
        return []

    ignorados = pares_ignorados or set()
    max_dist = ((100.0 - similitud_min) / 100.0) * 64.0
    phashes = np.array([int(r["phash"], 16) for r in registros], dtype=np.uint64)
    dhashes = np.array([int(r["dhash"], 16) for r in registros], dtype=np.uint64)

    padre = list(range(n))

    def find(x: int) -> int:
        while padre[x] != x:
            padre[x] = padre[padre[x]]
            x = padre[x]
        return x

    def union(a: int, b: int) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            padre[rb] = ra

    pares_similitud: dict[tuple[int, int], float] = {}

    for i in range(n - 1):
        dp = distancia_hamming_vectorizada(phashes[i + 1 :], phashes[i])
        dd = distancia_hamming_vectorizada(dhashes[i + 1 :], dhashes[i])
        dist_prom = (dp.astype(np.float32) + dd.astype(np.float32)) * 0.5
        coincidencias = np.where(dist_prom <= max_dist)[0]
        ruta_i = registros[i]["ruta"]
        for offset in coincidencias:
            j = i + 1 + int(offset)
            ruta_j = registros[j]["ruta"]
            par = (ruta_i, ruta_j) if ruta_i < ruta_j else (ruta_j, ruta_i)
            if par in ignorados:
                continue
            sim = max(0.0, min(100.0, round((1.0 - (float(dist_prom[offset]) / 64.0)) * 100.0, 1)))
            union(i, j)
            pares_similitud[(i, j)] = sim

    buckets: dict[int, list[int]] = {}
    for idx in range(n):
        raiz = find(idx)
        buckets.setdefault(raiz, []).append(idx)

    grupos: list[dict] = []
    grupo_id = 1
    for indices in buckets.values():
        if len(indices) < 2:
            continue

        # Calcular similitud del grupo
        sims_grupo = []
        for a_pos in range(len(indices)):
            for b_pos in range(a_pos + 1, len(indices)):
                i, j = min(indices[a_pos], indices[b_pos]), max(indices[a_pos], indices[b_pos])
                if (i, j) in pares_similitud:
                    sims_grupo.append(pares_similitud[(i, j)])
        sim_promedio = round(sum(sims_grupo) / len(sims_grupo), 1) if sims_grupo else float(similitud_min)

        miembros = [registros[idx] for idx in indices]
        # Ordenar por resolución (pixeles) desc, luego tamaño en bytes desc
        miembros.sort(key=lambda m: (m["ancho"] * m["alto"], m["tamano"]), reverse=True)

        grupos.append(
            {
                "id": grupo_id,
                "similitud": sim_promedio,
                "cantidad": len(miembros),
                "imagenes": [
                    {
                        "ruta": m["ruta"],
                        "nombre": os.path.basename(m["ruta"]),
                        "carpeta": os.path.dirname(m["ruta"]),
                        "tamano": m["tamano"],
                        "mtime": m["mtime"],
                        "ancho": m["ancho"],
                        "alto": m["alto"],
                        "pixeles": m["ancho"] * m["alto"],
                        "formato": m["formato"],
                    }
                    for m in miembros
                ],
            }
        )
        grupo_id += 1

    # Ordenar grupos por similitud desc, luego cantidad desc
    grupos.sort(key=lambda g: (g["similitud"], g["cantidad"]), reverse=True)
    for idx, g in enumerate(grupos, start=1):
        g["id"] = idx
    return grupos


def main() -> int:
    parser = argparse.ArgumentParser(description="Analizador visual de duplicados.")
    parser.add_argument("--db", required=True, help="Ruta a la base SQLite.")
    parser.add_argument("--similitud", type=int, default=90, help="Umbral de similitud (50-100).")
    parser.add_argument("--recursivo", type=int, default=1, help="1 para incluir subcarpetas.")
    parser.add_argument("--carpetas", nargs="+", required=True, help="Carpetas a analizar.")
    args = parser.parse_args()

    similitud = max(50, min(100, args.similitud))
    inicio_t = time.monotonic()

    rutas = recolectar_imagenes(args.carpetas, bool(args.recursivo))
    total = len(rutas)
    emitir({"tipo": "inicio", "total": total})

    if total == 0:
        emitir(
            {
                "tipo": "resultado",
                "grupos": [],
                "resumen": {
                    "total_imagenes": 0,
                    "desde_cache": 0,
                    "nuevas": 0,
                    "errores": 0,
                    "total_grupos": 0,
                    "imagenes_en_grupos": 0,
                    "duracion_seg": round(time.monotonic() - inicio_t, 2),
                },
            }
        )
        return 0

    Path(args.db).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(args.db, timeout=30)
    inicializar_db(conn)

    # Cargar caché existente en memoria para lookup O(1)
    cache = {}
    for row in conn.execute(
        "SELECT ruta, tamano, mtime_ns, ancho, alto, formato, phash, dhash FROM imagenes_cache"
    ):
        cache[row[0]] = row[1:]

    registros: list[dict] = []
    pendientes_db: list[tuple] = []
    desde_cache = 0
    nuevas = 0
    errores = 0
    ahora = int(time.time())

    for idx, ruta in enumerate(rutas, start=1):
        ruta_str = str(ruta)
        try:
            st = ruta.stat()
        except OSError:
            errores += 1
            continue

        cached = cache.get(ruta_str)
        if cached and cached[0] == st.st_size and cached[1] == st.st_mtime_ns:
            ancho, alto, formato, phash, dhash = cached[2], cached[3], cached[4], cached[5], cached[6]
            desde_cache += 1
        else:
            try:
                ancho, alto, formato, phash, dhash = calcular_hashes(ruta)
                nuevas += 1
                pendientes_db.append(
                    (ruta_str, st.st_size, st.st_mtime_ns, ancho, alto, formato, phash, dhash, ahora)
                )
            except Exception:
                errores += 1
                continue

        registros.append(
            {
                "ruta": ruta_str,
                "tamano": st.st_size,
                "mtime": int(st.st_mtime),
                "ancho": ancho,
                "alto": alto,
                "formato": formato,
                "phash": phash,
                "dhash": dhash,
            }
        )

        if len(pendientes_db) >= 50:
            conn.executemany(
                """
                INSERT OR REPLACE INTO imagenes_cache
                (ruta, tamano, mtime_ns, ancho, alto, formato, phash, dhash, actualizado_en)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                pendientes_db,
            )
            conn.commit()
            pendientes_db.clear()

        if idx % 20 == 0 or idx == total:
            emitir(
                {
                    "tipo": "progreso",
                    "procesadas": idx,
                    "total": total,
                    "desde_cache": desde_cache,
                    "nuevas": nuevas,
                }
            )

    if pendientes_db:
        conn.executemany(
            """
            INSERT OR REPLACE INTO imagenes_cache
            (ruta, tamano, mtime_ns, ancho, alto, formato, phash, dhash, actualizado_en)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            pendientes_db,
        )
        conn.commit()
        pendientes_db.clear()

    pares_ignorados: set[tuple[str, str]] = {
        (row[0], row[1])
        for row in conn.execute("SELECT ruta_a, ruta_b FROM pares_ignorados")
    }

    conn.close()

    emitir({"tipo": "agrupando", "total": len(registros)})
    grupos = agrupar_similares(registros, similitud, pares_ignorados)

    emitir(
        {
            "tipo": "resultado",
            "grupos": grupos,
            "resumen": {
                "total_imagenes": len(registros),
                "desde_cache": desde_cache,
                "nuevas": nuevas,
                "errores": errores,
                "total_grupos": len(grupos),
                "imagenes_en_grupos": sum(g["cantidad"] for g in grupos),
                "duracion_seg": round(time.monotonic() - inicio_t, 2),
            },
        }
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
