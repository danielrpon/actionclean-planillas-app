// Prueba técnica: ¿el navegador que abre WhatsApp entrega cámara y GPS? Sin red (CSP connect-src 'none') y sin guardar nada.
(() => {
  const $ = (id) => document.getElementById(id);
  const ERR_GPS = { 1: "permiso negado", 2: "sin señal de GPS", 3: "tardó demasiado" };
  let stream = null, gps = null, camara = null;

  const espera = (promesa, ms, texto) => Promise.race([promesa, new Promise((_, no) => setTimeout(() => no(new Error(texto)), ms))]);
  const leerGPS = () => new Promise((si) => {
    if (!("geolocation" in navigator)) return si({ ok: false, t: "este navegador no la ofrece" });
    const t0 = Date.now();
    // Algunos navegadores internos nunca responden: se corta a los 25 s.
    const corte = setTimeout(() => si({ ok: false, t: "el navegador no respondió" }), 25000);
    navigator.geolocation.getCurrentPosition(
      (p) => { clearTimeout(corte); si({ ok: true, t: `precisión de ${Math.round(p.coords.accuracy)} m, en ${((Date.now() - t0) / 1000).toFixed(1)} s` }); },
      (e) => { clearTimeout(corte); si({ ok: false, t: ERR_GPS[e.code] || "error" }); },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
  const abrirCamara = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return { ok: false, t: "este navegador no la ofrece" };
    try {
      stream = await espera(navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false }), 25000, "el navegador no respondió");
      $("video").srcObject = stream;
      await $("video").play().catch(() => {});
      return { ok: true, t: "abrió la cámara frontal" };
    } catch (e) { return { ok: false, t: e.name === "NotAllowedError" ? "permiso negado" : (e.message || e.name) }; }
  };
  const linea = (clase, texto) => { const p = document.createElement("p"); p.className = clase; p.textContent = texto; $("resultado").append(p); };
  const apagar = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; };

  async function mostrar(foto) {
    const g = await gps;
    $("resultado").replaceChildren();
    linea(camara.ok && foto !== false ? "bien" : "mal", `Cámara: ${camara.ok && foto !== false ? "funciona" : "no funciona"} (${camara.t})`);
    linea(g.ok ? "bien" : "mal", `Ubicación: ${g.ok ? "funciona" : "no funciona"} (${g.t})`);
    linea("dato", "Navegador: " + navigator.userAgent);
    $("resultado").hidden = false; $("repetir").hidden = false;
  }

  $("activar").addEventListener("click", async () => {
    $("activar").setAttribute("aria-busy", "true");
    gps = leerGPS();                       // los dos permisos se piden dentro del mismo toque
    camara = await abrirCamara();
    $("activar").removeAttribute("aria-busy"); $("activar").hidden = true;
    if (camara.ok) { $("visor").hidden = false; $("tomar").hidden = false; } else mostrar();
  });
  $("tomar").addEventListener("click", async () => {
    const v = $("video"), c = $("foto");
    c.width = v.videoWidth; c.height = v.videoHeight;
    if (c.width) c.getContext("2d").drawImage(v, 0, 0);
    v.hidden = true; c.hidden = false; apagar();
    $("tomar").setAttribute("aria-busy", "true");
    await mostrar(c.width > 0);
    $("tomar").removeAttribute("aria-busy"); $("tomar").hidden = true;
  });
  $("repetir").addEventListener("click", () => location.reload());
  addEventListener("pagehide", apagar);
})();
