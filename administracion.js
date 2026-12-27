import {openDogRegistry} from "./canes.js";
import {collection, doc, onSnapshot, runTransaction, Timestamp} from "firebase/firestore";

const $ = id => document.getElementById(id);
const node = (tag, text) => Object.assign(document.createElement(tag), {textContent: text});
const text = value => typeof value === "string" ? value.trim() : "";
const fold = value => value.toLocaleLowerCase("es").normalize("NFD").replace(/\p{Diacritic}/gu, "");
const person = {nombres: "Nombres", apellidos: "Apellidos"};
const sections = {
  lugaresInteres: {
    title: "Lugares de interés", record: "lugar", heading: ["nombre"],
    fields: {nombre: "Nombre del lugar", direccion: "Dirección o referencia",
      latitud: "Latitud", longitud: "Longitud", imagenUrl: "URL HTTPS de la imagen"},
    optionalImage: true,
    help: "Usa las coordenadas decimales del punto que debe abrirse en el mapa."
  },
  directorioMunicipal: {
    title: "Directorio telefónico", record: "área", heading: ["area"],
    fields: {area: "Nombre del área municipal", celular: "Celular", correo: "Correo institucional"}
  },
  noticias: {
    title: "Noticias", record: "noticia", heading: ["titulo"],
    fields: {titulo: "Título", resumen: "Resumen", contenido: "Noticia completa",
      imagenUrl: "URL HTTPS de la imagen", fecha: "Fecha de publicación", publicada: "Mostrar en la app"},
    help: "Usa una URL HTTPS pública que abra la imagen directamente. Guarda aquí contenido destinado al público."
  },
  psereno: {
    title: "Personal de Serenazgo", record: "contacto", heading: ["nombres", "apellidos"],
    fields: {...person, celular: "Teléfono", foto: "URL HTTPS de la foto"}, optionalImage: true
  },
  insti: {
    title: "Instituciones", record: "institución", heading: ["name"],
    fields: {name: "Institución", encargado: "Responsable", direccion: "Dirección", celular: "Teléfono", foto: "URL HTTPS de la imagen"}, optionalImage: true
  },
  fmunicipales: {
    title: "Municipales", record: "contacto", heading: ["nombres", "apellidos"],
    fields: {...person, cargo: "Cargo", celular: "Teléfono", foto: "URL HTTPS de la foto"}, optionalImage: true
  }
};

const peruDate = new Intl.DateTimeFormat("sv-SE", {timeZone: "America/Lima",
  year: "numeric", month: "2-digit", day: "2-digit"});
const coordinateLimits = {latitud: 90, longitud: 180};
const fieldTypes = {latitud: "number", longitud: "number", correo: "email",
  celular: "tel", imagenUrl: "url", foto: "url", fecha: "date", publicada: "checkbox"};
const fieldLimits = {celular: 22, correo: 254, direccion: 240, resumen: 360,
  contenido: 30000, imagenUrl: 2000, foto: 2000};

let endSession = null;
let sampleRecords = {};
let selectedSection = "lugaresInteres";

