import { readPortalImage } from "@42go/portal-server/slots";
import { handlePortal, portalIdentity } from "./portal.ts";
import { readWebProfile, webProfileImage } from "./web-resources.ts";

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}
const avatarOrigin = "https://cdn.intra.42.fr";
const avatarTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const maxAvatarBytes = 1024 * 1024;
function upstreamError(res, response, message) {
  const retryAfter = response.headers.get("retry-after");
  if (response.status === 429 && retryAfter) res.setHeader("Retry-After", retryAfter);
  return send(res, response.status, { error: message });
}

function verifySession(req, res) {
  const session = portalIdentity(req);
  if (!session) send(res, 401, { error: "Your 42 session expired. Sign in again." });
  return session;
}

async function sendAvatar(req, res, userId, size) {
  if (userId !== null && !/^[1-9]\d{0,9}$/.test(userId)) {
    return send(res, 400, { error: "Invalid user ID." });
  }
  if (size !== null && !["small", "full"].includes(size)) {
    return send(res, 400, { error: "Invalid photo size." });
  }
  const caller = verifySession(req, res);
  if (!caller) return;
  const response = await readWebProfile(caller, userId ?? String(caller.id));
  if (!response.ok) return upstreamError(res, response, "42 could not serve this profile.");
  const profile = await response.json();
  const { id } = profile;
  const image = webProfileImage(profile);
  if (typeof id !== "number" || (userId !== null && id !== Number(userId))) {
    return send(res, 502, { error: "42 returned a different user for this photo." });
  }
  const source = size === "full" ? image?.link : image?.versions?.small || image?.link;
  if (typeof source !== "string") return send(res, 404, { error: "No profile photo." });
  const photo = new URL(source);
  if (
    photo.origin !== avatarOrigin ||
    !photo.pathname.startsWith("/users/") ||
    photo.username ||
    photo.password
  ) {
    return send(res, 404, { error: "Unsupported profile photo URL." });
  }

  return sendPhoto(res, caller, photo, { userId: id, size: size ?? "small" });
}

async function sendPhoto(res, session, photo, metadata, allowSvg = false) {
  const { body, contentType, status } = await readPortalImage(
    session.cookieSession,
    photo,
    maxAvatarBytes,
  );
  if (status !== 200)
    return send(res, status >= 400 ? status : 502, { error: "42 could not serve this image." });
  const type = contentType.split(";")[0].trim().toLowerCase();
  if (!(avatarTypes.has(type) || (allowSvg && type === "image/svg+xml")) || !body?.length) {
    return send(res, 502, { error: "42 returned an unsupported image." });
  }
  return send(res, 200, { ...metadata, uri: `data:${type};base64,${body.toString("base64")}` });
}

export async function handle(req, res) {
  if (
    (process.env.FUNCTIONS_EMULATOR === "true" ||
      (process.env.REVIEW_USERNAME && process.env.REVIEW_PASSWORD)) &&
    req.headers.authorization?.startsWith("Bearer portal_")
  ) {
    const reviewModule = process.env._42GO_FUNCTIONS === "1" ? "./review.js" : "./review/server.ts";
    const review = await import(reviewModule);
    if (await review.isReviewSession(req)) return review.handleReview(req, res);
  }
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/search-photo") {
    const sources = url.searchParams.getAll("source");
    const source = sources[0];
    const photo = source && source.length <= 2048 && URL.canParse(source) ? new URL(source) : null;
    if (
      sources.length !== 1 ||
      [...url.searchParams.keys()].some((key) => key !== "source") ||
      !photo ||
      photo.origin !== avatarOrigin ||
      photo.username ||
      photo.password ||
      photo.search ||
      photo.hash ||
      !/^\/users\/[a-zA-Z0-9/_-]+\.(?:jpe?g|png|webp|gif)$/i.test(photo.pathname)
    )
      return send(res, 400, { error: "Invalid search photo URL." });
    const session = verifySession(req, res);
    if (!session) return;
    return sendPhoto(res, session, photo, { source });
  }
  if (req.method === "GET" && url.pathname === "/health")
    return send(res, 200, { service: "42go-sign-in" });
  if (await handlePortal(req, res, url)) return;
  if (req.method === "GET" && url.pathname === "/achievement-icon") {
    const path = url.searchParams.get("path");
    if (
      !/^\/achievement\/image\/[1-9]\d{0,9}\/[a-z\d_.-]+\.(?:svg|png|jpe?g|webp)$/i.test(path ?? "")
    ) {
      return send(res, 400, { error: "Invalid achievement icon path." });
    }
    const session = verifySession(req, res);
    if (!session) return;
    return sendPhoto(res, session, new URL(path, avatarOrigin), {}, true);
  }
  if (req.method === "GET" && url.pathname === "/avatar")
    return sendAvatar(req, res, url.searchParams.get("userId"), url.searchParams.get("size"));
  return send(res, 404, { error: "Not found." });
}
