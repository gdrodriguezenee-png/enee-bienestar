/* ============================================================================
   PORTAL DBS — guard.js  (v3)

   Los usuarios viven en la hoja de Google "Portal DBS", que solo toca el Apps
   Script propio del portal (Codigo.gs). Ese servidor revisa la contrasena y
   nunca la devuelve; al ingresar entrega una sesion que se usa en cada accion.

   USO EN UN HTML PROTEGIDO — una linea dentro del <head>:
       <script src="guard.js"></script>
       <script src="guard.js" data-barra="no"></script>   (sin barra superior)
   ========================================================================== */
(function (global) {
  'use strict';

  /* ==========================================================================
     1. CONFIGURACION
     ========================================================================== */
  var CONFIG = {
    // Apps Script propio del portal (direccion que termina en /exec)
    scriptUrl:      'https://script.google.com/macros/s/AKfycbxfAfQH19Xhhx20Keu1mK75zB27kAErPMpfGyz9IctuzTt_GwpWHu_rDk4ePLDpIbuk/exec',
    claveToken:     'dbs_token',
    loginPage:      'index.html',
    claveSesion:    'dbs_sesion',
    claveCache:     'dbs_usuarios_cache',
    clavePase:      'dbs_pase',      // pase de un solo uso que da el portal al abrir un modulo
    claveSSO:       'enee_sso_v1',   // convencion que ya leen Financiamiento y Constancias
    semilla:        'ENEE-DBS-2026-CAMBIA-ESTO',
    duracionMin:    480,   // 8 h
    inactividadMin: 60,    // 1 h sin actividad
    cacheMin:       10     // refrescar usuarios cada 10 min
  };

  /* ==========================================================================
     2. CATALOGO DE MODULOS
     'clave' es el identificador corto que se guarda en la hoja.
     'app'   es la etiqueta de contrasena propia (solo si esa app tiene la suya).
     ========================================================================== */
  var ARCHIVOS = [
    { clave: 'cdd',  archivo: 'Control_de_Documentos_DBS.html',
      titulo: 'Control de Documentos',
      desc:   'Registro de memorandos, oficios, dictámenes, circulares y cirugías.',
      icon: '📋', color: '#003366', colorOsc: '#7db0e6', grupo: 'Control' },

    { clave: 'noro', archivo: 'Control_de_Documentos_DBS_Noroccidente.html',
      titulo: 'Control de Documentos Noroccidente',
      desc:   'Documentos de Bienestar Social de la región Noroccidental.',
      icon: '🗂️', color: '#2f5d8a', colorOsc: '#8db9e4', grupo: 'Control' },

    { clave: 'corr', archivo: 'Correspondencia_Bienestar_Social_ENEE.html',
      titulo: 'Correspondencia',
      desc:   'Entrada y salida de correspondencia de Bienestar Social.',
      icon: '📨', color: '#1a6b3a', colorOsc: '#5fc78c', grupo: 'Control', app: 'corr' },

    { clave: 'pago', archivo: 'Solicitudes_Pago_DBS.html',
      titulo: 'Solicitudes de Pago',
      desc:   'Control de solicitudes de pago (todos los años).',
      icon: '💰', color: '#7a3a00', colorOsc: '#d9a35e', grupo: 'Control', app: 'pago', backend: true },

    { clave: 'fin',  archivo: 'Financiamiento_Cuotas_DBS.html',
      titulo: 'Financiamiento de Cuotas',
      desc:   'Cálculo y seguimiento de financiamientos y cuotas.',
      icon: '📊', color: '#006680', colorOsc: '#54b8d1', grupo: 'Control' },

    { clave: 'memo', archivo: 'Generador_Memorandums_DBS.html',
      titulo: 'Generador de Memorándums',
      desc:   'Redacción e impresión de memorándums con formato oficial.',
      icon: '📝', color: '#5a0080', colorOsc: '#bb92db', grupo: 'Generadores', app: 'memo', backend: true },

    { clave: 'cons', archivo: 'Generador_Constancias_ENEE_v5_3.html',
      titulo: 'Generador de Constancias',
      desc:   'Emisión de constancias de empleado (v5.3).',
      icon: '📄', color: '#1a7a44', colorOsc: '#63cb90', grupo: 'Generadores', app: 'cons' },

    { clave: 'c40',  archivo: 'Generador_Clausula40_DBS.html',
      titulo: 'Generador Cláusula 40',
      desc:   'Documentos y cálculos asociados a la Cláusula 40.',
      icon: '⚖️', color: '#990022', colorOsc: '#ec7285', grupo: 'Generadores', app: 'c40' },

    { clave: 'c44',  archivo: 'Generador_Clausula44_DBS.html',
      titulo: 'Generador Cláusula 44',
      desc:   'Memorandos de transporte de trabajadores (Cláusula 44).',
      icon: '🚌', color: '#00557a', colorOsc: '#5fc0e0', grupo: 'Generadores', app: 'c44' }
  ];

  var TODAS_CLAVES = ARCHIVOS.map(function (a) { return a.clave; });

  /* ==========================================================================
     3. USUARIOS
     El administrador recibe la lista; los demas, solo sus propios datos.
     ========================================================================== */
  var USUARIOS = [];      // lista viva
  var origenDatos = '';   // 'sheet' | 'cache' | ''
  var LLAVE = '';         // llave de la agenda personal; la entrega el servidor

  /* ==========================================================================
     4. UTILIDADES
     ========================================================================== */
  function almacen() { try { return global.localStorage; } catch (e) { return null; } }

  var CLAVE_TEMA = 'dbs_tema';

  function tema() {
    var a = almacen();
    try {
      var t = a && a.getItem(CLAVE_TEMA);
      if (t === 'claro' || t === 'oscuro') return t;
    } catch (e) {}
    // Sin preferencia guardada: seguimos la del sistema.
    try {
      if (global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches) return 'oscuro';
    } catch (e) {}
    return 'claro';
  }

  function setTema(t) {
    var a = almacen();
    try { if (a) a.setItem(CLAVE_TEMA, t === 'oscuro' ? 'oscuro' : 'claro'); } catch (e) {}
    try { document.documentElement.setAttribute('data-tema', t); } catch (e) {}
  }
  function ahora() { return Date.now(); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function iniciales(nombre) {
    var p = String(nombre || '?').trim().split(/\s+/);
    return ((p[0] || '')[0] || '?').toUpperCase() + ((p[1] || '')[0] || '').toUpperCase();
  }

  function archivoActual() {
    var p = location.pathname.split('/').pop() || '';
    try { p = decodeURIComponent(p); } catch (e) {}
    return p || CONFIG.loginPage;
  }

  function esLogin() {
    return archivoActual().toLowerCase() === CONFIG.loginPage.toLowerCase();
  }

  function metaArchivo(nombre) {
    var k = String(nombre || '').toLowerCase();
    for (var i = 0; i < ARCHIVOS.length; i++) {
      if (ARCHIVOS[i].archivo.toLowerCase() === k || ARCHIVOS[i].clave === k) return ARCHIVOS[i];
    }
    return { clave:'?', archivo:nombre, titulo:nombre, desc:'', icon:'📁', color:'#003366', grupo:'Otros' };
  }

  // Firma corta (djb2). Detecta manipulacion casual del localStorage; no es criptografia.
  function firma(txt) {
    var h = 5381, s = txt + '|' + CONFIG.semilla;
    for (var i = 0; i < s.length; i++) { h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; }
    return h.toString(36);
  }

  /* ==========================================================================
     5. CONEXION CON EL APPS SCRIPT DEL PORTAL
     Va por POST: la contrasena no queda en ninguna direccion ni historial.
     ========================================================================== */
  function leerToken() { var a = almacen(); return (a && a.getItem(CONFIG.claveToken)) || ''; }

  // cb(err, respuesta)
  function api(accion, datos, cb) {
    if (CONFIG.scriptUrl.indexOf('http') !== 0) { cb(new Error('Falta conectar el portal con su Apps Script')); return; }
    var token = leerToken(), cuerpo = { accion: accion, token: token }, k, res = null, err = null;
    for (k in datos) cuerpo[k] = datos[k];
    var corte = new AbortController(), reloj = setTimeout(function () { corte.abort(); }, 30000);
    fetch(CONFIG.scriptUrl, { method: 'POST', body: JSON.stringify(cuerpo), signal: corte.signal, credentials: 'omit',
                              headers: { 'Content-Type': 'text/plain;charset=utf-8' } })
      .then(function (r) { return r.json(); })
      .then(function (r) { res = r; }, function () { err = new Error('Sin conexión con el servidor'); err.red = true; })
      .then(function () {
        clearTimeout(reloj);
        if (res && !res.ok) err = new Error(res.error || 'El servidor rechazó la acción');
        // El servidor ya no reconoce la sesion (vencio, cambio la clave o se elimino el usuario).
        if (res && res.codigo === 'sesion' && token === leerToken() && leerSesion()) { salir('expirada'); return; }
        cb(err, res);
      });
  }

  /* ==========================================================================
     7. CARGA Y GUARDADO DE USUARIOS
     ========================================================================== */
  // La copia local NO lleva contrasenas: en una PC compartida quedarian las de todos.
  function guardarCache(lista, ts) {
    var a = almacen(); if (!a) return;
    var limpia = lista.map(function (u) {
      return { id: u.id, nombre: u.nombre, rol: u.rol, protegido: u.protegido, tabs: u.tabs, permisos: u.permisos };
    });
    try { a.setItem(CONFIG.claveCache, JSON.stringify({ ts: ts || ahora(), lista: limpia })); } catch (e) {}
  }

  function leerCache() {
    var a = almacen(); if (!a) return null;
    try {
      var c = JSON.parse(a.getItem(CONFIG.claveCache) || 'null');
      return (c && c.lista && c.lista.length) ? c : null;
    } catch (e) { return null; }
  }

  function leerSSO() {
    try { return JSON.parse(almacen().getItem(CONFIG.claveSSO) || 'null'); } catch (e) { return null; }
  }

  // Arranque sincrono: con la copia local las paginas abren sin esperar.
  (function arrancar() {
    var c = leerCache(), sso = leerSSO();
    if (!c) return;
    guardarCache(c.lista, c.ts);                // limpia las copias viejas, que si llevaban contrasenas
    USUARIOS = c.lista.map(function (u) {       // solo se conoce la clave de quien tiene la sesion abierta
      var yo = !!sso && String(u.id).toLowerCase() === sso.id;
      u.pass = yo ? String(sso.pass || '') : ''; u.claves = (yo && sso.claves) || {};
      return u;
    });
    origenDatos = 'cache';
  })();

  // Toma lo que respondio el servidor. 'pass' solo llega al ingresar o al cambiarla.
  function aplicar(r, pass) {
    var sso = leerSSO(), mio = String(r.yo.id).toLowerCase();
    if (pass == null) pass = sso && sso.id === mio ? String(sso.pass || '') : '';
    USUARIOS = (r.usuarios || [r.yo]).map(function (u) {
      u.pass = String(u.id).toLowerCase() === mio ? pass : '';
      u.claves = u.claves || {};
      return u;
    });
    LLAVE = r.yo.llave || ''; origenDatos = 'sheet';
    guardarCache(USUARIOS);
    publicarSSO(buscarUsuario(r.yo.id));
  }

  // Refresco desde el servidor. cb(err, origen)
  var turno = 0, aplicado = 0;
  function pedir(accion, datos, cb, pass) {
    var mio = ++turno, token = leerToken();
    api(accion, datos, function (err, r) {
      // Una respuesta atrasada, o de una sesion ya cerrada, no pisa a una mas nueva.
      if (!err && mio > aplicado && token === leerToken()) { aplicado = mio; aplicar(r, pass); }
      if (cb) cb(err, origenDatos);
    });
  }
  function cargarUsuarios(cb) {
    if (!leerToken()) { if (cb) cb(new Error('Sin sesión'), origenDatos); return; }
    pedir('perfil', {}, cb);
  }

  /* Cada accion cambia solo a esa persona, y la valida el servidor. */
  function guardarUsuario(original, datos, cb) {
    var s = leerSesion();
    pedir('guardarUsuario', { original: original, datos: datos }, cb, s && original === s.id && datos.clave ? datos.clave : null);
  }
  function eliminarUsuario(id, cb) { pedir('eliminarUsuario', { id: id }, cb); }
  function cambiarClave(actual, nueva, cb) { pedir('cambiarClave', { actual: actual, nueva: nueva }, cb, nueva); }

  // Devuelve el problema, o ''.
  function claveInvalida(p) {
    p = String(p || '');
    if (p.length < 6) return 'La contraseña debe tener al menos 6 caracteres.';
    if (!/[a-zA-Z\u00C0-\u024F]/.test(p)) return 'La contraseña debe llevar al menos una letra.';
    if (p !== p.trim()) return 'La contraseña no puede llevar espacios al inicio o al final.';
    return '';
  }

  function buscarUsuario(id) {
    var k = String(id || '').trim().toLowerCase();
    for (var i = 0; i < USUARIOS.length; i++) {
      if (String(USUARIOS[i].id).toLowerCase() === k) return USUARIOS[i];
    }
    return null;
  }

  /* ==========================================================================
     8. SESION
     ========================================================================== */
  function guardarSesion(ses) {
    var a = almacen(); if (!a) return;
    var d = { id:ses.id, nombre:ses.nombre, rol:ses.rol, inicio:ses.inicio, exp:ses.exp, ult:ses.ult };
    a.setItem(CONFIG.claveSesion, JSON.stringify({ d: d, f: firma(JSON.stringify(d)) }));
  }

  // Publica la sesion para que las apps entren solas (convencion enee_sso_v1).
  function publicarSSO(u) {
    var a = almacen(); if (!a) return;
    try {
      a.setItem(CONFIG.claveSSO, JSON.stringify({
        id: String(u.id).toLowerCase(),
        nombre: u.nombre || u.id,
        rol: u.rol === 'admin' ? 'admin' : 'usuario',
        pass: u.pass || '',        // contrasena general del portal
        claves: u.claves || {},    // contrasenas por app cuando difieren
        ts: ahora()
      }));
    } catch (e) {}
  }

  function borrarSSO() {
    var a = almacen(); if (!a) return;
    try { a.removeItem(CONFIG.claveSSO); } catch (e) {}
  }

  function leerSesion() {
    var a = almacen(); if (!a) return null;
    var crudo = a.getItem(CONFIG.claveSesion);
    if (!crudo) return null;
    if (!leerToken()) { a.removeItem(CONFIG.claveSesion); borrarSSO(); return null; }   // sesion del portal anterior

    var caja;
    try { caja = JSON.parse(crudo); } catch (e) { a.removeItem(CONFIG.claveSesion); return null; }
    if (!caja || !caja.d || !caja.f) { a.removeItem(CONFIG.claveSesion); return null; }
    if (firma(JSON.stringify(caja.d)) !== caja.f) { a.removeItem(CONFIG.claveSesion); return null; }

    var s = caja.d, t = ahora();
    if (t > s.exp) { a.removeItem(CONFIG.claveSesion); borrarSSO(); return null; }
    if (t - s.ult > CONFIG.inactividadMin * 60000) { a.removeItem(CONFIG.claveSesion); borrarSSO(); return null; }

    var u = buscarUsuario(s.id);
    if (!u) { a.removeItem(CONFIG.claveSesion); borrarSSO(); return null; }

    // Permisos, rol y nombre SIEMPRE se releen de la lista viva.
    s.permisos = u.permisos; s.rol = u.rol; s.nombre = u.nombre; s.claves = u.claves;
    return s;
  }

  function tocar() { var s = leerSesion(); if (s) { s.ult = ahora(); guardarSesion(s); } }

  // La contrasena la revisa el servidor. cb(resultado)
  function login(id, pass, cb) {
    api('login', { usuario: id, clave: pass }, function (err, r) {
      if (err) { cb({ ok:false, msg: err.red ? 'No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.' : err.message + '.' }); return; }
      almacen().setItem(CONFIG.claveToken, r.token);
      aplicado = ++turno; aplicar(r, String(pass));
      var u = buscarUsuario(r.yo.id), t = ahora();
      var ses = { id:u.id, nombre:u.nombre, rol:u.rol, permisos:u.permisos, claves:u.claves,
                  inicio:t, exp:t + CONFIG.duracionMin * 60000, ult:t };
      guardarSesion(ses);
      cb({ ok:true, sesion:ses });
    });
  }

  function salir(motivo) {
    var a = almacen(), token = leerToken();
    if (a) { a.removeItem(CONFIG.claveSesion); a.removeItem(CONFIG.claveToken); a.removeItem(CONFIG.claveCache); }
    borrarSSO();
    if (token && CONFIG.scriptUrl.indexOf('http') === 0) {      // se cierra tambien en el servidor
      try { fetch(CONFIG.scriptUrl, { method:'POST', keepalive:true, credentials:'omit', headers:{ 'Content-Type':'text/plain;charset=utf-8' },
                                      body: JSON.stringify({ accion:'salir', token:token }) }).catch(function () {}); } catch (e) {}
    }
    location.replace(CONFIG.loginPage + (motivo ? '?motivo=' + encodeURIComponent(motivo) : ''));
  }

  /* Cerrar el modulo SIN cerrar la sesion: se cierra esta pestana y el
     usuario queda en la del portal, que sigue conectada. La sesion solo se
     cierra desde el boton SALIR del portal (o cuando vence sola).
     El navegador unicamente deja cerrar las pestanas que abrio el portal;
     si no puede, medio segundo despues volvemos al portal en esta misma
     pestana, que al haber sesion muestra el panel de modulos.
     Las salidas automaticas (sesion vencida, o cerrada desde otra pestana)
     siguen usando salir(): esas si borran la sesion y redirigen. */
  function cerrarModulo() {
    if (esLogin()) return;
    try { if (global.opener && !global.opener.closed) global.opener.focus(); } catch (e) {}
    try { global.close(); } catch (e) {}
    setTimeout(function () { location.replace(CONFIG.loginPage); }, 500);
  }

  /* ==========================================================================
     8b. PASE DEL PORTAL
     Un modulo solo abre si el portal le acaba de dar un pase. El pase sirve
     una vez y dura un minuto; despues la pestana queda autorizada, para que
     F5 siga funcionando.
     ========================================================================== */
  function sesionPestana() { try { return global.sessionStorage; } catch (e) { return null; } }

  function enCatalogo(nombre) { return metaArchivo(nombre).clave !== '?'; }

  function darPase(archivo) {
    var a = almacen(), s = leerSesion(); if (!a || !s) return;
    var d = archivo + '|' + s.id + '|' + ahora();
    a.setItem(CONFIG.clavePase + '_' + archivo, d + '|' + firma(d));   // uno por modulo: se pueden abrir varios seguidos
  }

  function tienePase(archivo, ses) {
    var a = almacen(), p = sesionPestana();
    var marca = archivo + '|' + ses.id + '|' + ses.inicio;
    if (p && p.getItem(CONFIG.clavePase) === marca) return true;
    var x = String((a && a.getItem(CONFIG.clavePase + '_' + archivo)) || '').split('|');
    if (x.length !== 4 || x[0] !== archivo || x[1] !== ses.id) return false;
    if (firma(x.slice(0, 3).join('|')) !== x[3] || ahora() - Number(x[2]) > 60000) return false;
    a.removeItem(CONFIG.clavePase + '_' + archivo);
    if (p) p.setItem(CONFIG.clavePase, marca);
    return true;
  }

  // Quien entro en el portal. Es lo unico que las apps usan para identificar.
  function identidad() {
    var s = leerSesion(); if (!s) return null;
    return { id: String(s.id).toLowerCase(), nombre: s.nombre || s.id, rol: s.rol === 'admin' ? 'admin' : 'usuario' };
  }
  // La clave del portal, solo para la app que la valida en su propio servidor.
  function claveSesion() {
    var s = leerSesion(), u = s && buscarUsuario(s.id);
    return u ? String(u.pass || '') : '';
  }

  /* Fecha de hoy con la hora de esta computadora (aaaa-mm-dd). toISOString()
     usa la hora de Londres: en Honduras, desde las 6 p.m. daba el dia siguiente. */
  function fechaLocal(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  /* ==========================================================================
     9. PERMISOS
     ========================================================================== */
  function puede(ses, ref) {
    if (!ses) return false;
    if (ses.rol === 'admin' || ses.permisos === '*') return true;
    if (!ses.permisos || !ses.permisos.length) return false;
    var meta = metaArchivo(ref);
    return ses.permisos.indexOf(meta.clave) !== -1;
  }

  function permitidos(ses) {
    return ARCHIVOS.filter(function (a) { return puede(ses, a.clave); });
  }

  /* ==========================================================================
     10. INTERFAZ DEL GUARD
     ========================================================================== */
  var ID_OCULTAR = 'guard-ocultar';

  function ocultarPagina() {
    if (document.getElementById(ID_OCULTAR)) return;
    var st = document.createElement('style');
    st.id = ID_OCULTAR; st.textContent = 'html{visibility:hidden!important}';
    (document.head || document.documentElement).appendChild(st);
  }
  function mostrarPagina() {
    var st = document.getElementById(ID_OCULTAR);
    if (st && st.parentNode) st.parentNode.removeChild(st);
  }

  function inyectarCSS() {
    if (document.getElementById('guard-css')) return;
    var st = document.createElement('style'); st.id = 'guard-css';
    st.textContent = [
      '.guard-bar{position:sticky;top:0;z-index:99999;display:flex;align-items:center;gap:12px;',
      ' padding:8px 16px;background:#003366;color:#fff;font-family:Barlow,system-ui,sans-serif;font-size:14px;',
      ' box-shadow:0 2px 10px rgba(0,30,80,.25)}',
      '.guard-bar .gb-logo{width:26px;height:26px;border-radius:6px;background:#f0a500;color:#003366;',
      ' display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;flex:0 0 auto}',
      '.guard-bar .gb-tit{font-weight:600;letter-spacing:.5px;text-transform:uppercase;font-size:14px;',
      ' white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.guard-bar .gb-sp{flex:1 1 auto}',
      '.guard-bar .gb-user{display:flex;align-items:center;gap:7px;background:rgba(255,255,255,.12);',
      ' padding:4px 11px;border-radius:20px;white-space:nowrap}',
      '.guard-bar .gb-av{width:22px;height:22px;border-radius:50%;background:#f0a500;color:#003366;',
      ' display:flex;align-items:center;justify-content:center;font-weight:600;font-size:11px}',
      '.guard-bar button{font-family:inherit;font-weight:600;font-size:12px;letter-spacing:.4px;',
      ' text-transform:uppercase;border:0;border-radius:6px;padding:6px 13px;cursor:pointer}',
      '.guard-bar .gb-back{background:rgba(255,255,255,.16);color:#fff}',
      '.guard-bar .gb-back:hover{background:rgba(255,255,255,.3)}',
      '.guard-bar .gb-out{background:#cc2233;color:#fff}.guard-bar .gb-out:hover{background:#e33646}',
      '@media(max-width:640px){.guard-bar .gb-tit,.guard-bar .gb-user span{display:none}}',
      '.guard-403{min-height:100vh;margin:0;display:flex;align-items:center;justify-content:center;',
      ' background:#f0f3f8;font-family:Barlow,system-ui,sans-serif;color:#1a2a3a;padding:24px}',
      '.guard-403 .card{background:#fff;border-radius:14px;padding:38px 34px;max-width:460px;width:100%;',
      ' text-align:center;box-shadow:0 8px 34px rgba(0,30,80,.13);border-top:5px solid #cc2233}',
      '.guard-403 .ico{font-size:46px;line-height:1}',
      '.guard-403 h1{font-size:26px;text-transform:uppercase;letter-spacing:1px;color:#cc2233;margin:14px 0 6px}',
      '.guard-403 p{margin:0 0 8px;color:#55677a;font-size:15px;line-height:1.5}',
      '.guard-403 code{background:#e8f0f8;padding:2px 7px;border-radius:5px;font-size:13px;color:#003366;word-break:break-all}',
      '.guard-403 .acts{display:flex;gap:10px;justify-content:center;margin-top:22px;flex-wrap:wrap}',
      '.guard-403 .acts button{font-family:inherit;font-weight:600;font-size:14px;letter-spacing:.5px;',
      ' text-transform:uppercase;border:0;border-radius:8px;padding:11px 20px;cursor:pointer}',
      '.guard-403 .b1{background:#003366;color:#fff}.guard-403 .b1:hover{background:#005599}',
      '.guard-403 .b2{background:#e8f0f8;color:#003366}.guard-403 .b2:hover{background:#d0e4f7}'
    ].join('');
    (document.head || document.documentElement).appendChild(st);
  }

  function alDom(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  /* Corta la carga del modulo para que su codigo no llegue a ejecutarse. */
  function volverAlPortal(motivo, archivo) {
    try { window.stop(); } catch (e) {}
    location.replace(CONFIG.loginPage + '?motivo=' + motivo + '&next=' + encodeURIComponent(archivo));
  }

  /* Aspecto comun: color del modulo, boton para volver al portal y pantalla de
     espera en lugar de la pantalla de ingreso propia de cada app. */
  function vestirModulo(meta) {
    var raiz = document.documentElement;
    raiz.classList.add('dbs-mod', 'dbs-' + meta.clave);
    raiz.style.setProperty('--mod', meta.color);

    alDom(function () {
      // Los modulos que todavia no se han renovado conservan su barra de siempre.
      if (!document.querySelector('link[href*="dbs-tema.css"]')) {
        var tag = document.querySelector('script[src*="guard.js"]');
        if (!(tag && tag.getAttribute('data-barra') === 'no')) montarBarra(leerSesion() || {}, meta.archivo);
        mostrarPagina();
        return;
      }
      var cab = document.querySelector('.hcontent, header, .topbar');
      if (cab && !document.getElementById('btn-portal')) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'dbs-volver'; b.textContent = 'Portal';
        b.title = 'Volver al portal sin cerrar este módulo';
        b.onclick = irAlPortal;
        cab.insertBefore(b, cab.firstChild);
      }

      var p = document.createElement('div');
      p.className = 'dbs-puerta';
      p.innerHTML = '<div class="dbs-puerta-caja"><div class="dbs-puerta-logo">DBS</div><h1>' + esc(meta.titulo) + '</h1>' +
        '<p>Abriendo con tu usuario del portal</p><i></i><button type="button">Volver al portal</button></div>';
      p.querySelector('button').onclick = function () { location.replace(CONFIG.loginPage); };
      document.body.appendChild(p);
      mostrarPagina();

      var t0 = ahora(), reloj = setInterval(function () {
        if (appAbierta()) { clearInterval(reloj); p.parentNode.removeChild(p); return; }
        var e = document.querySelector('#login-error,#lerror,#l-err,#login-err,#loginError,#l-aviso');
        var txt = e && getComputedStyle(e).display !== 'none' ? e.textContent.trim() : '';
        if (!txt && ahora() - t0 > 30000) txt = 'No se pudo abrir. Revisa tu internet y vuelve a intentarlo.';
        if (txt) { p.classList.add('error'); p.querySelector('p').textContent = txt; }
        else p.classList.remove('error');
      }, 150);
    });
  }

  function appAbierta() {
    var app = document.getElementById('app');
    if (app) return getComputedStyle(app).display !== 'none';
    var l = document.getElementById('loginScreen');
    return !l || l.style.display === 'none';
  }

  function irAlPortal() {
    try { if (global.opener && !global.opener.closed) { global.opener.focus(); return; } } catch (e) {}
    location.href = CONFIG.loginPage;
  }

  function montarBarra(ses, archivo) {
    if (document.querySelector('.guard-bar')) return;
    inyectarCSS();
    var meta = metaArchivo(archivo);
    var bar = document.createElement('div');
    bar.className = 'guard-bar';
    bar.innerHTML =
      '<div class="gb-logo">DBS</div><div class="gb-tit">' + esc(meta.titulo) + '</div>' +
      '<div class="gb-sp"></div>' +
      '<div class="gb-user"><div class="gb-av">' + esc(iniciales(ses.nombre)) + '</div>' +
      '<span>' + esc(ses.nombre) + '</span></div>' +
      '<button class="gb-back" type="button">Panel</button>' +
      '<button class="gb-out" type="button" title="Cierra este módulo. La sesión del portal sigue abierta.">Cerrar</button>';
    // Si esta pestana la abrio el portal, volvemos a esa pestana en vez de
    // reemplazar el modulo: asi se puede trabajar en varios a la vez.
    bar.querySelector('.gb-back').onclick = function () {
      try {
        if (window.opener && !window.opener.closed) { window.opener.focus(); return; }
      } catch (e) {}
      location.href = CONFIG.loginPage;
    };
    bar.querySelector('.gb-out').onclick  = function () { cerrarModulo(); };
    document.body.insertBefore(bar, document.body.firstChild);
  }

  /* ==========================================================================
     11. GUARD AUTOMATICO
     ========================================================================== */
  function proteger() {
    var archivo = archivoActual();
    var ses = leerSesion();

    if (!ses) {
      location.replace(CONFIG.loginPage + '?motivo=expirada&next=' + encodeURIComponent(archivo));
      return;
    }
    if (!puede(ses, archivo)) { volverAlPortal('denegado', archivo); return; }

    if (!tienePase(archivo, ses)) { volverAlPortal('portal', archivo); return; }

    ses.ult = ahora(); guardarSesion(ses);
    vestirModulo(metaArchivo(archivo));

    var ultTocado = 0;
    function actividad() {
      var t = ahora();
      if (t - ultTocado > 60000) { ultTocado = t; tocar(); }
    }
    ['click','keydown','scroll','mousemove'].forEach(function (ev) {
      global.addEventListener(ev, actividad, { passive: true });
    });

    setInterval(function () { if (!leerSesion()) salir('expirada'); }, 30000);
    global.addEventListener('storage', function (e) {
      if (e.key !== CONFIG.claveSesion) return;
      var s = leerSesion();
      if (!s) salir('salida');
      else if (s.id !== ses.id) location.replace(CONFIG.loginPage);   // entro otra persona en esta PC
    });

    // Refresco silencioso de permisos: si el admin le quita un modulo, se entera.
    var c = leerCache();
    if (!c || ahora() - c.ts > CONFIG.cacheMin * 60000) {
      cargarUsuarios(function () {
        var s2 = leerSesion();
        if (!s2) { salir('expirada'); return; }
        if (!puede(s2, archivo)) location.reload();
      });
    }
  }

  if (!esLogin()) { ocultarPagina(); proteger(); }

  /* ==========================================================================
     12. API PUBLICA
     ========================================================================== */
  global.Portal = {
    CONFIG: CONFIG,
    ARCHIVOS: ARCHIVOS,
    TODAS_CLAVES: TODAS_CLAVES,
    usuarios:        function () { return USUARIOS; },
    origen:          function () { return origenDatos; },
    cargarUsuarios:  cargarUsuarios,
    buscarUsuario:   buscarUsuario,
    login:  login,
    salir:  salir,
    cerrarModulo: cerrarModulo,
    sesion: leerSesion,
    tocar: tocar,
    claveInvalida: claveInvalida,
    api: api,
    guardarUsuario: guardarUsuario,
    eliminarUsuario: eliminarUsuario,
    cambiarClave: cambiarClave,
    llaveAgenda: function () { return LLAVE; },
    publicarSSO: publicarSSO,
    identidad: identidad,
    claveSesion: claveSesion,
    darPase: darPase,
    enCatalogo: enCatalogo,
    fechaLocal: fechaLocal,
    puede: puede,
    permitidos: permitidos,
    metaArchivo: metaArchivo,
    archivoActual: archivoActual,
    montarBarra: montarBarra,
    esc: esc,
    iniciales: iniciales,
    tema: tema,
    setTema: setTema
  };

})(window);
