import photo from "../lib/foto.cjs";

export default {
  async fetch(request) {
    if (request.method !== "GET") return photo.errorResponse(405);
    const url = new URL(request.url);
    const origin = request.headers.get("origin");
    const site = request.headers.get("sec-fetch-site");
    if ((origin && origin !== url.origin) || (site && site !== "same-origin" && site !== "none")) {
      return photo.errorResponse(403);
    }
    return photo.readPhoto(url.searchParams.get("path"), request.headers.get("authorization"));
  }
};
