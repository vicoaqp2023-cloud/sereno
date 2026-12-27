const dogPath = /^registroCan\/[A-Za-z0-9_-]{1,128}\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.json$/;
const pageSize = 12;

async function readJson(response, maxBytes) {
  if (!/^application\/json\b/i.test(response.headers.get("content-type") || "")) {
    throw new Error("Unexpected content type");
  }
  let bytes = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > maxBytes) throw new Error("Response too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function dogRecord(record) {
  if (!record || typeof record !== "object") throw new Error("Invalid dog record");
  const safeText = (value, length) => typeof value === "string" ? value.trim().slice(0, length) : "";
  const nombre = safeText(record.nombre, 80);
  if (!nombre) throw new Error("Missing dog name");
  return {
    nombre,
    raza: safeText(record.raza, 80),
    sexo: Number.isInteger(record.sexo) && record.sexo >= 0 && record.sexo <= 2 ? record.sexo : 0,
    edad: Number.isInteger(record.edad) && record.edad >= 0 && record.edad <= 35 ? record.edad : null,
    color: safeText(record.color, 140)
  };
}

module.exports = async function serveDogRegistry(req, res, url, {bucket, download, authorization, fail}) {
  const root = "https://firebasestorage.googleapis.com/v0/b/" + bucket + "/o";
  const listing = url.pathname === "/canes";
  let upstream;
  if (listing) {
    const page = url.searchParams.get("pagina");
    if (page !== null && (page.length > 2048 || /[\x00-\x1f\x7f]/.test(page))) return fail(400);
    upstream = new URL(root);
    upstream.searchParams.set("prefix", "registroCan/");
    upstream.searchParams.set("maxResults", String(pageSize));
    if (page) upstream.searchParams.set("pageToken", page);
  } else {
    let object;
    try { object = decodeURIComponent(url.pathname.slice("/canes/".length)); } catch { return fail(400); }
    if (!dogPath.test(object)) return fail(400);
    upstream = new URL(root + "/" + encodeURIComponent(object));
    upstream.searchParams.set("alt", "media");
  }
  const signal = AbortSignal.timeout(11000);
  try {
    const response = await download(upstream.href, {
      headers: {Authorization: authorization}, redirect: "error", signal
    });
    if (!response.ok) return fail(response.status);
    const payload = await readJson(response, listing ? 65536 : 4096);
    let result;
    if (listing) {
      const paths = (Array.isArray(payload.items) ? payload.items : []).map(item => item?.name)
        .filter(name => typeof name === "string" && dogPath.test(name)).slice(0, pageSize);
      const next = typeof payload.nextPageToken === "string" ? payload.nextPageToken : "";
      result = {paths, next};
    } else {
      try { result = dogRecord(payload); } catch { return fail(422); }
    }
    res.writeHead(200, {"Content-Type": "application/json; charset=utf-8"});
    res.end(JSON.stringify(result));
  } catch {
    fail(signal.aborted ? 504 : 502);
  }
};
