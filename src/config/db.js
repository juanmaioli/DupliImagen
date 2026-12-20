const fs = require('fs');
const path = require('path');
const { Database } = require('bun:sqlite');

const dbPath = path.resolve(process.env.DB_PATH || './data/dupliimagen.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath, { create: true });
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA synchronous = NORMAL;');

db.exec(`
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
  );

  CREATE TABLE IF NOT EXISTS historial_acciones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tipo TEXT NOT NULL,
    ruta_origen TEXT NOT NULL,
    ruta_destino TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'activo',
    creado_en TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS pares_ignorados (
    ruta_a TEXT NOT NULL,
    ruta_b TEXT NOT NULL,
    creado_en TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    PRIMARY KEY (ruta_a, ruta_b)
  );
`);

module.exports = { db, dbPath };
