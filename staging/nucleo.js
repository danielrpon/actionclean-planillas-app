/* Intranet · Action Clean · núcleo compartido por todos los módulos.
   Nunca innerHTML con datos: el DOM se arma con h(). La llave es la publicable; los permisos viven en la base (RLS). */
"use strict";

const VERSION = "i1.3.0";
const ENTORNOS = {
  staging: { nombre: "Pruebas", url: "https://yunevkubrndtccgocwfg.supabase.co", llave: "sb_publishable_zkDa9TL99nHBMzTDPW4FRA_m7fEx2cq" },
  produccion: null,
};
const ES_STAGING = location.pathname.includes("/staging") || ["localhost", "127.0.0.1"].includes(location.hostname);
const ENT = ENTORNOS[ES_STAGING ? "staging" : "produccion"];
const TZ = "America/Bogota";
const ORDEN_U = { rojo: 0, amarillo: 1, abierta: 2, verde: 3, gris: 4 };
let sb = null;

const $ = (id) => document.getElementById(id);
const esNum = (v) => typeof v === "number" && Number.isFinite(v);
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
function h(tag, attrs = {}, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "dataset") Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of hijos.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
function toast(texto, tipo) {
  const t = $("toast");
  t.textContent = texto; t.dataset.tipo = tipo || ""; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3500);
}

/* ───────── Piezas comunes de las fichas y las listas ───────── */
const ICONOS = { atras: "m15 6-6 6 6 6", sigue: "m9 6 6 6-6 6", ok: "m5 12.5 4.5 4.5L19 7.5", copiar: "M9 9h9.5A1.5 1.5 0 0 1 20 10.5v8A1.5 1.5 0 0 1 18.5 20h-8A1.5 1.5 0 0 1 9 18.5ZM15 9V5.5A1.5 1.5 0 0 0 13.5 4h-8A1.5 1.5 0 0 0 4 5.5v8A1.5 1.5 0 0 0 5.5 15H9" };
function icono(n, clase = "ico") {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", clase); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", ICONOS[n]); s.append(p); return s;
}
async function copiarTexto(t, ok) { try { await navigator.clipboard.writeText(t); toast(ok); } catch { toast("No se pudo copiar. Selecciónelo y cópielo a mano.", "error"); } }
const inicialesDe = (t) => (String(t).match(/\p{L}+/gu) || []).filter((_, i, a) => i === 0 || i === Math.min(2, a.length - 1)).map((x) => x[0].toUpperCase()).join("") || "?";
const copiable = (texto, que, rotulo) => h("button", { type: "button", class: "copiable", title: "Copiar", "aria-label": `Copiar ${que} ${texto}`, onclick: () => copiarTexto(texto, "Copiado.") }, h("span", {}, rotulo && h("small", {}, rotulo + " "), texto), icono("copiar"));
// Cabecera de una ficha: quién es, cómo va y cómo contactarla, sin bajar.
const cabeceraPersona = (nombre, sub, estado, datos, acciones) => h("header", { class: "cab persona" }, h("span", { class: "avatar grande", "aria-hidden": "true" }, inicialesDe(nombre)),
  h("div", { class: "persona-txt" }, h("div", { class: "persona-nombre" }, h("h1", {}, nombre), estado), h("p", { class: "sub" }, sub), h("div", { class: "persona-datos" }, datos)), h("div", { class: "fila persona-acc" }, acciones));
// Vuelve a la lista o pasa a la ficha vecina, en el mismo orden en que se veía la lista.
function migaFicha(ruta, titulo, prefijo, orden, id) {
  const i = orden.indexOf(id), paso = (n, ic, t) => { const a = h(orden[i + n] === undefined ? "span" : "a", { class: "paso-ficha", href: orden[i + n] === undefined ? null : `#${prefijo}=${orden[i + n]}`, "aria-label": t, "aria-disabled": orden[i + n] === undefined ? "true" : null }, icono(ic)); return a; };
  return h("div", { class: "miga" }, h("a", { href: "#" + ruta }, icono("atras"), titulo), i >= 0 && orden.length > 1 && h("nav", { class: "vecinas", "aria-label": "Otras fichas de la lista" }, h("span", {}, `${i + 1} de ${orden.length}`), paso(-1, "atras", "Anterior"), paso(1, "sigue", "Siguiente")));
}
/* Actividad: los últimos movimientos al costado y el resto con «Ver más». Recuerda lo ya leído para no parpadear al guardar. */
const actividades = {}, ULTIMOS = 5;
function actividad(clave, leer) {
  const A = actividades[clave] ||= { filas: null, todo: false }, ol = h("ol", { class: "actividad" }), mas = h("button", { type: "button", class: "enlace chico", onclick: () => { A.todo = !A.todo; pinta(); } });
  const pinta = () => {
    const f = A.filas;
    ol.replaceChildren(...(f ? (A.todo ? f : f.slice(0, ULTIMOS)).map((x) => h("li", {}, h("b", {}, x.t), h("small", {}, [x.d, x.en].filter(Boolean).join(" · ")))) : [h("li", { class: "hueso" }), h("li", { class: "hueso" }), h("li", { class: "hueso" })]));
    mas.hidden = !f || f.length <= ULTIMOS; mas.textContent = A.todo ? "Ver menos" : `Ver más (${f ? f.length - ULTIMOS : 0})`; mas.setAttribute("aria-expanded", String(A.todo));
  };
  pinta();
  leer().then((f) => { A.filas = f; pinta(); }, () => { if (!A.filas) ol.replaceChildren(h("li", {}, "No se pudo cargar la actividad.")); });
  return h("section", { class: "tarjeta" }, h("h2", {}, "Actividad"), ol, mas);
}
// Las listas largas se dibujan de a 100: la pantalla responde igual con 100 que con 5.000.
const TOPE_LISTA = 100;
function porTandas(cuerpo, lista, fila) {
  let n = 0; const pie = h("button", { type: "button", class: "enlace tarea-mas", onclick: () => tanda() });
  const tanda = () => { cuerpo.append(...lista.slice(n, n + TOPE_LISTA).map(fila)); n += TOPE_LISTA; const q = lista.length - n; pie.hidden = q <= 0; pie.textContent = `Mostrar más (faltan ${q})`; };
  tanda(); return pie;
}
const huesos = (n = 5) => h("div", { class: "tabla-envoltura huesos", role: "status", "aria-label": "Cargando" }, Array.from({ length: n }, () => h("div", { class: "hueso" })));
