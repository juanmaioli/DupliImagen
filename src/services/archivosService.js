const fs = require('fs');
const os = require('os');
const path = require('path');
const { db } = require('../config/db');

const EXTENSIONES_IMAGEN = new Set([
  '.jpg', '.jpeg', '.png', '.webp', '.bmp', '.gif', '.tiff', '.tif',
]);

const CUARENTENA_DIR = path.resolve(process.env.CUARENTENA_DIR || './cuarentena');
const DEFAULT_ROOT = path.resolve(process.env.DEFAULT_ROOT_DIR || os.homedir());

function esExtensionImagen(ruta) {
  return EXTENSIONES_IMAGEN.has(path.extname(ruta).toLowerCase());
}

function resolverRutaUnica(carpetaDestino, nombreArchivo) {
  const ext = path.extname(nombreArchivo);
  const base = path.basename(nombreArchivo, ext);
  let candidato = path.join(carpetaDestino, nombreArchivo);
  let contador = 1;
  while (fs.existsSync(candidato)) {
    candidato = path.join(carpetaDestino, `${base}_${contador}${ext}`);
    contador += 1;
  }
  return candidato;
}

function moverArchivoSeguro(origen, destino) {
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  try {
    fs.renameSync(origen, destino);
  } catch (err) {
    if (err.code === 'EXDEV') {
      fs.copyFileSync(origen, destino);
      fs.unlinkSync(origen);
    } else {
      throw err;
    }
  }
}

function listarDirectorio(rutaSolicitada) {
  const rutaBase = rutaSolicitada ? path.resolve(rutaSolicitada) : DEFAULT_ROOT;
  if (!fs.existsSync(rutaBase) || !fs.statSync(rutaBase).isDirectory()) {
    throw new Error(`La carpeta no existe o no es accesible: ${rutaBase}`);
  }

  const entradas = fs.readdirSync(rutaBase, { withFileTypes: true });
  const subcarpetas = [];
  let cantidadImagenes = 0;

  for (const entrada of entradas) {
    if (entrada.name.startsWith('.')) continue;
    const rutaCompleta = path.join(rutaBase, entrada.name);
    if (entrada.isDirectory()) {
      subcarpetas.push({
        nombre: entrada.name,
        ruta: rutaCompleta,
      });
    } else if (entrada.isFile() && esExtensionImagen(entrada.name)) {
      cantidadImagenes += 1;
    }
  }

  subcarpetas.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const padre = path.dirname(rutaBase);

  return {
    rutaActual: rutaBase,
    padre: padre !== rutaBase ? padre : null,
    cantidadImagenes,
    subcarpetas,
  };
}

const stmtInsertAccion = db.prepare(`
  INSERT INTO historial_acciones (tipo, ruta_origen, ruta_destino, estado)
  VALUES (?, ?, ?, 'activo')
`);
const stmtEliminarCache = db.prepare('DELETE FROM imagenes_cache WHERE ruta = ?');
const stmtListarCuarentena = db.prepare(`
  SELECT id, ruta_origen, ruta_destino, creado_en
  FROM historial_acciones
  WHERE tipo = 'cuarentena' AND estado = 'activo'
  ORDER BY id DESC
`);
const stmtObtenerAccion = db.prepare('SELECT * FROM historial_acciones WHERE id = ?');
const stmtActualizarEstado = db.prepare('UPDATE historial_acciones SET estado = ? WHERE id = ?');
const stmtInsertarParIgnorado = db.prepare(`
  INSERT OR IGNORE INTO pares_ignorados (ruta_a, ruta_b)
  VALUES (?, ?)
`);

const ignorarParesTx = db.transaction((rutasNormalizadas) => {
  let paresGuardados = 0;
  for (let i = 0; i < rutasNormalizadas.length; i += 1) {
    for (let j = i + 1; j < rutasNormalizadas.length; j += 1) {
      const a = rutasNormalizadas[i];
      const b = rutasNormalizadas[j];
      const [rutaA, rutaB] = a < b ? [a, b] : [b, a];
      const info = stmtInsertarParIgnorado.run(rutaA, rutaB);
      paresGuardados += info.changes;
    }
  }
  return paresGuardados;
});

