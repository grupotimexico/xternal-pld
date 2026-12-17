/* Comportamiento de la landing de Xternall PLD. Sin dependencias. */
(() => {
  // ============================ CONFIGURACIÓN ================================
  // La página NO habla con el CRM ni guarda llaves: manda la solicitud al backend
  // de Sofía, que con las llaves de su secret registra el contacto en el CRM
  // (/ords/crm/api/contactos) y manda el aviso por correo con la plantilla.
  // Destinatarios, llave del CRM y modo de pruebas se configuran allá, en
  // LandingLeads:Sites:xternall_pld (docs/LANDING-LEADS.md de portal-ia-backend-service).
  // En local se simula (se muestra en consola) salvo que haya endpointLocal.
  const SOFIA = {
    // Producción. Para probar contra QA: 'https://sofia-qa-service.gtim.mx/api/public/landing-leads/xternall_pld'
    endpoint: 'https://sofia-service.gtim.mx/api/public/landing-leads/xternall_pld',
    endpointLocal: '',                            // p. ej. la URL de QA de arriba, para probar desde local
    espera: 40000                                 // ms; Sofía le da hasta 15 s al CRM y después manda el correo
  };
  // ===========================================================================

  const $ = (sel, raiz = document) => raiz.querySelector(sel);
  const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];

  // ---------- Menú (pantallas chicas) ----------
  const nav = $('.navegacion');
  const botonMenu = $('.abrir-menu', nav);
  const menuAbierto = () => botonMenu.getAttribute('aria-expanded') === 'true';
  const abrirMenu = abierto => {
    botonMenu.setAttribute('aria-expanded', abierto);
    botonMenu.setAttribute('aria-label', abierto ? 'Cerrar menú' : 'Abrir menú');
  };
  botonMenu.addEventListener('click', () => abrirMenu(!menuAbierto()));
  nav.addEventListener('click', e => { if (e.target.closest('a')) abrirMenu(false); });
  nav.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menuAbierto()) { abrirMenu(false); botonMenu.focus(); }
  });
  // Se cierra al salir con el teclado o al tocar fuera
  nav.addEventListener('focusout', e => { if (e.relatedTarget && !nav.contains(e.relatedTarget)) abrirMenu(false); });
  document.addEventListener('click', e => { if (!nav.contains(e.target)) abrirMenu(false); });

  // ---------- Solicitud de demo: formulario y pantalla de "Recibimos tu solicitud" ----------
  const demo = $('#demo');
  const form = $('form', demo);
  const captura = $('.captura', demo);
  const enviado = $('.enviado', demo);
  const botonEnviar = $('[type="submit"]', form);
  const textoEnviar = botonEnviar.textContent;

  const mostrarEnviado = listo => {
    captura.hidden = listo;
    enviado.hidden = !listo;
    demo.setAttribute('aria-labelledby', listo ? 'titulo-enviado' : 'titulo-demo');
  };
  $('button', enviado).addEventListener('click', () => {
    mostrarEnviado(false);
    form.elements.nombre.focus();
  });
  // Cualquier "Solicitar una demo" regresa al formulario, aunque ya se haya enviado una
  document.addEventListener('click', e => { if (e.target.closest('a[href="#demo"]')) mostrarEnviado(false); });

  // ---------- Módulos: los elegidos viajan con la solicitud ----------
  const tarjetas = $$('.opcion');
  const acciones = $('.acciones-modulos');
  const intereses = $('.intereses', form);
  const nombreDe = tarjeta => $('.nombre-modulo', tarjeta).textContent;
  let elegidos = [];                              // en el orden en que se eligieron

  const pintarModulos = () => {
    const n = elegidos.length;
    tarjetas.forEach(t => t.setAttribute('aria-pressed', elegidos.includes(nombreDe(t))));
    $('.accion', acciones).textContent = n
      ? `Solicitar demo de ${n} ${n === 1 ? 'módulo' : 'módulos'}`
      : 'Solicitar una demo personalizada';
    $('a.enlace-secundario', acciones).hidden = n > 0;
    $('button.enlace-secundario', acciones).hidden = n === 0;
    intereses.hidden = n === 0;
    $('p', intereses).textContent = elegidos.join(' · ');
    if (n) mostrarEnviado(false);
  };
  tarjetas.forEach(t => t.addEventListener('click', () => {
    const nombre = nombreDe(t);
    elegidos = elegidos.includes(nombre) ? elegidos.filter(m => m !== nombre) : [...elegidos, nombre];
    pintarModulos();
  }));
  $('button.enlace-secundario', acciones).addEventListener('click', () => { elegidos = []; pintarModulos(); });

  // ---------- Envío a Sofía (CRM + aviso por correo) ----------
  const esLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.protocol === 'file:';
  // Parámetros de campaña del link (?utm_source=…&utm_campaign=…)
  const utm = new URLSearchParams(location.search);
  const recorta = (v, max) => (v ? String(v).slice(0, max) : null);
  // Página desde la que llegó (otro sitio); una recarga o un link interno no cuentan
  const referrer = (() => {
    try { return document.referrer && new URL(document.referrer).origin !== location.origin ? document.referrer : null; }
    catch { return null; }
  })();

  // Lo que recibe Sofía (POST /api/public/landing-leads/{sitio}). Con esto arma el
  // registro del CRM: fuente = utm_source en mayúsculas (sin utm: "DIRECTO"), campana = utm_campaign;
  // la actividad y los módulos van en mensaje_inicial.
  // Sus límites: nombre 100, correo 150, empresa 150, teléfono 30 (los maxlength del formulario).
  const armarSolicitud = () => {
    const valor = campo => (form.elements[campo]?.value || '').trim();
    return {
      name: valor('nombre'),
      email: valor('correo'),
      phone: recorta(valor('telefono'), 30),      // hoy no se pide; si se agrega <input name="telefono">, viaja solo
      company: valor('empresa'),
      suppliers: valor('actividad'),              // PLD: aquí va la actividad vulnerable elegida
      modules: elegidos,
      consent: form.elements.contacto.checked,
      website: valor('website'),                  // trampa para bots
      utmSource: recorta(utm.get('utm_source'), 200),
      utmMedium: recorta(utm.get('utm_medium'), 200),
      utmCampaign: recorta(utm.get('utm_campaign'), 200),
      utmContent: recorta(utm.get('utm_content'), 200),
      utmTerm: recorta(utm.get('utm_term'), 200),
      referrer: recorta(referrer, 1000),
      pageUrl: recorta(location.href, 1000)
    };
  };

  // Registra la solicitud y devuelve el folio del CRM (null si no hubo)
  const registrar = async solicitud => {
    const url = esLocal ? SOFIA.endpointLocal : SOFIA.endpoint;
    if (!url && esLocal) {
      console.info('[solicitud] Envío SIMULADO. Esto se mandaría a Sofía:', solicitud);
      await new Promise(listo => setTimeout(listo, 600));
      return null;
    }
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(solicitud),
      signal: AbortSignal.timeout?.(SOFIA.espera)
    });
    if (!res.ok) throw Object.assign(new Error(`${new URL(url).host} respondió ${res.status}`), { status: res.status });
    const { folio } = await res.json().catch(() => ({}));
    return folio ?? null;
  };

  const avisar = (texto, campo) => {
    const error = $('.error', form);
    error.textContent = texto;
    error.hidden = !texto;
    if (campo) form.elements[campo].focus();
  };

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (botonEnviar.disabled) return;
    const solicitud = armarSolicitud();
    if (solicitud.website) return;                // trampa para bots

    // El navegador ya revisó los campos obligatorios; aquí, lo que se le escapa
    const corto = [['nombre', solicitud.name], ['empresa', solicitud.company]].find(([, v]) => v.length < 2);
    if (corto) return avisar('Revisa que todos los campos estén completos.', corto[0]);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(solicitud.email)) return avisar('Escribe un correo electrónico válido.', 'correo');

    avisar('');
    botonEnviar.disabled = true;
    botonEnviar.textContent = 'Registrando solicitud…';
    try {
      const folio = await registrar(solicitud);
      $('[data-correo]', enviado).textContent = solicitud.email;
      $('.folio', enviado).hidden = folio == null;
      $('.folio strong', enviado).textContent = folio ?? '';
      form.reset();
      elegidos = [];
      pintarModulos();
      mostrarEnviado(true);
      demo.focus({ preventScroll: true });
      demo.scrollIntoView({ block: 'nearest' });
    } catch (err) {
      console.error('[solicitud]', err);
      avisar(err.status === 400
        ? 'Revisa el correo y los datos de tu empresa.'
        : 'No pudimos confirmar el registro. Tus datos siguen aquí para que vuelvas a intentarlo.');
    } finally {
      botonEnviar.disabled = false;
      botonEnviar.textContent = textoEnviar;
    }
  });

  // ---------- Umbrales: los datos de cada actividad están en su <option> ----------
  const consulta = $('#consulta');
  const ficha = $('.giro-ficha');
  const unidades = $$('[data-unidad]', ficha);
  const UMA = Number($('[data-uma]').dataset.uma);
  const pesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
  const numero = new Intl.NumberFormat('es-MX');
  let unidad = 'MXN';

  const esMonto = v => !Number.isNaN(Number(v));  // si no, es texto: "Siempre", "Según el acto"…
  const monto = v => {
    if (!esMonto(v)) return v;
    return unidad === 'MXN' ? pesos.format(v * UMA) : `${numero.format(v)} UMA`;
  };
  const pintarGiro = () => {
    const giro = consulta.selectedOptions[0];
    const { fraccion, icono, identificar, avisar: aviso, comision, estricto, detalle } = giro.dataset;
    const cifra = (cual, valor, desde) => {
      const caja = $(`[data-cifra="${cual}"]`, ficha);
      $('span', caja).textContent = esMonto(valor) ? desde : '';
      $('b', caja).textContent = monto(valor);
    };
    $('.tipo-art use', ficha).setAttribute('href', `#i-${icono}`);
    $('[data-giro="fraccion"]', ficha).textContent = fraccion;
    $('[data-giro="nombre"]', ficha).textContent = giro.textContent;
    $('[data-giro="detalle"]', ficha).textContent = detalle;
    cifra('identificar', identificar, estricto === undefined ? 'A partir de' : 'Por encima de');
    cifra('avisar', aviso, 'A partir de');
    const extra = $('[data-cifra="avisar"] small', ficha);
    extra.hidden = !comision;
    extra.textContent = comision ? `O una comisión desde ${monto(comision)}` : '';
    unidades.forEach(b => b.setAttribute('aria-pressed', b.dataset.unidad === unidad));
  };
  consulta.addEventListener('change', pintarGiro);
  unidades.forEach(b => b.addEventListener('click', () => { unidad = b.dataset.unidad; pintarGiro(); }));
  // "Quiero una demo para esta actividad": la deja elegida en el formulario
  $('.demo-giro').addEventListener('click', () => {
    form.elements.actividad.value = consulta.selectedOptions[0].dataset.demo;
  });

  // ---------- Botones que muestran un panel y ocultan los demás ----------
  const alternar = (botones, paneles, marcar) => botones.forEach((boton, i) => boton.addEventListener('click', () => {
    botones.forEach((b, j) => marcar(b, i === j));
    paneles.forEach((p, j) => { p.hidden = i !== j; });
  }));
  // Caso práctico: siempre hay un paso abierto, con su ficha al lado
  alternar($$('.etapa button'), $$('[data-muestra]'), (boton, abierto) => {
    boton.setAttribute('aria-expanded', abierto);
    boton.setAttribute('aria-disabled', abierto);
    document.getElementById(boton.getAttribute('aria-controls')).hidden = !abierto;
  });
  // Controles y evidencias por área
  alternar($$('.areas button'), $$('.area-activa'), (boton, activo) => boton.setAttribute('aria-pressed', activo));

  // ---------- Preguntas frecuentes: por tema y con búsqueda ----------
  const faq = $('#preguntas');
  const buscador = $('[type="search"]', faq);
  const borrar = $('.faq-busqueda button', faq);
  const temas = $$('.faq-temas button', faq);
  const tituloFaq = $('.faq-grupo h2', faq);
  const preguntas = $$('details', faq);
  const lista = $('.faq-lista', faq);
  const clave = preguntas.filter(p => p.dataset.clave).sort((a, b) => a.dataset.clave - b.dataset.clave);
  // Sin acentos, signos ni mayúsculas
  const simple = t => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const indice = new Map(preguntas.map(p => [p, simple(`${p.textContent} ${temas[p.dataset.tema].textContent}`)]));
  let tema = 0;                                   // 0 = preguntas clave
  let vista = '';

  const pintarPreguntas = () => {
    const palabras = simple(buscador.value).split(' ').filter(Boolean);
    const buscando = palabras.length > 0;
    const visibles = buscando ? preguntas.filter(p => palabras.every(w => indice.get(p).includes(w)))
      : tema === 0 ? clave
      : preguntas.filter(p => Number(p.dataset.tema) === tema);

    // Al cambiar de vista se cierran las abiertas; las preguntas clave llevan su propio orden
    const nueva = buscando ? 'busqueda' : `tema-${tema}`;
    if (nueva !== vista) {
      vista = nueva;
      preguntas.forEach(p => { p.open = false; });
      lista.append(...preguntas);
      if (nueva === 'tema-0') lista.prepend(...clave);
    }
    preguntas.forEach(p => { p.hidden = !visibles.includes(p); });
    temas.forEach((b, i) => b.setAttribute('aria-pressed', i === tema && !buscando));
    tituloFaq.textContent = !buscando ? temas[tema].textContent
      : visibles.length === 1 ? '1 resultado' : `${visibles.length} resultados`;
    lista.hidden = !visibles.length;
    $('.faq-vacia', faq).hidden = visibles.length > 0;
    borrar.hidden = !buscador.value;
  };
  const limpiarBusqueda = () => { buscador.value = ''; pintarPreguntas(); };
  buscador.addEventListener('input', pintarPreguntas);
  borrar.addEventListener('click', () => { limpiarBusqueda(); buscador.focus(); });
  $('.faq-vacia button', faq).addEventListener('click', () => { limpiarBusqueda(); buscador.focus(); });
  temas.forEach((b, i) => b.addEventListener('click', () => { tema = i; limpiarBusqueda(); }));

  // ---------- "Revisar mi preparación": lista en un diálogo; nada se envía ni se guarda ----------
  const revision = $('.cierre dialog');
  const puntos = $$('[type="checkbox"]', revision);
  const enLista = new Intl.ListFormat('es-MX', { type: 'conjunction' });
  const pintarSaldo = () => {
    const faltan = puntos.filter(p => !p.checked).map(p => $('b', p.parentElement).textContent.toLowerCase());
    const marcadas = puntos.length - faltan.length;
    $('.saldo b', revision).textContent = `${marcadas} de ${puntos.length} áreas marcadas`;
    $('.saldo p', revision).textContent = !faltan.length ? 'Ya tienes una base para revisar las evidencias y excepciones con tu asesor.'
      : !marcadas ? 'Al marcar un área verás cuáles te quedan por revisar.'
      : `Revisa ${enLista.format(faltan)}.`;
  };
  $('.cierre .revision').addEventListener('click', () => revision.showModal());
  $('.cerrar', revision).addEventListener('click', () => revision.close());
  $('a[href="#demo"]', revision).addEventListener('click', () => revision.close());
  $('.fin-revision button', revision).addEventListener('click', () => {
    puntos.forEach(p => { p.checked = false; });
    pintarSaldo();
  });
  puntos.forEach(p => p.addEventListener('change', pintarSaldo));
  // Cerrar al tocar fuera: lo hace closedby="any"; esto es para navegadores que aún no lo tienen (Safari)
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    revision.addEventListener('click', e => {
      if (e.target !== revision) return;
      const r = revision.getBoundingClientRect();
      const dentro = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!dentro) revision.close();
    });
  }

  // El navegador puede restaurar lo escrito al volver a la página: se pinta según lo que haya
  pintarGiro();
  pintarPreguntas();
  pintarSaldo();
})();
