const serveDogRegistry = require("./canes-servidor.cjs");
const http = require("node:http");
const {Readable} = require("node:stream");
const {pipeline} = require("node:stream/promises");
const {readPhoto} = require("./lib/foto.cjs");
const fs = require("node:fs");
const path = require("node:path");
const origin = "http://127.0.0.1:47831";
const bucket = "serenompc-89386.firebasestorage.app";

function createServer(download = fetch) {
  return http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Referrer-Policy", "no-referrer");
    const fail = code => { res.writeHead(code); res.end(); };
    if (req.method !== "GET" || req.headers.host !== "127.0.0.1:47831" ||
        (req.headers.origin && req.headers.origin !== origin)) return fail(403);
    if (req.url === "/") {
      const file = path.join(__dirname, "Denuncias.html");
      fs.readFile(file, (err, html) => {
        if (err) return fail(500);
        res.writeHead(200, {"Content-Type":"text/html; charset=utf-8"});
        res.end(html);
      });
      return;
    }
    let target;
    try { target = new URL(req.url, origin); } catch { return fail(400); }
    const dogs = target.origin === origin && (target.pathname === "/canes" || target.pathname.startsWith("/canes/"));
    const photoApi = target.origin === origin && target.pathname === "/api/foto";
    if (!dogs && !photoApi && !req.url.startsWith("/foto/")) return fail(404);
    if (req.headers["sec-fetch-site"] !== "same-origin") return fail(403);
    const authorization = req.headers.authorization || "";
    if (!/^Firebase [a-zA-Z0-9._-]+$/.test(authorization)) return fail(401);
    if (dogs) return serveDogRegistry(req, res, target, {bucket, download, authorization, fail});
    let object;
    try { object = photoApi ? target.searchParams.get("path") : decodeURIComponent(req.url.slice(6)); }
    catch { return fail(400); }
    const response = await readPhoto(object, authorization, download);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (!response.body) return res.end();
    try { await pipeline(Readable.fromWeb(response.body), res); }
    catch { res.destroy(); }
  });
}
module.exports = createServer;
if (require.main === module) {
  const server = createServer();
  server.on("error", e => {
    console.error(e.code === "EADDRINUSE" ? "Puerto ocupado. Comprueba si ya abriste el panel." : "No se pudo iniciar el panel.");
    process.exitCode = 1;
  });
  server.listen(47831, "127.0.0.1", () => {
    console.log("SerenoMpc  " + origin + "\nMantén esta ventana abierta mientras consultas las denuncias.");
    if (process.argv.includes("--chrome")) {
      const chrome = path.join(process.env.ProgramFiles, "Google/Chrome/Application/chrome.exe");
      if (fs.existsSync(chrome)) require("node:child_process").spawn(chrome, [origin], {detached:true,stdio:"ignore"}).unref();
    }
  });
}
