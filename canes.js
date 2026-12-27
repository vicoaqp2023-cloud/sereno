const $ = id => document.getElementById(id);
const el = (tag, text) => Object.assign(document.createElement(tag), {textContent: text});
const localOrigin = "http://127.0.0.1:47831";
const sexLabels = ["Sin especificar", "Macho", "Hembra"];

export function openDogRegistry({demo, getToken, authorized}) {
  const box = $("contacts");
  const search = $("adminSearch");
  const next = $("moreDogs");
  const status = $("dogListStatus");
  const controller = new AbortController();
  const rows = new Map();
  let page = "";
  let hasMore = true;
  let busy = false;

  function render() {
    const filter = search.value.trim().toLocaleLowerCase("es");
    box.replaceChildren();
    for (const dog of rows.values()) {
      const details = [dog.raza, sexLabels[dog.sexo], dog.edad == null ? "" : "Edad aprox. " + dog.edad, dog.color]
        .filter(Boolean).join(" · ");
      if (!(dog.nombre + " " + details).toLocaleLowerCase("es").includes(filter)) continue;
      const item = document.createElement("article");
      item.append(el("strong", dog.nombre), el("p", details));
      box.append(item);
    }
    if (!box.childElementCount && !busy) {
      box.textContent = filter ? "Sin coincidencias en los registros cargados." : "Aún no hay registros sincronizados.";
    }
  }

  async function load() {
    if (busy || !hasMore || controller.signal.aborted || !authorized()) return;
    busy = true;
    next.disabled = true;
    status.textContent = "Consultando canes sincronizados…";
    try {
      const token = await getToken();
      const read = async (path, skipInvalid = false) => {
        const response = await fetch(path, {
          headers: {Authorization: "Firebase " + token}, signal: controller.signal, cache: "no-store"
        });
        if (skipInvalid && [404, 422].includes(response.status)) return null;
        if (!response.ok) throw new Error(String(response.status));
        return response.json();
      };
      const {paths, next: cursor} = await read("/canes?" + new URLSearchParams({pagina: page}));
      const dogs = await Promise.all(paths.map(path => read("/canes/" + encodeURIComponent(path), true)));
      if (controller.signal.aborted) return;
      dogs.forEach((dog, i) => { if (dog) rows.set(paths[i], dog); });
      page = cursor;
      hasMore = Boolean(page);
      next.textContent = "Cargar más canes";
      status.textContent = "";
    } catch (err) {
      if (controller.signal.aborted) return;
      status.textContent = ["401", "403"].includes(err.message)
        ? "Tu cuenta necesita permiso de administración para consultar los canes."
        : "No se pudo consultar el registro. Revisa la conexión y vuelve a intentar.";
      next.textContent = "Reintentar";
    } finally {
      if (!controller.signal.aborted) {
        busy = next.disabled = false;
        next.hidden = !hasMore;
        render();
      }
    }
  }

  search.oninput = render;
  next.onclick = load;
  next.hidden = true;
  if (demo) {
    rows.set("demo", {nombre: "Can de demostración", raza: "Mestizo", sexo: 1, edad: 3, color: "Canela"});
    status.textContent = "Datos ficticios";
    render();
  } else if (location.origin !== localOrigin) {
    status.textContent = "Abre el panel con Abrir-Denuncias.cmd para consultar los registros privados.";
  } else {
    load();
  }
  return () => {
    controller.abort();
    search.oninput = next.onclick = null;
    next.hidden = true;
    status.textContent = "";
  };
}
