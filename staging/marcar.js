/* Marca por enlace: la abre el botón de Clara en WhatsApp. Selfie en vivo + ubicación actual → una sola marca.
   La hora y la validación las pone el servidor. El enlace va después de #: no llega a los registros del sitio. */
"use strict";
(() => {
  const API = "https://yunevkubrndtccgocwfg.supabase.co/functions/v1/captura-marca";
  const $ = (id) => document.getElementById(id);
  const token = location.hash.slice(1);
  let tipo = "entrada", stream = null, foto = null, ocupada = false, alReintentar = null;

  function mostrar(id) {
    document.querySelectorAll(".pantalla").forEach((p) => { p.hidden = p.id !== id; p.removeAttribute("data-entrando"); });
    void $(id).offsetWidth;
    $(id).setAttribute("data-entrando", "");
    scrollTo(0, 0);
    if (id !== "p-camara") apagar();
  }
  const esperar = (t) => { $("e-texto").textContent = t; mostrar("p-espera"); };
  function apagar() { stream?.getTracks().forEach((t) => t.stop()); stream = null; $("k-video").srcObject = null; }
  function problema(titulo, texto, reintentar, permiso) {
    $("x-titulo").textContent = titulo; $("x-texto").textContent = texto;
    alReintentar = reintentar || null;
    $("x-reintentar").hidden = !reintentar; $("x-copiar").hidden = !permiso;
    mostrar("p-problema");
  }

  async function pedir(accion, datos = {}) {
    const f = new FormData();
    f.append("accion", accion); f.append("token", token);
    for (const [k, v] of Object.entries(datos)) if (v != null) f.append(k, v);
    const corte = new AbortController(), reloj = setTimeout(() => corte.abort(), 40000);
    try { return await (await fetch(API, { method: "POST", body: f, signal: corte.signal, credentials: "omit" })).json(); }
    catch { return { resultado: "sin_red" }; }
    finally { clearTimeout(reloj); }
  }
  function fallo(r, reintentar) {
    if (r.resultado === "enlace_vencido") return problema("Este enlace ya no sirve", "Venció o pediste uno más nuevo. Vuelve al chat y pídele otro a Clara.");
    if (r.resultado === "enlace_usado") return problema("Este enlace ya se usó", "Revisa el chat: ahí está la confirmación de tu marca. Si no la ves, escríbele \"Mi jornada\" a Clara.");
    if (r.resultado === "sin_red") return problema("No hay conexión", "Todavía no sabemos si tu marca se guardó. Revisa los datos o el wifi e intenta de nuevo; no se registra dos veces.", reintentar);
    if (["jornada_abierta", "sin_jornada_abierta", "salida_antes_de_entrada", "sin_empleada"].includes(r.codigo)) return problema("No se registró la marca", r.mensaje);
    if (r.codigo === "selfie_requerida") { foto = null; reintentar = abrirCamara; }
    problema("No se pudo registrar", r.mensaje || "Algo falló de nuestro lado. Intenta de nuevo.", reintentar);
  }

  /* Ubicación: se lee en continuo desde que se abre la cámara y se usa la mejor del último minuto.
     Dos fuentes a la vez: la precisa (GPS) y la rápida (wifi/antenas), que responde aunque el GPS tarde bajo techo. */
  let gps = null;
  function pararGPS() { if (gps?.id != null) navigator.geolocation.clearWatch(gps.id); gps = null; }
  function empezarGPS() {
    pararGPS();
    const g = gps = { mejor: null, negado: false, id: null };
    if (!("geolocation" in navigator)) { g.negado = true; return; }
    const anotar = (p) => {
      const c = p.coords;
      if (![c.latitude, c.longitude, c.accuracy].every(Number.isFinite)) return;
      if (!g.mejor || c.accuracy <= g.mejor.accuracy || Date.now() - g.mejor.t > 30000) {
        g.mejor = { latitude: c.latitude, longitude: c.longitude, accuracy: c.accuracy, t: Date.now() };
      }
    };
    const error = (e) => {
      if (e.code !== 1) return;                                 // las demás fallas se resuelven con el tope de espera
      g.negado = true;
      if (gps === g && !$("p-camara").hidden) sinPermisoGPS(abrirCamara);
    };
    g.id = navigator.geolocation.watchPosition(anotar, error, { enableHighAccuracy: true, maximumAge: 0 });
    navigator.geolocation.getCurrentPosition(anotar, error, { enableHighAccuracy: false, maximumAge: 30000, timeout: 10000 });
  }
  async function ubicar() {
    if (!gps || gps.negado) empezarGPS();
    const g = gps, t0 = Date.now();
    for (;;) {
      const espera = Date.now() - t0;
      if (g.negado) return { error: 1 };
      const m = g.mejor && Date.now() - g.mejor.t < 60000 ? g.mejor : null;
      if (m && (m.accuracy <= 30 || (m.accuracy <= 100 && espera > 1500) || espera > 7000)) return m;
      if (g.mejor && !m) { empezarGPS(); return ubicar(); }  // se quedó mucho rato en la cámara
      if (espera > 12000) { pararGPS(); return { error: 2 }; }
      await new Promise((ok) => setTimeout(ok, 100));
    }
  }
  const sinPermisoGPS = (reintentar) => problema("Falta permitir la ubicación",
    "Sin ella no se puede registrar. Toca \"Intentar de nuevo\" y elige Permitir. Si no te pregunta, activa la ubicación en los ajustes del celular, también para WhatsApp.", reintentar, true);

  async function abrirCamara() {
    if (ocupada) return;
    ocupada = true; $("i-abrir").setAttribute("aria-busy", "true");
    empezarGPS();                                              // los dos permisos se piden en el mismo toque (iOS)
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("sin_camara");
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
      mostrar("p-camara");                                      // sin esperar el GPS: puede tardar varios segundos
      if (gps?.negado) return sinPermisoGPS(abrirCamara);
      $("k-video").srcObject = stream;
      await $("k-video").play().catch(() => {});
    } catch {
      problema("Falta permitir la cámara", "Toca \"Intentar de nuevo\" y elige Permitir. Si no te pregunta, activa la cámara para WhatsApp en los ajustes del celular.", abrirCamara, true);
    } finally { ocupada = false; $("i-abrir").removeAttribute("aria-busy"); }
  }

  async function disparar() {
    const v = $("k-video");
    if (ocupada || !v.videoWidth) return;
    ocupada = true;
    const k = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement("canvas");
    c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
    c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
    foto = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.72));
    ocupada = false;
    registrar();
  }

  async function registrar(motivo) {
    if (ocupada) return;
    ocupada = true;
    try {
      let datos = { motivo };
      if (!motivo) {
        esperar("Tomando tu ubicación…");
        const g = await ubicar();
        if (g.error === 1) return sinPermisoGPS(() => registrar());
        if (g.error) return problema("No encontramos tu ubicación", "Acércate a una ventana o a la puerta e intenta de nuevo. No tienes que repetir la selfie.", () => registrar());
        datos = { foto, lat: g.latitude, lng: g.longitude, precision: g.accuracy };
      }
      esperar("Registrando…");
      const r = await pedir("marcar", datos);
      if (r.resultado === "motivo_requerido") return mostrar("p-motivo");
      if (r.resultado !== "ok") return fallo(r, () => registrar(motivo));
      foto = null; pararGPS();
      $("l-titulo").textContent = r.tipo === "entrada" ? "Entrada registrada" : "Salida registrada";
      $("l-hora").textContent = new Date(r.registrada_en).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" });
      $("l-centro").textContent = r.centro || "";
      $("l-sello").dataset.estado = r.validacion === "verde" ? "verde" : "amarillo";
      $("l-revision").textContent = r.revision || ""; $("l-revision").hidden = !r.revision;
      mostrar("p-listo");
    } finally { ocupada = false; }
  }

  async function empezar() {
    if (!/^[0-9a-f]{48}$/.test(token)) return fallo({ resultado: "enlace_vencido" });
    esperar("Abriendo…");
    const r = await pedir("ver");
    if (r.resultado === "sin_red") return problema("No hay conexión", "Revisa los datos o el wifi e intenta de nuevo.", empezar);
    if (r.resultado !== "ok") return fallo(r, empezar);
    tipo = r.tipo;
    $("i-titulo").textContent = `Hola, ${r.nombre}. Vamos a registrar tu ${tipo}`;
    $("k-nota").textContent = `Al tomarla se registra tu ${tipo}`;
    document.title = `Marcar ${tipo} · Action Clean`;
    mostrar(r.falta_motivo ? "p-motivo" : "p-inicio");
  }

  $("i-abrir").addEventListener("click", abrirCamara);
  $("k-disparar").addEventListener("click", disparar);
  $("m-enviar").addEventListener("click", () => {
    const t = $("m-texto").value.trim();
    $("m-error").hidden = !!t;
    if (t) registrar(t); else $("m-texto").focus();
  });
  $("x-reintentar").addEventListener("click", () => alReintentar?.());
  $("x-copiar").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(location.href); $("x-copiar").textContent = "Copiado: pégalo en Chrome o Safari"; }
    catch { $("x-copiar").textContent = "No se pudo copiar"; }
  });
  addEventListener("pagehide", () => { apagar(); pararGPS(); });
  // Android conserva la página abierta: si llega otro enlace en la misma pestaña, se empieza de cero.
  addEventListener("hashchange", () => location.reload());
  empezar();
})();
