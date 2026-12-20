const srv = (name, host, m = P_PLAIN_M, tv = P_PLAIN_TV) => ({
  name,
  movie: (id) => `https://${host}${m(id)}`,
  tv: (id, s, e) => `https://${host}${tv(id, s, e)}`,
});
const P_EMBED_M = (id) => `/embed/movie/${id}`;
const P_EMBED_TV = (id, s, e) => `/embed/tv/${id}/${s}/${e}`;
const P_PLAIN_M = (id) => `/movie/${id}`;
const P_PLAIN_TV = (id, s, e) => `/tv/${id}/${s}/${e}`;
const P_WATCH_M = (id) => `/watch/movie/${id}`;
const P_WATCH_TV = (id, s, e) => `/watch/tv/${id}/${s}/${e}`;
const wq =
  (f, q) =>
  (...a) =>
    f(...a) + "?" + q;
const A = "autoplay=true",
  N = A + "&autonext=true",
  A1 = "autoplay=1";
const embedDefs = [srv("Example", "example.com", P_EMBED_M, P_EMBED_TV)];
const embedServers = Object.fromEntries(
  embedDefs.map((s, i) => [String(i + 1), s]),
);
const dubQ = (t, q) => (t === "dub" ? q : "");
const SM = (m) => `mal/${m}`,
  SA = (a) => `ani/${a}`,
  ID = (a) => a;
const aniPair = (
  name,
  base,
  tail,
  malSeg = SM,
  aniSeg = ID,
  l1 = "Mal",
  l2 = "Anilist",
) => [
  [
    `${name} (${l1})`,
    (mal, ani, ep, t) => `https://${base}/${malSeg(mal, ani)}/${ep}${tail(t)}`,
  ],
  [
    `${name} (${l2})`,
    (mal, ani, ep, t) => `https://${base}/${aniSeg(ani)}/${ep}${tail(t)}`,
  ],
];
const animeDefs = [
  [
    "Example (Anilist)",
    (mal, ani, ep, t) => `https://example.com/anime/${ani}/${ep}/${t}`,
  ],
];
const animeServers = { sub: {}, dub: {} };
animeDefs.forEach(([name, fn], idx) => {
  const k = String(idx + 1);
  animeServers.sub[k] = {
    name,
    url: (mal, ani, ep) => fn(mal, ani, ep, "sub"),
  };
  animeServers.dub[k] = {
    name,
    url: (mal, ani, ep) => fn(mal, ani, ep, "dub"),
  };
});
if (typeof window !== "undefined") {
  window.embedServers = embedServers;
  window.animeServers = animeServers;
}