function ignorarGrupo(rutas) {
  const unicas = Array.from(new Set(rutas.map((r) => path.resolve(r))));
  if (unicas.length < 2) {
    return { paresGuardados: 0 };
  }
  const paresGuardados = ignorarParesTx(unicas);
  return { paresGuardados };
}

function moverACuarentena(rutas) {
  fs.mkdirSync(CUARENTENA_DIR, { recursive: true });
  const movidas = [];
  const errores = [];

  for (const ruta of rutas) {
    const origen = path.resolve(ruta);
    try {
      if (!fs.existsSync(origen) || !fs.statSync(origen).isFile()) {
        errores.push({ ruta: origen, error: 'El archivo ya no existe.' });
        continue;
      }
      if (!esExtensionImagen(origen)) {
        errores.push({ ruta: origen, error: 'No es una extensión de imagen soportada.' });
        continue;
      }
      const destino = resolverRutaUnica(CUARENTENA_DIR, path.basename(origen));
      moverArchivoSeguro(origen, destino);
      const info = stmtInsertAccion.run('cuarentena', origen, destino);
      stmtEliminarCache.run(origen);
      movidas.push({ id: info.lastInsertRowid, origen, destino });
    } catch (err) {
      errores.push({ ruta: origen, error: err.message });
    }
  }

  return { movidas, errores };
}

function moverACarpeta(rutas, carpetaDestino) {
  const destinoBase = path.resolve(carpetaDestino);
  fs.mkdirSync(destinoBase, { recursive: true });

  const movidas = [];
  const errores = [];

  for (const ruta of rutas) {
    const origen = path.resolve(ruta);
    try {
      if (!fs.existsSync(origen) || !fs.statSync(origen).isFile()) {
        errores.push({ ruta: origen, error: 'El archivo ya no existe.' });
        continue;
      }
      if (!esExtensionImagen(origen)) {
        errores.push({ ruta: origen, error: 'No es una extensión de imagen soportada.' });
        continue;
      }
      const destino = resolverRutaUnica(destinoBase, path.basename(origen));
      moverArchivoSeguro(origen, destino);
      const info = stmtInsertAccion.run('mover', origen, destino);
      stmtEliminarCache.run(origen);
      movidas.push({ id: info.lastInsertRowid, origen, destino });
    } catch (err) {
      errores.push({ ruta: origen, error: err.message });
    }
  }

  return { movidas, errores };
}

function listarCuarentena() {
  const filas = stmtListarCuarentena.all();
  return filas.filter((f) => fs.existsSync(f.ruta_destino)).map((f) => {
    const st = fs.statSync(f.ruta_destino);
    return {
      ...f,
      nombre: path.basename(f.ruta_origen),
      tamano: st.size,
    };
  });
}

function restaurarDesdeCuarentena(id) {
  const accion = stmtObtenerAccion.get(id);
  if (!accion || accion.tipo !== 'cuarentena' || accion.estado !== 'activo') {
    throw new Error('Registro de cuarentena no encontrado o ya procesado.');
  }
  if (!fs.existsSync(accion.ruta_destino)) {
    stmtActualizarEstado.run('eliminado', id);
    throw new Error('El archivo ya no existe en cuarentena.');
  }
  const destinoFinal = fs.existsSync(accion.ruta_origen)
    ? resolverRutaUnica(path.dirname(accion.ruta_origen), path.basename(accion.ruta_origen))
    : accion.ruta_origen;

  moverArchivoSeguro(accion.ruta_destino, destinoFinal);
  stmtActualizarEstado.run('restaurado', id);
  return { id, restauradoEn: destinoFinal };
}

function vaciarCuarentena() {
  const filas = stmtListarCuarentena.all();
  let eliminados = 0;
  for (const f of filas) {
    try {
      if (fs.existsSync(f.ruta_destino)) {
        fs.unlinkSync(f.ruta_destino);
      }
      stmtActualizarEstado.run('purgado', f.id);
      eliminados += 1;
    } catch {
      // Continuar con el resto
    }
  }
  return { eliminados };
}

module.exports = {
  CUARENTENA_DIR,
  DEFAULT_ROOT,
  esExtensionImagen,
  listarDirectorio,
  moverACuarentena,
  moverACarpeta,
  listarCuarentena,
  restaurarDesdeCuarentena,
  vaciarCuarentena,
  ignorarGrupo,
};
