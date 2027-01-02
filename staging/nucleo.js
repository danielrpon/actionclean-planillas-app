/* Intranet · Action Clean · núcleo compartido por todos los módulos.
   Nunca innerHTML con datos: el DOM se arma con h(). La llave es la publicable; los permisos viven en la base (RLS). */
"use strict";

const VERSION = "i1.5.1";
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
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]|\p{Cf}/gu, "").replace(/\p{Pd}/gu, "-");
/* Una sola forma de buscar en toda la intranet: por palabras, en cualquier orden y sin tildes.
   Si se pega un número, cuentan solo los dígitos («+57 300 123 4567», «1.000.123»). */
function buscaEn(v) {
  const t = norm(v).trim(); let p = t ? t.split(/\s+/) : [];
  if (/\d/.test(t) && /^[\d\s+().-]+$/.test(t)) { const d = t.replace(/\D/g, ""); p = [d.length === 12 && d.startsWith("573") ? d.slice(2) : d]; }
  return (texto) => { if (!p.length) return true; const n = norm(texto), junto = n.replace(/(\d)[.-](?=\d)/g, "$1"); return p.every((w) => n.includes(w) || junto.includes(w)); };
}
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
/* Aviso corto. Los errores se quedan hasta cerrarlos o corregir el dato; los demás se van solos.
   accion = { t, run } agrega un botón, por ejemplo «Deshacer». Con un panel abierto sale encima de él. */
const elToast = $("toast");
function toast(texto, tipo, accion) {
  const mal = tipo === "error", sitio = document.querySelector("dialog[open]") || document.body;
  if (elToast.parentNode !== sitio) sitio.append(elToast);
  elToast.setAttribute("role", mal ? "alert" : "status"); elToast.dataset.tipo = tipo || "";
  elToast.replaceChildren(h("span", {}, texto), ...[accion && h("button", { type: "button", class: "toast-b", onclick: () => { elToast.hidden = true; accion.run(); } }, accion.t),
    mal && h("button", { type: "button", class: "toast-x", "aria-label": "Cerrar el aviso", onclick: () => { elToast.hidden = true; } }, icono("cerrar"))].filter(Boolean));
  elToast.hidden = false; clearTimeout(toast.t); toast.campo = null;
  if (mal) setTimeout(() => { toast.campo = document.activeElement; });   // el campo por corregir, que recibe el foco al avisar
  if (!mal) toast.t = setTimeout(() => { elToast.hidden = true; }, accion ? 8000 : 3500);
}
document.addEventListener("input", (ev) => { if (elToast.dataset.tipo === "error" && (ev.target === toast.campo || !toast.campo?.matches("input,select,textarea"))) elToast.hidden = true; });
document.addEventListener("close", () => { if (elToast.parentNode !== document.body) document.body.append(elToast); }, true);

/* ───────── Piezas comunes de las fichas y las listas ───────── */
const ICONOS = { cerrar: "M6 6l12 12M18 6 6 18", atras: "m15 6-6 6 6 6", sigue: "m9 6 6 6-6 6", ok: "m5 12.5 4.5 4.5L19 7.5", copiar: "M9 9h9.5A1.5 1.5 0 0 1 20 10.5v8A1.5 1.5 0 0 1 18.5 20h-8A1.5 1.5 0 0 1 9 18.5ZM15 9V5.5A1.5 1.5 0 0 0 13.5 4h-8A1.5 1.5 0 0 0 4 5.5v8A1.5 1.5 0 0 0 5.5 15H9" };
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
// Cuando lo que sigue no depende de quien mira: quién es la próxima y para qué.
const franjaSiguiente = (texto, quien, accion, ruta) => h("section", { class: "panel sigue-otra" }, h("p", {}, texto, " Sigue ", h("b", {}, quien), `: ${accion.charAt(0).toLowerCase() + accion.slice(1)}.`), h("a", { class: "btn sec chico", href: "#" + ruta }, "Ir a la siguiente"));
/* Actividad: los últimos movimientos al costado y el resto con «Ver más». Recuerda lo ya leído para no parpadear al guardar. */
const actividades = {}, ULTIMOS = 5;
function actividad(clave, leer) {
  const A = actividades[clave] ||= { filas: null, todo: false }, ol = h("ol", { class: "actividad" }), mas = h("button", { type: "button", class: "enlace chico", onclick: () => { A.todo = !A.todo; pinta(); } });
  const pinta = () => {
    const f = A.filas;
    ol.replaceChildren(...(f ? (A.todo ? f : f.slice(0, ULTIMOS)).map((x) => h("li", {}, h("b", {}, x.t), h("small", {}, [x.d, x.en].filter(Boolean).join(" · ")))) : [h("li", { class: "hueso" }), h("li", { class: "hueso" }), h("li", { class: "hueso" })]));
    mas.hidden = !f || f.length <= ULTIMOS; mas.textContent = A.todo ? "Ver menos" : `Ver ${f ? f.length - ULTIMOS : 0} más`; mas.setAttribute("aria-expanded", String(A.todo));
  };
  pinta();
  const trae = () => leer().then((f) => { A.filas = f; pinta(); }, () => { if (!A.filas) ol.replaceChildren(h("li", {}, "No se pudo cargar la actividad. ", h("button", { type: "button", class: "enlace chico", onclick: () => { pinta(); trae(); } }, "Reintentar"))); });
  trae();
  return h("section", { class: "tarjeta" }, h("h2", {}, "Actividad"), ol, mas);
}
// Las listas largas se dibujan de a 100: la pantalla responde igual con 100 que con 5.000.
const TOPE_LISTA = 100, tandas = new Map();   // tandas: cuántas filas tenía abiertas cada lista, para volver al mismo punto
function porTandas(cuerpo, lista, fila, clave) {
  let n = 0; const pie = h("button", { type: "button", class: "enlace tarea-mas", onclick: () => tanda() });
  const tanda = () => { cuerpo.append(...lista.slice(n, n + TOPE_LISTA).map(fila)); n += TOPE_LISTA; const q = lista.length - n; pie.hidden = q <= 0; pie.textContent = `Mostrar más (${q === 1 ? "falta 1" : `faltan ${q}`})`; if (clave) tandas.set(clave, n); };
  const meta = (clave && tandas.get(clave)) || 0; do tanda(); while (n < meta && n < lista.length); return pie;
}
const huesos = (n = 5) => h("div", { class: "tabla-envoltura huesos", role: "status", "aria-label": "Cargando" }, Array.from({ length: n }, () => h("div", { class: "hueso" })));

