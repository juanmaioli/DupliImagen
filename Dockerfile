FROM oven/bun:1-slim

WORKDIR /app

# Instalar Python 3 para el motor de análisis visual (pHash + dHash)
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-venv python3-pip \
    && rm -rf /var/lib/apt/lists/*

# Dependencias de Bun
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

# Dependencias de Python en entorno virtual
COPY requirements.txt ./
RUN python3 -m venv /app/.venv \
    && /app/.venv/bin/pip install --no-cache-dir -r requirements.txt

# Código de la aplicación
COPY . .

# Directorios persistentes y punto de montaje de imágenes
RUN mkdir -p /app/data /app/cuarentena /imagenes

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3080 \
    DEFAULT_ROOT_DIR=/imagenes \
    CUARENTENA_DIR=/app/cuarentena \
    DB_PATH=/app/data/dupliimagen.db \
    PYTHON_BIN=/app/.venv/bin/python

EXPOSE 3080

CMD ["bun", "src/server.js"]
