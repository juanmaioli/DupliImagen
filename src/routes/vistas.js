const express = require('express');
const { db } = require('../config/db');
const { listarCuarentena } = require('../services/archivosService');

const router = express.Router();

router.get('/', (_req, res) => {
  const cacheRow = db.prepare('SELECT COUNT(*) AS total FROM imagenes_cache').get();
  const cuarentena = listarCuarentena();
  res.render('index', {
    titulo: 'DupliImagen — Buscador de Imágenes Duplicadas',
    totalCacheadas: cacheRow.total,
    totalCuarentena: cuarentena.length,
  });
});

module.exports = router;