// Mismo aviso de carga fallida en todas las pantallas.
const falloCarga = (que, reintentar) => h("div", { class: "vacio", role: "alert" }, h("b", {}, `No se pudieron cargar ${que}`), "Revise su conexión y vuelva a intentar.", h("p", {}, h("button", { type: "button", class: "btn sec chico", onclick: (ev) => { ev.currentTarget.disabled = true; reintentar(); } }, "Reintentar")));
// Se desvanece el borde solo cuando quedan filtros por ver a la derecha.
const sobra = (x) => x.classList.toggle("sigue", x.scrollWidth - x.clientWidth - x.scrollLeft > 4);
const alCaber = new ResizeObserver((l) => l.forEach((e) => e.target.isConnected ? sobra(e.target) : alCaber.unobserve(e.target)));
const filtrosDe = (...x) => { const f = botonesFiltro(...x); f.addEventListener("scroll", () => sobra(f), { passive: true }); alCaber.observe(f); return aLaVista(f); };
// En celular la fila se desliza: lo elegido siempre queda a la vista.
function aLaVista(f) { requestAnimationFrame(() => { const a = f.querySelector("[aria-pressed=true]"); if (a && f.scrollWidth > f.clientWidth) f.scrollLeft = a.offsetLeft - f.offsetLeft - (f.clientWidth - a.offsetWidth) / 2; }); return f; }
const botonesFiltro = (rotulo, grupos, activo, elegir) => h("div", { class: "filtros", role: "group", "aria-label": rotulo }, grupos.map(([k, t, n]) => h("button", { type: "button", class: "filtro", "aria-pressed": String(activo === k), onclick: () => elegir(k) }, t, h("b", {}, n))));
// Al volver a dibujar, el foco regresa al mismo control: quien usa teclado no pierde el lugar.
function conservarFoco(zona, dibujar) {
  const clave = (x) => (x.getAttribute("aria-label") || x.textContent).replace(/\d+/g, ""), a = document.activeElement, dentro = a && a !== zona && zona.contains(a), iguales = (t, k) => [...zona.querySelectorAll(t)].filter((x) => clave(x) === k);
  const t = dentro && a.tagName, k = dentro && clave(a), i = dentro ? iguales(t, k).indexOf(a) : -1;
  dibujar();
  if (i >= 0 && !zona.contains(document.activeElement)) iguales(t, k)[i]?.focus({ preventScroll: true });
}
// Encabezado que ordena: primero de mayor a menor, luego al revés y luego el orden de siempre.
function thOrden(texto, k, o, cambiar, clase) {
  const mio = o?.k === k; return h("th", { class: clase, "aria-sort": mio ? (o.d < 0 ? "descending" : "ascending") : null }, h("button", { type: "button", class: "th-orden", onclick: () => cambiar(!mio ? { k, d: -1 } : o.d < 0 ? { k, d: 1 } : null) }, texto, h("span", { "aria-hidden": "true" }, mio ? (o.d < 0 ? "↓" : "↑") : "↕")));
}
const ordenar = (lista, o, valor) => o ? lista.slice().sort((a, b) => { const x = valor(a, o.k), y = valor(b, o.k); return x == null ? 1 : y == null ? -1 : (x < y ? -1 : x > y ? 1 : 0) * o.d; }) : lista;
// Los filtros siguen puestos al recargar esta pestaña. Lo que se escribe en el buscador no se guarda.
const F_LLAVE = "ac-filtros-";
function recuperarFiltros(modulo, ui) { try { const g = JSON.parse(sessionStorage.getItem(F_LLAVE + modulo) || "{}"); for (const k of Object.keys(g)) if (typeof ui[k] === "string" && typeof g[k] === "string") ui[k] = g[k]; } catch { /* sin almacenamiento */ } }
function recordarFiltros(modulo, ui, campos) { try { sessionStorage.setItem(F_LLAVE + modulo, JSON.stringify(Object.fromEntries(campos.map((c) => [c, ui[c]])))); } catch { /* sin almacenamiento */ } }
// La base entrega hasta 1.000 filas por consulta: se piden por páginas hasta traerlas todas.
async function traerTodo(consulta) {
  const data = []; for (let n = 0; ; n += 1000) { const r = await consulta().range(n, n + 999); if (r.error) return r; data.push(...r.data); if (r.data.length !== 1000) return { data }; }
}
