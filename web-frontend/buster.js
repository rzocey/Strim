const _ANI_BASE =
  "id idMal format status episodes season seasonYear startDate { year month day } title { romaji english userPreferred } coverImage { extraLarge large medium }";
const _ANI_ST = "studios(isMain: true) { nodes { name isAnimationStudio } }";
const _ANI_REL2 = `relations { edges { relationType node { ${_ANI_BASE} ${_ANI_ST} relations { edges { relationType node { ${_ANI_BASE} } } } } } }`;
const _ANI_REL_Q = `query ($mId: Int) { Media(id: $mId) { ${_ANI_BASE} ${_ANI_ST} ${_ANI_REL2} } }`;
const _fmtAniDate = (sd, fb = "") =>
  sd?.year
    ? `${sd.year}-${String(sd.month || 1).padStart(2, "0")}-${String(sd.day || 1).padStart(2, "0")}`
    : fb;
const _stripDiacritics = (s) =>
  (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
const _aniTitles = (t) =>
  [t?.english, t?.romaji, t?.userPreferred].filter(Boolean);
const _aniTitle = (t, fb = "") =>
  t?.english || t?.romaji || t?.userPreferred || fb;
const _byAniYr = (a, b) =>
  (a.node?.startDate?.year || 0) - (b.node?.startDate?.year || 0);
var app = window.app || {};
Object.assign(app, {
  animeCache: {},
  aniCache: {},
  aniInFlight: {},
  getAniCover(coverObj) {
    if (!coverObj) return "";
    if (typeof coverObj === "string") return coverObj;
    const pq = this.uiPrefs?.posterQuality || "high";
    const preferred = this.getImageSize("ani", pq);
    return (
      coverObj[preferred] ||
      coverObj.large ||
      coverObj.extraLarge ||
      coverObj.medium ||
      ""
    );
  },
  getAnimeBaseTitle(str) {
    return (str || "")
      .replace(
        /\s*[:\-~]?\s*(?:(?:the\s+)?final\s+season|(?:[0-9]+(?:st|nd|rd|th)?|first|second|third|fourth|fifth|sixth)?\s*(?:season|cour|part)\s*(?:[0-9]+(?:st|nd|rd|th)?)?).*$/i,
        "",
      )
      .replace(/\s+(?:[0-9]+|ii|iii|iv|v|vi|vii|viii)\s*$/i, "")
      .replace(/\s*\((?:tv|ona|ova|special|season\s*\d+)\)\s*$/i, "")
      .trim();
  },
  isAnimeSeasonSequel(str, allowMid = true) {
    if (!str) return false;
    if (
      /\b(?:season\s*0*(?:[2-9]|\d{2,})|0*(?:[2-9]|\d{2,})(?:st|nd|rd|th)\s+season|(?:the\s+)?final\s+season|(?:second|third|fourth|fifth|sixth)\s+(?:season|cour|part)|part\s*0*(?:[2-9]|\d{2,})|cour\s*0*(?:[2-9]|\d{2,})|0*(?:[2-9]|\d{2,})(?:nd|rd|th)\s+(?:cour|part)|s0*(?:[2-9]|\d{2,}))\b/i.test(
        str,
      )
    )
      return true;
    if (
      allowMid &&
      /\b(?:[2-9](?:nd|rd|th)|ii|iii|iv|v|vi|vii|viii|ix|x)\b/i.test(str)
    )
      return true;
    return /(?:[:\-]\s*|\s+)(?:ii|iii|iv|v|vi|vii|viii|ix|x|[2-9])\s*$/i.test(
      str,
    );
  },
  isUnreleasedAniMedia(m) {
    if (!m) return false;
    if (m.status === "CANCELLED" || m.status === "NOT_YET_RELEASED")
      return true;
    if (m.startDate?.year) {
      const sDate = new Date(
        m.startDate.year,
        (m.startDate.month || 1) - 1,
        m.startDate.day || 1,
      );
      if (sDate > new Date()) return true;
    }
    return false;
  },
  isAnimeOvaOrSpecial(it) {
    if (!it) return false;
    const idStr = it.id
      ? String(it.id).startsWith("ani_")
        ? String(it.id)
        : "ani_" + it.id
      : "";
    const cachedMeta =
      (idStr && this.animeCache && this.animeCache[idStr]) || {};
    const fmt =
      it.format || it.animeFormat || cachedMeta.animeFormat || it.type || "";
    if (["OVA", "SPECIAL", "Special"].includes(fmt)) return true;
    if (fmt && fmt !== "TV" && fmt !== "MOVIE") return false;
    if (!fmt) {
      const rawQ = _aniTitle(it.title, it.title || it.name || "");
      const romQ = it.title?.romaji || it.romaji || "";
      return (
        /\b(?:ova|special|specials)\b/i.test(rawQ) ||
        /\b(?:ova|special|specials)\b/i.test(romQ)
      );
    }
    return false;
  },
  toAniCard(m, isMovie = false) {
    if (!m) return null;
    const seeded = this.seedAniMediaCache(m) || {};
    const isMovieFmt = isMovie || m.format === "MOVIE";
    const skipTmdbPoster = this.isAnimeOvaOrSpecial(m);
    const tvType =
      { OVA: "OVA", ONA: "ONA", SPECIAL: "Special", TV_SHORT: "Short" }[
        m.format
      ] || "Scripted";
    const rawTitle = _aniTitle(m.title);
    const title = rawTitle
      .replace(/\s*[:\-–—~]?\s*\((?:tv|tv\s+series)\)\s*$/i, "")
      .trim();
    const dateStr = _fmtAniDate(m.startDate);
    return {
      id: "ani_" + m.id,
      ani_id: m.id,
      mal_id: m.idMal || m.id,
      title: title,
      name: title,
      romaji: m.title?.romaji || "",
      media_type: isMovieFmt ? "movie" : "tv",
      type: isMovieFmt ? "movie" : tvType,
      animeFormat: m.format || null,
      poster_path:
        (!skipTmdbPoster && seeded.tmdbPoster) ||
        this.getAniCover(m.coverImage),
      backdrop_path:
        m.bannerImage || m.coverImage?.extraLarge || m.coverImage?.large || "",
      year: m.startDate?.year ? String(m.startDate.year) : "",
      release_date: dateStr,
      first_air_date: dateStr,
      vote_average: m.averageScore ? m.averageScore / 10 : 0,
      overview: (m.description || "").replace(/<[^>]*>/g, ""),
      country: m.countryOfOrigin || "JP",
      genres: m.genres || [],
      runtime: m.duration || null,
      studios: seeded.studios || [],
      season: seeded.season || null,
      episodes: m.episodes || null,
      trailer: m.trailer || null,
      is_anime: true,
      is_anilist: true,
    };
  },
  ANI_SIM_FIELDS: `${_ANI_BASE} isAdult countryOfOrigin genres averageScore`,
  ANI_MEDIA_QUERY: `query ($id: Int) { Media(id: $id) { ${_ANI_BASE} title { native } ${_ANI_ST} bannerImage description duration averageScore genres countryOfOrigin trailer { id site } ${_ANI_REL2} } }`,
  async enrichAnimeTmdbPosters(items, reqId = null) {
    if (!Array.isArray(items) || items.length === 0) return;
    const targets = items.filter(
      (it) => it && String(it.id).startsWith("ani_"),
    );
    if (targets.length === 0) return;
    const swapCardPoster = (idStr, posterPath) => {
      if (!posterPath) return;
      const url = this.getImg(posterPath, "poster");
      document
        .querySelectorAll(
          `.poster-card[data-show-id="${idStr}"] img.poster-img`,
        )
        .forEach((img) => {
          if (img.getAttribute("src") !== url) {
            img.classList.remove("loaded");
            img.src = url;
          }
        });
      if (this.cardItemCache && this.cardItemCache[idStr]) {
        this.cardItemCache[idStr].poster_path = posterPath;
      }
    };
    const removeBlockedCard = (it, idStr) => {
      it._blockedByTmdb = true;
      document
        .querySelectorAll(`.poster-card[data-show-id="${idStr}"]`)
        .forEach((c) => c.remove());
    };
    const pending = [];
    targets.forEach((it) => {
      if (this.isAnimeOvaOrSpecial(it)) return;
      const idStr = String(it.id);
      const cached = this.animeCache && this.animeCache[idStr];
      if (cached && cached.tmdbPosterMiss) return;
      if (cached && cached.tmdbPoster) {
        if (cached.tmdbId) it.tmdbId = cached.tmdbId;
        if (this.isBlocked(it, it.media_type))
          return removeBlockedCard(it, idStr);
        it.poster_path = cached.tmdbPoster;
        swapCardPoster(idStr, cached.tmdbPoster);
        return;
      }
      pending.push(it);
    });
    if (pending.length === 0) return;
    const tmdbKey = this.getTmdbMediaKey();
    const cleanAniTitle = (s) =>
      (s || "")
        .replace(/\s*\(\d{4}\)\s*$/i, "")
        .replace(/\s*[:\-–—~]?\s*\((?:tv|tv\s+series|ona|web)\)\s*$/i, "")
        .replace(/\s+\b(?:tv)\b\s*$/i, "")
        .trim();
    const getBase = (s) =>
      cleanAniTitle(s)
        .split(/[:\-–—~]/)[0]
        .trim();
    const norm = (s) => this.normTitle(cleanAniTitle(s));
    let timedOut = false;
    let idx = 0;
    const isStale = () =>
      timedOut || (reqId !== null && reqId !== this.exploreReqId);
    const raceAll = (arr) =>
      Promise.race([
        Promise.all(arr),
        new Promise((r) =>
          setTimeout(() => {
            timedOut = true;
            r();
          }, 4000),
        ),
      ]);
    await raceAll(
      Array.from({ length: Math.min(5, pending.length) }, () =>
        (async () => {
          while (idx < pending.length) {
            if (isStale()) break;
            const it = pending[idx++];
            const idStr = String(it.id);
            const mType = it.media_type === "movie" ? "movie" : "tv";
            const rawQ = it.title || it.name || it.romaji || "";
            const cachedMeta =
              (this.animeCache && this.animeCache[idStr]) || {};
            const fmt =
              it.animeFormat || cachedMeta.animeFormat || it.type || "";
            const isSpinoffOrSub =
              ["TV_SHORT", "ONA", "Short"].includes(fmt) ||
              Boolean(cachedMeta.hasParent) ||
              this.isAnimeSeasonSequel(rawQ) ||
              this.isAnimeSeasonSequel(it.romaji || "");
            const cleanQ = cleanAniTitle(rawQ);
            const baseQ = getBase(rawQ);
            const romQ = cleanAniTitle(it.romaji || "");
            const queries = [
              ...new Set(
                (isSpinoffOrSub
                  ? [cleanQ, romQ]
                  : [cleanQ, romQ, baseQ]
                ).filter((q) => q && q.length >= 2),
              ),
            ];
            if (queries.length === 0) continue;
            const fullNorms = [
              ...new Set([cleanQ, romQ].map(norm).filter(Boolean)),
            ];
            const forbiddenNorms = new Set();
            (cachedMeta.parentTitles || []).forEach((pt) => {
              [norm(pt), norm(getBase(pt))].forEach((n) => {
                if (n && !fullNorms.includes(n)) forbiddenNorms.add(n);
              });
            });
            [rawQ, it.romaji || ""].forEach((t) => {
              const bn = norm(getBase(t)),
                fn = norm(cleanAniTitle(t));
              if (bn && fn && bn !== fn) forbiddenNorms.add(bn);
            });
            const subNorms = [rawQ, it.romaji || ""]
              .map((t) => {
                const pts = cleanAniTitle(t)
                  .split(/[:\-–—~]/)
                  .map((s) => s.trim())
                  .filter(Boolean);
                return pts.length > 1 ? norm(pts[pts.length - 1]) : "";
              })
              .filter((s) => s.length >= 5);
            const baseNorm = norm(baseQ);
            const itYr = parseInt(it.year, 10) || 0;
            try {
              let match = null;
              for (const qStr of queries) {
                if (isStale()) break;
                const sig =
                  reqId !== null && this._exploreAbortCtrl
                    ? this._exploreAbortCtrl.signal
                    : null;
                const res = await this.api(
                  `/search/${mType}`,
                  { query: qStr },
                  tmdbKey,
                  false,
                  sig,
                );
                if (isStale()) break;
                const hits = (res && res.results) || [];
                match = hits.find((h) => {
                  if (!h || !h.poster_path) return false;
                  const isAnim =
                    this.isAnimeItem(h) ||
                    (Array.isArray(h.genre_ids) &&
                      h.genre_ids.includes(16) &&
                      ["JP", "KR", "CN"].some(
                        (c) =>
                          (h.origin_country || []).includes(c) ||
                          h.original_language ===
                            (c === "JP" ? "ja" : c === "KR" ? "ko" : "zh"),
                      ));
                  if (!isAnim) return false;
                  const hN = norm(h.title || h.name);
                  const hOn = norm(h.original_title || h.original_name);
                  const hYr = parseInt(this.getItemYear(h), 10) || 0;
                  if (itYr && hYr && Math.abs(hYr - itYr) > 2) return false;
                  if (
                    !fullNorms.includes(hN) &&
                    !fullNorms.includes(hOn) &&
                    (forbiddenNorms.has(hN) || forbiddenNorms.has(hOn))
                  )
                    return false;
                  if (fullNorms.some((tn) => hN === tn || hOn === tn))
                    return true;
                  if (isSpinoffOrSub && subNorms.length > 0) {
                    return (
                      subNorms.some(
                        (sn) => hN.endsWith(sn) || hOn.endsWith(sn),
                      ) &&
                      [baseNorm, norm(getBase(it.romaji || ""))]
                        .filter(Boolean)
                        .some((b) => hN.startsWith(b) || hOn.startsWith(b))
                    );
                  }
                  return (
                    !isSpinoffOrSub &&
                    fmt === "TV" &&
                    (!itYr || !hYr || Math.abs(hYr - itYr) <= 1) &&
                    Boolean(baseNorm) &&
                    (hN === baseNorm || hOn === baseNorm)
                  );
                });
                if (match) break;
              }
              if (isStale()) break;
              const cEntry =
                this.animeCache[idStr] || (this.animeCache[idStr] = {});
              if (match) {
                it.poster_path = match.poster_path;
                if (match.id) it.tmdbId = cEntry.tmdbId = match.id;
                cEntry.tmdbPoster = match.poster_path;
                if (this.isBlocked(match, mType)) removeBlockedCard(it, idStr);
                else if (!timedOut) swapCardPoster(idStr, match.poster_path);
              } else {
                cEntry.tmdbPosterMiss = true;
              }
              this.persistCache("anime");
            } catch (e) {}
          }
        })(),
      ),
    );
  },
  aniRateLimitedUntil: 0,
  aniConsec429: 0,
  _aniQueue: [],
  _aniDraining: false,
  _aniLastNetAt: 0,
  _aniLastShowinfoNetAt: 0,
  makeAniCacheKey(query, variables = {}) {
    const cleanQ = (query || "").replace(/\s+/g, " ").trim();
    let h1 = 2166136261;
    let h2 = 5381;
    for (let i = 0; i < cleanQ.length; i++) {
      const c = cleanQ.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619);
      h2 = ((h2 << 5) + h2 + c) | 0;
    }
    const qHash = `ak_${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}`;
    const normV = this.normalizeParams(variables);
    return normV ? `${qHash}?${normV}` : qHash;
  },
  isAniRateLimited() {
    return Date.now() < (this.aniRateLimitedUntil || 0);
  },
  getAniRateLimitRemainingMs() {
    return Math.max(0, (this.aniRateLimitedUntil || 0) - Date.now());
  },
  tripAniRateLimit(retryAfterSec = 0) {
    this.aniConsec429 = Math.min((this.aniConsec429 || 0) + 1, 4);
    const steps = [15000, 30000, 45000, 60000];
    const cd =
      retryAfterSec > 0
        ? Math.min(Math.max(retryAfterSec * 1000, 15000), 65000)
        : steps[this.aniConsec429 - 1];
    this.aniRateLimitedUntil = Math.max(
      this.aniRateLimitedUntil || 0,
      Date.now() + cd,
    );
  },
  enqueueAniNet(fn, priority = "high", isCancelled = null) {
    return new Promise((resolve) => {
      const job = { fn, resolve, priority, isCancelled };
      if (priority === "high") {
        const idx = this._aniQueue.findIndex((j) => j.priority !== "high");
        if (idx === -1) this._aniQueue.push(job);
        else this._aniQueue.splice(idx, 0, job);
      } else {
        this._aniQueue.push(job);
      }
      this._drainAniQueue();
    });
  },
  async _drainAniQueue() {
    if (this._aniDraining) return;
    this._aniDraining = true;
    try {
      while (this._aniQueue && this._aniQueue.length > 0) {
        const item = this._aniQueue.shift();
        if (
          (item.isCancelled && item.isCancelled()) ||
          this.isAniRateLimited()
        ) {
          item.resolve(null);
          continue;
        }
        const wait = 900 - (Date.now() - (this._aniLastNetAt || 0));
        if (wait > 0) {
          await new Promise((r) => setTimeout(r, wait));
        }
        if (
          (item.isCancelled && item.isCancelled()) ||
          this.isAniRateLimited()
        ) {
          item.resolve(null);
          continue;
        }
        this._aniLastNetAt = Date.now();
        const res = await item.fn().catch(() => null);
        item.resolve(res);
      }
    } finally {
      this._aniDraining = false;
      if (this._aniQueue && this._aniQueue.length > 0) {
        this._drainAniQueue();
      }
    }
  },
  async waitShowinfoAniBuffer(reqId) {
    const now = Date.now();
    const elapsed = now - (this._aniLastShowinfoNetAt || 0);
    if (this._aniLastShowinfoNetAt && elapsed < 3000) {
      const waitMs = Math.max(1200, Math.min(3000 - elapsed, 2500));
      await new Promise((r) => setTimeout(r, waitMs));
      if (reqId !== this.siReqId || this.currentView !== "showinfo")
        return false;
    }
    this._aniLastShowinfoNetAt = Date.now();
    return true;
  },
  isAniCached(query, variables = {}) {
    return Boolean(
      this.aniCache?.[this.makeAniCacheKey(query, variables)]?.data,
    );
  },
  async aniApi(query, variables = {}, forceRefresh = false, opts = {}) {
    const cleanQ = (query || "").replace(/\s+/g, " ").trim();
    const cacheKey = this.makeAniCacheKey(cleanQ, variables);
    if (!forceRefresh && this.aniCache) {
      const c = this.lruGet(this.aniCache, cacheKey);
      if (c) {
        const isDynamic =
          cleanQ.includes("TRENDING_DESC") || cleanQ.includes("Page");
        const isStale =
          isDynamic && c._ts && Date.now() - c._ts > 2 * 60 * 60 * 1000;
        if (
          isStale &&
          !this.isAniRateLimited() &&
          !(this._aniQueue && this._aniQueue.length > 0) &&
          (!this.aniInFlight || !this.aniInFlight[cacheKey])
        ) {
          c._ts = Date.now();
          setTimeout(() => {
            if (!this.isAniRateLimited())
              this.aniApi(query, variables, true, { priority: "low" }).catch(
                () => {},
              );
          }, 250);
        }
        return c;
      }
    }
    if (this.isAniRateLimited()) return null;
    return this._runInFlight("aniInFlight", cacheKey, () => {
      if (this.isAniRateLimited()) return Promise.resolve(null);
      return this.enqueueAniNet(
        async () => {
          if (this.isAniRateLimited()) return null;
          const fetchAni = async () => {
            let tId = null;
            let cancelPoll = null;
            const ctrl =
              typeof AbortController !== "undefined"
                ? new AbortController()
                : null;
            const sig = ctrl ? ctrl.signal : undefined;
            if (ctrl) tId = setTimeout(() => ctrl.abort(), 24000);
            if (opts?.isCancelled && ctrl) {
              const startAt = Date.now();
              cancelPoll = setInterval(() => {
                if (Date.now() - startAt >= 450 && opts.isCancelled())
                  ctrl.abort();
              }, 200);
            }
            try {
              const reqOpts = {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ query, variables }),
                ...(sig ? { signal: sig } : {}),
              };
              return await fetch(ANILIST_URL, reqOpts);
            } finally {
              if (tId) clearTimeout(tId);
              if (cancelPoll) clearInterval(cancelPoll);
            }
          };
          try {
            const r = await fetchAni();
            if (!r) return null;
            if (r.status === 429) {
              const ra = parseInt(r.headers?.get?.("Retry-After") || "0", 10);
              this.tripAniRateLimit(isNaN(ra) ? 0 : ra);
              return null;
            }
            if (!r.ok) return null;
            const data = await r.json();
            if (data && data.data) {
              this.aniConsec429 = 0;
              this.aniRateLimitedUntil = 0;
              data._ts = Date.now();
              this.lruSet(this.aniCache, cacheKey, data, "ani");
            }
            return data;
          } catch (e) {
            const isAbort =
              e?.name === "AbortError" || e?.name === "TimeoutError";
            if (
              !isAbort &&
              (typeof navigator === "undefined" || navigator.onLine !== false)
            ) {
              this.tripAniRateLimit(0);
            }
            return null;
          }
        },
        opts?.priority || "high",
        opts?.isCancelled || null,
      );
    });
  },
  getSeasonNameByMonth(mo) {
    return mo >= 1 && mo <= 12
      ? ["Winter", "Spring", "Summer", "Fall"][Math.floor((mo - 1) / 3)]
      : "";
  },
  resolveAnimeSeason(media) {
    if (!media) return null;
    if (media.season) return media.season;
    const mo =
      media.startDate?.month ||
      (typeof media.month === "number" ? media.month : null);
    return this.getSeasonNameByMonth(mo).toUpperCase() || null;
  },
  _toAniChainNode(n, season, extra = {}) {
    const nSt = (n?.studios?.nodes || [])
      .filter((s) => s?.name && s.isAnimationStudio)
      .map((s) => s.name);
    const stList = nSt.length
      ? nSt
      : (n?.studios?.nodes || []).filter((s) => s?.name).map((s) => s.name);
    return {
      id: n.id,
      idMal: n.idMal || n.id,
      episodes: n.episodes || null,
      format: n.format,
      season,
      broadcastSeason: n.season || this.resolveAnimeSeason(n) || null,
      startDate: n.startDate || null,
      title: n.title || null,
      studios: stList,
      poster_path:
        this.getAniCover(n.coverImage) ||
        this.animeCache?.[`ani_${n.id}`]?.poster_path ||
        "",
      ...extra,
    };
  },
  seedAniMediaCache(m) {
    if (!m || !m.id) return null;
    const studios = (m.studios?.nodes || [])
      .filter((s) => s?.isAnimationStudio)
      .map((s) => s.name);
    const entry = {
      aniId: m.id,
      malId: m.idMal || m.id,
      animeFormat: m.format,
      romaji: m.title?.romaji || "",
      season: this.resolveAnimeSeason(m),
      seasonYear: m.seasonYear || m.startDate?.year || null,
      episodes: m.episodes || null,
      genres: m.genres || [],
      studios: studios,
      trailer: m.trailer || null,
      poster_path: this.getAniCover(m.coverImage) || "",
      relations: m.relations || null,
    };
    const edges = m.relations?.edges || [];
    const pEdges = edges.filter(
      (e) =>
        ["PARENT", "MAIN_STORY", "FULL_STORY"].includes(e?.relationType) ||
        (m.format !== "TV" && e?.relationType === "PREQUEL"),
    );
    entry.hasParent = pEdges.length > 0;
    entry.parentTitles = [];
    pEdges.forEach((e) => {
      _aniTitles(e?.node?.title).forEach((t) => entry.parentTitles.push(t));
    });
    const tvSeq = edges.filter(
      (e) =>
        e.relationType === "SEQUEL" &&
        ["TV", "TV_SHORT", "ONA"].includes(e.node?.format),
    );
    if (
      tvSeq.length > 0 &&
      tvSeq.some(
        (e) => e.node?.episodes && (e.node?.title || e.node?.startDate),
      )
    ) {
      const chain = [this._toAniChainNode(m, 1)];
      let curS = 1;
      tvSeq.sort(_byAniYr);
      tvSeq.forEach((e) => {
        if (e.node && e.node.status !== "CANCELLED")
          chain.push(this._toAniChainNode(e.node, ++curS));
      });
      if (chain.length > 1) entry.sequelChain = chain;
    }
    return (this.animeCache["ani_" + m.id] = Object.assign(
      this.animeCache["ani_" + m.id] || {},
      entry,
    ));
  },
  async resolveAniStudioStaffIds(
    aniStudioIds,
    aniStaffIds,
    isCancelled = null,
  ) {
    if (
      (!aniStudioIds || aniStudioIds.length === 0) &&
      (!aniStaffIds || aniStaffIds.length === 0)
    )
      return null;
    const cacheKey = `st_sf_v4_${(aniStudioIds || []).join(",")}_${(aniStaffIds || []).join(",")}`;
    if (this.animeCache) {
      const c = this.lruGet(this.animeCache, cacheKey);
      if (c) return c;
    }
    const aniOpts = isCancelled ? { isCancelled } : {};
    const aborted = () =>
      Boolean((isCancelled && isCancelled()) || this.isAniRateLimited());
    const idSets = [];
    if (aniStudioIds && aniStudioIds.length > 0) {
      if (aborted()) return null;
      const stNodeFields =
        "id title { romaji english userPreferred } relations { edges { relationType node { id format title { romaji english userPreferred } } } }";
      let stFields = "";
      for (let p = 1; p <= 8; p++) {
        stFields += ` m${p}: media(page: ${p}, perPage: 25, sort: [POPULARITY_DESC]) { nodes { ${stNodeFields} } }`;
      }
      const stGql = `query ($ids: [Int]) { Page(page: 1, perPage: 25) { studios(id_in: $ids) { id${stFields} } } }`;
      const stRes = await this.aniApi(
        stGql,
        { ids: aniStudioIds },
        false,
        aniOpts,
      );
      if (stRes === null || aborted()) return null;
      const stSet = new Set();
      let pQueue = [];
      const getBases = (tObj) =>
        _aniTitles(tObj)
          .map((t) => this.normTitle(this.getAnimeBaseTitle(t)))
          .filter((b) => b && b.length >= 3);
      const collectPrequels = (nodes) => {
        (nodes || []).forEach((n) => {
          if (!n?.id) return;
          stSet.add(n.id);
          const nBases = getBases(n.title);
          (n.relations?.edges || []).forEach((e) => {
            if (
              (e.relationType === "PREQUEL" || e.relationType === "PARENT") &&
              e.node?.id &&
              ["TV", "TV_SHORT", "ONA", "OVA"].includes(e.node.format) &&
              !stSet.has(e.node.id)
            ) {
              const eBases = getBases(e.node.title);
              if (
                nBases.length > 0 &&
                eBases.some((eb) => nBases.includes(eb))
              ) {
                stSet.add(e.node.id);
                pQueue.push(e.node.id);
              }
            }
          });
        });
      };
      (stRes?.data?.Page?.studios || []).forEach((st) => {
        for (let p = 1; p <= 8; p++) collectPrequels(st?.[`m${p}`]?.nodes);
      });
      for (let hop = 0; hop < 4 && pQueue.length > 0; hop++) {
        if (aborted()) return null;
        const batch = [...new Set(pQueue)].slice(0, 50);
        pQueue = [];
        const pGql = `query ($ids: [Int]) { Page(page: 1, perPage: 50) { media(id_in: $ids, type: ANIME) { ${stNodeFields} } } }`;
        const pRes = await this.aniApi(pGql, { ids: batch }, false, aniOpts);
        if (aborted()) return null;
        collectPrequels(pRes?.data?.Page?.media);
      }
      idSets.push(stSet);
    }
    if (aniStaffIds && aniStaffIds.length > 0) {
      const staffRolesMap = new Map();
      const missingIds = [];
      aniStaffIds.forEach((id) => {
        const c = this.animeCache
          ? this.lruGet(this.animeCache, "sf_roles_" + id)
          : null;
        if (c) staffRolesMap.set(id, c);
        else missingIds.push(id);
      });
      if (missingIds.length > 0) {
        const staffAccum = new Map();
        missingIds.forEach((id) => staffAccum.set(id, new Set()));
        let currentStart = 1;
        const batchCount = 8;
        const maxBatches = 3;
        for (let b = 0; b < maxBatches; b++) {
          if (aborted()) return null;
          let fields = "";
          if (b === 0)
            fields +=
              " staffMedia(page: 1, perPage: 25, sort: [POPULARITY_DESC]) { nodes { id } }";
          for (let i = 0; i < batchCount; i++) {
            const p = currentStart + i;
            fields += ` m${p}: characterMedia(page: ${p}, perPage: 25, sort: [POPULARITY_DESC]) { pageInfo { hasNextPage } edges { node { id } } }`;
          }
          const sfGql = `query ($ids: [Int]) { Page(page: 1, perPage: 25) { staff(id_in: $ids) { id${fields} } } }`;
          const sfRes = await this.aniApi(
            sfGql,
            { ids: missingIds },
            false,
            aniOpts,
          );
          if (aborted()) return null;
          if (!sfRes || !sfRes.data) {
            if (b === 0 && sfRes === null) return null;
            break;
          }
          const staffList = sfRes.data.Page?.staff || [];
          let anyHasNext = false;
          staffList.forEach((sf) => {
            const acc = staffAccum.get(sf.id);
            if (!acc) return;
            if (sf.staffMedia?.nodes)
              sf.staffMedia.nodes.forEach((n) => {
                if (n?.id) acc.add(n.id);
              });
            for (let i = 0; i < batchCount; i++) {
              const m = sf[`m${currentStart + i}`];
              if (!m) continue;
              if (m.pageInfo?.hasNextPage) anyHasNext = true;
              (m.edges || []).forEach((e) => {
                if (e.node?.id) acc.add(e.node.id);
              });
            }
          });
          if (!anyHasNext) break;
          currentStart += batchCount;
        }
        missingIds.forEach((id) => {
          const acc = staffAccum.get(id);
          const data = acc ? Array.from(acc) : [];
          staffRolesMap.set(id, data);
          this.lruSet(this.animeCache, "sf_roles_" + id, data, "anime");
        });
      }
      aniStaffIds.forEach((id) => {
        idSets.push(new Set(staffRolesMap.get(id) || []));
      });
    }
    let result = null;
    if (idSets.length === 1) result = Array.from(idSets[0]);
    else if (idSets.length > 1)
      result = Array.from(idSets[0]).filter((id) =>
        idSets.every((s) => s.has(id)),
      );
    if (Array.isArray(result) && result.length > 0) {
      this.lruSet(this.animeCache, cacheKey, result, "anime");
    }
    return result;
  },
  similarScrollPos: 0,
  searchAniStudio: function (query, target) {
    this.runDebouncedSearch(
      "aniStudioTimer",
      this.$g("filter-ani-studio-drop"),
      query,
      async (q) => {
        const res = await this.aniApi(
          `query ($s: String) { Page(page: 1, perPage: 15) { studios(search: $s, sort: [SEARCH_MATCH, FAVOURITES_DESC]) { id name isAnimationStudio } } }`,
          { s: q },
        );
        return (res?.data?.Page?.studios || [])
          .map((st) =>
            this.renderDropItemHtml(
              "aniStudio",
              st.id,
              st.name,
              st.isAnimationStudio ? "Studio" : "Producer",
              target,
            ),
          )
          .join("");
      },
    );
  },
  searchAniStaff: function (query, target) {
    this.runDebouncedSearch(
      "aniStaffTimer",
      this.$g("filter-ani-staff-drop"),
      query,
      async (q) => {
        const res = await this.aniApi(
          `query ($s: String) { Page(page: 1, perPage: 12) { staff(search: $s, sort: [SEARCH_MATCH, FAVOURITES_DESC]) { id name { full } primaryOccupations } } }`,
          { s: q },
        );
        return (res?.data?.Page?.staff || [])
          .map((st) =>
            this.renderDropItemHtml(
              "aniStaff",
              st.id,
              st.name?.full || "Unknown",
              (st.primaryOccupations && st.primaryOccupations[0]) || "Staff",
              target,
            ),
          )
          .join("");
      },
    );
  },
  aniTagsCache: null,
  aniTagsPromise: null,
  async getAniTagsCache() {
    if (this.aniTagsCache && this.aniTagsCache.length > 0)
      return this.aniTagsCache;
    if (this.aniTagsPromise) return this.aniTagsPromise;
    this.aniTagsPromise = (async () => {
      try {
        const stored = this.$storeGet("aniTagsList", null);
        if (stored && Array.isArray(stored) && stored.length > 0) {
          this.aniTagsCache = stored;
          return stored;
        }
        const gql = `query { MediaTagCollection { name category isAdult } }`;
        const res = await this.aniApi(gql);
        const raw = res?.data?.MediaTagCollection || [];
        const valid = raw
          .filter((t) => !t.isAdult && t.name)
          .map((t) => ({
            id: t.name,
            name: t.name,
            category: t.category || "Theme",
          }));
        if (valid.length > 0) {
          this.aniTagsCache = valid;
          this.$storeSet("aniTagsList", valid);
          return valid;
        }
      } catch (e) {}
      return [];
    })();
    return this.aniTagsPromise;
  },
  async searchAniTag(query, target) {
    const drop = this.$g("filter-ani-tag-drop");
    if (!drop) return;
    const q = (query || "").trim().toLowerCase();
    if (this.checkEmptySearch(q, drop)) return;
    if (!this.aniTagsCache || this.aniTagsCache.length === 0)
      this.showDropLoader(drop);
    const tags = await this.getAniTagsCache();
    const filtered = tags.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.category && t.category.toLowerCase().includes(q)),
    );
    this.setDropHtml(
      drop,
      filtered
        .slice(0, 30)
        .map((t) =>
          this.renderDropItemHtml("aniTag", t.name, t.name, t.category, target),
        )
        .join(""),
    );
  },
  async fetchAnimeInfo(item, season = null, forceFresh = false) {
    if (!item) return null;
    const isMovie = item.media_type === "movie" || item.type === "movie";
    const sNum = isMovie ? null : parseInt(season) || 1;
    const cacheKey = isMovie ? String(item.id) : `${item.id}_s${sNum}`;
    const cachedEntry = this.animeCache[cacheKey];
    if (
      !forceFresh &&
      cachedEntry &&
      (cachedEntry.aniId || cachedEntry.malId)
    ) {
      if (
        isMovie ||
        sNum > 1 ||
        (cachedEntry._chainComplete &&
          Array.isArray(cachedEntry.sequelChain) &&
          cachedEntry.sequelChain.length > 0)
      ) {
        return cachedEntry;
      }
    }
    return this._runInFlight("animeInFlight", cacheKey, async () => {
      const validSeasons = (item.seasons || []).filter((s) =>
        this.isSeasonAired(s),
      );
      const tIdx = validSeasons.findIndex((s) => s.season_number === sNum);
      const returnS1Offset = (s1, fallbackChain) => {
        let epOff = 0;
        for (let i = 1; i <= tIdx; i++)
          epOff += validSeasons[i - 1].episode_count || 0;
        const resInfo = {
          ...s1,
          epOffset: epOff,
          sequelChain: s1.sequelChain || fallbackChain,
        };
        this.animeCache[cacheKey] = resInfo;
        this.persistCache("anime");
        return resInfo;
      };
      if (!isMovie && sNum > 1) {
        const s1Info =
          this.animeCache[`${item.id}_s1`] ||
          (await this.fetchAnimeInfo(item, 1));
        if (s1Info && tIdx > 0 && validSeasons.length > 1) {
          const chain = s1Info.sequelChain;
          if (!chain || chain.length <= 1)
            return returnS1Offset(s1Info, [s1Info]);
          let cIdx = 0,
            epOff = 0;
          for (let i = 1; i <= tIdx; i++) {
            const prevEps = validSeasons[i - 1].episode_count || 0;
            const sYr = parseInt(
              (validSeasons[i].air_date || "").substring(0, 4),
              10,
            );
            const curEntry = chain[cIdx] || s1Info;
            const isReleasing =
              curEntry?.status === "RELEASING" || s1Info.status === "RELEASING";
            const curLimit =
              isReleasing && !curEntry?.episodes
                ? Infinity
                : curEntry?.episodes || null;
            const nextSeq = chain
              .slice(cIdx + 1)
              .find((c) => !c._isSpecial && c.format !== "MOVIE");
            const nextSeqYr = nextSeq?.startDate?.year || null;
            const reachedNextSeq = Boolean(
              nextSeqYr && sYr && sYr >= nextSeqYr,
            );
            const yMatch = sYr
              ? chain.findIndex(
                  (c, idx) =>
                    idx > cIdx &&
                    !c._isSpecial &&
                    c.format !== "MOVIE" &&
                    c.startDate?.year === sYr,
                )
              : -1;
            if (curLimit && epOff + prevEps < curLimit && !reachedNextSeq) {
              epOff += prevEps;
            } else if (yMatch !== -1) {
              cIdx = yMatch;
              epOff = 0;
            } else if (cIdx + 1 < chain.length) {
              let nextTvIdx = cIdx + 1;
              while (
                nextTvIdx < chain.length &&
                (chain[nextTvIdx]._isSpecial ||
                  chain[nextTvIdx].format === "MOVIE")
              )
                nextTvIdx++;
              if (nextTvIdx < chain.length) {
                cIdx = nextTvIdx;
                epOff = 0;
              } else {
                cIdx = -1;
                break;
              }
            } else {
              cIdx = -1;
              break;
            }
          }
          if (cIdx >= 0) {
            const entry = chain[cIdx] || s1Info;
            const resInfo = {
              ...s1Info,
              aniId: entry.id,
              malId: entry.idMal || entry.id,
              animeFormat: entry.format || s1Info.animeFormat,
              epOffset: epOff,
              sequelChain: chain.slice(cIdx),
            };
            this.animeCache[cacheKey] = resInfo;
            this.persistCache("anime");
            return resInfo;
          }
        }
      }
      const norm = (s) => this.normTitle(s);
      const rawTitle = item.name || item.title || "";
      const rawOrig = item.original_name || item.original_title || "";
      const baseTitle = _stripDiacritics(rawTitle);
      const origTitle = _stripDiacritics(rawOrig);
      if (!baseTitle && !origTitle) return null;
      let animeFormat = isMovie ? "MOVIE" : "TV";
      const queries = [];
      const romajiAlt =
        this.getTmdbRomaji(item) ||
        this.animeCache[String(item.id)]?.romaji ||
        "";
      const curSObj =
        !isMovie && sNum > 1
          ? (item.seasons || []).find((s) => s.season_number === sNum)
          : null;
      const roman = {
        2: "II",
        3: "III",
        4: "IV",
        5: "V",
        6: "VI",
        7: "VII",
        8: "VIII",
      };
      const addSVar = (addFn, pfx, withShort = false) => {
        if (!pfx) return;
        const shortT = withShort ? pfx.split(/[:\-]/)[0].trim() : "";
        addFn(`${pfx} Season ${sNum}`);
        if (shortT && shortT !== pfx) addFn(`${shortT} Season ${sNum}`);
        addFn(`${pfx} ${sNum}`);
        if (roman[sNum]) {
          addFn(`${pfx} ${roman[sNum]}`);
          if (shortT && shortT !== pfx) addFn(`${shortT} ${roman[sNum]}`);
        }
      };
      if (isMovie || sNum <= 1) {
        if (baseTitle) {
          queries.push(baseTitle);
          if (isMovie) {
            const stripped = baseTitle
              .replace(/\s*[:\-]\s*the\s+movie$/i, "")
              .replace(/\s+the\s+movie$/i, "")
              .trim();
            if (stripped && stripped !== baseTitle) queries.push(stripped);
          }
        }
        if (romajiAlt && (isMovie || romajiAlt !== baseTitle))
          queries.push(_stripDiacritics(romajiAlt));
        if (origTitle && origTitle !== baseTitle) queries.push(origTitle);
      } else {
        const sName = curSObj ? _stripDiacritics(curSObj.name) : "";
        const shortTitle = baseTitle.split(/[:\-]/)[0].trim();
        const pushQ = (q) => queries.push(q);
        if (sName && !/^season\s+\d+$/i.test(sName)) {
          queries.push(`${baseTitle} ${sName}`);
          if (shortTitle && shortTitle !== baseTitle)
            queries.push(`${shortTitle} ${sName}`);
          queries.push(sName);
        }
        addSVar(pushQ, baseTitle, true);
        if (romajiAlt && romajiAlt !== baseTitle) {
          if (sName && !/^season\s+\d+$/i.test(sName))
            queries.push(`${romajiAlt} ${sName}`);
          addSVar(pushQ, romajiAlt);
        }
        if (origTitle) {
          queries.push(`${origTitle} Season ${sNum}`);
          queries.push(`${origTitle} ${sNum}`);
        }
      }
      const searchQueries = [...new Set(queries.filter(Boolean))];
      const sAirDate =
        !isMovie && sNum > 1
          ? curSObj?.air_date
          : item.first_air_date || item.release_date || null;
      const targetYear =
        (sAirDate ? parseInt(sAirDate.substring(0, 4), 10) : null) ||
        parseInt(this.getItemYear(item), 10) ||
        null;
      const targetMonth = sAirDate
        ? parseInt(sAirDate.substring(5, 7), 10)
        : null;
      const targetNorms = new Set();
      const addTN = (s) => targetNorms.add(norm(s));
      if (!isMovie && sNum > 1) {
        if (curSObj?.name) addTN(curSObj.name);
        addSVar(addTN, baseTitle);
        if (romajiAlt) addSVar(addTN, romajiAlt);
      } else {
        [rawTitle, baseTitle, origTitle, romajiAlt]
          .filter(Boolean)
          .forEach(addTN);
        const shortBase = baseTitle.split(/[:\-–—~]/)[0].trim();
        if (shortBase && shortBase !== baseTitle) addTN(shortBase);
      }
      (
        item.alternative_titles?.results ||
        item.alternative_titles?.titles ||
        []
      ).forEach((alt) => {
        if (alt.title) targetNorms.add(norm(alt.title));
      });
      const targetNatives = new Set(
        [rawOrig, origTitle].filter(Boolean).map((s) => s.trim()),
      );
      const usedAniIds = new Set();
      if (!isMovie && sNum > 1) {
        const s1InfoCached = this.animeCache?.[`${item.id}_s1`];
        if (s1InfoCached?.aniId) usedAniIds.add(s1InfoCached.aniId);
        if (Array.isArray(s1InfoCached?.sequelChain)) {
          s1InfoCached.sequelChain.forEach((node) => {
            if (node?.id) usedAniIds.add(node.id);
          });
        }
        for (let prevS = 1; prevS < sNum; prevS++) {
          const prevCached = this.animeCache?.[`${item.id}_s${prevS}`];
          if (prevCached?.aniId) usedAniIds.add(prevCached.aniId);
        }
      }
      const queryAniList = async (searchStr, formats, allowLoose = false) => {
        if (this.isAniRateLimited()) return null;
        try {
          const fmtParam =
            formats && formats.length
              ? `, format_in: [${formats.join(",")}]`
              : "";
          const query = `query ($s: String) { Page(page: 1, perPage: 10) { media(search: $s, sort: [SEARCH_MATCH, POPULARITY_DESC], type: ANIME${fmtParam}) { ${_ANI_BASE} title { native } ${_ANI_ST} genres synonyms ${_ANI_REL2} } } }`;
          const d = await this.aniApi(query, { s: searchStr });
          const list = d?.data?.Page?.media || [];
          if (list.length === 0) return null;
          const filteredList =
            !isMovie && sNum > 1
              ? list.filter((m) => !usedAniIds.has(m.id))
              : list;
          if (filteredList.length === 0) return null;
          const scored = filteredList.map((m) => {
            const mNorms = [..._aniTitles(m.title), ...(m.synonyms || [])].map(
              norm,
            );
            const mNative = (m.title?.native || "").trim();
            const cleanJp = (s) =>
              (s || "").replace(/[\s\u3000\p{P}\p{S}]/gu, "").toLowerCase();
            const mNativeClean = cleanJp(mNative);
            const mYear = m.startDate?.year || m.seasonYear || null;
            const mMonth = m.startDate?.month || null;
            const fmtMatches = formats
              ? formats.includes(m.format)
              : isMovie
                ? m.format === "MOVIE" || m.format === "SPECIAL"
                : ["TV", "TV_SHORT", "ONA"].includes(m.format);
            const hasExactNative = Boolean(
              mNativeClean &&
              [...targetNatives].some((tn) => cleanJp(tn) === mNativeClean),
            );
            const hasExactNorm = mNorms.some((n) => n && targetNorms.has(n));
            const hasExactTitle = hasExactNative || hasExactNorm;
            const yearDiff =
              targetYear && mYear ? Math.abs(targetYear - mYear) : null;
            let dateScore = 0;
            if (yearDiff === 0) {
              if (targetMonth && mMonth) {
                const mDiff = Math.abs(targetMonth - mMonth);
                if (mDiff <= 1) dateScore = 3;
                else if (
                  Math.floor((targetMonth - 1) / 3) ===
                  Math.floor((mMonth - 1) / 3)
                )
                  dateScore = 2;
                else dateScore = 1;
              } else {
                dateScore = 2;
              }
            } else if (yearDiff === 1) {
              if (targetMonth && mMonth) {
                const totalT = targetYear * 12 + targetMonth;
                const totalM = mYear * 12 + mMonth;
                if (Math.abs(totalT - totalM) <= 2) dateScore = 1;
              }
            }
            const checkSeq =
              !isMovie &&
              sNum <= 1 &&
              !(hasExactTitle && yearDiff !== null && yearDiff <= 1);
            const isSeasonSequel =
              checkSeq &&
              (this.isAnimeSeasonSequel(_aniTitle(m.title)) ||
                (m.relations?.edges || []).some(
                  (e) =>
                    (e.relationType === "PREQUEL" ||
                      e.relationType === "PARENT") &&
                    ["TV", "TV_SHORT", "ONA"].includes(e.node?.format),
                ));
            const hasLineagePrequel =
              !isMovie &&
              sNum > 1 &&
              (m.relations?.edges || []).some(
                (e) =>
                  (e.relationType === "PREQUEL" ||
                    e.relationType === "PARENT") &&
                  usedAniIds.has(e.node?.id),
              );
            const baseNorm = norm(baseTitle);
            const hasPunctuationMatch =
              !isMovie &&
              sNum > 1 &&
              Boolean(baseNorm && mNorms.includes(baseNorm) && dateScore >= 1);
            let score = 0;
            if (fmtMatches) score += 50;
            if (hasLineagePrequel) score += 100;
            if (hasExactTitle) score += 40;
            if (hasExactNative) score += 20;
            if (hasPunctuationMatch && !hasExactTitle) score += 35;
            score += dateScore * 15;
            if (isSeasonSequel) score -= 150;
            if (yearDiff !== null && yearDiff > 3) score -= 50;
            return { m, score, fmtMatches, yearDiff };
          });
          scored.sort((a, b) => b.score - a.score);
          if (scored.length > 0 && scored[0].score >= 45) return scored[0].m;
          if (allowLoose) {
            const hitLoose = scored.find(
              (x) => x.fmtMatches && (x.yearDiff === null || x.yearDiff <= 1),
            );
            if (hitLoose) return hitLoose.m;
          }
          return null;
        } catch (e) {
          return null;
        }
      };
      let aniId = null;
      let malId = null;
      let romajiTitle = "";
      const isSpecialSeason = Boolean(
        curSObj?.name &&
        /^(?:ova|special|specials|extra|extras)\b/i.test(curSObj.name),
      );
      const targetFormats = isMovie
        ? ["MOVIE", "SPECIAL"]
        : isSpecialSeason
          ? ["OVA", "SPECIAL"]
          : ["TV", "TV_SHORT", "ONA"];
      let media = null;
      if (!forceFresh && sNum <= 1 && item?.ani_id) {
        const preCached =
          this.animeCache?.[`ani_${item.ani_id}`] ||
          this.animeCache?.[String(item.ani_id)];
        const preHasNoTvSeq =
          Array.isArray(preCached?.relations?.edges) &&
          !preCached.relations.edges.some(
            (e) =>
              e.relationType === "SEQUEL" &&
              ["TV", "TV_SHORT", "ONA"].includes(e.node?.format),
          );
        if (
          preCached &&
          (preCached.episodes ||
            preCached.episodes === 0 ||
            preCached._chainComplete) &&
          Array.isArray(preCached.relations?.edges) &&
          ((Array.isArray(preCached.sequelChain) &&
            preCached.sequelChain.length > 1) ||
            preCached._chainComplete ||
            preHasNoTvSeq)
        ) {
          media = {
            id: preCached.aniId || item.ani_id,
            idMal: preCached.malId || item.ani_id,
            format: preCached.animeFormat,
            status: "FINISHED",
            season: preCached.season,
            seasonYear: preCached.seasonYear,
            episodes: preCached.episodes,
            genres: preCached.genres || [],
            studios: {
              nodes: (preCached.studios || []).map((name) => ({
                name,
                isAnimationStudio: true,
              })),
            },
            startDate: { year: preCached.seasonYear },
            title: { romaji: preCached.romaji || "" },
            relations: preCached.relations,
          };
        }
      }
      if (!media && sNum <= 1 && item?.ani_id && !this.isAniRateLimited()) {
        try {
          const aRes = await this.aniApi(this.ANI_MEDIA_QUERY, {
            id: Number(item.ani_id),
          });
          if (aRes?.data?.Media) media = aRes.data.Media;
        } catch (e) {}
      }
      if (!media && !this.isAniRateLimited()) {
        for (const [qs, fmts, loose] of [
          [searchQueries.slice(0, 4), targetFormats, false],
          [searchQueries.slice(0, 2), null, false],
          [searchQueries.slice(0, 2), targetFormats, true],
        ]) {
          if (media || this.isAniRateLimited()) break;
          for (const qStr of qs) {
            if (this.isAniRateLimited()) break;
            media = await queryAniList(qStr, fmts, loose);
            if (media) break;
          }
        }
      }
      let sequelChain = [];
      const studioSet = new Set();
      let chainAborted = false;
      const addStudios = (n) =>
        (n?.studios?.nodes || []).forEach((st) => {
          if (st?.name && st.isAnimationStudio) studioSet.add(st.name);
        });
      const hydrateEntry = (entry, fn) => {
        if (!entry || !fn) return;
        if (fn.episodes) entry.episodes = fn.episodes;
        if (fn.startDate) entry.startDate = fn.startDate;
        if (!entry.poster_path && fn.coverImage)
          entry.poster_path = this.getAniCover(fn.coverImage) || "";
        const fnSt = (fn?.studios?.nodes || [])
          .filter((s) => s?.name && s.isAnimationStudio)
          .map((s) => s.name);
        if (fnSt.length > 0 && (!entry.studios || entry.studios.length === 0))
          entry.studios = fnSt;
        addStudios(fn);
      };
      if (media) {
        aniId = media.id;
        malId = media.idMal || media.id;
        if (media.format) animeFormat = media.format;
        if (media.title?.romaji) romajiTitle = media.title.romaji;
        addStudios(media);
        if (!isMovie) {
          const parseSeasonNum = (titleObj, prevS) => {
            const full = _aniTitles(titleObj).join(" ");
            const sM = full.match(/(?:season|series)\s*(\d+)/i);
            if (sM) return parseInt(sM[1], 10);
            const ordM = full.match(/(\d+)(?:st|nd|rd|th)\s*season/i);
            if (ordM) return parseInt(ordM[1], 10);
            const romM = full.match(/\b(II|III|IV|V|VI|VII|VIII|IX)\b/);
            if (romM) {
              const rMap = {
                II: 2,
                III: 3,
                IV: 4,
                V: 5,
                VI: 6,
                VII: 7,
                VIII: 8,
                IX: 9,
              };
              if (rMap[romM[1]]) return rMap[romM[1]];
            }
            return /\b(?:part\s*[2-9]|cour\s*[2-9]|[2-9](?:nd|rd|th)\s*cour)\b/i.test(
              full,
            )
              ? prevS
              : prevS + 1;
          };
          let curSeasonNum = 1;
          sequelChain.push(this._toAniChainNode(media, curSeasonNum));
          if (!(media.status === "RELEASING" && !media.episodes)) {
            const queue = [{ node: media, bridgeDepth: 0 }];
            const visited = new Set([media.id]);
            let steps = 0;
            const s0EpCount =
              (item.seasons || []).find((s) => s.season_number === 0)
                ?.episode_count || 0;
            const tmdbEpLimit =
              sNum <= 1
                ? validSeasons.reduce(
                    (sum, s) => sum + (s.episode_count || 0),
                    0,
                  ) + (s0EpCount > 0 ? 15 : 0) ||
                  item.number_of_episodes ||
                  null
                : null;
            let aniNetCalls = 0;
            const maxChainNet = 6;
            const fetchRelNode = async (mId) => {
              try {
                const isC = this.isAniCached(_ANI_REL_Q, { mId });
                if (
                  isC ||
                  (!this.isAniRateLimited() && aniNetCalls < maxChainNet)
                ) {
                  if (!isC) aniNetCalls++;
                  const rD = await this.aniApi(_ANI_REL_Q, { mId });
                  return rD?.data?.Media || null;
                }
                if (this.isAniRateLimited()) chainAborted = true;
              } catch (e) {}
              return null;
            };
            while (queue.length > 0 && steps < 20) {
              if (this.isAniRateLimited()) {
                chainAborted = true;
                break;
              }
              const currentChainEps = sequelChain.reduce(
                (sum, e) =>
                  sum +
                  (e._isSpecial || e.format === "MOVIE" ? 0 : e.episodes || 0),
                0,
              );
              if (
                tmdbEpLimit &&
                currentChainEps >= tmdbEpLimit &&
                !queue.some((q) => q.bridgeDepth > 0)
              )
                break;
              steps++;
              const current = queue.shift();
              const cMed = current.node;
              const bDepth = current.bridgeDepth;
              let edges = cMed.relations?.edges || [];
              if (edges.length === 0 && steps === 1) {
                const fullRoot = await fetchRelNode(cMed.id);
                if (fullRoot?.relations?.edges)
                  edges = fullRoot.relations.edges;
                if (chainAborted) break;
              }
              const tvSequels = edges.filter(
                (e) =>
                  e.relationType === "SEQUEL" &&
                  ["TV", "TV_SHORT", "ONA"].includes(e.node?.format) &&
                  !visited.has(e.node?.id),
              );
              if (tvSequels.length > 0) {
                tvSequels.sort(_byAniYr);
                const maxFutureYr = new Date().getFullYear() + 2;
                for (const sEdge of tvSequels) {
                  if (this.isAniRateLimited()) {
                    chainAborted = true;
                    break;
                  }
                  const sNode = sEdge.node;
                  visited.add(sNode.id);
                  if (sNode.status === "CANCELLED") continue;
                  if (
                    sNode.status === "NOT_YET_RELEASED" &&
                    sNode.startDate?.year > maxFutureYr
                  )
                    continue;
                  curSeasonNum = parseSeasonNum(sNode.title, curSeasonNum);
                  const chainEntry = this._toAniChainNode(sNode, curSeasonNum, {
                    episodes: sNode.episodes || 12,
                  });
                  sequelChain.push(chainEntry);
                  if (sNode.relations?.edges?.length > 0) {
                    addStudios(sNode);
                    queue.push({ node: sNode, bridgeDepth: 0 });
                  } else {
                    const fullNode = await fetchRelNode(sNode.id);
                    hydrateEntry(chainEntry, fullNode);
                    queue.push({ node: fullNode || sNode, bridgeDepth: 0 });
                  }
                }
              } else {
                if (bDepth < 4) {
                  const bridgeSequels = edges.filter(
                    (e) =>
                      e.relationType === "SEQUEL" &&
                      ["OVA", "SPECIAL", "MOVIE", "ONA"].includes(
                        e.node?.format,
                      ) &&
                      !visited.has(e.node?.id),
                  );
                  bridgeSequels.sort(_byAniYr);
                  for (const bEdge of bridgeSequels) {
                    if (this.isAniRateLimited()) {
                      chainAborted = true;
                      break;
                    }
                    const bNode = bEdge.node;
                    visited.add(bNode.id);
                    if (
                      bNode.status === "CANCELLED" ||
                      bNode.status === "NOT_YET_RELEASED"
                    )
                      continue;
                    let bEntry = null;
                    if (
                      ["SPECIAL", "OVA", "ONA"].includes(bNode.format) &&
                      s0EpCount > 0
                    ) {
                      bEntry = this._toAniChainNode(bNode, curSeasonNum, {
                        hasExplicitMal: Boolean(
                          bNode.idMal && bNode.idMal !== bNode.id,
                        ),
                        episodes: bNode.episodes || 1,
                        _isSpecial: true,
                      });
                      sequelChain.push(bEntry);
                    }
                    const fullB = await fetchRelNode(bNode.id);
                    if (fullB) {
                      if (bEntry) {
                        if (fullB.idMal) {
                          bEntry.idMal = fullB.idMal;
                          bEntry.hasExplicitMal = fullB.idMal !== bEntry.id;
                        }
                        hydrateEntry(bEntry, fullB);
                      }
                      queue.push({ node: fullB, bridgeDepth: bDepth + 1 });
                    } else if (chainAborted) break;
                  }
                }
                if (
                  !chainAborted &&
                  !this.isAniRateLimited() &&
                  queue.length === 0 &&
                  sequelChain.length <= 1
                ) {
                  const altEdges = edges.filter(
                    (e) =>
                      (e.relationType === "ALTERNATIVE" ||
                        e.relationType === "SIDE_STORY") &&
                      ["TV", "TV_SHORT", "ONA"].includes(e.node?.format) &&
                      (e.node?.episodes === null || e.node?.episodes >= 10) &&
                      !visited.has(e.node?.id),
                  );
                  altEdges.sort(_byAniYr);
                  for (const aEdge of altEdges) {
                    if (this.isAniRateLimited()) {
                      chainAborted = true;
                      break;
                    }
                    const aNode = aEdge.node;
                    visited.add(aNode.id);
                    curSeasonNum = parseSeasonNum(aNode.title, curSeasonNum);
                    const chainEntry = this._toAniChainNode(
                      aNode,
                      curSeasonNum,
                    );
                    sequelChain.push(chainEntry);
                    const fullNode = await fetchRelNode(aNode.id);
                    hydrateEntry(chainEntry, fullNode);
                    if (!fullNode && chainAborted) break;
                  }
                }
              }
            }
          }
        }
      }
      if (
        sequelChain.length > 1 &&
        sequelChain.every((e) => (e.season || 1) === 1)
      ) {
        sequelChain.forEach((e, idx) => {
          e.season = idx + 1;
        });
      }
      if (!malId) {
        const malKey = this.getMalKey();
        const malHeaders = malKey ? { "X-MAL-CLIENT-ID": malKey } : {};
        for (const qStr of searchQueries) {
          try {
            const malTarget = `https://api.myanimelist.net/v2/anime?q=${encodeURIComponent(qStr)}&limit=1`;
            const mRes = await fetch(malTarget, { headers: malHeaders });
            const mData = await mRes.json();
            if (mData?.data?.[0]?.node?.id) {
              malId = mData.data[0].node.id;
              if (!aniId) aniId = malId;
              break;
            }
          } catch (err) {}
        }
      }
      if (!isMovie && sNum > 1 && !aniId && !malId) {
        const s1 =
          this.animeCache[`${item.id}_s1`] ||
          (await this.fetchAnimeInfo(item, 1));
        if (s1)
          return returnS1Offset(s1, [
            { id: s1.aniId, idMal: s1.malId, season: 1 },
          ]);
      }
      if (aniId || malId) {
        const animeSeason = this.resolveAnimeSeason(media);
        const studiosArr =
          studioSet.size > 0
            ? Array.from(studioSet)
            : this.animeCache[cacheKey]?.studios || [];
        const info = {
          ...this.animeCache[cacheKey],
          aniId: aniId || malId,
          malId: malId || aniId,
          animeFormat: animeFormat,
          romaji:
            romajiTitle ||
            this.animeCache[cacheKey]?.romaji ||
            this.animeCache[String(item.id)]?.romaji ||
            "",
          native:
            media?.title?.native || this.animeCache[cacheKey]?.native || "",
          season: animeSeason,
          seasonYear: media?.seasonYear || media?.startDate?.year || null,
          genres: media?.genres || this.animeCache[cacheKey]?.genres || [],
          studios: studiosArr,
          trailer: media?.trailer || null,
          sequelChain: sequelChain,
          _chainComplete: !chainAborted && !this.isAniRateLimited(),
        };
        if (
          validSeasons.length > 1 &&
          sequelChain.length > validSeasons.length
        ) {
          info.hybridSeasonList = this.buildHybridSeasonList(
            validSeasons,
            sequelChain,
            item,
          );
        }
        this.animeCache[cacheKey] = info;
        this.animeCache[String(item.id)] = {
          ...this.animeCache[String(item.id)],
          ...info,
        };
        this.persistCache("anime");
        return info;
      }
      return null;
    });
  },
  fetchAnimeParentLogo: async function (anilistMedia, fallbackTitle = "") {
    if (!anilistMedia && !fallbackTitle) return null;
    const aniId = anilistMedia?.id || anilistMedia?.ani_id;
    const cacheKey = aniId ? `ani_${aniId}_parent_logo_v2` : null;
    if (cacheKey && this.animeCache[cacheKey]) return this.animeCache[cacheKey];
    const cleanAnimeTitle = (s) =>
      (s || "")
        .replace(
          /\s*[:\-–—~]?\s*\((?:tv|tv\s+series|ona|ova|special|specials|web)\)\s*$/i,
          "",
        )
        .replace(/\s*\b(?:tv|ona|ova|specials?)\b\s*$/gi, "")
        .replace(
          /\s*\b(?:season\s*\d+|\d+(?:st|nd|rd|th)\s+season|part\s*\d+|cour\s*\d+)\b.*$/i,
          "",
        )
        .replace(/\s+\d+\s*$/, "")
        .trim();
    const getBase = (s) =>
      cleanAnimeTitle(s)
        .split(/(?:\s*[:–—~]\s*|\s+-\s+)/)[0]
        .replace(
          /\b(?:new\s+world|stone\s+wars|eternal\s+summer|dive\s+to\s+the\s+future|thousand\s*year\s*blood\s*war).*$/i,
          "",
        )
        .trim();
    const norm = (s) => this.normTitle(s);
    const candidateQueries = [];
    const pushQ = (q) => {
      const t = (q || "").trim();
      if (t.length >= 3 && !candidateQueries.some((x) => norm(x) === norm(t)))
        candidateQueries.push(t);
    };
    const relations = anilistMedia?.relations?.edges || [];
    const parentEdges = relations.filter(
      (e) =>
        ["PARENT", "PREQUEL", "SOURCE", "SIDE_STORY", "ALTERNATIVE"].includes(
          e.relationType,
        ) &&
        (e.node?.format === "TV" ||
          e.node?.format === "TV_SHORT" ||
          e.node?.format === "MOVIE"),
    );
    parentEdges.sort((a, b) => {
      const score = (r) => (r === "PARENT" ? 3 : r === "PREQUEL" ? 2 : 1);
      return score(b.relationType) - score(a.relationType);
    });
    for (const edge of parentEdges) {
      _aniTitles(edge.node?.title).forEach((t) =>
        pushQ(cleanAnimeTitle(t) || t),
      );
    }
    const rawTitles = [
      ..._aniTitles(anilistMedia?.title),
      fallbackTitle,
    ].filter(Boolean);
    for (const rt of rawTitles) {
      pushQ(cleanAnimeTitle(rt));
      pushQ(getBase(rt));
    }
    const pickHit = (hits, q) => {
      const qN = norm(q);
      if (!qN || qN.length < 3) return null;
      const exact = hits.find(
        (h) =>
          norm(h.name || h.title) === qN ||
          norm(h.original_name || h.original_title) === qN,
      );
      if (exact) return exact;
      if (qN.length < 5) return null;
      return (
        hits.find((h) => {
          const hN = norm(h.name || h.title);
          const hO = norm(h.original_name || h.original_title);
          return (
            (hN.length >= 4 && (hN.startsWith(qN) || qN.startsWith(hN))) ||
            (hO.length >= 4 && (hO.startsWith(qN) || qN.startsWith(hO)))
          );
        }) || null
      );
    };
    for (const q of candidateQueries.slice(0, 4)) {
      try {
        let hit = null,
          mediaType = "tv";
        for (const mt of ["tv", "movie"]) {
          const sRes = await this.api(
            `/search/${mt}`,
            { query: q },
            this.getTmdbAnimeKey(),
          );
          hit = pickHit(
            (sRes?.results || []).filter((h) => this.isAnimeItem(h)),
            q,
          );
          if (hit) {
            mediaType = mt;
            break;
          }
        }
        if (!hit) continue;
        const imgRes = await this.api(
          `/${mediaType}/${hit.id}/images`,
          { include_image_language: "en,null,ja" },
          this.getTmdbAnimeKey(),
        );
        const logos = imgRes?.logos || [];
        const chosenLogo =
          logos.find((l) => l.iso_639_1 === "en") ||
          logos.find((l) => !l.iso_639_1) ||
          logos.find((l) => l.iso_639_1 === "ja") ||
          logos[0];
        if (chosenLogo && chosenLogo.file_path) {
          if (cacheKey) {
            this.animeCache[cacheKey] = chosenLogo;
            this.persistCache("anime");
          }
          return chosenLogo;
        }
      } catch (e) {}
    }
    return null;
  },
  resolveAnimeSequelEp: function (epNum, sequelChain) {
    const parsed = parseInt(epNum, 10);
    let rem = isNaN(parsed) ? 1 : parsed,
      curS = 1,
      offset = 0;
    if (!sequelChain || sequelChain.length <= 1)
      return { season: 1, ep: rem, rem: rem, entry: sequelChain?.[0] || null };
    if (rem === 0) return { season: 1, ep: 0, rem: 0, entry: sequelChain[0] };
    for (let i = 0; i < sequelChain.length; i++) {
      const entry = sequelChain[i];
      if (entry._isSpecial || entry.format === "MOVIE") continue;
      const entryS = entry.season || curS + 1;
      if (entryS !== curS) {
        curS = entryS;
        offset = 0;
      }
      const epCount =
        entry.episodes || (i < sequelChain.length - 1 ? 12 : null);
      if (i === sequelChain.length - 1 || !epCount || rem <= epCount) {
        return { season: curS, ep: offset + rem, rem: rem, entry: entry };
      }
      rem -= epCount;
      offset += epCount;
    }
    return { season: curS, ep: offset + rem, rem: rem, entry: null };
  },
  buildHybridSeasonList: function (validSeasons, sequelChain, data) {
    if (
      !Array.isArray(validSeasons) ||
      validSeasons.length <= 1 ||
      !Array.isArray(sequelChain) ||
      sequelChain.length <= validSeasons.length
    )
      return null;
    const out = [];
    let cIdx = 0,
      virtNum = 1,
      lastTvSeasonNum = null;
    const baseTitle = (data?.name || data?.title || "").trim();
    const hasS0 = (data?.seasons || []).some(
      (s) => s.season_number === 0 && (s.episode_count || 0) > 0,
    );
    const cleanSubTitle = (raw, fallback) => {
      if (!raw) return fallback;
      let s = String(raw).trim();
      if (baseTitle && s.toLowerCase().startsWith(baseTitle.toLowerCase())) {
        const rest = s
          .slice(baseTitle.length)
          .replace(/^[\s:\-–—~*]+/, "")
          .trim();
        if (!rest) return fallback;
        if (rest.length >= 3) return rest;
      }
      const sMatch = s.match(/(?:season|series)\s*(\d+)/i);
      if (sMatch) return `Season ${sMatch[1]}`;
      return s;
    };
    const pushSpecialGroup = (spList, defWord) => {
      if (!hasS0 || spList.length === 0) return;
      const firstSp = spList[0];
      const rawSpT = _aniTitle(firstSp.title, defWord);
      const defaultLabel = lastTvSeasonNum
        ? `Season ${lastTvSeasonNum} OVA`
        : defWord;
      let spCardName = cleanSubTitle(rawSpT, defaultLabel);
      if (
        (!spCardName || /^(?:ova|specials)$/i.test(spCardName)) &&
        lastTvSeasonNum
      )
        spCardName = `Season ${lastTvSeasonNum} OVA`;
      if (spList.length > 1)
        spCardName =
          spCardName
            .replace(
              /\s*[:\-–—]?\s*(?:part\s*1|zenpen|special\s*1|\(1\))\b.*$/i,
              "",
            )
            .trim() || spCardName;
      out.push({
        season_number: virtNum++,
        name: spCardName,
        poster_path: firstSp.poster_path || data?.poster_path || "",
        air_date: _fmtAniDate(firstSp.startDate, null),
        startDate: firstSp.startDate || null,
        broadcastSeason: firstSp.broadcastSeason || null,
        season: firstSp.broadcastSeason || null,
        seasonYear: firstSp.startDate?.year || null,
        episode_count: spList.reduce((sum, e) => sum + (e.episodes || 1), 0),
        _tmdbSeason: 0,
        _isSpecialGroup: true,
        _specialEntries: spList,
        _aniEntry: firstSp,
        _isHybridSplit: true,
      });
    };
    const pushHybridCard = (vs, entry, extra = {}) =>
      out.push({
        ...vs,
        season_number: virtNum++,
        poster_path: entry.poster_path || vs.poster_path || "",
        startDate: entry.startDate || null,
        broadcastSeason: entry.broadcastSeason || null,
        seasonYear: entry.startDate?.year || null,
        _epStart: 1,
        _aniEpOffset: 0,
        _aniEntry: entry,
        _isHybridSplit: true,
        ...extra,
      });
    const skipMovies = () => {
      while (cIdx < sequelChain.length && sequelChain[cIdx]?.format === "MOVIE")
        cIdx++;
    };
    const emitSpecialsAtCursor = () => {
      skipMovies();
      const spGroup = [];
      while (
        cIdx < sequelChain.length &&
        (sequelChain[cIdx]?._isSpecial || sequelChain[cIdx]?.format === "MOVIE")
      ) {
        if (sequelChain[cIdx]?.format !== "MOVIE")
          spGroup.push(sequelChain[cIdx]);
        cIdx++;
      }
      pushSpecialGroup(spGroup, "OVA");
    };
    for (let i = 0; i < validSeasons.length; i++) {
      emitSpecialsAtCursor();
      const vs = validSeasons[i];
      const tSNum = vs.season_number;
      lastTvSeasonNum = tSNum;
      const tEps = vs.episode_count || 0;
      skipMovies();
      const curEntry = sequelChain[cIdx];
      if (!curEntry) {
        out.push({
          ...vs,
          season_number: virtNum++,
          _tmdbSeason: tSNum,
          _epStart: 1,
          _epEnd: tEps,
          _aniEpOffset: 0,
          _aniEntry: null,
        });
        continue;
      }
      const firstEps = curEntry.episodes || 0;
      if (
        firstEps > 0 &&
        tEps > firstEps + 3 &&
        cIdx + 1 < sequelChain.length
      ) {
        let epCursor = 1;
        while (cIdx < sequelChain.length && epCursor <= tEps) {
          skipMovies();
          if (sequelChain[cIdx]?._isSpecial) {
            emitSpecialsAtCursor();
            continue;
          }
          const entry = sequelChain[cIdx];
          const cEps = entry.episodes || 12;
          if (epCursor > 1 && i + 1 < validSeasons.length) {
            const nextVsYr = parseInt(
              (validSeasons[i + 1].air_date || "").substring(0, 4),
              10,
            );
            const entryYr = entry.startDate?.year || null;
            if (
              nextVsYr &&
              entryYr &&
              entryYr >= nextVsYr &&
              epCursor + cEps - 1 > tEps + 2
            )
              break;
          }
          const epStart = epCursor;
          const epEnd = Math.min(tEps, epCursor + cEps - 1);
          const rawT = _aniTitle(entry.title, vs.name);
          pushHybridCard(vs, entry, {
            name: cleanSubTitle(rawT, vs.name),
            air_date: _fmtAniDate(
              entry.startDate,
              epStart === 1 ? vs.air_date : null,
            ),
            season: entry.broadcastSeason || null,
            episode_count: epEnd - epStart + 1,
            _tmdbSeason: tSNum,
            _epStart: epStart,
            _epEnd: epEnd,
          });
          epCursor = epEnd + 1;
          cIdx++;
        }
      } else if (firstEps > 0 && tEps < firstEps - 3) {
        let usedEps = 0;
        while (i < validSeasons.length) {
          const subVs = validSeasons[i];
          const subTEps = subVs.episode_count || 0;
          out.push({
            ...subVs,
            season_number: virtNum++,
            _tmdbSeason: subVs.season_number,
            _epStart: 1,
            _epEnd: subTEps,
            _aniEpOffset: usedEps,
            _aniEntry: curEntry,
            _isHybridSplit: true,
          });
          usedEps += subTEps;
          if (usedEps >= firstEps - 2 || i + 1 >= validSeasons.length) break;
          i++;
        }
        cIdx++;
      } else {
        pushHybridCard(vs, curEntry, { _tmdbSeason: tSNum, _epEnd: tEps });
        cIdx++;
      }
    }
    const remSpecials = sequelChain
      .slice(cIdx)
      .filter(
        (e) =>
          e &&
          e.format !== "MOVIE" &&
          (e._isSpecial ||
            e.format === "SPECIAL" ||
            e.format === "OVA" ||
            e.format === "ONA"),
      );
    pushSpecialGroup(remSpecials, "Specials");
    return out.some((s) => s._isHybridSplit) ? out : null;
  },
  resolveSpecialGroupEps: function (
    s0Episodes,
    specialEntries,
    groupSeasonNum = 1,
  ) {
    if (!Array.isArray(specialEntries) || specialEntries.length === 0)
      return [];
    const allEps = Array.isArray(s0Episodes) ? s0Episodes : [];
    const matched = [];
    const usedEpNums = new Set();
    specialEntries.forEach((entry, entryIdx) => {
      const count =
        specialEntries.length > 1 &&
        entry.episodes &&
        entry.episodes === specialEntries.length
          ? 1
          : entry.episodes || 1;
      const sy = entry.startDate?.year;
      const sm = entry.startDate?.month || 1;
      const sd = entry.startDate?.day || 1;
      const targetTime = sy ? Date.UTC(sy, sm - 1, sd) : null;
      let entryMatches = [];
      if (targetTime) {
        const windowDays = count > 1 ? 365 : 90;
        const candidates = allEps.filter((ep) => {
          if (!ep.air_date || usedEpNums.has(ep.episode_number)) return false;
          const epTime = Date.parse(ep.air_date);
          if (isNaN(epTime)) return false;
          return Math.abs(epTime - targetTime) <= windowDays * 86400000;
        });
        candidates.sort(
          (a, b) =>
            Math.abs(Date.parse(a.air_date) - targetTime) -
            Math.abs(Date.parse(b.air_date) - targetTime),
        );
        entryMatches = candidates.slice(0, count);
        entryMatches.sort((a, b) => a.episode_number - b.episode_number);
      }
      if (entryMatches.length === 0) {
        const normTitles = _aniTitles(entry.title)
          .map((t) => this.normTitle(t))
          .filter((t) => t.length >= 3);
        if (normTitles.length > 0) {
          const textCandidates = allEps.filter((ep) => {
            if (usedEpNums.has(ep.episode_number) || !ep.name) return false;
            const epN = this.normTitle(ep.name);
            return normTitles.some(
              (nt) => epN.includes(nt) || nt.includes(epN),
            );
          });
          entryMatches = textCandidates.slice(0, count);
          entryMatches.sort((a, b) => a.episode_number - b.episode_number);
        }
      }
      const isComplete = entryMatches.length >= count;
      if (isComplete) {
        entryMatches.forEach((ep, idx) => {
          usedEpNums.add(ep.episode_number);
          matched.push({
            ...ep,
            _aniEntry: entry,
            _aniEp: idx + 1,
            _relEp: matched.length + 1,
          });
        });
      } else {
        const fallbackDate = _fmtAniDate(entry.startDate);
        const eTitle = _aniTitle(entry.title, "Special");
        for (let i = 0; i < count; i++) {
          const synthNum =
            9000 + groupSeasonNum * 100 + entryIdx * 10 + (i + 1);
          matched.push({
            episode_number: synthNum,
            name: count > 1 ? `${eTitle} (${i + 1})` : eTitle,
            overview: "",
            still_path:
              entry.poster_path ||
              this.currentShow?.backdrop_path ||
              this.currentShow?.poster_path ||
              null,
            air_date: fallbackDate,
            _aniEntry: entry,
            _aniEp: i + 1,
            _relEp: matched.length + 1,
          });
        }
      }
    });
    return matched;
  },
  _getCurrentAniSeason: function () {
    const d = new Date();
    const m = d.getMonth() + 1;
    const season =
      m <= 3 ? "WINTER" : m <= 6 ? "SPRING" : m <= 9 ? "SUMMER" : "FALL";
    return { season, seasonYear: d.getFullYear() };
  },
  isAniKidsShort(m) {
    if (!m || !Array.isArray(m.tags)) return false;
    let hasKids = false;
    for (let i = 0; i < m.tags.length; i++) {
      const n = String(m.tags[i]?.name || "").toLowerCase();
      if (n === "stop motion") return true;
      if (n === "kids") hasKids = true;
    }
    if (!hasKids) return false;
    return m.format === "TV_SHORT" || !m.duration || m.duration <= 12;
  },
  _extractAniAiringList: function (schedList, filters = {}) {
    const out = [];
    const seen = new Set();
    const fmts = filters.formatIn || ["TV", "TV_SHORT", "ONA"];
    const reqSeason = filters.season || null;
    const reqYear = filters.seasonYear || null;
    const reqCtry = filters.countryOfOrigin || null;
    const reqGenres = Array.isArray(filters.genreIn) ? filters.genreIn : [];
    const allowedSet = Array.isArray(filters.idIn)
      ? new Set(filters.idIn)
      : null;
    const exclTags = Array.isArray(filters.tagNotIn) ? filters.tagNotIn : [];
    (schedList || []).forEach((s) => {
      const m = s && s.media;
      if (!m || !m.id || seen.has(m.id) || m.isAdult) return;
      if (m.status !== "RELEASING") return;
      if (fmts.length > 0 && !fmts.includes(m.format)) return;
      if (allowedSet && !allowedSet.has(m.id)) return;
      if (reqSeason && m.season !== reqSeason) return;
      if (reqYear && m.seasonYear !== reqYear) return;
      if (reqCtry && m.countryOfOrigin !== reqCtry) return;
      if (
        reqGenres.length > 0 &&
        !reqGenres.every((g) => (m.genres || []).includes(g))
      )
        return;
      if (
        exclTags.length > 0 &&
        Array.isArray(m.tags) &&
        m.tags.some((t) => t && exclTags.includes(t.name))
      )
        return;
      if (this.isAniKidsShort(m)) return;
      seen.add(m.id);
      out.push(m);
    });
    return out;
  },
  buildAniExploreVars: function (
    f,
    type,
    isYearSortActive,
    sortOrder,
    page = 1,
    perPage = 35,
  ) {
    const isCgi3d = Boolean(f && f.isCgi3d);
    const singleCtry = f.countries.length === 1 ? f.countries[0] : "";
    const isKrOnly = singleCtry === "KR";
    const isMovie = (f.t || this.exploreType) === "movie";
    let aniSort = ["TRENDING_DESC", "POPULARITY_DESC"];
    if (isYearSortActive)
      aniSort = sortOrder === "asc" ? ["START_DATE"] : ["START_DATE_DESC"];
    else if (type === "top_rated") aniSort = ["SCORE_DESC"];
    else if (
      ["popular", "airing", "specials", "revenue"].includes(type) ||
      (!isMovie && type === "newest") ||
      ((isCgi3d || isKrOnly) && type === "all")
    )
      aniSort = ["POPULARITY_DESC"];
    else if (type === "newest") aniSort = ["START_DATE_DESC"];
    const formatIn = isMovie
      ? ["MOVIE"]
      : isCgi3d
        ? ["TV", "TV_SHORT", "ONA", "OVA", "SPECIAL"]
        : type === "specials"
          ? ["SPECIAL", "OVA"]
          : ["TV", "TV_SHORT", "ONA"];
    const today = new Date();
    const currentYear = today.getFullYear();
    const todayInt =
      currentYear * 10000 + (today.getMonth() + 1) * 100 + today.getDate();
    const gqlVars = { page, perPage, format_in: formatIn, sort: aniSort };
    if (type === "airing") gqlVars.status = "RELEASING";
    else gqlVars.status_not_in = ["CANCELLED", "NOT_YET_RELEASED"];
    if (f.seasonIds.length === 1) gqlVars.season = f.seasonIds[0];
    if (f.genre2Ids.length > 0) gqlVars.genre_in = f.genre2Ids;
    if (isCgi3d) {
      gqlVars.tag_in = [...new Set([...(f.aniTagIds || []), "Full CGI"])];
    } else {
      if (f.aniTagIds.length > 0) gqlVars.tag_in = f.aniTagIds;
      gqlVars.tag_not_in = isKrOnly
        ? ["Full CGI", "CGI", "Kids"]
        : ["Full CGI"];
    }
    if (["JP", "CN", "KR"].includes(singleCtry))
      gqlVars.countryOfOrigin = singleCtry;
    else if (!isCgi3d && f.countries.length === 0)
      gqlVars.countryOfOrigin = "JP";
    const useStrictSeasonalNewest =
      !isMovie &&
      type === "newest" &&
      f.seasonIds.length === 0 &&
      f.years.length === 0 &&
      !isYearSortActive;
    if (useStrictSeasonalNewest) {
      const cur = this._getCurrentAniSeason();
      gqlVars.season = cur.season;
      gqlVars.seasonYear = cur.seasonYear;
    } else if (f.years.length === 1) {
      gqlVars.seasonYear = parseInt(f.years[0], 10);
    } else if (f.years.length > 1) {
      const numYears = f.years.map(Number).filter((n) => !isNaN(n));
      gqlVars.startDate_greater = (Math.min(...numYears) - 1) * 10000 + 1231;
      gqlVars.startDate_lesser = Math.max(...numYears) * 10000 + 1231;
    } else if (type === "newest" || isYearSortActive) {
      gqlVars.startDate_lesser =
        type === "newest" ? todayInt : (currentYear + 1) * 10000 + 1231;
      gqlVars.startDate_greater = 19000101;
    }
    return gqlVars;
  },
  isKr3dKidsAni: function (m) {
    if (!m || m.countryOfOrigin !== "KR") return false;
    const studios = (m.studios?.nodes || [])
      .map((s) => s && s.name)
      .filter(Boolean);
    if (
      studios.some((n) =>
        /\b(?:iconix|samg|ocon|rg\s*animation|funnyflux|campfire\s*aniworks|thymos\s*media|tuba\s*n|roi\s*visual|studio\s*gale|synergy\s*media|young\s*toys|choirock|aurora\s*world|sonokong|grafizix|studio\s*w\.?baba|anyzac)\b/i.test(
          n,
        ),
      )
    )
      return true;
    return _aniTitles(m.title).some((t) =>
      /\b(?:pororo|tayo|miniforce|watch\s*car|dinoster|bubblegem|telemonster|bastions|bernard|robocar\s*poli|super\s*wings|larva|tobot|carbot|teenieping|metal\s*cardbot|dragon\s*egg|cocomong|titipo|bread\s*barbershop|pinkfong|baby\s*shark)\b/i.test(
        t,
      ),
    );
  },
  similarSearch: null,
  similarSearchLoading: false,
  similarCache: {},
  getTmdbRomaji: function (item) {
    if (!item) return "";
    const altList =
      item.alternative_titles?.results || item.alternative_titles?.titles || [];
    const rMatch =
      altList.find(
        (x) => x.iso_3166_1 === "JP" && /romaji|hepburn/i.test(x.type || ""),
      ) ||
      altList.find(
        (x) =>
          x.iso_3166_1 === "JP" && /^[A-Za-z0-9\s:.'\-]+$/.test(x.title || ""),
      );
    return rMatch?.title || "";
  },
  getGenreIds: function (it) {
    return (
      it?.genre_ids ||
      (it?.genres || []).map((g) => (typeof g === "object" ? g.id : g))
    );
  },
  isMultiSeasonTmdbShow: function (data) {
    return Boolean(
      data?.seasons &&
      data.seasons.filter((s) => (s.season_number || s.season) > 0).length > 1,
    );
  },
  isValidSimilarCandidate: function (item, baseData, type) {
    if (!item || this.isBlocked(item, item.media_type || type)) return false;
    const targetIsAnime = this.isAnimeItem(baseData);
    const targetIsAnim = this.isAnimationItem(baseData);
    const targetGenreIds = this.getGenreIds(baseData);
    const targetHasComedy = targetGenreIds.includes(35);
    const iAnime = this.isAnimeItem(item);
    const iAnim = this.isAnimationItem(item);
    if (!targetIsAnime && !targetIsAnim && (iAnime || iAnim)) return false;
    if (targetIsAnime && !iAnime) return false;
    const itemGIds = this.getGenreIds(item);
    if (
      !targetHasComedy &&
      itemGIds.includes(35) &&
      !itemGIds.some((g) => targetGenreIds.includes(g))
    )
      return false;
    return true;
  },
  getShowAnimeInfo: function (showId, season = 1) {
    const sId = String(showId || "");
    const curOk =
      this.currentAnimeInfo &&
      (!this.currentAnimeInfo._showId ||
        String(this.currentAnimeInfo._showId) === sId);
    if (
      curOk &&
      this.currentAnimeInfo.sequelChain &&
      this.currentAnimeInfo.sequelChain.length > 1
    )
      return this.currentAnimeInfo;
    const s1 = this.animeCache?.[`${sId}_s1`];
    if (s1 && s1.sequelChain && s1.sequelChain.length > 1) return s1;
    if (curOk) return this.currentAnimeInfo;
    return (
      s1 ||
      this.animeCache?.[`${sId}_s${season}`] ||
      this.animeCache?.[sId] ||
      null
    );
  },
  ANI_GQL_COMMON_VARS:
    "$page: Int, $perPage: Int, $id_in: [Int], $format_in: [MediaFormat], $genre_in: [String], $tag_in: [String], $tag_not_in: [String], $season: MediaSeason, $seasonYear: Int, $countryOfOrigin: CountryCode, $startDate_greater: FuzzyDateInt, $startDate_lesser: FuzzyDateInt",
  ANI_GQL_COMMON_ARGS:
    "type: ANIME, isAdult: false, id_in: $id_in, format_in: $format_in, genre_in: $genre_in, tag_in: $tag_in, tag_not_in: $tag_not_in, season: $season, seasonYear: $seasonYear, countryOfOrigin: $countryOfOrigin, startDate_greater: $startDate_greater",
  buildAniExploreAllGql: function (
    fields,
    isMovie,
    includeAiring = true,
    useCurSeason = false,
  ) {
    const pg = (k, ex, endVar = "$startDate_lesser") =>
      k +
      ": Page(page: $page, perPage: $perPage) { pageInfo { hasNextPage } media(" +
      this.ANI_GQL_COMMON_ARGS +
      ", startDate_lesser: " +
      endVar +
      ", " +
      ex +
      ") { " +
      fields +
      " } }";
    const blocks = [
      pg(
        "pop",
        "sort: [POPULARITY_DESC], status_not_in: [CANCELLED, NOT_YET_RELEASED]",
      ),
      pg(
        "trend",
        "sort: [TRENDING_DESC, POPULARITY_DESC], status_not_in: [CANCELLED, NOT_YET_RELEASED]",
      ),
    ];
    if (!isMovie && useCurSeason) {
      blocks.push(
        "newest: Page(page: $page, perPage: $perPage) { pageInfo { hasNextPage } media(type: ANIME, isAdult: false, id_in: $id_in, format_in: $format_in, genre_in: $genre_in, tag_in: $tag_in, tag_not_in: $tag_not_in, season: $curSeason, seasonYear: $curSeasonYear, countryOfOrigin: $countryOfOrigin, sort: [POPULARITY_DESC], status_not_in: [CANCELLED, NOT_YET_RELEASED]) { " +
          fields +
          " } }",
      );
    } else {
      blocks.push(
        pg(
          "newest",
          isMovie
            ? "sort: [START_DATE_DESC], status_not_in: [CANCELLED, NOT_YET_RELEASED]"
            : "sort: [POPULARITY_DESC], status_not_in: [CANCELLED, NOT_YET_RELEASED]",
          "$newest_lesser",
        ),
      );
    }
    if (!isMovie && includeAiring) {
      blocks.push(
        "airing: Page(page: $page, perPage: 30) { pageInfo { hasNextPage } airingSchedules(airingAt_greater: $airingMin, airingAt_lesser: $airingMax, sort: [TIME_DESC]) { airingAt media { isAdult " +
          fields +
          " } } }",
      );
    }
    const extraVars =
      (!isMovie && includeAiring ? ", $airingMin: Int, $airingMax: Int" : "") +
      (!isMovie && useCurSeason
        ? ", $curSeason: MediaSeason, $curSeasonYear: Int"
        : ", $newest_lesser: FuzzyDateInt");
    return (
      "query (" +
      this.ANI_GQL_COMMON_VARS +
      extraVars +
      ") {\n" +
      blocks.join("\n") +
      "\n}"
    );
  },
  buildAniAiringScheduleGql: function (fields) {
    return (
      "query ($page: Int, $perPage: Int, $airingMin: Int, $airingMax: Int, $schedSort: [AiringSort]) {\nPage(page: $page, perPage: $perPage) { pageInfo { hasNextPage } airingSchedules(airingAt_greater: $airingMin, airingAt_lesser: $airingMax, sort: $schedSort) { airingAt media { isAdult " +
      fields +
      " } } }\n}"
    );
  },
  buildAniCatalogGql: function (fields, hasPageInfo = false) {
    const pi = hasPageInfo ? "pageInfo { hasNextPage } " : "";
    return (
      "query (" +
      this.ANI_GQL_COMMON_VARS +
      ", $sort: [MediaSort], $status: MediaStatus, $status_not_in: [MediaStatus]) {\nPage(page: $page, perPage: $perPage) { " +
      pi +
      "media(" +
      this.ANI_GQL_COMMON_ARGS +
      ", startDate_lesser: $startDate_lesser, sort: $sort, status: $status, status_not_in: $status_not_in) { " +
      fields +
      " } }\n}"
    );
  },
  isAnimeItem: function (item) {
    if (!item) return false;
    if (
      item.is_anime ||
      item.is_anilist ||
      item.isAnime ||
      (typeof item.id === "string" && item.id.startsWith("ani_"))
    )
      return true;
    const kw = item.keywords?.results || item.keywords?.keywords || [];
    const hasAnimeKw =
      Array.isArray(kw) &&
      kw.some(
        (k) =>
          k.id === 210024 ||
          k.id === 287501 ||
          (k.name && /anime/i.test(k.name)),
      );
    const isAnim = this.isAnimationItem(item);
    if (!isAnim && !hasAnimeKw) return false;
    const lang = item.original_language || "";
    if (["ja", "zh", "ko"].includes(lang)) return true;
    const oc = item.origin_country || [];
    const pc = item.production_countries || [];
    const hasOther =
      oc.some((c) => !["JP", "CN", "KR"].includes(c)) ||
      (oc.length === 0 &&
        pc.some(
          (c) =>
            !["JP", "CN", "KR"].includes(c.iso_3166_1) &&
            !["Japan", "China", "South Korea"].includes(c.name),
        ));
    return (
      !hasOther &&
      (this.hasCountryOrigin(item, "JP", "Japan", "ja") ||
        this.hasCountryOrigin(item, "CN", "China", "zh") ||
        this.hasCountryOrigin(item, "KR", "South Korea", "ko"))
    );
  },
  isAnimationItem: function (item) {
    if (!item) return false;
    const gList = item.genre_ids || item.genres || [];
    return gList.some(
      (g) =>
        g === 16 ||
        g.id === 16 ||
        (g.name && g.name.toLowerCase() === "animation"),
    );
  },
  SIM_ANI_FORMATS: ["TV", "TV_SHORT", "MOVIE", "OVA", "ONA", "SPECIAL"],
  _isBadSimAniDate: function (sd, maxYear) {
    return (
      !sd?.year ||
      sd.year > maxYear ||
      new Date(sd.year, (sd.month || 1) - 1, sd.day || 1) > new Date()
    );
  },
  _extractSimAniGenres: function (genres) {
    return (genres || [])
      .map((g) => (typeof g === "object" ? g.name : g))
      .filter((g) => g && g !== "Hentai" && g !== "Animation")
      .slice(0, 2);
  },
  _aniRecGql: function (pExpr, withGenres = false) {
    return (
      "query ($id: Int" +
      (pExpr === "$p" ? ", $p: Int" : "") +
      ") { Media(id: $id, type: ANIME) { " +
      (withGenres ? "genres " : "") +
      "recommendations(page: " +
      pExpr +
      ", perPage: 25, sort: [RATING_DESC]) { pageInfo { hasNextPage } nodes { mediaRecommendation { " +
      this.ANI_SIM_FIELDS +
      " } } } } }"
    );
  },
  _aniGenreFillGql: function (hasG) {
    return (
      "query ($p: Int, $pp: Int" +
      (hasG ? ", $g: [String]" : "") +
      ") { Page(page: $p, perPage: $pp) { pageInfo { hasNextPage } media(" +
      (hasG ? "genre_in: $g, " : "") +
      "type: ANIME, isAdult: false, sort: [POPULARITY_DESC], status_not_in: [CANCELLED, NOT_YET_RELEASED]) { " +
      this.ANI_SIM_FIELDS +
      " } } }"
    );
  },
  _pushSimAniCandidate: function (m, outArr, ctx, useTmdbPool = false) {
    if (
      !m ||
      !m.id ||
      ctx.seenAniIds.has(m.id) ||
      (ctx.seenIds && ctx.seenIds.has("ani_" + m.id)) ||
      !this.SIM_ANI_FORMATS.includes(m.format)
    )
      return false;
    if (m.isAdult || (m.genres && m.genres.includes("Hentai"))) return false;
    if (this.isKr3dKidsAni(m)) return false;
    if (
      m.status === "CANCELLED" ||
      m.status === "NOT_YET_RELEASED" ||
      this._isBadSimAniDate(m.startDate, ctx.maxYear)
    )
      return false;
    const rawTitles = _aniTitles(m.title);
    if (
      m.format !== "MOVIE" &&
      rawTitles.some((rt) => this.isAnimeSeasonSequel(rt, false))
    )
      return false;
    const mTitles = rawTitles.map((t) => this.normTitle(t));
    if (mTitles.some((t) => ctx.seenTitles.has(t))) return false;
    const mBases = rawTitles
      .map((rt) => this.normTitle(this.getAnimeBaseTitle(rt)))
      .filter(Boolean);
    if (
      mBases.some(
        (b) =>
          ctx.seenBases.has(b) ||
          Array.from(ctx.rootBases).some(
            (rb) => rb.length >= 4 && (b === rb || b.startsWith(rb)),
          ),
      )
    )
      return false;
    let matchedTmdbCard = null;
    if (useTmdbPool && ctx.tmdbByNorm) {
      for (const mt of mTitles) {
        if (ctx.tmdbByNorm.has(mt)) {
          matchedTmdbCard = ctx.tmdbByNorm.get(mt);
          break;
        }
      }
    }
    ctx.seenAniIds.add(m.id);
    if (["TV", "TV_SHORT", "ONA"].includes(m.format))
      mBases.forEach((b) => ctx.seenBases.add(b));
    if (
      matchedTmdbCard &&
      ctx.usedTmdbIds &&
      !ctx.usedTmdbIds.has(String(matchedTmdbCard.id))
    ) {
      ctx.usedTmdbIds.add(String(matchedTmdbCard.id));
      mTitles.forEach((t) => ctx.seenTitles.add(t));
      [
        matchedTmdbCard.title,
        matchedTmdbCard.name,
        matchedTmdbCard.original_title,
        matchedTmdbCard.original_name,
      ]
        .filter(Boolean)
        .forEach((t) => ctx.seenTitles.add(this.normTitle(t)));
      outArr.push(matchedTmdbCard);
      return true;
    }
    if (ctx.seenIds) ctx.seenIds.add("ani_" + m.id);
    const card = ctx.toCard
      ? ctx.toCard(m)
      : this.toAniCard(m, m.format === "MOVIE");
    mTitles.forEach((t) => ctx.seenTitles.add(t));
    if (card && card.poster_path && !this.isBlocked(card, card.media_type)) {
      outArr.push(card);
      return true;
    }
    return false;
  },
  async fetchPrioritizedSimilar(id, type, currentData = null, page = 1) {
    const cacheKey = `${type}_${id}_v4`;
    const cSim = this.lruGet(this.similarCache, cacheKey);
    if (cSim) return cSim;
    let data = currentData;
    if (!data || !data.id || String(data.id) !== String(id)) {
      if (this.currentShow && String(this.currentShow.id) === String(id)) {
        data = this.currentShow;
      } else if (typeof id === "number" || !String(id).startsWith("tt")) {
        try {
          data = await this.api(`/${type}/${id}`, {
            append_to_response: "keywords",
          });
        } catch (e) {}
      }
    }
    const targetIsAnime = Boolean(
      this.isAnimeItem(data) || String(id).startsWith("ani_"),
    );
    if (targetIsAnime) {
      let aniId =
        data?.ani_id ||
        (String(id).startsWith("ani_")
          ? parseInt(String(id).replace("ani_", ""), 10)
          : null);
      if (!aniId && data) {
        const inflightP =
          this.animeInFlight?.[`${data.id}_s1`] ||
          this.animeInFlight?.[String(data.id)];
        if (inflightP)
          await Promise.race([
            inflightP.catch(() => null),
            new Promise((r) => setTimeout(r, 3500)),
          ]);
        const cachedInfo =
          this.animeCache?.[String(data.id)] ||
          this.animeCache?.[`${data.id}_s1`];
        if (cachedInfo?.aniId) aniId = cachedInfo.aniId;
      }
      const realTmdbId =
        !String(id).startsWith("ani_") && !String(id).startsWith("tt")
          ? id
          : data?.id &&
              !String(data.id).startsWith("ani_") &&
              !String(data.id).startsWith("tt")
            ? data.id
            : null;
      const tmdbPromise = realTmdbId
        ? Promise.all([
            this.api(`/${type}/${realTmdbId}/recommendations`, { page }),
            this.api(`/${type}/${realTmdbId}/similar`, { page }),
          ])
        : Promise.resolve([null, null]);
      const rootBases = new Set(
        [data?.title, data?.name, data?.original_title, data?.original_name]
          .filter(Boolean)
          .map((t) => this.normTitle(this.getAnimeBaseTitle(t)))
          .filter(Boolean),
      );
      const validRelTypes = [
        "PREQUEL",
        "SEQUEL",
        "PARENT",
        "SIDE_STORY",
        "SPIN_OFF",
        "ALTERNATIVE",
        "SUMMARY",
      ];
      const expandRelTypes = [
        "PREQUEL",
        "SEQUEL",
        "PARENT",
        "ALTERNATIVE",
        "SIDE_STORY",
        "SPIN_OFF",
      ];
      const seriesFormats = ["TV", "TV_SHORT", "ONA"];
      const maxYear = new Date().getFullYear() + 1;
      const simF = this.ANI_SIM_FIELDS;
      let rootMedia = null;
      if (!aniId && !this.isAniRateLimited()) {
        const romajiAlt = this.getTmdbRomaji(data);
        const rawName =
          data.name ||
          data.title ||
          romajiAlt ||
          data.original_name ||
          data.original_title ||
          "";
        const qTitle = _stripDiacritics(rawName);
        const qYear =
          parseInt(
            (data.first_air_date || data.release_date || "").substring(0, 4),
            10,
          ) || undefined;
        if (qTitle) {
          const fmtIn =
            type === "movie"
              ? ["MOVIE", "SPECIAL"]
              : ["TV", "TV_SHORT", "ONA", "OVA"];
          const searchQuery = `query ($s: String, $y: Int, $f: [MediaFormat]) { Page(page: 1, perPage: 3) { media(search: $s, seasonYear: $y, format_in: $f, sort: [SEARCH_MATCH, POPULARITY_DESC], type: ANIME) { id format title { romaji english userPreferred } startDate { year } } } }`;
          let sRes = await this.aniApi(
            searchQuery,
            { s: qTitle, y: qYear, f: fmtIn },
            false,
            { priority: "low" },
          );
          let list = sRes?.data?.Page?.media || [];
          if (list.length === 0 && qYear && !this.isAniRateLimited()) {
            sRes = await this.aniApi(
              searchQuery,
              { s: qTitle, f: fmtIn },
              false,
              { priority: "low" },
            );
            list = sRes?.data?.Page?.media || [];
          }
          const cand =
            (type === "tv"
              ? list.find((x) => x.format === "TV") || list[0]
              : list[0]) || null;
          if (cand) aniId = cand.id;
        }
      }
      if (aniId && !this.isAniRateLimited()) {
        const rootQuery = `query ($id: Int) { Media(id: $id, type: ANIME) { id format episodes genres title { romaji english userPreferred } relations { edges { relationType node { ${simF} relations { edges { relationType node { ${simF} } } } } } } recommendations(page: 1, perPage: 25, sort: [RATING_DESC]) { pageInfo { hasNextPage } nodes { mediaRecommendation { ${simF} } } } } }`;
        const rootRes = await this.aniApi(
          rootQuery,
          { id: Number(aniId) },
          false,
          { priority: "low" },
        );
        rootMedia = rootRes?.data?.Media;
      }
      const tmdbByNorm = new Map(),
        tmdbRawList = [];
      const collectTmdbUnique = (tRec, tSim, requireAnime) => {
        const seenT = new Set([String(realTmdbId)]);
        const out = [];
        [...(tRec?.results || []), ...(tSim?.results || [])].forEach((c) => {
          if (!c || !c.id || seenT.has(String(c.id))) return;
          if (
            (requireAnime && !this.isAnimeItem(c)) ||
            this.isBlocked(c, c.media_type || type)
          )
            return;
          seenT.add(String(c.id));
          c.media_type = c.media_type || type;
          out.push(c);
          if (requireAnime) {
            [c.title, c.name, c.original_title, c.original_name]
              .filter(Boolean)
              .map((t) => this.normTitle(t))
              .forEach((nt) => {
                if (nt && !tmdbByNorm.has(nt)) tmdbByNorm.set(nt, c);
              });
          }
        });
        return out;
      };
      if (rootMedia) {
        _aniTitles(rootMedia.title).forEach((t) =>
          rootBases.add(this.normTitle(this.getAnimeBaseTitle(t))),
        );
        const seenBases = new Set(
          type === "tv" &&
            rootMedia.format !== "OVA" &&
            rootMedia.format !== "SPECIAL"
            ? rootBases
            : [],
        );
        const seenAniIds = new Set([Number(aniId)]);
        const seenTitles = new Set(
          [
            data?.title,
            data?.name,
            data?.original_title,
            data?.original_name,
            ..._aniTitles(rootMedia.title),
          ]
            .filter(Boolean)
            .map((t) => this.normTitle(t)),
        );
        const rawCandidateNodes = [];
        const collectEdges = (edges) => {
          (edges || []).forEach((edge) => {
            const rel = edge?.relationType,
              node = edge?.node;
            if (
              !node ||
              !node.id ||
              !validRelTypes.includes(rel) ||
              !this.SIM_ANI_FORMATS.includes(node.format)
            )
              return;
            if (
              seenAniIds.has(node.id) ||
              node.isAdult ||
              (node.genres && node.genres.includes("Hentai"))
            )
              return;
            if (
              node.status === "CANCELLED" ||
              node.status === "NOT_YET_RELEASED" ||
              this._isBadSimAniDate(node.startDate, maxYear)
            )
              return;
            seenAniIds.add(node.id);
            rawCandidateNodes.push(node);
          });
        };
        collectEdges(rootMedia.relations?.edges);
        (rootMedia.relations?.edges || []).forEach((edge) => {
          if (
            expandRelTypes.includes(edge?.relationType) &&
            edge?.node?.relations?.edges
          )
            collectEdges(edge.node.relations.edges);
        });
        const toDateInt = (sd) =>
          (sd?.year || 9999) * 10000 +
          (sd?.month || 12) * 100 +
          (sd?.day || 31);
        rawCandidateNodes.sort((a, b) => {
          const dA = toDateInt(a.startDate),
            dB = toDateInt(b.startDate);
          return dA !== dB
            ? dA - dB
            : (b.averageScore || 0) - (a.averageScore || 0);
        });
        const franchiseNodes = [];
        const absorbedChainIds = new Set([Number(aniId)]);
        const totalTmdbEps =
          (data?.seasons || [])
            .filter((s) => s && s.season_number > 0 && this.isSeasonAired(s))
            .reduce((sum, s) => sum + (s.episode_count || 0), 0) ||
          data?.number_of_episodes ||
          0;
        const seqChain =
          this.currentAnimeInfo &&
          (!this.currentAnimeInfo._showId ||
            String(this.currentAnimeInfo._showId) === String(data?.id || id))
            ? this.currentAnimeInfo.sequelChain || []
            : [];
        let accumEps = rootMedia.episodes || seqChain[0]?.episodes || 0;
        for (let ci = 1; ci < seqChain.length; ci++) {
          const ce = seqChain[ci];
          if (!ce || !ce.id || ce._isSpecial || ce.format === "MOVIE") continue;
          if (totalTmdbEps > 0 && accumEps < totalTmdbEps) {
            absorbedChainIds.add(ce.id);
            accumEps += ce.episodes || 12;
          } else break;
        }
        rawCandidateNodes.forEach((node) => {
          const rawTitles = _aniTitles(node.title);
          if (
            !["MOVIE", "OVA", "SPECIAL"].includes(node.format) &&
            rawTitles.some((rt) => this.isAnimeSeasonSequel(rt, false))
          )
            return;
          if (absorbedChainIds.has(node.id)) return;
          if (seriesFormats.includes(node.format)) {
            const nodeBases = rawTitles
              .map((rt) => this.normTitle(this.getAnimeBaseTitle(rt)))
              .filter(Boolean);
            if (nodeBases.some((b) => seenBases.has(b))) return;
            nodeBases.forEach((b) => seenBases.add(b));
          }
          franchiseNodes.push(node);
        });
        const toCardObj = (m) => {
          _aniTitles(m.title).forEach((t) => seenTitles.add(this.normTitle(t)));
          const cObj = this.toAniCard(m, m.format === "MOVIE");
          if (cObj && this.animeCache[cObj.id]) {
            const pList = this.animeCache[cObj.id].parentTitles || [];
            [
              data?.title,
              data?.name,
              rootMedia?.title?.english,
              rootMedia?.title?.romaji,
            ]
              .filter(Boolean)
              .forEach((pt) => {
                if (!pList.includes(pt)) pList.push(pt);
              });
            this.animeCache[cObj.id].parentTitles = pList;
            if (m.format !== "TV") this.animeCache[cObj.id].hasParent = true;
          }
          return cObj;
        };
        const aniFranchiseItems = franchiseNodes
          .map((n) => toCardObj(n))
          .filter((i) => i.poster_path && !this.isBlocked(i, i.media_type));
        if (realTmdbId) {
          const [tRec, tSim] = await tmdbPromise;
          tmdbRawList.push(...collectTmdbUnique(tRec, tSim, true));
        }
        const parentEdge = (rootMedia.relations?.edges || []).find(
          (e) =>
            ["PARENT", "PREQUEL", "MAIN_STORY", "FULL_STORY"].includes(
              e?.relationType,
            ) && ["TV", "MOVIE"].includes(e?.node?.format),
        );
        const parentAniId = parentEdge?.node?.id || null;
        let recNodes = [...(rootMedia.recommendations?.nodes || [])];
        let recHasNext = Boolean(
          rootMedia.recommendations?.pageInfo?.hasNextPage,
        );
        let recSourceAniId = Number(aniId);
        let extraGenres = [];
        if (recNodes.length < 10 && parentAniId && !this.isAniRateLimited()) {
          const pRecRes = await this.aniApi(
            this._aniRecGql("1", true),
            { id: Number(parentAniId) },
            false,
            { priority: "low" },
          );
          const pNodes = pRecRes?.data?.Media?.recommendations?.nodes || [];
          if (pNodes.length > 0) recNodes = [...recNodes, ...pNodes];
          if ((rootMedia.recommendations?.nodes?.length || 0) < 5) {
            recSourceAniId = Number(parentAniId);
            recHasNext = Boolean(
              pRecRes?.data?.Media?.recommendations?.pageInfo?.hasNextPage,
            );
          }
          extraGenres = pRecRes?.data?.Media?.genres || [];
        }
        const aniRecItems = [],
          usedTmdbIds = new Set();
        const simCtx = {
          seenAniIds,
          seenTitles,
          seenBases,
          rootBases,
          maxYear,
          tmdbByNorm,
          usedTmdbIds,
          toCard: toCardObj,
        };
        recNodes.forEach((r) =>
          this._pushSimAniCandidate(
            r?.mediaRecommendation,
            aniRecItems,
            simCtx,
            true,
          ),
        );
        const tmdbExtraItems = [];
        tmdbRawList.forEach((c) => {
          if (usedTmdbIds.has(String(c.id))) return;
          const cTitles = [c.title, c.name, c.original_title, c.original_name]
            .filter(Boolean)
            .map((t) => this.normTitle(t));
          if (cTitles.some((t) => seenTitles.has(t))) return;
          cTitles.forEach((t) => seenTitles.add(t));
          tmdbExtraItems.push(c);
        });
        const finalAnimeItems = [
          ...aniFranchiseItems,
          ...aniRecItems,
          ...tmdbExtraItems,
        ];
        const fillGenres = this._extractSimAniGenres(
          rootMedia.genres?.length
            ? rootMedia.genres
            : extraGenres.length
              ? extraGenres
              : data?.genres,
        );
        let genreUsed = false;
        if (finalAnimeItems.length < 10 && !this.isAniRateLimited()) {
          const hasGenres = fillGenres.length > 0;
          const fillVars = hasGenres
            ? { p: 1, pp: 24, g: fillGenres }
            : { p: 1, pp: 24 };
          const fillRes = await this.aniApi(
            this._aniGenreFillGql(hasGenres),
            fillVars,
            false,
            { priority: "low" },
          );
          const fillList = fillRes?.data?.Page?.media || [];
          for (const fm of fillList) {
            if (finalAnimeItems.length >= 15) break;
            this._pushSimAniCandidate(fm, finalAnimeItems, simCtx, false);
          }
          if (fillList.length > 0) genreUsed = true;
        }
        if (!this._aniSimilarMeta) this._aniSimilarMeta = {};
        this._aniSimilarMeta[cacheKey] = {
          aniId: recSourceAniId,
          genres: fillGenres,
          recHasNext,
          genreUsed,
        };
        if (finalAnimeItems.length > 0) {
          this.lruSet(this.similarCache, cacheKey, finalAnimeItems, "similar");
          return finalAnimeItems;
        }
      }
      if (realTmdbId) {
        const [tRec, tSim] = await tmdbPromise;
        const uniqueFallback = collectTmdbUnique(tRec, tSim, false);
        if (uniqueFallback.length > 0) {
          if (!aniId)
            this.lruSet(this.similarCache, cacheKey, uniqueFallback, "similar");
          return uniqueFallback;
        }
      }
    }
    const colId =
      type === "movie" && data?.belongs_to_collection?.id
        ? data.belongs_to_collection.id
        : null;
    const kwList =
      (type === "movie" ? data?.keywords?.keywords : data?.keywords?.results) ||
      [];
    const kwIds = kwList.map((x) => x.id);
    const netIds = (data?.networks || []).map((x) => x.id);
    let cwKw = null;
    if (type === "tv" && netIds.includes(71)) {
      const isHero = kwList.some(
        (w) =>
          [9715, 9717, 155030, 158456, 849, 208610, 229266].includes(w.id) ||
          /superhero|comic|dc\s*comics|vigilante/i.test(w.name),
      );
      const isVamp =
        !isHero && kwList.some((w) => [3133, 3383, 2343].includes(w.id));
      cwKw = isHero ? 9715 : isVamp ? "3133|3383" : null;
    }
    const tropeConfigs = [
      [1279, 11612, 13005, 14781, 188343, 40895],
      [10909, 162813, 210596, 214780, 203173],
      [6149, 9946, 11578, 14819, 186064],
    ];
    const matchedTrope = tropeConfigs.find((kws) =>
      kwIds.some((kid) => kws.includes(kid)),
    );
    const hasMedical = matchedTrope === tropeConfigs[0];
    const premiseKwParam = matchedTrope
      ? matchedTrope.filter((kid) => kwIds.includes(kid)).join("|")
      : null;
    const [recRes, simRes, col, cwRes, disc] = await Promise.all([
      this.api(`/${type}/${id}/recommendations`, { page }),
      this.api(`/${type}/${id}/similar`, { page }),
      colId
        ? this.api(`/collection/${colId}`).catch(() => null)
        : Promise.resolve(null),
      cwKw
        ? this.api("/discover/tv", {
            with_networks: 71,
            with_keywords: cwKw,
            sort_by: "popularity.desc",
          }).catch(() => null)
        : Promise.resolve(null),
      premiseKwParam
        ? this.api(`/discover/${type}`, {
            with_keywords: premiseKwParam,
            sort_by: "popularity.desc",
          }).catch(() => null)
        : Promise.resolve(null),
    ]);
    const checkCandidate = (item) =>
      this.isValidSimilarCandidate(item, data, type);
    const seenIds = new Set([String(id)]);
    const targetGenreIds = this.getGenreIds(data);
    const franchiseItems = [],
      tropeItems = [],
      scoredCandidates = [];
    const collectCandidates = (items, targetList, customFilter = null) => {
      for (const it of items || []) {
        const sid = String(it.id);
        if (
          !seenIds.has(sid) &&
          checkCandidate(it) &&
          (!customFilter || customFilter(it))
        ) {
          seenIds.add(sid);
          it.media_type = it.media_type || type;
          targetList.push(it);
        }
      }
    };
    if (col && Array.isArray(col.parts)) {
      const parts = col.parts.filter(
        (p) => String(p.id) !== String(id) && checkCandidate(p),
      );
      parts.sort((a, b) =>
        (a.release_date || "").localeCompare(b.release_date || ""),
      );
      collectCandidates(parts, franchiseItems);
    }
    if (cwRes?.results) collectCandidates(cwRes.results, franchiseItems);
    const allCandidates = [
      ...(recRes?.results || []),
      ...(simRes?.results || []),
    ];
    const targetTitle = (
      (data && (data.title || data.name)) ||
      ""
    ).toLowerCase();
    const fGroups = [
      [
        "game of thrones",
        "house of the dragon",
        "knight of the seven kingdoms",
      ],
      ["breaking bad", "better call saul", "el camino"],
      ["yellowstone", "1883", "1923", "dutton"],
      ["the boys", "gen v"],
      ["big bang theory", "young sheldon"],
    ];
    const tOver = (data?.overview || "").toLowerCase();
    const spinRe = /spin[\s\-]?off|prequel|sequel|events of|world of|universe/i;
    for (const c of allCandidates) {
      if (seenIds.has(String(c.id)) || !checkCandidate(c)) continue;
      const cTitle = (c.title || c.name || "").toLowerCase();
      const cOver = (c.overview || "").toLowerCase();
      let isFranchise = false;
      if (
        targetTitle.includes(" ") &&
        targetTitle.length >= 8 &&
        (cTitle.includes(targetTitle) || targetTitle.includes(cTitle))
      )
        isFranchise = true;
      if (cOver && cOver.includes(targetTitle) && spinRe.test(cOver))
        isFranchise = true;
      if (tOver && tOver.includes(cTitle) && spinRe.test(tOver))
        isFranchise = true;
      if (
        fGroups.some(
          (g) =>
            g.some((k) => targetTitle.includes(k)) &&
            g.some((k) => cTitle.includes(k)),
        )
      )
        isFranchise = true;
      if (isFranchise) {
        seenIds.add(String(c.id));
        c.media_type = type;
        franchiseItems.push(c);
      }
    }
    if (disc?.results) collectCandidates(disc.results, tropeItems);
    collectCandidates(
      recRes?.results,
      scoredCandidates,
      (r) => !(hasMedical && r.id === 1396),
    );
    collectCandidates(simRes?.results, scoredCandidates);
    scoredCandidates.sort((a, b) => {
      const aMatch = this.getGenreIds(a).filter((g) =>
        targetGenreIds.includes(g),
      ).length;
      const bMatch = this.getGenreIds(b).filter((g) =>
        targetGenreIds.includes(g),
      ).length;
      return bMatch - aMatch;
    });
    const finalItems = [...franchiseItems, ...tropeItems, ...scoredCandidates];
    this.lruSet(this.similarCache, cacheKey, finalItems, "similar");
    return finalItems;
  },
  syncSimilarSearchHeader(type, title, isAnime = false) {
    const t = type || this.similarSearch?.type;
    const tit = title || this.similarSearch?.title || "";
    const isAni = isAnime || Boolean(this.similarSearch?.isAnime);
    const categoryText = isAni
      ? "Similar Anime"
      : t === "movie"
        ? "Similar Movies"
        : "Similar Shows";
    const textEl = this.$g("similar-search-badge-text");
    if (textEl) textEl.innerText = `${categoryText} : ${tit}`;
    const wrapEl = this.$g("similar-search-badge-wrap");
    if (wrapEl) wrapEl.style.display = "flex";
  },
  async openMoreSimilar(id, type, title, currentData = null) {
    if (
      document.activeElement &&
      typeof document.activeElement.blur === "function"
    )
      document.activeElement.blur();
    this.similarScrollPos = 0;
    this.openingSimilarSearch = true;
    this.navigate("search");
    this.openingSimilarSearch = false;
    this.resetSearchYearSort();
    const baseData = currentData || this.currentShow;
    const isAniSim = Boolean(
      String(id).startsWith("ani_") || this.isAnimeItem(baseData),
    );
    this.similarSearch = {
      id: id,
      type: type,
      title: title,
      data: baseData,
      isAnime: isAniSim,
      page: 1,
      totalPages: isAniSim ? 20 : 5,
      aniId: null,
      aniGenres: [],
      aniRecPage: 1,
      aniRecDone: false,
      aniGenrePage: 0,
      aniGenreDone: false,
      items: [],
    };
    this.updateBackBtn("search");
    this.syncSimilarSearchHeader(type, title, isAniSim);
    const inp = this.$g("search-input");
    if (inp) {
      inp.value = "";
      inp.blur();
      inp.style.display = "none";
    }
    const goBtn = document.querySelector("#view-search .btn-search-go");
    if (goBtn) goBtn.style.display = "none";
    this.toggleClearBtn("search-input", "main-clear-btn");
    this.updateSearchFilterBar();
    this.$clear(["search-recents", "search-suggestion"]);
    this.$display(["search-recents", "search-suggestion"], "none");
    const grid = this.$g("search-grid");
    if (grid) grid.innerHTML = DOTS_HTML;
    this.forceScrollTop(false);
    await this.loadSimilarSearchPage(1, true);
    this.forceScrollTop(true);
  },
  renderSimilarSearchResults: function (appendItems = null) {
    if (!this.similarSearch) return;
    const grid = this.$g("search-grid");
    const syWrap = this.$g("search-year-sort-wrap");
    if (syWrap) syWrap.style.display = "none";
    const toCards = (items) =>
      items
        .map((i) => this.buildCard(i, i.media_type || this.similarSearch.type))
        .join("");
    if (Array.isArray(appendItems)) {
      if (grid)
        grid.querySelectorAll(".dots-loader").forEach((el) => el.remove());
      if (appendItems.length > 0 && grid) {
        grid.insertAdjacentHTML("beforeend", toCards(appendItems));
        this.markImgsLoaded(grid.querySelectorAll("img"));
      }
      return;
    }
    const list = this.similarSearch.items || [];
    if (list.length === 0) {
      grid.innerHTML = '<div class="msg-box">No similar items found.</div>';
    } else {
      grid.innerHTML = toCards(list);
      this.markImgsLoaded(grid.querySelectorAll("img"));
    }
  },
  async loadSimilarSearchPage(page, reset = false) {
    if (!this.similarSearch || this.similarSearchLoading) return;
    this.similarSearchLoading = true;
    const simState = this.similarSearch;
    const { id, type, data: showData } = simState;
    const gridEl = this.$g("search-grid");
    try {
      if (reset) {
        const results = await this.fetchPrioritizedSimilar(
          id,
          type,
          showData,
          1,
        );
        if (this.similarSearch !== simState) return;
        if (simState.isAnime) {
          const meta = this._aniSimilarMeta?.[`${type}_${id}_v4`] || {};
          simState.aniId =
            meta.aniId ||
            showData?.ani_id ||
            (String(id).startsWith("ani_")
              ? parseInt(String(id).replace("ani_", ""), 10)
              : null) ||
            this.getShowAnimeInfo(id)?.aniId ||
            null;
          simState.aniGenres =
            meta.genres && meta.genres.length
              ? meta.genres
              : this._extractSimAniGenres(showData?.genres);
          simState.aniRecPage = 1;
          simState.aniRecDone = !simState.aniId || meta.recHasNext === false;
          simState.aniGenrePage = meta.genreUsed ? 1 : 0;
          simState.aniGenreDone = false;
          simState.totalPages = 20;
          if (results.some((i) => i && String(i.id).startsWith("ani_"))) {
            await this.enrichAnimeTmdbPosters(results);
            if (this.similarSearch !== simState) return;
          }
        } else {
          simState.totalPages = 5;
        }
        const cleanResults = (results || []).filter(
          (i) => i && !i._blockedByTmdb,
        );
        simState.page = 1;
        simState.items = cleanResults;
        this.renderSimilarSearchResults();
        this.forceScrollTop(true);
      } else {
        if (gridEl && !gridEl.querySelector(".dots-loader")) {
          const bLoader = document.createElement("div");
          bLoader.className = "dots-loader sim-bottom-loader";
          bLoader.style.cssText = "grid-column:1 / -1;padding:14px 0 24px;";
          bLoader.innerHTML = DOTS_HTML;
          gridEl.appendChild(bLoader);
        }
        if (simState.isAnime) {
          const rem = this.getAniRateLimitRemainingMs();
          if (rem > 5000) return;
          await new Promise((r) => setTimeout(r, Math.max(3000, rem)));
          if (
            this.similarSearch !== simState ||
            this.currentView !== "search" ||
            this.isAniRateLimited()
          )
            return;
          const seenIds = new Set(
            (simState.items || []).map((i) => String(i.id)),
          );
          const seenAniIds = new Set();
          const seenTitles = new Set();
          const seenBases = new Set();
          const rootBases = new Set(
            [
              showData?.title,
              showData?.name,
              showData?.original_title,
              showData?.original_name,
            ]
              .filter(Boolean)
              .map((t) => this.normTitle(this.getAnimeBaseTitle(t)))
              .filter(Boolean),
          );
          seenIds.add(String(id));
          if (simState.aniId) seenAniIds.add(Number(simState.aniId));
          (simState.items || []).forEach((it) => {
            if (it.ani_id) seenAniIds.add(Number(it.ani_id));
            [it.title, it.name, it.romaji, it.original_title, it.original_name]
              .filter(Boolean)
              .forEach((t) => {
                seenTitles.add(this.normTitle(t));
                const b = this.normTitle(this.getAnimeBaseTitle(t));
                if (b) seenBases.add(b);
              });
          });
          const isCancelled = () =>
            this.similarSearch !== simState || this.currentView !== "search";
          const nextResults = [];
          const simCtx = {
            seenIds,
            seenAniIds,
            seenTitles,
            seenBases,
            rootBases,
            maxYear: new Date().getFullYear() + 1,
          };
          const runAniSimStep = async (
            q,
            vars,
            pageKey,
            doneKey,
            nextP,
            extractPage,
            collectItems,
          ) => {
            const res = await this.aniApi(q, vars, false, {
              priority: "low",
              isCancelled,
            });
            if (isCancelled()) return true;
            const pg = extractPage(res);
            if (pg) {
              simState[pageKey] = nextP;
              simState[doneKey] = !pg.pageInfo?.hasNextPage;
              collectItems(pg);
              return false;
            }
            if (this.isAniRateLimited()) return true;
            simState[doneKey] = true;
            return false;
          };
          if (
            !simState.aniRecDone &&
            simState.aniId &&
            !this.isAniRateLimited()
          ) {
            const nextRP = (simState.aniRecPage || 1) + 1;
            if (
              await runAniSimStep(
                this._aniRecGql("$p"),
                { id: Number(simState.aniId), p: nextRP },
                "aniRecPage",
                "aniRecDone",
                nextRP,
                (r) => r?.data?.Media?.recommendations,
                (pg) =>
                  (pg.nodes || []).forEach((n) =>
                    this._pushSimAniCandidate(
                      n?.mediaRecommendation,
                      nextResults,
                      simCtx,
                      false,
                    ),
                  ),
              )
            )
              return;
          }
          if (
            nextResults.length < 8 &&
            !simState.aniGenreDone &&
            !this.isAniRateLimited()
          ) {
            const nextGP = (simState.aniGenrePage || 0) + 1;
            const gList = simState.aniGenres || [];
            const hasG = gList.length > 0;
            if (
              await runAniSimStep(
                this._aniGenreFillGql(hasG),
                hasG ? { p: nextGP, pp: 24, g: gList } : { p: nextGP, pp: 24 },
                "aniGenrePage",
                "aniGenreDone",
                nextGP,
                (r) => r?.data?.Page,
                (pg) =>
                  (pg.media || []).forEach((m) =>
                    this._pushSimAniCandidate(m, nextResults, simCtx, false),
                  ),
              )
            )
              return;
          }
          if (nextResults.length > 0) {
            await this.enrichAnimeTmdbPosters(nextResults);
            if (isCancelled()) return;
          }
          const cleanNext = nextResults.filter((i) => i && !i._blockedByTmdb);
          simState.page = page;
          simState.items = [...(simState.items || []), ...cleanNext];
          if (simState.aniRecDone && simState.aniGenreDone)
            simState.totalPages = page;
          this.renderSimilarSearchResults(cleanNext);
        } else {
          const recData = await this.api(`/${type}/${id}/recommendations`, {
            page: page,
          });
          if (this.similarSearch !== simState) return;
          simState.page = page;
          simState.totalPages = (recData && recData.total_pages) || 1;
          const seenIds = new Set(
            (simState.items || []).map((i) => String(i.id)),
          );
          const seenTitles = new Set(
            (simState.items || [])
              .map((i) => this.normTitle(i.title || i.name))
              .filter(Boolean),
          );
          seenIds.add(String(id));
          const baseShow = showData || this.currentShow;
          const nextResults = (recData?.results || []).filter((i) => {
            if (
              seenIds.has(String(i.id)) ||
              seenTitles.has(this.normTitle(i.title || i.name))
            )
              return false;
            return this.isValidSimilarCandidate(i, baseShow, type);
          });
          simState.items = [...(simState.items || []), ...nextResults];
          this.renderSimilarSearchResults(nextResults);
        }
      }
    } finally {
      if (gridEl)
        gridEl
          .querySelectorAll(".sim-bottom-loader")
          .forEach((el) => el.remove());
      this.similarSearchLoading = false;
    }
  },
  loadNextSimilarPage: function () {
    if (
      this.similarSearch &&
      !this.similarSearchLoading &&
      this.similarSearch.page < this.similarSearch.totalPages
    ) {
      this.loadSimilarSearchPage(this.similarSearch.page + 1, false);
    }
  },
  clearSimilarSearch: function () {
    this.similarSearch = null;
    this.similarScrollPos = 0;
    this.updateBackBtn("search");
    const badge = this.$g("similar-search-badge-wrap");
    if (badge) badge.style.display = "none";
    const syWrap = this.$g("search-year-sort-wrap");
    if (syWrap) syWrap.style.display = "none";
    const inp = this.$g("search-input");
    if (inp) inp.style.display = "";
    const goBtn = document.querySelector("#view-search .btn-search-go");
    if (goBtn) goBtn.style.display = "";
    const grid = this.$g("search-grid");
    if (grid) grid.innerHTML = "";
    if (typeof this.restorePreviousSearchState === "function")
      this.restorePreviousSearchState(true);
    if (typeof this.updateSearchFilterBar === "function")
      this.updateSearchFilterBar();
  },
  VALID_SEASONS: {
    WINTER: "Winter",
    SPRING: "Spring",
    SUMMER: "Summer",
    FALL: "Fall",
  },
  _patchAnimeSeasonCache: function (
    showId,
    sNum,
    seasonName,
    yrVal,
    airDate,
    fromEp,
    fromEpOnRoot = false,
  ) {
    if (!this.animeCache) this.animeCache = {};
    const sKey = `${showId}_s${sNum}`;
    const yrInt = yrVal ? parseInt(yrVal, 10) : null;
    [sKey, ...(Number(sNum) === 1 ? [String(showId)] : [])].forEach((k) => {
      const cObj = this.animeCache[k] || (this.animeCache[k] = {});
      if (seasonName) cObj.season = seasonName.toUpperCase();
      if (yrInt) cObj.seasonYear = yrInt;
      if (airDate) {
        cObj.airDate = airDate;
        if (fromEp && (k === sKey || fromEpOnRoot)) cObj.fromEpisode = true;
      }
    });
  },
  renderSeasonCards: function (seasons, activeSeason, data) {
    if (this.animeDotsTimer) {
      clearTimeout(this.animeDotsTimer);
      this.animeDotsTimer = null;
    }
    const seasonsHeader = this.$g("si-seasons-header");
    if (seasonsHeader) seasonsHeader.style.display = "";
    const grid = this.$g("si-seasons-grid");
    if (!grid) return;
    const showPoster = data?.poster_path
      ? this.getImg(data.poster_path, "poster")
      : data?.backdrop_path
        ? this.getImg(data.backdrop_path, "backdrop")
        : "";
    const showYear = data ? this.getItemYear(data) : "";
    const isAnime = Boolean(
      data?.isAnime ||
      data?.is_anilist ||
      (this.isAnimationItem(data) &&
        this.hasCountryOrigin(data, "JP", "Japan", "ja")) ||
      this.isAnimeItem(data),
    );
    const isMultiSeasonTmdb = this.isMultiSeasonTmdbShow(data);
    const curShowAnimeInfo = this.getShowAnimeInfo(data?.id);
    const allSeqChain = curShowAnimeInfo?.sequelChain || null;
    const seqChain = !isMultiSeasonTmdb ? allSeqChain : null;
    const lastPlayedS = this.getLastPlayedSeason(data);
    const singleAnimeFmt =
      isAnime && (seasons || []).length === 1
        ? String(
            data?.format || curShowAnimeInfo?.animeFormat || data?.type || "",
          ).toUpperCase()
        : "";
    const pickSeason = (v) => {
      const k = String(v || "").toUpperCase();
      return this.VALID_SEASONS[k] ? k : "";
    };
    let cachedAnime = false;
    grid.innerHTML = (seasons || [])
      .map((s) => {
        const sNum = parseInt(s.season_number || s.season || s, 10) || 1;
        const sName =
          (singleAnimeFmt === "OVA" || singleAnimeFmt === "SPECIAL") &&
          (!s.name || /^season\s*1$/i.test(String(s.name).trim()))
            ? singleAnimeFmt === "OVA"
              ? "OVA"
              : "Special"
            : s.name || `Season ${sNum}`;
        let sYear = "";
        if (s.air_date) {
          const yr = new Date(s.air_date).getFullYear();
          if (!isNaN(yr)) sYear = yr;
        } else if (s.startDate?.year) {
          sYear = s.startDate.year;
        }
        if (!sYear && showYear && (isMultiSeasonTmdb || sNum === 1))
          sYear = showYear;
        const sCache =
          this.animeCache?.[`${data?.id}_s${sNum}`] ||
          (sNum === 1 ? this.animeCache?.[String(data?.id)] : null);
        const chainEntry = (seqChain || []).find(
          (e) => (e.season || 1) === sNum,
        );
        const tmdbS = (data?.seasons || []).find(
          (ts) => (ts.season_number || ts.season) == sNum,
        );
        if (isAnime) {
          const ep1AirDate =
            s.episodes?.[0]?.air_date ||
            this.episodeCache?.[`${data?.id}_s${sNum}`]?.episodes?.[0]
              ?.air_date ||
            tmdbS?.episodes?.[0]?.air_date ||
            (sCache?.fromEpisode ? sCache.airDate : null) ||
            null;
          const effectiveAirDate =
            s.air_date ||
            tmdbS?.air_date ||
            ep1AirDate ||
            (isMultiSeasonTmdb ? null : chainEntry?.air_date) ||
            null;
          const parts =
            effectiveAirDate && typeof effectiveAirDate === "string"
              ? effectiveAirDate.split("-")
              : [];
          let airYear = parseInt(parts[0], 10) || null;
          let airMonth = parseInt(parts[1], 10) || null;
          [s.startDate, chainEntry?.startDate].forEach((sd) => {
            if (!airMonth && sd?.month) airMonth = sd.month;
            if (!airYear && sd?.year) airYear = sd.year;
          });
          const candidateSeason = String(
            s.broadcastSeason ||
              pickSeason(s.season) ||
              (sCache?.fromEpisode || !isMultiSeasonTmdb
                ? sCache?.season
                : "") ||
              chainEntry?.broadcastSeason ||
              pickSeason(chainEntry?.season) ||
              "",
          )
            .trim()
            .toUpperCase();
          const seasonName =
            this.VALID_SEASONS[candidateSeason] ||
            (airMonth ? this.getSeasonNameByMonth(airMonth) : "");
          const yrVal =
            airYear ||
            chainEntry?.startDate?.year ||
            (this.VALID_SEASONS[candidateSeason] &&
            (sCache?.fromEpisode || !isMultiSeasonTmdb)
              ? sCache?.seasonYear
              : null) ||
            sYear ||
            showYear;
          if (seasonName && yrVal) sYear = `${seasonName} ${yrVal}`;
          else if (yrVal) sYear = String(yrVal);
          if (data?.id && sNum) {
            this._patchAnimeSeasonCache(
              data.id,
              sNum,
              seasonName,
              yrVal,
              effectiveAirDate,
              Boolean(ep1AirDate),
              false,
            );
            cachedAnime = true;
          }
        }
        const tmdbSeasonObj =
          s._tmdbSeason && s._tmdbSeason != sNum
            ? (data?.seasons || []).find(
                (ts) => (ts.season_number || ts.season) == s._tmdbSeason,
              )
            : tmdbS;
        const matchedAniEntry =
          s._aniEntry ||
          chainEntry ||
          (allSeqChain || []).find((e) => (e.season || 1) === sNum);
        const seasonPosterRaw =
          isAnime && matchedAniEntry?.poster_path
            ? matchedAniEntry.poster_path
            : s.poster_path ||
              tmdbSeasonObj?.poster_path ||
              matchedAniEntry?.poster_path ||
              "";
        const bgImg =
          (seasonPosterRaw ? this.getImg(seasonPosterRaw, "poster") : "") ||
          showPoster;
        const isSel = lastPlayedS !== null && sNum === lastPlayedS;
        const selCls = isSel ? " selected" : "";
        const safeTitle = sName.replace(/"/g, "&quot;");
        const sLen = sName.length;
        const sizeCls =
          sLen > 55
            ? " size-xxs"
            : sLen > 40
              ? " size-xs"
              : sLen > 26
                ? " size-sm"
                : sLen > 16
                  ? " size-md"
                  : "";
        const imgTag = bgImg
          ? `<img src="${bgImg}" class="si-season-img" loading="lazy" onload="this.classList.add('loaded')">`
          : "";
        return `<div class="si-season-card${selCls}" data-season-num="${sNum}" onclick="app.selectSeasonCard(${sNum})">${imgTag}<div class="si-season-card-content"><div class="si-season-title${sizeCls}">${safeTitle}</div><div class="si-season-year">${sYear || ""}</div></div></div>`;
      })
      .join("");
    if (cachedAnime) this.persistCache("anime");
    this.applySeasonViewMode();
    if (isAnime && data?.id) {
      const unresolved = (seasons || [])
        .filter((s) => !s?._isHybridSplit)
        .map((s) => parseInt(s.season_number || s.season || s, 10) || 1)
        .filter((sNum) => {
          const tmdbS = (data?.seasons || []).find(
            (ts) => (ts.season_number || ts.season) == sNum,
          );
          if (tmdbS?.air_date) return false;
          const sCache = this.animeCache?.[`${data.id}_s${sNum}`];
          return !(sCache?.fromEpisode && sCache?.season && sCache?.seasonYear);
        });
      if (unresolved.length > 0)
        this.resolveAnimeSeasonDates(data.id, unresolved);
    }
  },
  applyAnimeSeasonDate: function (showId, sNum, dateStr, persist = true) {
    if (!showId || !dateStr || typeof dateStr !== "string") return false;
    const parts = dateStr.split("-");
    const yr = parseInt(parts[0], 10);
    const sName = this.getSeasonNameByMonth(parseInt(parts[1], 10));
    if (!sName || !yr) return false;
    this._patchAnimeSeasonCache(showId, sNum, sName, yr, dateStr, true, true);
    if (persist) this.persistCache("anime");
    const cardEl =
      this.currentShow && String(this.currentShow.id) === String(showId)
        ? document.querySelector(`.si-season-card[data-season-num="${sNum}"]`)
        : null;
    if (cardEl) {
      let yrEl = cardEl.querySelector(".si-season-year");
      if (!yrEl) {
        const content = cardEl.querySelector(".si-season-card-content");
        if (content) {
          yrEl = document.createElement("div");
          yrEl.className = "si-season-year";
          content.appendChild(yrEl);
        }
      }
      if (yrEl) yrEl.textContent = `${sName} ${yr}`;
    }
    return true;
  },
  resolveAnimeSeasonDates: async function (showId, seasonNums) {
    if (!showId || !seasonNums || seasonNums.length === 0) return;
    const showData =
      this.currentShow && String(this.currentShow.id) === String(showId)
        ? this.currentShow
        : this.getShowDetailsCache(`tv_${showId}`)?.data || null;
    if (!this.isMultiSeasonTmdbShow(showData)) {
      const s1Data = await this.fetchSeasonEpisodes(showId, 1);
      const eps = s1Data?.episodes || [];
      if (eps.length === 0) return;
      const seqChain = this.getShowAnimeInfo(showId)?.sequelChain || null;
      let updated = false;
      seasonNums.forEach((sNum) => {
        const epForSeason =
          eps.find((ep) =>
            !seqChain || seqChain.length <= 1
              ? ep.episode_number === 1
              : this.resolveAnimeSequelEp(ep.episode_number, seqChain)
                  .season === sNum,
          ) || (sNum === 1 ? eps[0] : null);
        if (
          this.applyAnimeSeasonDate(showId, sNum, epForSeason?.air_date, false)
        )
          updated = true;
      });
      if (updated) this.persistCache("anime");
      return;
    }
    for (let i = 0; i < seasonNums.length; i += 3) {
      if (!this.currentShow || String(this.currentShow.id) !== String(showId))
        return;
      await Promise.all(
        seasonNums.slice(i, i + 3).map(async (sNum) => {
          try {
            const sData = await this.fetchSeasonEpisodes(showId, sNum);
            this.applyAnimeSeasonDate(
              showId,
              sNum,
              sData?.episodes?.[0]?.air_date || sData?.air_date,
              true,
            );
          } catch (e) {}
        }),
      );
    }
  },
  getLastPlayedSeason: function (data = this.currentShow) {
    if (!data) return null;
    const showInHist = this.getHistory().find(
      (x) => String(x.id) === String(data.id),
    );
    if (
      !showInHist ||
      showInHist.last_season === undefined ||
      showInHist.last_season === null
    )
      return null;
    if (
      showInHist.last_hybrid_season !== undefined &&
      showInHist.last_hybrid_season !== null
    ) {
      return parseInt(showInHist.last_hybrid_season, 10);
    }
    const seqChain = !this.isMultiSeasonTmdbShow(data)
      ? this.getShowAnimeInfo(data.id)?.sequelChain || null
      : null;
    if (seqChain && seqChain.length > 1 && showInHist.last_episode) {
      return this.resolveAnimeSequelEp(showInHist.last_episode, seqChain)
        .season;
    }
    return parseInt(showInHist.last_season, 10);
  },
  updateSeasonCardsHighlight: function (data = this.currentShow) {
    const lastPlayedS = this.getLastPlayedSeason(data);
    const cards = document.querySelectorAll(".si-season-card");
    cards.forEach((c) =>
      c.classList.toggle(
        "selected",
        lastPlayedS !== null &&
          parseInt(c.dataset.seasonNum, 10) === lastPlayedS,
      ),
    );
  },
  resolveHistoryDisplayEp: function (item, showData = null) {
    if (!item) return { isSpecial: false, season: 1, ep: 1, label: "S1 E1" };
    const rawS = parseInt(item.last_season, 10) || 1;
    const rawE = parseInt(item.last_episode, 10) || 1;
    if (item.is_special || rawS === 0) {
      return {
        isSpecial: true,
        season: rawS,
        ep: rawE,
        label: item.last_ep_name || "E" + rawE,
      };
    }
    const idStr = String(item.id || "");
    const sData =
      showData ||
      (this.currentShow && String(this.currentShow.id) === idStr
        ? this.currentShow
        : null) ||
      (this.getShowDetailsCache
        ? this.getShowDetailsCache("tv_" + idStr)?.data ||
          this.getShowDetailsCache(idStr)?.data
        : null);
    const animeInfo = this.getShowAnimeInfo
      ? this.getShowAnimeInfo(idStr)
      : null;
    const seqChain = animeInfo?.sequelChain || null;
    const tmdbSeasons = (sData?.seasons || []).filter(
      (s) =>
        s &&
        (s.season_number > 0 || (s.season && s.season > 0)) &&
        (!this.isSeasonAired || this.isSeasonAired(s)),
    );
    if (
      seqChain &&
      seqChain.length > 1 &&
      (!sData?.seasons || tmdbSeasons.length <= 1)
    ) {
      const res = this.resolveAnimeSequelEp(rawE, seqChain);
      if (res && res.season && res.ep) {
        return {
          isSpecial: false,
          season: res.season,
          ep: res.ep,
          label: "S" + res.season + " E" + res.ep,
        };
      }
    }
    if (item.last_disp_season && item.last_disp_ep) {
      return {
        isSpecial: false,
        season: item.last_disp_season,
        ep: item.last_disp_ep,
        label: "S" + item.last_disp_season + " E" + item.last_disp_ep,
      };
    }
    return {
      isSpecial: false,
      season: rawS,
      ep: rawE,
      label: "S" + rawS + " E" + rawE,
    };
  },
  updateShowinfoPlayBtn: function () {
    const playBtn = this.$g("si-play-btn");
    if (!playBtn || !this.currentShow) return;
    const data = this.currentShow;
    const id = data.id;
    const type = data.media_type || (data.seasons ? "tv" : "movie");
    const showInHist = this.getHistory().find(
      (x) => String(x.id) === String(id),
    );
    const setBtnState = (isResume, label) => {
      playBtn.innerHTML =
        (isResume ? PAUSE_BTN_SVG(17, 17) : PLAY_BTN_SVG(17, 17)) +
        "<span>" +
        label +
        "</span>";
    };
    if (type === "movie") {
      const movieLbl = showInHist ? "Resume Movie" : "Play Movie";
      setBtnState(Boolean(showInHist), movieLbl);
      playBtn.onclick = () => app.openWatch(id, type, 1, 1);
      return;
    }
    if (type === "tv") {
      const saveAnchor = () => {
        const anchorY = this.getSeasonAnchorY();
        if (anchorY > 0) {
          this.siSeasonScrollY = anchorY;
          if (!this.showSeasonScrollY) this.showSeasonScrollY = {};
          this.showSeasonScrollY[id] = anchorY;
        }
      };
      if (
        showInHist &&
        showInHist.last_season !== undefined &&
        showInHist.last_season !== null
      ) {
        const isSpecial = Boolean(
          showInHist.is_special ||
          showInHist.last_season === 0 ||
          (showInHist.last_hybrid_season &&
            (this.currentShowSeasonList || []).some(
              (s) =>
                s.season_number === showInHist.last_hybrid_season &&
                (s._isSpecialGroup ||
                  s._isSpecial ||
                  s.format === "SPECIAL" ||
                  s.format === "OVA"),
            )),
        );
        let resumeLabel = "";
        if (isSpecial) {
          const epName =
            showInHist.last_ep_name ||
            this.episodeCache?.[
              `${data.id}_s${showInHist.last_season}`
            ]?.episodes?.find(
              (e) => e.episode_number === showInHist.last_episode,
            )?.name ||
            "E" + showInHist.last_episode;
          resumeLabel = "Resume " + epName;
        } else {
          const dispInfo = this.resolveHistoryDisplayEp(showInHist, data);
          resumeLabel = "Resume " + dispInfo.label;
        }
        setBtnState(true, resumeLabel);
        playBtn.onclick = () => {
          saveAnchor();
          app.openWatch(
            id,
            type,
            showInHist.last_season,
            showInHist.last_episode,
            true,
            false,
            showInHist.last_hybrid_season || this.showSeasons[id] || null,
          );
        };
      } else {
        setBtnState(false, "Play");
        playBtn.onclick = () => {
          const rawTmdbSeasons = (data.seasons || []).filter(
            (s) =>
              s &&
              (s.season_number > 0 || (s.season && s.season > 0)) &&
              this.isSeasonAired(s),
          );
          const validSeasons =
            rawTmdbSeasons.length > 0
              ? rawTmdbSeasons
              : (this.currentShowSeasonList || []).filter(
                  (s) =>
                    s && (s.season_number > 0 || (s.season && s.season > 0)),
                );
          const firstSeason =
            validSeasons[0]?.season_number ||
            data.seasons?.find((s) => s.season_number > 0)?.season_number ||
            1;
          saveAnchor();
          app.openWatch(id, type, firstSeason, 1);
        };
      }
    }
  },
});
