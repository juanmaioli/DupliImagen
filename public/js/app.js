(() => {
  'use strict';

  const estado = {
    carpetas: [],
    grupos: [],
    seleccionadas: new Set(),
    escanerSource: null,
    modoExplorador: 'agregar', // 'agregar' | 'mover'
    rutaExplorador: '',
    grupoActivoIdx: 0,
  };

  const $ = (id) => document.getElementById(id);

  // Elementos principales
  const listaCarpetasEl = $('lista-carpetas');
  const sliderSimilitud = $('slider-similitud');
  const valorSimilitud = $('valor-similitud');
  const checkRecursivo = $('check-recursivo');
  const btnAgregarCarpeta = $('btn-agregar-carpeta');
  const btnLimpiarCarpetas = $('btn-limpiar-carpetas');
  const btnEscanear = $('btn-escanear');
  const btnCancelarEscaneo = $('btn-cancelar-escaneo');
  const bloqueProgreso = $('bloque-progreso');
  const textoProgreso = $('texto-progreso');
  const detalleProgreso = $('detalle-progreso');
  const barraProgreso = $('barra-progreso');
  const barraAcciones = $('barra-acciones');
  const resumenGrupos = $('resumen-grupos');
  const resumenDetalle = $('resumen-detalle');
  const contadorSeleccionadas = $('contador-seleccionadas');
  const btnAutoResolucion = $('btn-auto-resolucion');
  const btnDesmarcarTodo = $('btn-desmarcar-todo');
  const btnEnviarCuarentena = $('btn-enviar-cuarentena');
  const btnMoverSeleccionadas = $('btn-mover-seleccionadas');
  const contenedorGrupos = $('contenedor-grupos');
  const bannerMensaje = $('banner-mensaje');
  const anunciadorLive = $('anunciador-live');
  const contadorCuarentena = $('contador-cuarentena');
  const contadorCache = $('contador-cache');
  const btnAbrirCuarentena = $('btn-abrir-cuarentena');
  const btnLimpiarCache = $('btn-limpiar-cache');

  // Diálogos nativos
  const dialogCarpetas = $('dialog-carpetas');
  const tituloDialogCarpetas = $('titulo-dialog-carpetas');
  const atajosCarpetas = $('atajos-carpetas');
  const btnSubirNivel = $('btn-subir-nivel');
  const inputRutaManual = $('input-ruta-manual');
  const btnIrRuta = $('btn-ir-ruta');
  const infoCarpetaActual = $('info-carpeta-actual');
  const exploradorLista = $('explorador-lista');
  const btnConfirmarCarpeta = $('btn-confirmar-carpeta');

  const dialogZoom = $('dialog-zoom');
  const tituloDialogZoom = $('titulo-dialog-zoom');
  const zoomImagen = $('zoom-imagen');
  const zoomMeta = $('zoom-meta');

  const dialogCuarentena = $('dialog-cuarentena');
  const listaCuarentena = $('lista-cuarentena');
  const btnVaciarCuarentena = $('btn-vaciar-cuarentena');

  const dialogConfirmar = $('dialog-confirmar');
  const tituloDialogConfirmar = $('titulo-dialog-confirmar');
  const textoDialogConfirmar = $('texto-dialog-confirmar');
  const btnConfirmarOk = $('btn-confirmar-ok');

  // Fallback para light-dismiss en navegadores sin closedBy nativo
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const fueraDelDialogo = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let presionadoAfuera = false;
      dialog.addEventListener('pointerdown', (e) => {
        presionadoAfuera = fueraDelDialogo(e, dialog);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (presionadoAfuera && fueraDelDialogo(e, dialog)) {
          dialog.close();
        }
      });
    }
  }

  for (const btn of document.querySelectorAll('[data-cerrar-dialog]')) {
    btn.addEventListener('click', () => {
      btn.closest('dialog')?.close();
    });
  }

  function anunciar(texto) {
    anunciadorLive.textContent = '';
    setTimeout(() => {
      anunciadorLive.textContent = texto;
    }, 30);
  }

  function mostrarMensaje(texto, tipo = 'info') {
    bannerMensaje.className = `alert alert-${tipo} fs-5 mb-4`;
    bannerMensaje.textContent = texto;
    bannerMensaje.hidden = false;
    anunciar(texto);
  }

  function ocultarMensaje() {
    bannerMensaje.hidden = true;
  }

  function formatearBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function pedirConfirmacion(titulo, texto, textoBoton = 'Confirmar', claseBoton = 'btn-warning text-dark') {
    return new Promise((resolve) => {
      tituloDialogConfirmar.textContent = titulo;
      textoDialogConfirmar.textContent = texto;
      btnConfirmarOk.textContent = textoBoton;
      btnConfirmarOk.className = `btn btn-lg fw-bold ${claseBoton}`;

      const onClose = () => {
        const valor = dialogConfirmar.returnValue;
        dialogConfirmar.returnValue = '';
        resolve(valor === 'confirmar');
      };
      dialogConfirmar.addEventListener('close', onClose, { once: true });
      dialogConfirmar.showModal();
    });
  }

  // --- Gestión de carpetas seleccionadas ---
  function renderCarpetas() {
    listaCarpetasEl.innerHTML = '';
    if (estado.carpetas.length === 0) {
      const li = document.createElement('li');
      li.className = 'list-group-item bg-transparent text-light-emphasis';
      li.innerHTML = 'Todavía no elegiste ninguna carpeta. Hacé clic en <strong>+ Agregar carpeta</strong>.';
      listaCarpetasEl.appendChild(li);
      return;
    }

    for (const ruta of estado.carpetas) {
      const li = document.createElement('li');
      li.className = 'list-group-item bg-transparent d-flex justify-content-between align-items-center gap-2';

      const span = document.createElement('span');
      span.className = 'font-monospace text-break';
      span.textContent = ruta;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-outline-danger btn-sm';
      btn.textContent = 'Quitar';
      btn.setAttribute('aria-label', `Quitar carpeta ${ruta}`);
      btn.addEventListener('click', () => {
        estado.carpetas = estado.carpetas.filter((c) => c !== ruta);
        renderCarpetas();
      });

      li.append(span, btn);
      listaCarpetasEl.appendChild(li);
    }
  }

  async function cargarExplorador(ruta) {
    const query = ruta ? `?ruta=${encodeURIComponent(ruta)}` : '';
    const resp = await fetch(`/api/carpetas${query}`);
    const data = await resp.json();
    if (!resp.ok) {
      infoCarpetaActual.textContent = data.error || 'No se pudo leer la carpeta.';
      return;
    }

    estado.rutaExplorador = data.rutaActual;
    inputRutaManual.value = data.rutaActual;
    btnSubirNivel.disabled = !data.padre;
    btnSubirNivel.dataset.padre = data.padre || '';
    infoCarpetaActual.textContent = `${data.subcarpetas.length} subcarpetas · ${data.cantidadImagenes} imágenes directas en esta carpeta`;

    atajosCarpetas.innerHTML = '';
    for (const atajo of data.atajos || []) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-outline-info btn-sm';
      b.textContent = atajo.nombre;
      b.addEventListener('click', () => cargarExplorador(atajo.ruta));
      atajosCarpetas.appendChild(b);
    }

    exploradorLista.innerHTML = '';
    if (data.subcarpetas.length === 0) {
      const vacio = document.createElement('div');
      vacio.className = 'list-group-item bg-transparent text-light-emphasis';
      vacio.textContent = 'No hay subcarpetas aquí.';
      exploradorLista.appendChild(vacio);
      return;
    }

    for (const sub of data.subcarpetas) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'list-group-item list-group-item-action bg-transparent text-light d-flex justify-content-between align-items-center';
      item.textContent = `📁 ${sub.nombre}`;
      item.addEventListener('click', () => cargarExplorador(sub.ruta));
      exploradorLista.appendChild(item);
    }
  }

  function abrirExplorador(modo) {
    estado.modoExplorador = modo;
    tituloDialogCarpetas.textContent =
      modo === 'agregar' ? 'Agregar carpeta para analizar' : 'Elegir carpeta de destino para mover';
    btnConfirmarCarpeta.textContent =
      modo === 'agregar' ? 'Agregar esta carpeta' : 'Mover imágenes a esta carpeta';
    cargarExplorador(estado.rutaExplorador || '');
    dialogCarpetas.showModal();
  }

  btnAgregarCarpeta.addEventListener('click', () => abrirExplorador('agregar'));
  btnLimpiarCarpetas.addEventListener('click', () => {
    estado.carpetas = [];
    renderCarpetas();
  });

  btnSubirNivel.addEventListener('click', () => {
    const padre = btnSubirNivel.dataset.padre;
    if (padre) cargarExplorador(padre);
  });

  btnIrRuta.addEventListener('click', () => {
    if (inputRutaManual.value.trim()) {
      cargarExplorador(inputRutaManual.value.trim());
    }
  });

  inputRutaManual.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      btnIrRuta.click();
    }
  });

  btnConfirmarCarpeta.addEventListener('click', async () => {
    const rutaElegida = estado.rutaExplorador || inputRutaManual.value.trim();
    if (!rutaElegida) return;
    dialogCarpetas.close();

    if (estado.modoExplorador === 'agregar') {
      if (!estado.carpetas.includes(rutaElegida)) {
        estado.carpetas.push(rutaElegida);
        renderCarpetas();
        anunciar(`Carpeta agregada: ${rutaElegida}`);
      }
    } else if (estado.modoExplorador === 'mover') {
      await ejecutarMover(rutaElegida);
    }
  });

  // --- Slider de similitud ---
  sliderSimilitud.addEventListener('input', () => {
    valorSimilitud.textContent = `${sliderSimilitud.value}%`;
  });

  // --- Escaneo SSE ---
  function detenerEscaneo() {
    if (estado.escanerSource) {
      estado.escanerSource.close();
      estado.escanerSource = null;
    }
    btnEscanear.disabled = false;
    btnCancelarEscaneo.hidden = true;
  }

  btnCancelarEscaneo.addEventListener('click', () => {
    detenerEscaneo();
    textoProgreso.textContent = 'Análisis cancelado.';
    anunciar('Análisis cancelado.');
  });

  btnEscanear.addEventListener('click', () => {
    ocultarMensaje();
    if (estado.carpetas.length === 0) {
      mostrarMensaje('Primero agregá al menos una carpeta para analizar.', 'warning');
      return;
    }

    detenerEscaneo();
    estado.grupos = [];
    estado.seleccionadas.clear();
    contenedorGrupos.innerHTML = '';
    barraAcciones.hidden = true;
    bloqueProgreso.hidden = false;
    barraProgreso.value = 0;
    barraProgreso.max = 100;
    textoProgreso.textContent = 'Buscando imágenes...';
    detalleProgreso.textContent = '';
    btnEscanear.disabled = true;
    btnCancelarEscaneo.hidden = false;

    const params = new URLSearchParams({
      carpetas: JSON.stringify(estado.carpetas),
      similitud: sliderSimilitud.value,
      recursivo: checkRecursivo.checked ? '1' : '0',
    });

    const source = new EventSource(`/api/escanear/stream?${params.toString()}`);
    estado.escanerSource = source;

    source.addEventListener('inicio', (e) => {
      const data = JSON.parse(e.data);
      barraProgreso.max = Math.max(data.total, 1);
      barraProgreso.value = 0;
      textoProgreso.textContent = `Analizando ${data.total} imágenes...`;
    });

    source.addEventListener('progreso', (e) => {
      const data = JSON.parse(e.data);
      barraProgreso.max = Math.max(data.total, 1);
      barraProgreso.value = data.procesadas;
      const pct = Math.round((data.procesadas / Math.max(data.total, 1)) * 100);
      textoProgreso.textContent = `Analizando imágenes: ${data.procesadas} / ${data.total} (${pct}%)`;
      detalleProgreso.textContent = `Caché: ${data.desde_cache} · Nuevas: ${data.nuevas}`;
    });

    source.addEventListener('agrupando', (e) => {
      const data = JSON.parse(e.data);
      textoProgreso.textContent = `Comparando ${data.total} firmas visuales...`;
    });

    source.addEventListener('resultado', (e) => {
      const data = JSON.parse(e.data);
      estado.grupos = data.grupos || [];
      estado.grupoActivoIdx = 0;
      const r = data.resumen;

      bloqueProgreso.hidden = true;
      actualizarContadoresGlobales();
      renderGrupos(r);

      if (estado.grupos.length === 0) {
        mostrarMensaje(
          `No se encontraron duplicados con ${sliderSimilitud.value}% de similitud (${r.total_imagenes} imágenes analizadas en ${r.duracion_seg}s).`,
          'success'
        );
      } else {
        anunciar(`Se encontraron ${estado.grupos.length} grupos de imágenes duplicadas.`);
      }
    });

    source.addEventListener('error_escaneo', (e) => {
      const data = JSON.parse(e.data);
      mostrarMensaje(`Error durante el análisis: ${data.mensaje}`, 'danger');
      bloqueProgreso.hidden = true;
      detenerEscaneo();
    });

    source.addEventListener('fin', () => {
      detenerEscaneo();
    });

    source.onerror = () => {
      if (estado.escanerSource) {
        detenerEscaneo();
      }
    };
  });

  // --- Renderizado de grupos y tarjetas ---
  function actualizarEstadoSeleccion() {
    const cant = estado.seleccionadas.size;
    contadorSeleccionadas.textContent = String(cant);
    btnEnviarCuarentena.disabled = cant === 0;
    btnMoverSeleccionadas.disabled = cant === 0;
  }

  function renderGrupos(resumen) {
    contenedorGrupos.innerHTML = '';
    if (estado.grupos.length === 0) {
      barraAcciones.hidden = true;
      return;
    }

    barraAcciones.hidden = false;
    resumenGrupos.textContent = String(estado.grupos.length);
    if (resumen) {
      resumenDetalle.textContent =
        `${resumen.total_imagenes} analizadas (${resumen.desde_cache} desde caché) · ${resumen.duracion_seg}s`;
    }
    actualizarEstadoSeleccion();

    estado.grupos.forEach((grupo, idx) => {
      const article = document.createElement('article');
      article.className = `grupo-card p-3 p-md-4${idx === estado.grupoActivoIdx ? ' grupo-activo' : ''}`;
      article.dataset.grupoIdx = String(idx);

      const header = document.createElement('div');
      header.className = 'd-flex flex-wrap justify-content-between align-items-center gap-2 mb-3';

      const titulo = document.createElement('h3');
      titulo.className = 'h4 fw-bold mb-0';
      titulo.textContent = `Grupo ${idx + 1} · ${grupo.cantidad} imágenes`;

      const accionesGrupo = document.createElement('div');
      accionesGrupo.className = 'd-flex flex-wrap align-items-center gap-2';

      const badge = document.createElement('span');
      badge.className = 'badge text-bg-info fs-6';
      badge.textContent = `Similitud: ${grupo.similitud}%`;

      const btnNoIguales = document.createElement('button');
      btnNoIguales.type = 'button';
      btnNoIguales.className = 'btn btn-outline-light fw-semibold';
      btnNoIguales.textContent = 'No son iguales';
      btnNoIguales.setAttribute('aria-label', `Marcar grupo ${idx + 1} como no son iguales y no volver a mostrar`);
      btnNoIguales.addEventListener('click', () => ignorarGrupoActual(idx));

      accionesGrupo.append(badge, btnNoIguales);
      header.append(titulo, accionesGrupo);

      const grid = document.createElement('div');
      grid.className = 'grupo-grid';

      grupo.imagenes.forEach((img, imgIdx) => {
        const marcada = estado.seleccionadas.has(img.ruta);
        const card = document.createElement('div');
        card.className = `imagen-card${marcada ? ' marcada' : ''}`;
        card.dataset.ruta = img.ruta;

        const previewWrap = document.createElement('div');
        previewWrap.className = 'imagen-preview-wrap';

        const imgEl = document.createElement('img');
        imgEl.className = 'imagen-preview';
        imgEl.loading = 'lazy';
        imgEl.src = `/api/imagen?ruta=${encodeURIComponent(img.ruta)}`;
        imgEl.alt = `${img.nombre}, ${img.ancho} por ${img.alto} píxeles`;
        imgEl.addEventListener('click', () => abrirZoom(img));
        previewWrap.appendChild(imgEl);

        const body = document.createElement('div');
        body.className = 'p-3 d-flex flex-column gap-2 flex-grow-1';

        const filaTop = document.createElement('div');
        filaTop.className = 'd-flex justify-content-between align-items-start gap-2';

        const nombreEl = document.createElement('strong');
        nombreEl.className = 'text-break';
        nombreEl.textContent = img.nombre;
        filaTop.appendChild(nombreEl);

        if (imgIdx === 0) {
          const mejorBadge = document.createElement('span');
          mejorBadge.className = 'badge text-bg-success flex-shrink-0';
          mejorBadge.textContent = 'Mejor resolución';
          filaTop.appendChild(mejorBadge);
        }

        const meta = document.createElement('div');
        meta.className = 'imagen-meta fw-semibold text-info-emphasis';
        meta.textContent = `${img.ancho} × ${img.alto} px · ${formatearBytes(img.tamano)} · ${img.formato}`;

        const rutaEl = document.createElement('div');
        rutaEl.className = 'imagen-ruta';
        rutaEl.textContent = img.carpeta;

        const acciones = document.createElement('div');
        acciones.className = 'd-flex flex-wrap gap-2 mt-auto pt-2';

        const btnMarcar = document.createElement('button');
        btnMarcar.type = 'button';
        btnMarcar.className = marcada
          ? 'btn btn-warning text-dark fw-bold flex-grow-1'
          : 'btn btn-outline-warning fw-semibold flex-grow-1';
        btnMarcar.setAttribute('aria-pressed', String(marcada));
        btnMarcar.textContent = marcada ? '✓ Marcada' : 'Marcar para quitar/mover';
        btnMarcar.addEventListener('click', () => toggleSeleccion(img.ruta, card, btnMarcar));

        const btnZoom = document.createElement('button');
        btnZoom.type = 'button';
        btnZoom.className = 'btn btn-outline-light';
        btnZoom.textContent = '🔍 Ampliar';
        btnZoom.setAttribute('aria-label', `Ampliar ${img.nombre}`);
        btnZoom.addEventListener('click', () => abrirZoom(img));

        acciones.append(btnMarcar, btnZoom);
        body.append(filaTop, meta, rutaEl, acciones);
        card.append(previewWrap, body);
        grid.appendChild(card);
      });

      article.append(header, grid);
      contenedorGrupos.appendChild(article);
    });
  }

  function toggleSeleccion(ruta, card, btn) {
    if (estado.seleccionadas.has(ruta)) {
      estado.seleccionadas.delete(ruta);
      card.classList.remove('marcada');
      btn.className = 'btn btn-outline-warning fw-semibold flex-grow-1';
      btn.textContent = 'Marcar para quitar/mover';
      btn.setAttribute('aria-pressed', 'false');
    } else {
      estado.seleccionadas.add(ruta);
      card.classList.add('marcada');
      btn.className = 'btn btn-warning text-dark fw-bold flex-grow-1';
      btn.textContent = '✓ Marcada';
      btn.setAttribute('aria-pressed', 'true');
    }
    actualizarEstadoSeleccion();
  }

  function abrirZoom(img) {
    tituloDialogZoom.textContent = img.nombre;
    zoomImagen.src = `/api/imagen?ruta=${encodeURIComponent(img.ruta)}`;
    zoomImagen.alt = `${img.nombre}, ${img.ancho} por ${img.alto} píxeles`;
    zoomMeta.textContent = `${img.ancho} × ${img.alto} px · ${formatearBytes(img.tamano)} · ${img.formato} · ${img.ruta}`;
    dialogZoom.showModal();
  }

  // --- Auto-selección ---
  function autoMarcarMayorResolucion() {
    estado.seleccionadas.clear();
    for (const grupo of estado.grupos) {
      // Ya vienen ordenadas por resolución descendente: conservamos índice 0 y marcamos el resto
      for (let i = 1; i < grupo.imagenes.length; i += 1) {
        estado.seleccionadas.add(grupo.imagenes[i].ruta);
      }
    }
    renderGrupos();
    anunciar(`Se marcaron ${estado.seleccionadas.size} duplicados conservando la mejor resolución de cada grupo.`);
  }

  btnAutoResolucion.addEventListener('click', autoMarcarMayorResolucion);
  btnDesmarcarTodo.addEventListener('click', () => {
    estado.seleccionadas.clear();
    renderGrupos();
    anunciar('Se desmarcaron todas las imágenes.');
  });

  async function ignorarGrupoActual(idx) {
    const grupo = estado.grupos[idx];
    if (!grupo) return;
    const rutas = grupo.imagenes.map((img) => img.ruta);

    const resp = await fetch('/api/acciones/ignorar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rutas }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      mostrarMensaje(data.error || 'No se pudo guardar la exclusión.', 'danger');
      return;
    }

    for (const r of rutas) {
      estado.seleccionadas.delete(r);
    }
    estado.grupos.splice(idx, 1);
    if (estado.grupoActivoIdx >= estado.grupos.length) {
      estado.grupoActivoIdx = Math.max(0, estado.grupos.length - 1);
    }
    renderGrupos();
    mostrarMensaje(
      'Coincidencia descartada: esas imágenes no se volverán a mostrar juntas.',
      'info'
    );
  }

  // --- Acciones sobre archivos ---
  function quitarRutasDeGrupos(rutasProcesadas) {
    const setProcesadas = new Set(rutasProcesadas);
    for (const r of setProcesadas) {
      estado.seleccionadas.delete(r);
    }
    estado.grupos = estado.grupos
      .map((g) => {
        const restantes = g.imagenes.filter((img) => !setProcesadas.has(img.ruta));
        return { ...g, imagenes: restantes, cantidad: restantes.length };
      })
      .filter((g) => g.cantidad >= 2);
    renderGrupos();
  }

  async function ejecutarCuarentena() {
    const rutas = Array.from(estado.seleccionadas);
    if (rutas.length === 0) return;

    const ok = await pedirConfirmacion(
      'Enviar a cuarentena',
      `¿Querés mover ${rutas.length} imagen(es) a la carpeta de Cuarentena? Vas a poder restaurarlas después si lo necesitás.`,
      'Enviar a cuarentena',
      'btn-warning text-dark'
    );
    if (!ok) return;

    const resp = await fetch('/api/acciones/cuarentena', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rutas }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      mostrarMensaje(data.error || 'Error al mover a cuarentena.', 'danger');
      return;
    }

    const procesadas = (data.movidas || []).map((m) => m.origen);
    quitarRutasDeGrupos(procesadas);
    await actualizarContadoresGlobales();
    mostrarMensaje(
      `Se enviaron ${procesadas.length} imagen(es) a cuarentena.${data.errores?.length ? ` (${data.errores.length} con error)` : ''}`,
      'success'
    );
  }

  async function ejecutarMover(destino) {
    const rutas = Array.from(estado.seleccionadas);
    if (rutas.length === 0) return;

    const resp = await fetch('/api/acciones/mover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rutas, destino }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      mostrarMensaje(data.error || 'Error al mover las imágenes.', 'danger');
      return;
    }

    const procesadas = (data.movidas || []).map((m) => m.origen);
    quitarRutasDeGrupos(procesadas);
    await actualizarContadoresGlobales();
    mostrarMensaje(
      `Se movieron ${procesadas.length} imagen(es) a ${destino}.`,
      'success'
    );
  }

  btnEnviarCuarentena.addEventListener('click', ejecutarCuarentena);
  btnMoverSeleccionadas.addEventListener('click', () => abrirExplorador('mover'));

  // --- Cuarentena y Caché ---
  async function actualizarContadoresGlobales() {
    try {
      const [respQ, respC] = await Promise.all([
        fetch('/api/cuarentena'),
        fetch('/api/cache/estadisticas'),
      ]);
      if (respQ.ok) {
        const dq = await respQ.json();
        contadorCuarentena.textContent = String((dq.items || []).length);
      }
      if (respC.ok) {
        const dc = await respC.json();
        contadorCache.textContent = String(dc.totalCacheadas ?? 0);
      }
    } catch {
      // Silencioso
    }
  }

  async function cargarDialogoCuarentena() {
    const resp = await fetch('/api/cuarentena');
    const data = await resp.json();
    const items = data.items || [];
    contadorCuarentena.textContent = String(items.length);
    btnVaciarCuarentena.disabled = items.length === 0;

    listaCuarentena.innerHTML = '';
    if (items.length === 0) {
      const vacio = document.createElement('div');
      vacio.className = 'list-group-item bg-transparent text-light-emphasis';
      vacio.textContent = 'La cuarentena está vacía.';
      listaCuarentena.appendChild(vacio);
      return;
    }

    for (const item of items) {
      const row = document.createElement('div');
      row.className = 'list-group-item bg-transparent text-light d-flex flex-wrap justify-content-between align-items-center gap-2';

      const info = document.createElement('div');
      info.className = 'text-break';
      const tituloNombre = document.createElement('strong');
      tituloNombre.textContent = item.nombre;
      const spanTamano = document.createElement('span');
      spanTamano.className = 'text-light-emphasis';
      spanTamano.textContent = ` (${formatearBytes(item.tamano)})`;
      const divRuta = document.createElement('div');
      divRuta.className = 'small text-light-emphasis font-monospace';
      divRuta.textContent = item.ruta_origen;
      info.append(tituloNombre, spanTamano, divRuta);

      const btnRestaurar = document.createElement('button');
      btnRestaurar.type = 'button';
      btnRestaurar.className = 'btn btn-outline-success';
      btnRestaurar.textContent = 'Restaurar';
      btnRestaurar.addEventListener('click', async () => {
        const r = await fetch('/api/cuarentena/restaurar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.id }),
        });
        if (r.ok) {
          await cargarDialogoCuarentena();
          anunciar(`Imagen restaurada: ${item.nombre}`);
        }
      });

      row.append(info, btnRestaurar);
      listaCuarentena.appendChild(row);
    }
  }

  btnAbrirCuarentena.addEventListener('click', async () => {
    await cargarDialogoCuarentena();
    dialogCuarentena.showModal();
  });

  btnVaciarCuarentena.addEventListener('click', async () => {
    dialogCuarentena.close();
    const ok = await pedirConfirmacion(
      'Vaciar cuarentena',
      '¿Querés eliminar definitivamente todos los archivos que están en cuarentena? Esta acción no se puede deshacer.',
      'Eliminar definitivamente',
      'btn-danger'
    );
    if (!ok) return;

    const resp = await fetch('/api/cuarentena/vaciar', { method: 'POST' });
    const data = await resp.json();
    await actualizarContadoresGlobales();
    mostrarMensaje(`Cuarentena vaciada (${data.eliminados || 0} archivos eliminados).`, 'info');
  });

  btnLimpiarCache.addEventListener('click', async () => {
    const ok = await pedirConfirmacion(
      'Limpiar caché de firmas',
      '¿Querés vaciar el caché de SQLite? No borra ninguna imagen, solo fuerza recalcular los hashes en el próximo análisis.',
      'Vaciar caché',
      'btn-outline-warning'
    );
    if (!ok) return;
    await fetch('/api/cache', { method: 'DELETE' });
    await actualizarContadoresGlobales();
    mostrarMensaje('Caché de hashes limpiado.', 'info');
  });

  // --- Atajos de teclado ---
  document.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    const tag = (e.target?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (estado.grupos.length === 0) return;

    const tecla = e.key.toLowerCase();
    if (tecla === 'j') {
      e.preventDefault();
      moverAGrupo(Math.min(estado.grupoActivoIdx + 1, estado.grupos.length - 1));
    } else if (tecla === 'k') {
      e.preventDefault();
      moverAGrupo(Math.max(estado.grupoActivoIdx - 1, 0));
    } else if (tecla === 'a') {
      e.preventDefault();
      autoMarcarMayorResolucion();
    } else if (tecla === 'i') {
      e.preventDefault();
      ignorarGrupoActual(estado.grupoActivoIdx);
    } else if (tecla === 'q' && estado.seleccionadas.size > 0) {
      e.preventDefault();
      ejecutarCuarentena();
    } else if (tecla === 'm' && estado.seleccionadas.size > 0) {
      e.preventDefault();
      abrirExplorador('mover');
    }
  });

  function moverAGrupo(nuevoIdx) {
    estado.grupoActivoIdx = nuevoIdx;
    document.querySelectorAll('.grupo-card').forEach((el, i) => {
      el.classList.toggle('grupo-activo', i === nuevoIdx);
    });
    const activo = document.querySelector(`.grupo-card[data-grupo-idx="${nuevoIdx}"]`);
    if (activo) {
      activo.scrollIntoView({ behavior: 'smooth', block: 'center' });
      anunciar(`Grupo ${nuevoIdx + 1} de ${estado.grupos.length}`);
    }
  }
})();
