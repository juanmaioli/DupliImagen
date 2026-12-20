# 🪞 DupliImagen

[Ir a Instalación](#2-⚙️-instalación) · [Uso](#3-🚀-uso) · [Atajos de teclado](#4-⌨️-atajos-de-teclado) · [API](#5-🔌-endpoints-de-la-api) · [Docker](#6-🐳-docker-y-docker-compose)

Aplicación web local en **Bun + Python** para detectar, comparar y gestionar **imágenes duplicadas por contenido visual** (`pHash` + `dHash`), con caché en **SQLite**, interfaz **Bootstrap 5.3 modo oscuro de alto contraste** y acciones seguras con **Cuarentena**.

---

## 1. ✨ Características principales

- **Detección por similitud visual:** combina `pHash` y `dHash` (`imagehash`) para encontrar duplicados aunque cambien la resolución, el peso o la compresión.
- **Caché en SQLite (`bun:sqlite`):** guarda hashes y metadatos en disco para que los re-escaneos sean casi instantáneos.
- **Selector visual multi-carpeta:** permite elegir una o varias carpetas e incluir subcarpetas.
- **Comparación cómoda y accesible:** modo oscuro de alto contraste, tarjetas grandes lado a lado, vista ampliada (lupa) y navegación por teclado.
- **Acciones seguras:**
  - **Auto-marcar:** conserva la imagen de mayor resolución de cada grupo y marca el resto.
  - **Cuarentena:** mueve los descartados a una carpeta segura con opción de **restaurar** o **vaciar**.
  - **Mover a carpeta:** reubica las imágenes marcadas en el destino que elijas.
  - **No son iguales:** guarda el par en SQLite (`pares_ignorados`) para que esa coincidencia no vuelva a aparecer.

---

## 2. ⚙️ Instalación

### Requisitos previos
- **Bun** 1.0 o superior
- **Python** 3.10 o superior

### Pasos

```bash
cd /home/juan/Documentos/Dev/Apps/DupliImagen
bun install
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
```

---

## 3. 🚀 Uso

Iniciá el servidor local:

```bash
bun start
```

Para desarrollo con recarga automática:

```bash
bun dev
```

Abrí en tu navegador: **http://127.0.0.1:3080**

### Variables de entorno (`.env`)

| Variable | Descripción | Valor por defecto |
| :--- | :--- | :--- |
| `PORT` | Puerto del servidor | `3080` |
| `HOST` | Dirección de escucha | `127.0.0.1` |
| `DEFAULT_ROOT_DIR` | Carpeta inicial del explorador | `/home/juan` |
| `CUARENTENA_DIR` | Carpeta donde se guardan las imágenes en cuarentena | `./cuarentena` |
| `DB_PATH` | Ruta de la base SQLite | `./data/dupliimagen.db` |
| `PYTHON_BIN` | Binario de Python del entorno virtual | `./.venv/bin/python` |
| `SSL_CERT_PATH` | Ruta al certificado SSL (opcional, habilita HTTPS) | — |
| `SSL_KEY_PATH` | Ruta a la clave privada SSL (opcional, habilita HTTPS) | — |

---

## 4. ⌨️ Atajos de teclado

| Tecla | Acción |
| :--- | :--- |
| `J` | Ir al grupo siguiente |
| `K` | Ir al grupo anterior |
| `A` | Auto-marcar duplicados (conservando mayor resolución) |
| `I` | Marcar grupo activo como **No son iguales** |
| `Q` | Enviar imágenes marcadas a **Cuarentena** |
| `M` | **Mover** imágenes marcadas a otra carpeta |
| `Esc` | Cerrar el diálogo o lupa abierta |

---

## 5. 🔌 Endpoints de la API

| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| `GET` | `/api/carpetas` | Lista subcarpetas e imágenes de una ruta local |
| `GET` | `/api/escanear/stream` | Ejecuta el análisis visual con progreso en vivo (SSE) |
| `GET` | `/api/imagen` | Sirve una imagen local para vista previa/lupa |
| `POST` | `/api/acciones/cuarentena` | Mueve imágenes seleccionadas a cuarentena |
| `POST` | `/api/acciones/mover` | Mueve imágenes seleccionadas a una carpeta destino |
| `POST` | `/api/acciones/ignorar` | Guarda el grupo en `pares_ignorados` |
| `GET` | `/api/cuarentena` | Lista los archivos actualmente en cuarentena |
| `POST` | `/api/cuarentena/restaurar` | Restaura una imagen desde cuarentena a su ruta original |
| `POST` | `/api/cuarentena/vaciar` | Elimina definitivamente los archivos en cuarentena |
| `DELETE` | `/api/cache` | Vacía el caché de hashes en SQLite |

---

## 6. 🐳 Docker y Docker Compose

Podés compilar y levantar **DupliImagen** en un contenedor con límites de recursos (`0.5` CPU y `512M` de RAM) usando `compose.yml`.

1. Colocá los certificados SSL en `./ssl/` (`drawers.docker.crt` y `drawers.docker.key`), que se montan en modo solo lectura (`/app/ssl:ro`).
2. Editá el volumen de imágenes en `compose.yml` si querés apuntar a otra carpeta local (por defecto monta `~/Imágenes` en `/imagenes`).
3. Compilá y arrancá el contenedor en segundo plano:

```bash
docker compose up -d --build
```

4. Abrí en tu navegador: **https://localhost:3080**

Para ver logs o detener el servicio:

```bash
docker compose logs -f
docker compose down
```
