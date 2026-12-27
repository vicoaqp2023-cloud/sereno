const bucket = "serenompc-89386.firebasestorage.app";
const base = "https://firebasestorage.googleapis.com/v0/b/" + bucket + "/o/";
const maxBytes = 5 * 1024 * 1024;
const photoPath = /^alerta\/(?:[A-Za-z0-9_-]{1,128}\/)?[A-Za-z0-9_-]{1,160}\.jpg$/;
const tokenHeader = /^Firebase [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

const headers = {
  "Cache-Control": "private, no-store",
  "Vercel-CDN-Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "X-Sereno-Photo": "1"
};

function errorResponse(status) {
  return new Response(null, {status, headers});
}

async function readPhoto(path, authorization, download = fetch) {
  if (typeof authorization !== "string" || authorization.length > 8192 ||
      !tokenHeader.test(authorization)) return errorResponse(401);
  if (typeof path !== "string" || !photoPath.test(path)) return errorResponse(400);

  const signal = AbortSignal.timeout(11000);
  try {
    const response = await download(base + encodeURIComponent(path) + "?alt=media", {
      headers: {Authorization: authorization}, redirect: "error", signal
    });
    if (!response.ok) {
      await response.body?.cancel();
      const known = [401, 403, 404, 429].includes(response.status);
      return errorResponse(known ? response.status : 502);
    }
    if (!/^image\/jpeg(?:;|$)/i.test(response.headers.get("content-type") || "") || !response.body) {
      await response.body?.cancel();
      return errorResponse(415);
    }
    if (Number(response.headers.get("content-length")) > maxBytes) {
      await response.body.cancel();
      return errorResponse(413);
    }

    // Check the size before returning a successful response, even without Content-Length.
    const chunks = [];
    let length = 0;
    for await (const chunk of response.body) {
      length += chunk.byteLength;
      if (length > maxBytes) return errorResponse(413);
      chunks.push(chunk);
    }
    if (!length) return errorResponse(415);

    // Keep a streaming response for Vercel, where buffered responses have a lower limit.
    const stream = new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      }
    });
    return new Response(stream, {headers: {...headers, "Content-Type": "image/jpeg"}});
  } catch {
    return errorResponse(signal.aborted ? 504 : 502);
  }
}

module.exports = {readPhoto, errorResponse};
