const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');
const { db } = require('../config/db');
const {
  esExtensionImagen,
  listarDirectorio,
  moverACuarentena,
  moverACarpeta,
  listarCuarentena,
  restaurarDesdeCuarentena,
  vaciarCuarentena,
  ignorarGrupo,
} = require('../services/archivosService');
const { iniciarEscaneo } = require('../services/escanerService');

const router = express.Router();

router.get('/carpetas', (req, res) => {
  try {
    const data = listarDirectorio(req.query.ruta);
    const home = os.homedir();
    const candidatos = [
      { nombre: 'Inicio', ruta: home },
      { nombre: 'Imágenes', ruta: path.join(home, 'Imágenes') },
      { nombre: 'Pictures', ruta: path.join(home, 'Pictures') },
      { nombre: 'Descargas', ruta: path.join(home, 'Descargas') },
      { nombre: 'Documentos', ruta: path.join(home, 'Documentos') },
      {
        nombre: 'MadameVoyeur',
        ruta: path.join(home, 'Documentos/Dev/Apps/GirlPictureLabels/descargas_madamevoyeur'),
      },
    ];
    const atajos = candidatos.filter((c) => fs.existsSync(c.ruta));
    res.json({ ...data, atajos });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/imagen', (req, res) => {
  const ruta = req.query.ruta;
  if (!ruta || typeof ruta !== 'string') {
    return res.status(400).send('Falta el parámetro ruta.');
  }
  const rutaResuelta = path.resolve(ruta);
  if (!esExtensionImagen(rutaResuelta)) {
    return res.status(403).send('Tipo de archivo no permitido.');
  }
  if (!fs.existsSync(rutaResuelta) || !fs.statSync(rutaResuelta).isFile()) {
    return res.status(404).send('Imagen no encontrada.');
  }
  res.setHeader('Cache-Control', 'private, max-age=120');
  return res.sendFile(rutaResuelta);
});

router.get('/escanear/stream', (req, res) => {
  let carpetas = [];
  try {
    carpetas = JSON.parse(req.query.carpetas || '[]');
  } catch {
    return res.status(400).json({ error: 'Parámetro carpetas inválido.' });
  }

  if (!Array.isArray(carpetas) || carpetas.length === 0) {
    return res.status(400).json({ error: 'Seleccioná al menos una carpeta.' });
  }

  const similitud = Math.max(50, Math.min(100, Number(req.query.similitud) || 90));
  const recursivo = req.query.recursivo !== '0';

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const enviar = (tipo, payload) => {
    if (!res.writableEnded) {
      res.write(`event: ${tipo}\ndata: ${JSON.stringify(payload)}\n\n`);
    }
  };

  let cerrado = false;
  const proceso = iniciarEscaneo({
    carpetas,
    similitud,
    recursivo,
    onEvento: (ev) => {
      if (!cerrado) enviar(ev.tipo || 'mensaje', ev);
    },
    onFin: () => {
      if (!cerrado) {
        enviar('fin', { ok: true });
        res.end();
      }
    },
    onError: (err) => {
      if (!cerrado) {
        enviar('error_escaneo', { mensaje: err.message });
        res.end();
      }
    },
  });

  req.on('close', () => {
    cerrado = true;
    if (!proceso.killed) {
      proceso.kill('SIGTERM');
    }
  });
});

router.post('/acciones/cuarentena', (req, res) => {
  const { rutas } = req.body || {};
  if (!Array.isArray(rutas) || rutas.length === 0) {
    return res.status(400).json({ error: 'No hay imágenes seleccionadas.' });
  }
  const resultado = moverACuarentena(rutas);
  res.json(resultado);
});

router.post('/acciones/mover', (req, res) => {
  const { rutas, destino } = req.body || {};
  if (!Array.isArray(rutas) || rutas.length === 0) {
    return res.status(400).json({ error: 'No hay imágenes seleccionadas.' });
  }
  if (!destino || typeof destino !== 'string') {
    return res.status(400).json({ error: 'Indicá una carpeta de destino válida.' });
  }
  const resultado = moverACarpeta(rutas, destino);
  res.json(resultado);
});

router.post('/acciones/ignorar', (req, res) => {
  const { rutas } = req.body || {};
  if (!Array.isArray(rutas) || rutas.length < 2) {
    return res.status(400).json({ error: 'Se necesitan al menos 2 rutas para ignorar la coincidencia.' });
  }
  const resultado = ignorarGrupo(rutas);
  res.json(resultado);
});

router.get('/ignorados/estadisticas', (_req, res) => {
  const fila = db.prepare('SELECT COUNT(*) AS total FROM pares_ignorados').get();
  res.json({ totalIgnorados: fila.total });
});

router.delete('/ignorados', (_req, res) => {
  db.prepare('DELETE FROM pares_ignorados').run();
  res.json({ ok: true });
});

router.get('/cuarentena', (_req, res) => {
  res.json({ items: listarCuarentena() });
});

router.post('/cuarentena/restaurar', (req, res) => {
  const id = Number(req.body?.id);
  if (!id) {
    return res.status(400).json({ error: 'ID inválido.' });
  }
  try {
    const data = restaurarDesdeCuarentena(id);
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/cuarentena/vaciar', (_req, res) => {
  const resultado = vaciarCuarentena();
  res.json(resultado);
});

router.get('/cache/estadisticas', (_req, res) => {
  const fila = db.prepare('SELECT COUNT(*) AS total FROM imagenes_cache').get();
  res.json({ totalCacheadas: fila.total });
});

router.delete('/cache', (_req, res) => {
  db.prepare('DELETE FROM imagenes_cache').run();
  res.json({ ok: true });
});

module.exports = router;