function https(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

function isoDate(value) {
  if (!(value instanceof Timestamp)) return "";
  return peruDate.format(value.toDate());
}

function fieldValue(row, key) {
  if (key === "fecha") return isoDate(row.fecha);
  if (key === "publicada") return row.publicada === true;
  if (Object.hasOwn(coordinateLimits, key)) return Number.isFinite(row[key]) ? String(row[key]) : "";
  return text(row[key]);
}

function comparable(value) {
  return value instanceof Timestamp ? [value.seconds, value.nanoseconds].join(":") : value;
}

function imageField(key) { return key === "imagenUrl" || key === "foto"; }

function fieldInput(key, label, optionalImage) {
  const wrapper = node("label", label);
  const field = document.createElement(key === "contenido" || key === "resumen" ? "textarea" : "input");
  field.name = key;
  field.id = "field-" + key;
  field.required = key !== "publicada" && !(optionalImage && imageField(key));
  if (field.tagName === "INPUT") field.type = fieldTypes[key] || "text";
  if (field.type === "number") {
    field.step = "any";
    field.min = -coordinateLimits[key];
    field.max = coordinateLimits[key];
  } else {
    field.maxLength = fieldLimits[key] || 120;
  }
  if (key === "publicada") wrapper.prepend(field);
  else wrapper.append(field);
  return wrapper;
}

function collect(form, keys, optionalImage) {
  const values = {};
  for (const key of keys) {
    const input = form.elements.namedItem(key);
    const value = input.value.trim();
    if (!value && optionalImage && imageField(key)) {
      values[key] = "";
      continue;
    }
    if (key !== "publicada" && !value) return {error: "Completa todos los campos obligatorios.", input};
    if (key === "latitud" || key === "longitud") {
      const number = input.valueAsNumber;
      if (!Number.isFinite(number) || Math.abs(number) > coordinateLimits[key]) {
        return {error: "Revisa las coordenadas del lugar.", input};
      }
      values[key] = number;
    } else if (key === "fecha") {
      const date = new Date(value + "T12:00:00-05:00");
      if (!Number.isFinite(date.getTime()) || peruDate.format(date) !== value) {
        return {error: "Selecciona una fecha válida.", input};
      }
      values[key] = Timestamp.fromDate(date);
    } else if (key === "publicada") {
      values[key] = input.checked;
    } else if (imageField(key)) {
      const url = https(value);
      if (!url) return {error: "Pega una URL HTTPS válida para la imagen.", input};
      values[key] = url;
    } else {
      if (key === "celular" && (!/^\+?[\d ()-]+$/.test(value) || !/^\d{7,15}$/.test(value.replace(/\D/g, "")))) {
        return {error: "Ingresa un teléfono de 7 a 15 dígitos.", input};
      }
      values[key] = value;
    }
  }
  return {values};
}

function mapLink(row) {
  if (!Number.isFinite(row.latitud) || Math.abs(row.latitud) > 90 ||
      !Number.isFinite(row.longitud) || Math.abs(row.longitud) > 180) return null;
  const url = new URL("https://www.google.com/maps/search/");
  url.search = new URLSearchParams({api: "1", query: [row.latitud, row.longitud].join(",")});
  const link = node("a", "Abrir ubicación en Google Maps");
  link.href = url.href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function showImage(parent, url, alt, cssClass = "") {
  const valid = https(url);
  if (!valid) return;
  const image = document.createElement("img");
  image.className = cssClass;
  image.alt = alt;
  image.loading = "lazy";
  image.referrerPolicy = "no-referrer";
  image.onerror = () => image.replaceWith(node("p", "No se pudo cargar la imagen. Revisa su URL."));
  image.src = valid;
  parent.append(image);
}

function renderNews(item, row) {
  const visibility = node("span", row.publicada === true ? "Visible en la app" : "Oculta en la app");
  visibility.className = "visibility";
  item.append(visibility, node("p", [isoDate(row.fecha), text(row.resumen)].filter(Boolean).join(" · ")));
  const detail = document.createElement("details");
  detail.append(node("summary", "Ver noticia completa"));
  const url = https(row.imagenUrl);
  if (url) {
    const image = document.createElement("img");
    image.alt = "Imagen de " + text(row.titulo);
    image.referrerPolicy = "no-referrer";
    image.onerror = () => image.replaceWith(node("p", "No se pudo cargar la imagen. Revisa su URL."));
    detail.addEventListener("toggle", () => {
      if (detail.open && !image.hasAttribute("src")) image.src = url;
    });
    detail.append(image);
  }
  const article = node("p", text(row.contenido));
  article.className = "article-body";
  detail.append(article);
  item.append(detail);
}

export function closeAdministration({clearDemo = false} = {}) {
  endSession?.();
  endSession = null;
  if (clearDemo) {
    sampleRecords = {};
    selectedSection = "lugaresInteres";
  }
}

export function openAdministration({db, demo, authorized, getToken}) {
  const picker = $("kind");
  const form = $("entry");
  const inputs = $("inputs");
  const search = $("adminSearch");
  const box = $("contacts");
  const submit = $("register");
  const cancel = $("cancelEdit");
  let active = true;
  let generation = 0;
  let unsubscribe = null;
  let closeDogs = null;
  let rows = [];
  let edit = null;
  let busy = false;

  function refreshImagePreview() {
    const preview = $("directoryImagePreview");
    if (!preview) return;
    const input = form.elements.namedItem("foto") || form.elements.namedItem("imagenUrl");
    preview.replaceChildren();
    showImage(preview, input.value, "Vista previa de la imagen");
  }

  function message(value, error = false) {
    $("notice").textContent = value;
    $("notice").classList.toggle("error", error);
  }

  function setBusy(value) {
    busy = value;
    picker.disabled = submit.disabled = cancel.disabled = value;
    inputs.inert = value;
    box.inert = value;
  }

  function clearForm(config, entry = null) {
    edit = entry;
    form.reset();
    $("adminFormTitle").textContent = entry ? "Editar " + config.record : "Registrar " + config.record;
    submit.textContent = entry ? "Guardar cambios" : "Guardar " + config.record;
    cancel.hidden = !entry;
    for (const key of Object.keys(config.fields)) {
      const input = form.elements.namedItem(key);
      if (key === "publicada") input.checked = entry ? fieldValue(entry.data, key) : true;
      else if (key === "fecha") input.value = entry ? fieldValue(entry.data, key) : peruDate.format(new Date());
      else input.value = entry ? fieldValue(entry.data, key) : "";
    }
    refreshImagePreview();
  }

  function render(kind, config) {
    const filter = fold(search.value.trim());
    const heading = data => config.heading.map(key => text(data[key])).filter(Boolean).join(" ");
    const entries = rows.filter(({data}) => fold(Object.keys(config.fields)
      .map(key => String(fieldValue(data, key))).join(" ")).includes(filter));
    entries.sort((a, b) => (kind === "noticias" ? isoDate(b.data.fecha).localeCompare(isoDate(a.data.fecha)) : 0) ||
      heading(a.data).localeCompare(heading(b.data), "es"));
    const expanded = new Set([...box.querySelectorAll("details[open]")].map(detail => detail.closest("article").dataset.id));
    box.replaceChildren();
    if (!entries.length) box.textContent = filter ? "No se encontraron coincidencias." : "Aún no hay registros.";
    for (const entry of entries) {
      const item = document.createElement("article");
      item.dataset.id = entry.id;
      const header = node("div", "");
      header.className = "row";
      const editButton = node("button", "Editar");
      editButton.type = "button";
      editButton.className = "light";
      editButton.setAttribute("aria-label", "Editar " + heading(entry.data));
      editButton.onclick = () => {
        if (!active || busy) return;
        clearForm(config, entry);
        message("");
        inputs.querySelector("input,textarea")?.focus();
      };
      header.append(node("strong", heading(entry.data) || "Registro sin título"), editButton);
      item.append(header);
      if (kind === "noticias") {
        renderNews(item, entry.data);
        item.querySelector("details").open = expanded.has(entry.id);
      } else {
        showImage(item, entry.data.foto || entry.data.imagenUrl, "Imagen de " + heading(entry.data), kind === "lugaresInteres" ? "place-image" : "directory-image");
        const extra = Object.keys(config.fields).filter(key => !config.heading.includes(key) && !imageField(key) &&
          !Object.hasOwn(coordinateLimits, key));
        item.append(node("p", extra.map(key => text(entry.data[key])).filter(Boolean).join(" · ")));
        const link = kind === "lugaresInteres" ? mapLink(entry.data) : null;
        if (link) item.append(link);
      }
      box.append(item);
    }
  }

  function openSection() {
    unsubscribe?.();
    unsubscribe = null;
    closeDogs?.();
    closeDogs = null;
    const id = ++generation;
    const kind = picker.value;
    selectedSection = kind;
    $("adminEditor").hidden = kind === "registroCan";
    if (kind === "registroCan") {
      form.onsubmit = null;
      setBusy(false);
      search.value = "";
      box.replaceChildren();
      $("adminListTitle").textContent = "Canes registrados";
      closeDogs = openDogRegistry({demo, getToken, authorized});
      return;
    }
    const config = sections[kind];
    const keys = Object.keys(config.fields);
    rows = [];
    search.value = "";
    message("");
    setBusy(false);
    $("adminListTitle").textContent = config.title;
    $("adminHelp").textContent = config.help || "Registra datos de contacto destinados al público.";
    inputs.replaceChildren(...keys.map(key => fieldInput(key, config.fields[key], config.optionalImage)));
    if (keys.some(imageField)) {
      const preview = document.createElement("div");
      preview.id = "directoryImagePreview";
      inputs.append(preview);
      (form.elements.namedItem("foto") || form.elements.namedItem("imagenUrl")).onchange = refreshImagePreview;
    }
    clearForm(config);
    box.textContent = "Consultando registros…";
    search.oninput = () => render(kind, config);
    cancel.onclick = () => { clearForm(config); message(""); };
    if (demo) {
      rows = sampleRecords[kind] ??= [];
      render(kind, config);
    } else {
      unsubscribe = onSnapshot(collection(db, kind), {includeMetadataChanges: true}, snap => {
        if (!active || id !== generation || (snap.metadata.fromCache && !snap.size)) return;
        rows = snap.docs.map(item => ({id: item.id, data: item.data()}));
        render(kind, config);
      }, () => {
        if (active && id === generation) box.textContent = "No se pudieron consultar los registros. Vuelve a abrir esta sección.";
      });
    }

    form.onsubmit = async event => {
      event.preventDefault();
      if (!active || id !== generation || busy || (!demo && !authorized())) return;
      const {values, error, input} = collect(form, keys, config.optionalImage);
      if (error) {
        message(error, true);
        input.focus();
        return;
      }
      const previous = edit;
      setBusy(true);
      message("Guardando…");
      try {
        if (demo) {
          if (previous) rows.splice(rows.indexOf(previous), 1, {id: previous.id, data: {...previous.data, ...values}});
          else rows.push({id: String(rows.length + 1), data: values});
          render(kind, config);
        } else {
          const ref = previous ? doc(db, kind, previous.id) : doc(collection(db, kind));
          await runTransaction(db, async transaction => {
            if (!active || id !== generation || !authorized()) throw new Error("closed");
            if (previous) {
              const current = await transaction.get(ref);
              if (!current.exists() || keys.some(key => comparable(current.get(key)) !== comparable(previous.data[key]))) {
                throw new Error("changed");
              }
              if (!active || id !== generation || !authorized()) throw new Error("closed");
              transaction.update(ref, values);
            } else {
              transaction.set(ref, values);
            }
          });
        }
        if (active && id === generation) {
          clearForm(config);
          message(demo ? "Registro de prueba guardado." : "Registro guardado en Firebase.");
        }
      } catch (err) {
        if (active && id === generation) message(err.message === "changed"
          ? "El registro cambió. Abre de nuevo su edición para cargar los datos actuales."
          : "No se pudo confirmar el guardado. Revisa la conexión y el listado antes de reintentar.", true);
      } finally {
        if (active && id === generation) setBusy(false);
      }
    };
  }

  endSession = () => {
    active = false;
    unsubscribe?.();
    closeDogs?.();
    picker.onchange = search.oninput = cancel.onclick = form.onsubmit = null;
    inputs.replaceChildren();
    box.replaceChildren();
    search.value = "";
    message("");
    setBusy(false);
  };
  picker.onchange = openSection;
  picker.value = selectedSection;
  openSection();
}
