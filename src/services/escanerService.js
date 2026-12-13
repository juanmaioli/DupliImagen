const path = require('path');
const { spawn } = require('child_process');
const { dbPath } = require('../config/db');

const PYTHON_BIN = path.resolve(process.env.PYTHON_BIN || './.venv/bin/python');
const SCRIPT_PATH = path.resolve(__dirname, '../../python/analizar_duplicados.py');

function iniciarEscaneo({ carpetas, similitud = 90, recursivo = true, onEvento, onFin, onError }) {
  const args = [
    SCRIPT_PATH,
    '--db', dbPath,
    '--similitud', String(similitud),
    '--recursivo', recursivo ? '1' : '0',
    '--carpetas', ...carpetas,
  ];

  const proceso = spawn(PYTHON_BIN, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let buffer = '';
  let stderrAcum = '';

  proceso.stdout.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    const lineas = buffer.split('\n');
    buffer = lineas.pop() || '';
    for (const linea of lineas) {
      const texto = linea.trim();
      if (!texto) continue;
      try {
        onEvento(JSON.parse(texto));
      } catch {
        // Ignorar líneas no JSON
      }
    }
  });

  proceso.stderr.on('data', (chunk) => {
    stderrAcum += chunk.toString('utf8');
  });

  proceso.on('error', (err) => {
    onError(err);
  });

  proceso.on('close', (code) => {
    if (buffer.trim()) {
      try {
        onEvento(JSON.parse(buffer.trim()));
      } catch {
        // Ignorar resto inválido
      }
    }
    if (code !== 0 && code !== null) {
      onError(new Error(stderrAcum.trim() || `El motor Python finalizó con código ${code}.`));
    } else {
      onFin();
    }
  });

  return proceso;
}

module.exports = { iniciarEscaneo };
