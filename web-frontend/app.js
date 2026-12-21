const TApi = "TMDB_API";
const FApi = "FANART.TV_API";
const OApi = "OMDB_API";
const MApi = "MAL_API";
const ANILIST_URL = "https://graphql.anilist.co";
const BASE_URL = "https://api.themoviedb.org/3";
const IMG_BASE = "https://image.tmdb.org/t/p/";
var app = {
  tmdbCache: {},
  apiInFlight: {},
  showDetailsCache: {},
  episodeCache: {},
  omdbRatingsCache: {},
  omdbInFlight: {},
  cardItemCache: {},
  logoCache: {},
  logoInFlight: {},
  countryCache: {},
  ratingCache: {},
  starRatingCache: {},
  compNetCache: {},
  tvTypeCache: {},
  deadIds: new Set(),
  siReqId: 0,
  metaQueue: [],
  metaPending: null,
  metaActive: 0,
  saveMetaTimer: null,
  toastTimer: null,
  _syncKeys: new Set([
    "mySavedList",
    "sh_watched_list",
    "sh_custom_lists",
    "sh_history",
    "sh_blocklist",
    "sh_cat_blocklist",
  ]),
  _syncTimer: null,
  _syncDirty: false,
  _syncInFlight: false,
  _pullInFlight: false,
  _syncRev: 0,
  _lastCloudDataJson: "",
  _isApplyingCloudSync: false,
  accountSession: null,
  blocklist: [],
  catBlocklist: [],
  blockRulePairs: [
    ["genres", "genre"],
    ["genre2s", "genre2"],
    ["years", "year"],
    ["countries", "country"],
    ["persons", "person"],
    ["compNets", "compNet"],
  ],
  blockKeys: ["genre", "genre2", "year", "country", "compNet", "person"],
  blockMulti: {
    genre: [],
    genre2: [],
    year: [],
    country: [],
    compNet: [],
    person: [],
  },
  antiSpoiler: false,
  genres: { movie: [], tv: [] },
  countryMap: {},
  countriesList: [],
  languageMap: {},
  languagesList: [],
  customApiKeys: { tmdb: "", mal: "", fanart: "", omdb: "" },
  disabledServers: { embed: [], anime: [] },
  customServers: [],
  getTmdbKey() {
    return this.customApiKeys?.tmdb || TApi;
  },
  getTmdbMediaKey() {
    return this.customApiKeys?.tmdb || TApi;
  },
  getTmdbAnimeKey() {
    return this.customApiKeys?.tmdb || TApi;
  },
  getFanartKey() {
    return this.customApiKeys?.fanart || FApi;
  },
  getMalKey() {
    return this.customApiKeys?.mal || MApi;
  },
  getOmdbKey() {
    return this.customApiKeys?.omdb || OApi;
  },
  _fetchTimed(url, ms = 22000, extSignal = null) {
    if (extSignal?.aborted)
      return Promise.reject(
        Object.assign(new Error("Aborted"), { name: "AbortError" }),
      );
    const useTimeoutSig =
      !extSignal &&
      typeof AbortSignal !== "undefined" &&
      typeof AbortSignal.timeout === "function";
    const ctrl =
      !useTimeoutSig && typeof AbortController !== "undefined"
        ? new AbortController()
        : null;
    const onExtAbort = extSignal && ctrl ? () => ctrl.abort() : null;
    if (onExtAbort)
      extSignal.addEventListener("abort", onExtAbort, { once: true });
    const sig = useTimeoutSig ? AbortSignal.timeout(ms) : ctrl?.signal;
    const tId = ctrl ? setTimeout(() => ctrl.abort(), ms) : null;
    return fetch(url, sig ? { signal: sig } : {}).finally(() => {
      if (tId) clearTimeout(tId);
      if (onExtAbort) extSignal.removeEventListener("abort", onExtAbort);
    });
  },
  async fetchOmdb(queryStr) {
    const key = this.getOmdbKey();
    if (!key) return null;
    try {
      const res = await this._fetchTimed(
        `https://www.omdbapi.com/?${queryStr}&apikey=${key}`,
        6000,
      );
      if (!res.ok) return null;
      return await res.json();
    } catch (e) {
      return null;
    }
  },
  getItemYear(item) {
    if (!item) return "";
    return String(
      item.year || item.release_date || item.first_air_date || "",
    ).substring(0, 4);
  },
  getRawTvType(item, fallbackId) {
    if (!item) return "";
    const id = item.id || fallbackId;
    return (
      item.show_type ||
      item.type_str ||
      (item.type && item.type.toLowerCase() !== "tv" ? item.type : "") ||
      (id ? this.tvTypeCache?.[`tv_${id}`] || this.tvTypeCache?.[id] : "") ||
      ""
    );
  },
  getMediaType(item, typeOverride = null) {
    return typeOverride || item?.media_type || (item?.name ? "tv" : "movie");
  },
  toCardSummary(item, typeOverride = null) {
    if (!item) return null;
    const type = this.getMediaType(item, typeOverride);
    const rawTvType = type === "tv" ? this.getRawTvType(item) : "";
    const summary = {
      id: item.id,
      title: item.title || item.name || "",
      media_type: type,
      type: type,
      show_type: rawTvType || item.show_type || "",
      poster_path: item.poster_path || "",
      year: this.getItemYear(item),
      country: item.country || this.getCountryCode(item) || "",
      original_language: item.original_language || item.language || "",
    };
    if (item.addedAt) summary.addedAt = item.addedAt;
    if (item.ani_id) summary.ani_id = item.ani_id;
    if (item.mal_id) summary.mal_id = item.mal_id;
    return summary;
  },
  IMG_SIZES: {
    poster: { low: "w154", mid: "w185", vhigh: "w500", def: "w342" },
    backdrop: { low: "w300", mid: "w780", def: "w1280" },
    logo: { low: "w154", mid: "w185", vhigh: "w500", def: "w300" },
    still: { low: "w185", mid: "w300", vhigh: "w780", def: "w500" },
    ani: { low: "medium", vhigh: "extraLarge", def: "large" },
  },
  getImageSize(type, quality) {
    const cfg = this.IMG_SIZES[type] || this.IMG_SIZES.poster;
    return cfg[quality] || cfg.def;
  },
  getImg(path, type = "poster") {
    if (!path) return "";
    if (typeof path === "object") return this.getAniCover(path);
    if (
      path.startsWith("http://") ||
      path.startsWith("https://") ||
      path.startsWith("data:")
    )
      return path;
    const clean = path.startsWith("/") ? path : `/${path}`;
    const qKey =
      type === "backdrop"
        ? "backdropQuality"
        : type === "logo"
          ? "logoQuality"
          : "posterQuality";
    const q = this.uiPrefs?.[qKey] || "high";
    const size = this.getImageSize(type, q);
    return `${IMG_BASE}${size}${clean}`;
  },
  async getImdbRating(imdbId) {
    if (!imdbId) return null;
    return this._runInFlight("omdbInFlight", imdbId, async () => {
      const data = await this.fetchOmdb(`i=${imdbId}`);
      if (!data) return { transientError: true };
      if (/limit/i.test(data.Error || "")) return { error: true };
      if (data.imdbRating && data.imdbRating !== "N/A") return data.imdbRating;
      return "N/A";
    });
  },
  _fmtVote(v) {
    return typeof v === "number" && v > 0 ? v.toFixed(1) : v ? String(v) : "";
  },
  async resolveStarRating(data, type) {
    const t = this.getMediaType(data, type);
    const id = data.id;
    const key = id ? `${t}_${id}` : "";
    if (key && this.starRatingCache[key] !== undefined)
      return this.starRatingCache[key] || null;
    let tmdbRate = this._fmtVote(data.vote_average);
    const save = (v) => {
      if (key) {
        this.starRatingCache[key] = v;
        this.saveMetaCache();
      }
    };
    const imdbId =
      data.external_ids?.imdb_id ||
      data.imdb_id ||
      (typeof id === "string" && id.startsWith("tt") ? id : null);
    if (imdbId) {
      const res = await this.getImdbRating(imdbId);
      if (typeof res === "string" && res !== "N/A") {
        save(res);
        return res;
      }
      if (res && res.transientError) return tmdbRate || null;
    }
    save(tmdbRate || "");
    return tmdbRate || null;
  },
  async getOmdbSeasonRatings(imdbId, seasonNum) {
    if (!imdbId || !seasonNum) return {};
    const omdbKey = `${imdbId}_s${seasonNum}`;
    if (!this.omdbRatingsCache) this.omdbRatingsCache = {};
    const c = this.lruGet(this.omdbRatingsCache, omdbKey);
    if (c) return c;
    const data = await this.fetchOmdb(`i=${imdbId}&Season=${seasonNum}`);
    if (!data || /limit/i.test(data.Error || "")) return {};
    if (!data.Episodes) {
      this.lruSet(this.omdbRatingsCache, omdbKey, {}, "omdb");
      return {};
    }
    const map = {};
    data.Episodes.forEach((ep) => {
      if (ep.Episode && ep.imdbRating && ep.imdbRating !== "N/A")
        map[String(ep.Episode)] = ep.imdbRating;
    });
    this.lruSet(this.omdbRatingsCache, omdbKey, map, "omdb");
    return map;
  },
  $g(id) {
    return document.getElementById(id);
  },
  animateHeight(el, mutateFn, revertFn = null, duration = 280) {
    if (typeof revertFn === "number") {
      duration = revertFn;
      revertFn = null;
    }
    if (!el || typeof mutateFn !== "function") {
      if (typeof mutateFn === "function") mutateFn();
      return;
    }
    const clearAnim = (reset = false) => {
      if (el._animatingHeightTimer) {
        clearTimeout(el._animatingHeightTimer);
        el._animatingHeightTimer = null;
      }
      if (el._animatingHeightEnd) {
        el.removeEventListener("transitionend", el._animatingHeightEnd);
        el._animatingHeightEnd = null;
      }
      if (reset) {
        el.classList.remove("height-animating");
        el.style.height = "";
      }
    };
    clearAnim();
    const prevHeight = el.offsetHeight,
      hasRevert = typeof revertFn === "function";
    let newHeight = 0;
    if (hasRevert) {
      document.documentElement.classList.add("height-measure");
      mutateFn();
      newHeight = el.offsetHeight;
      revertFn();
      void el.offsetHeight;
      document.documentElement.classList.remove("height-measure");
      void el.offsetHeight;
    } else {
      el.style.height = "auto";
      mutateFn();
      newHeight = el.offsetHeight;
    }
    if (prevHeight === newHeight || prevHeight === 0 || newHeight === 0) {
      clearAnim(true);
      if (hasRevert) mutateFn();
      return;
    }
    el.style.height = prevHeight + "px";
    void el.offsetHeight;
    el.classList.add("height-animating");
    if (hasRevert) mutateFn();
    el.style.height = newHeight + "px";
    const onEnd = (e) => {
      if (e && (e.target !== el || e.propertyName !== "height")) return;
      clearAnim(true);
    };
    el._animatingHeightEnd = onEnd;
    el.addEventListener("transitionend", onEnd);
    el._animatingHeightTimer = setTimeout(
      () => clearAnim(el.classList.contains("height-animating")),
      duration + 60,
    );
  },
  $display(targets, defaultVal = "none") {
    if (!targets) return;
    if (Array.isArray(targets)) {
      targets.forEach((id) => {
        const el = typeof id === "string" ? this.$g(id) : id;
        if (el) el.style.display = defaultVal;
      });
    } else if (typeof targets === "object") {
      Object.entries(targets).forEach(([id, val]) => {
        const el = this.$g(id);
        if (el) el.style.display = val;
      });
    }
  },
  $clear(ids) {
    if (!ids) return;
    ids.forEach((id) => {
      const el = typeof id === "string" ? this.$g(id) : id;
      if (el) el.innerHTML = "";
    });
  },
  _stor(s, op, k, fb = null) {
    try {
      if (op === "rm") s.removeItem(k);
      else {
        const v = s.getItem(k);
        return v ? JSON.parse(v) : fb;
      }
    } catch (e) {}
    return fb;
  },
  $storeGet(key, fallback = null) {
    return this._stor(localStorage, "get", key, fallback);
  },
  _evictHalf(s, k, obj) {
    try {
      const entries = Object.entries(obj);
      s.setItem(
        k,
        JSON.stringify(
          Object.fromEntries(entries.slice(Math.floor(entries.length / 2))),
        ),
      );
    } catch (err) {}
  },
  $storeSetRaw(key, raw) {
    try {
      localStorage.setItem(key, raw);
    } catch (e) {
      if (key.startsWith("str_c_")) {
        try {
          this._evictHalf(localStorage, key, JSON.parse(raw));
        } catch (err) {}
      } else {
        for (let attempt = 0; attempt < 5; attempt++) {
          this.evictCachesForUserData();
          try {
            localStorage.setItem(key, raw);
            break;
          } catch (err) {}
        }
      }
    }
  },
  $storeSet(key, val) {
    this.$storeSetRaw(key, JSON.stringify(val));
    if (
      this._syncKeys &&
      this._syncKeys.has(key) &&
      !this._isApplyingCloudSync &&
      this.accountSession?.token &&
      typeof this.scheduleCloudSync === "function"
    ) {
      this.scheduleCloudSync();
    }
  },
  evictCachesForUserData() {
    const keys = [
      "str_c_similar",
      "str_c_episode",
      "str_c_tmdb",
      "str_c_ani",
      "str_c_show",
      "str_c_card",
      "str_c_anime",
      "str_c_omdb",
      "meta_details_cache",
      "cached_home_showcase",
    ];
    for (let i = 0; i < keys.length; i++) {
      try {
        if (localStorage.getItem(keys[i])) {
          localStorage.removeItem(keys[i]);
          return;
        }
      } catch (e) {}
    }
  },
  getWatchProgressStore() {
    if (
      !this._watchProgCache ||
      typeof this._watchProgCache !== "object" ||
      Array.isArray(this._watchProgCache)
    ) {
      const raw = this.$storeGet("sh_watch_progress", {});
      this._watchProgCache =
        raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    }
    return this._watchProgCache;
  },
  saveWatchProgress(pKey, prog, force = false, dur = 0) {
    if (!pKey || isNaN(prog) || prog <= 10) return;
    if (!this.lastProgressSaved) this.lastProgressSaved = {};
    const last = this.lastProgressSaved[pKey] || 0;
    if (!force && Math.abs(prog - last) < 5) return;
    this.lastProgressSaved[pKey] = prog;
    const wp = this.getWatchProgressStore();
    const prevEntry = wp[pKey];
    const prevDur =
      prevEntry &&
      typeof prevEntry === "object" &&
      !isNaN(prevEntry.d) &&
      prevEntry.d > 0
        ? Number(prevEntry.d)
        : 0;
    let finalDur = !isNaN(dur) && dur > 0 ? Math.round(dur) : prevDur;
    if (!finalDur && this.watchState && this.watchState.id) {
      finalDur = this.resolveWatchDuration(
        this.watchState.id,
        this.watchState.type,
        this.watchState.season,
        this.watchState.episode,
        this.currentShow,
      );
    }
    const val = {
      t: Math.round(prog),
      d: finalDur > 0 ? Math.round(finalDur) : 0,
    };
    this.lruSet(wp, pKey, val, null, 500);
    this.$storeSet("sh_watch_progress", wp);
  },
  removeWatchProgress(pKey) {
    if (!pKey) return;
    if (this.lastProgressSaved) delete this.lastProgressSaved[pKey];
    this.$storeRemove(pKey);
    const wp = this.getWatchProgressStore();
    if (wp[pKey] !== undefined) {
      delete wp[pKey];
      this.$storeSet("sh_watch_progress", wp);
    }
  },
  getWatchProgressEntry(pKey) {
    if (!pKey) return null;
    const wp = this.getWatchProgressStore();
    if (wp[pKey] !== undefined) {
      const raw = wp[pKey];
      if (raw && typeof raw === "object") {
        const t = parseFloat(raw.t || 0);
        const d = parseFloat(raw.d || 0);
        return isNaN(t) ? null : { t, d: isNaN(d) ? 0 : d };
      }
      const n = parseFloat(raw || 0);
      return isNaN(n) ? null : { t: n, d: 0 };
    }
    const legacy = parseFloat(this.$storeGet(pKey, 0) || 0);
    return !isNaN(legacy) && legacy > 0 ? { t: legacy, d: 0 } : null;
  },
  getWatchProgress(pKey) {
    const entry = this.getWatchProgressEntry(pKey);
    return entry ? entry.t : 0;
  },
  _isTvType(type) {
    return type === "tv" || type === "series" || type === "show";
  },
  resolveWatchDuration(id, type, season = null, episode = null, item = null) {
    if (!id) return 0;
    const idStr = String(id),
      isTv = this._isTvType(type);
    let mins = 0;
    if (isTv) {
      const sNum = parseInt(season, 10) || 1,
        eNum = parseInt(episode, 10) || 1;
      const cachedEp = this.episodeCache?.[`${idStr}_s${sNum}`]?.episodes?.find(
        (ep) => Number(ep.episode_number) === eNum,
      );
      if (cachedEp?.runtime > 0) mins = Number(cachedEp.runtime);
    }
    if (!mins) {
      const pfx = isTv ? "tv_" : "movie_";
      const showObj =
        this.currentShow && String(this.currentShow.id) === idStr
          ? this.currentShow
          : this.getShowDetailsCache(`${pfx}${idStr}`)?.data ||
            this.getShowDetailsCache(idStr)?.data;
      const src = item || showObj;
      const firstRt = (o) =>
        (Array.isArray(o?.episode_run_time) && o.episode_run_time[0]) || 0;
      const ert = isTv ? firstRt(src) || firstRt(showObj) : 0;
      mins = Number(
        ert ||
          (isTv
            ? src?.last_episode_to_air?.runtime ||
              showObj?.last_episode_to_air?.runtime
            : 0) ||
          item?.runtime ||
          showObj?.runtime ||
          0,
      );
    }
    return !isNaN(mins) && mins > 0 ? Math.round(mins * 60) : 0;
  },
  getWatchProgressPercent(
    id,
    type,
    season = null,
    episode = null,
    item = null,
  ) {
    if (!id) return 0;
    const isTv = this._isTvType(type),
      sNum = parseInt(season, 10) || 1,
      eNum = parseInt(episode, 10) || 1;
    const entry = this.getWatchProgressEntry(
      isTv ? `progress_${id}_s${sNum}_e${eNum}` : `progress_${id}`,
    );
    if (!entry || entry.t <= 10) return 0;
    const dur =
      entry.d > 0
        ? entry.d
        : this.resolveWatchDuration(id, type, sNum, eNum, item);
    return !dur || dur <= 0
      ? 0
      : Math.max(2, Math.min(98, Math.round((entry.t / dur) * 100)));
  },
  getMovieResumeLabel(id) {
    const entry = id ? this.getWatchProgressEntry(`progress_${id}`) : null;
    if (!entry || entry.t <= 10) return "Resume Movie";
    if (entry.t < 60) return "Resume <1m";
    const m = Math.round(entry.t / 60),
      h = Math.floor(m / 60),
      rm = m % 60;
    const txt = h > 0 ? (rm > 0 ? `${h}h ${rm}m` : `${h}h`) : `${rm}m`;
    return `Resume ${txt}`;
  },
  _cacheUrlToks: [
    ["https://s4.anilist.co/file/anilistcdn/media/anime/cover/", "~ac~"],
    ["https://s4.anilist.co/file/anilistcdn/media/anime/banner/", "~ab~"],
    ["https://assets.fanart.tv/fanart/", "~fa~"],
    ["https://image.tmdb.org/t/p/", "~ti~"],
  ],
  packCacheRaw(obj) {
    if (!obj || typeof obj !== "object") return "{}";
    let s = JSON.stringify(obj);
    for (const [u, t] of this._cacheUrlToks) s = s.split(u).join(t);
    return s;
  },
  unpackCacheRaw(raw) {
    if (!raw || typeof raw !== "string") return {};
    let s = raw;
    for (const [u, t] of this._cacheUrlToks) s = s.split(t).join(u);
    try {
      return JSON.parse(s);
    } catch (e) {
      return {};
    }
  },
  normalizeParams(params) {
    if (!params || typeof params !== "object") return "";
    const keys = Object.keys(params).sort();
    const out = [];
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = params[k];
      if (v !== undefined && v !== null && v !== "") out.push(`${k}=${v}`);
    }
    return out.join("&");
  },
  $storeRemove(key) {
    this._stor(localStorage, "rm", key);
  },
  $sessGet(key, fallback = null) {
    return this._stor(sessionStorage, "get", key, fallback);
  },
  $sessSet(key, val) {
    try {
      sessionStorage.setItem(key, JSON.stringify(val));
    } catch (e) {
      if (typeof val === "object" && val !== null)
        this._evictHalf(sessionStorage, key, val);
    }
  },
  $sessRemove(key) {
    this._stor(sessionStorage, "rm", key);
  },
  cacheCaps: {
    card: { session: 800, local: 600 },
    ani: { session: 120, local: 85 },
    anime: { session: 200, local: 150 },
    show: { session: 350, local: 240 },
    tmdb: { session: 120, local: 80 },
    similar: { session: 75, local: 45 },
    episode: { session: 25, local: 15 },
    omdb: { session: 200, local: 150 },
  },
  cacheTimers: {},
  sanitizeEpisodeSeason(data) {
    if (!data || !Array.isArray(data.episodes)) return data;
    return {
      id: data.id,
      season_number: data.season_number,
      episodes: data.episodes.map((ep) => ({
        episode_number: ep.episode_number,
        name: ep.name,
        overview: ep.overview,
        still_path: ep.still_path,
        air_date: ep.air_date,
        vote_average: ep.vote_average,
        vote_count: ep.vote_count,
        runtime: ep.runtime,
      })),
    };
  },
  formatCastCharacter(c, isAnim, rolesOverride = null) {
    if (!c) return "";
    const cleanLive = (s) =>
      String(s || "")
        .split(/\s*\/\s*/)[0]
        .replace(/\s*\((?:[^)]*uncredited[^)]*)\)/gi, "")
        .trim();
    const cleanAnim = (s) =>
      String(s || "")
        .replace(/\s*\((?:[^)]*voice[^)]*)\)/gi, "")
        .replace(/\s*\((?:[^)]*uncredited[^)]*)\)/gi, "")
        .trim();
    const roles =
      Array.isArray(rolesOverride) && rolesOverride.length > 0
        ? rolesOverride
        : Array.isArray(c.roles) && c.roles.length > 0
          ? c.roles
          : null;
    const collectAnim = (list) => {
      const seen = new Set(),
        parts = [];
      for (const raw of list) {
        for (const tok of String(raw || "").split(/\s*\/\s*/)) {
          const ch = cleanAnim(tok),
            norm = ch.toLowerCase();
          if (ch && !seen.has(norm)) {
            seen.add(norm);
            parts.push(ch);
          }
        }
      }
      return parts.join(" / ");
    };
    if (roles) {
      const sorted = [...roles].sort(
        (a, b) => (b.episode_count || 0) - (a.episode_count || 0),
      );
      if (!isAnim) return cleanLive(sorted[0]?.character || c.character);
      const threshold = Math.max(
        4,
        Math.round((sorted[0]?.episode_count || 0) * 0.45),
      );
      return collectAnim(
        sorted
          .filter((r, idx) => idx === 0 || (r.episode_count || 0) >= threshold)
          .map((r) => r.character),
      );
    }
    return isAnim ? collectAnim([c.character]) : cleanLive(c.character);
  },
  _getGenreIds(item) {
    const out = [];
    if (Array.isArray(item?.genre_ids))
      item.genre_ids.forEach((g) => {
        const n = parseInt(g, 10);
        if (!isNaN(n)) out.push(n);
      });
    if (Array.isArray(item?.genres))
      item.genres.forEach((g) => {
        const n = parseInt(typeof g === "object" && g ? g.id : g, 10);
        if (!isNaN(n)) out.push(n);
      });
    return out;
  },
  isAnimData(d) {
    if (!d) return false;
    if (d.isAnime || d.is_anime || this._getGenreIds(d).includes(16))
      return true;
    return (d.genres || []).some((g) =>
      String(typeof g === "object" && g ? g.name || "" : g)
        .toLowerCase()
        .includes("anim"),
    );
  },
  sanitizeShowDetails(entry) {
    if (!entry || !entry.data) return entry;
    const d = entry.data;
    const sData = { ...d };
    sData.languageList = d.languageList || this.getShowLanguageList(d);
    if (Array.isArray(sData.spoken_languages)) {
      sData.spoken_languages = sData.spoken_languages
        .slice(0, 5)
        .map((l) => ({
          english_name: l.english_name || l.name,
          iso_639_1: l.iso_639_1,
          name: l.name,
        }));
    }
    if (sData.credits || sData.aggregate_credits) {
      const isAnimShow = this.isAnimData(sData);
      const rawCast =
        Array.isArray(sData.aggregate_credits?.cast) &&
        sData.aggregate_credits.cast.length > 0
          ? sData.aggregate_credits.cast
          : d.credits?.cast || [];
      sData.credits = {
        cast: rawCast
          .slice(0, 60)
          .map((c) => ({
            id: c.id,
            name: c.name,
            character: this.formatCastCharacter(c, isAnimShow),
            roles: Array.isArray(c.roles) ? c.roles.slice(0, 5) : undefined,
            profile_path: c.profile_path,
          })),
        crew: (d.credits?.crew || [])
          .filter(
            (c) =>
              c.job === "Director" ||
              c.department === "Directing" ||
              c.job === "Writer" ||
              c.department === "Writing" ||
              /^(?:screenplay|story|characters?|creator)\b/i.test(c.job || ""),
          )
          .slice(0, 12)
          .map((c) => ({
            id: c.id,
            name: c.name,
            job: c.job,
            department: c.department,
          })),
      };
    }
    if (sData.images) {
      const mapImgs = (arr, n) =>
        (arr || [])
          .slice(0, n)
          .map((i) => ({ file_path: i.file_path, iso_639_1: i.iso_639_1 }));
      sData.images = {
        backdrops: mapImgs(d.images.backdrops, 15),
        posters: mapImgs(d.images.posters, 15),
        logos: mapImgs(d.images.logos, 10),
      };
    }
    if (sData.release_dates && sData.release_dates.results) {
      const keepR = sData.release_dates.results.filter(
        (x) =>
          x &&
          (x.iso_639_1 === "US" ||
            x.iso_3166_1 === "US" ||
            (x.release_dates || []).some((r) => r && [4, 5].includes(r.type))),
      );
      const fallbackR = sData.release_dates.results[0]
        ? [sData.release_dates.results[0]]
        : [];
      sData.release_dates = { results: keepR.length > 0 ? keepR : fallbackR };
    }
    if (sData.content_ratings && sData.content_ratings.results) {
      const usCr =
        sData.content_ratings.results.find((x) => x.iso_639_1 === "US") ||
        sData.content_ratings.results[0];
      sData.content_ratings = { results: usCr ? [usCr] : [] };
    }
    let sAni = entry.anilistMedia;
    if (sAni) {
      const {
        id,
        idMal,
        title,
        description,
        coverImage,
        bannerImage,
        genres,
        studios,
        season,
        seasonYear,
        format,
        episodes,
        nextAiringEpisode,
        trailer,
        relations,
      } = sAni;
      sAni = {
        id,
        idMal: idMal || id,
        title,
        description,
        coverImage,
        bannerImage,
        genres,
        studios,
        season,
        seasonYear,
        format,
        episodes,
        nextAiringEpisode,
        trailer,
        relations: relations || null,
      };
    }
    return {
      data: sData,
      anilistMedia: sAni,
      resolvedId: entry.resolvedId,
      resolvedType: entry.resolvedType,
    };
  },
  sanitizeCardItem(item) {
    if (!item || typeof item !== "object") return item;
    const mt = this.getMediaType(item);
    return {
      id: item.id,
      title: item.title || item.name || "",
      name: item.name || item.title || "",
      media_type: mt,
      type: item.type || mt,
      poster_path: item.poster_path || "",
      backdrop_path: item.backdrop_path || "",
      release_date: item.release_date || "",
      first_air_date: item.first_air_date || "",
      year: this.getItemYear(item),
      vote_average: item.vote_average || 0,
      genres: Array.isArray(item.genres)
        ? item.genres.map((g) => (typeof g === "object" ? g.name || g.id : g))
        : [],
      country:
        item.country || (item.origin_country && item.origin_country[0]) || "",
      original_language: item.original_language || item.language || "",
      is_anime: Boolean(item.is_anime || item.isAnime),
      is_anilist: Boolean(item.is_anilist),
      ani_id: item.ani_id || null,
      mal_id: item.mal_id || null,
      romaji: item.romaji || "",
      studios: Array.isArray(item.studios) ? item.studios : [],
      season: item.season || null,
      trailer: item.trailer || null,
      overview: (item.overview || "").substring(0, 300),
    };
  },
  normTitle(s) {
    return (s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
  },
  formatRuntime(mins) {
    if (!mins) return "";
    const m = parseInt(mins, 10);
    if (isNaN(m) || m <= 0) return "";
    return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
  },
  getTmdbDatePrefix(type) {
    return type === "movie" ? "primary_release_date" : "first_air_date";
  },
  buildLogoImgHtml(src, title, cls = "hero-title-logo", onErrJs = null) {
    const safeTitle = (title || "").replace(/"/g, "&quot;");
    const errAttr = onErrJs
      ? ` onerror="${onErrJs}"`
      : ` onerror="this.outerHTML='${(title || "").replace(/'/g, "\\'")}';"`;
    return `<img src="${src}" class="title-logo ${cls}" alt="${safeTitle}" onload="this.classList.add('loaded')"${errAttr}>`;
  },
  getShowTypeText(item, context = "card") {
    if (!item) return "";
    const t = this.getMediaType(item);
    if (t === "movie")
      return this.formatMovieType(this.resolveMovieType(item), context);
    return this.formatSeriesType(this.getRawTvType(item), context);
  },
  sortByAddedAt(rawItems) {
    const arr = (rawItems || []).slice();
    return arr.sort((a, b) => {
      const ta = a.addedAt || 0,
        tb = b.addedAt || 0;
      if (!ta && !tb) return arr.indexOf(b) - arr.indexOf(a);
      return tb - ta;
    });
  },
  async _runInFlight(mapProp, key, asyncFn) {
    if (!this[mapProp]) this[mapProp] = {};
    if (this[mapProp][key]) return this[mapProp][key];
    const promise = asyncFn();
    this[mapProp][key] = promise;
    try {
      return await promise;
    } finally {
      delete this[mapProp][key];
    }
  },
  lruGet(obj, k) {
    if (!obj || !(k in obj)) return undefined;
    const v = obj[k];
    delete obj[k];
    obj[k] = v;
    return v;
  },
  lruSet(obj, k, v, persistType = null, maxKeys = 0) {
    if (!obj) return;
    delete obj[k];
    obj[k] = v;
    if (maxKeys > 0) {
      const keys = Object.keys(obj);
      if (keys.length > maxKeys) {
        for (let i = 0; i < keys.length - maxKeys; i++) delete obj[keys[i]];
      }
    }
    if (persistType) this.persistCache(persistType);
  },
  _recordDiscoveredNet(nt, save = false) {
    if (!nt || !nt.id || this.discoveredNetworks?.[nt.id]) return false;
    if (!this.discoveredNetworks) this.discoveredNetworks = {};
    this.discoveredNetworks[nt.id] = {
      id: nt.id,
      name: nt.name,
      origin_country: nt.origin_country || "",
    };
    if (save) {
      clearTimeout(this._discNetSaveTimer);
      this._discNetSaveTimer = setTimeout(
        () =>
          this.$storeSet("tmdb_discovered_networks", this.discoveredNetworks),
        2000,
      );
    }
    return true;
  },
  initPersistentCaches() {
    if (localStorage.getItem("str_anime_ver") !== "v22") {
      ["str_c_anime", "str_c_show", "str_c_similar"].forEach((k) => {
        localStorage.removeItem(k);
        sessionStorage.removeItem(k);
      });
      localStorage.removeItem("sh_dead_ids");
      this.deadIds = new Set();
      localStorage.setItem("str_anime_ver", "v22");
    }
    for (const type in this.cacheMap) {
      const prop = this.cacheMap[type];
      if (!this[prop]) this[prop] = {};
      for (const st of [localStorage, sessionStorage]) {
        const raw = st.getItem(`str_c_${type}`);
        if (raw) Object.assign(this[prop], this.unpackCacheRaw(raw));
      }
    }
    const discNets = this.$storeGet("tmdb_discovered_networks", null);
    if (discNets && typeof discNets === "object")
      this.discoveredNetworks = discNets;
    if (!this.discoveredNetworks) this.discoveredNetworks = {};
    const wp = this.$storeGet("tmdb_watch_providers", null);
    if (wp && wp._ts && Date.now() - wp._ts < 7 * 86400000)
      this.watchProvidersList = wp.list || null;
    if (this.showDetailsCache && typeof this.showDetailsCache === "object") {
      Object.values(this.showDetailsCache).forEach((entry) => {
        (entry?.data?.networks || []).forEach((nt) =>
          this._recordDiscoveredNet(nt),
        );
      });
    }
    if (!this._cacheUnloadBound) {
      this._cacheUnloadBound = true;
      window.addEventListener("beforeunload", () =>
        this.flushAllPersistentCaches(),
      );
      window.addEventListener("pagehide", () =>
        this.flushAllPersistentCaches(),
      );
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden")
          this.flushAllPersistentCaches();
      });
    }
  },
  _runIdle(fn) {
    if (typeof window.requestIdleCallback === "function")
      window.requestIdleCallback(fn, { timeout: 1000 });
    else fn();
  },
  persistCache(type) {
    if (!this.dirtyCaches) this.dirtyCaches = new Set();
    this.dirtyCaches.add(type);
    if (!this.cacheTimers) this.cacheTimers = {};
    clearTimeout(this.cacheTimers[type]);
    this.cacheTimers[type] = setTimeout(() => {
      this._runIdle(() => {
        if (this.dirtyCaches.has(type)) {
          this.dirtyCaches.delete(type);
          this.flushPersistentCache(type);
        }
      });
    }, 800);
  },
  flushAllPersistentCaches() {
    const types = Object.keys(this.cacheMap);
    for (let i = 0; i < types.length; i++) {
      if (this.dirtyCaches && this.dirtyCaches.has(types[i])) {
        this.dirtyCaches.delete(types[i]);
        this.flushPersistentCache(types[i]);
      }
    }
    if (this.saveMetaTimer) this.flushMetaCache();
  },
  getShowDetailsCache(key) {
    if (!this.showDetailsCache || !key) return null;
    const k = String(key),
      raw = this.showDetailsCache[k];
    if (!raw) return null;
    const refKey =
      raw._ref && this.showDetailsCache[raw._ref] ? raw._ref : null;
    const entry = refKey ? this.showDetailsCache[refKey] : raw;
    if (!entry || !entry.data) return null;
    if (refKey) this.lruSet(this.showDetailsCache, refKey, entry);
    this.lruSet(this.showDetailsCache, k, raw);
    return entry;
  },
  prefetchTimer: {},
  encodeUrlId(id) {
    if (id === null || id === undefined) return "";
    try {
      return btoa(String(id))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/g, "");
    } catch (e) {
      return String(id);
    }
  },
  decodeUrlId(raw) {
    if (!raw) return raw;
    const s = String(raw).trim();
    if (/^\d+$/.test(s) || /^ani_\d+$/.test(s) || /^tt\d+$/.test(s)) return s;
    try {
      let b64 = s.replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4) b64 += "=";
      const dec = atob(b64);
      return dec || s;
    } catch (e) {
      return s;
    }
  },
  cancelPendingPrefetches() {
    if (!this.prefetchTimer) return;
    Object.keys(this.prefetchTimer).forEach((k) =>
      clearTimeout(this.prefetchTimer[k]),
    );
    this.prefetchTimer = {};
  },
  prefetchShowinfo(id, type) {
    if (!id) return;
    const t = type || "movie",
      showCacheKey = `${t}_${id}`;
    clearTimeout(this.prefetchTimer[showCacheKey]);
    this.prefetchTimer[showCacheKey] = setTimeout(() => {
      const cachedShow =
        this.getShowDetailsCache(showCacheKey) || this.getShowDetailsCache(id);
      if (
        (cachedShow?.data || cachedShow)?.id ||
        (typeof id === "string" &&
          (id.startsWith("ani_") || id.startsWith("tt"))) ||
        isNaN(Number(id))
      )
        return;
      this.api(`/${t}/${id}`, {
        append_to_response:
          (t === "tv" ? "aggregate_credits," : "") +
          "credits,videos,images,release_dates,external_ids,content_ratings,alternative_titles,keywords,watch/providers",
        include_image_language: "en,null",
        include_video_language: "en,null",
      })
        .then((res) => {
          if (!res?.id) return;
          if (!this.showDetailsCache) this.showDetailsCache = {};
          const canonKey = `${t}_${res.id}`;
          this.showDetailsCache[canonKey] = this.sanitizeShowDetails({
            data: res,
            anilistMedia: null,
            resolvedId: res.id,
            resolvedType: t,
          });
          if (showCacheKey !== canonKey)
            this.showDetailsCache[showCacheKey] = { _ref: canonKey };
          this.persistCache("show");
        })
        .catch(() => {});
    }, 160);
  },
  fieldMap: {
    compNet: "comp-net",
    aniStudio: "ani-studio",
    aniStaff: "ani-staff",
    aniTag: "ani-tag",
  },
  getFieldKey(key) {
    return this.fieldMap[key] || key;
  },
  encodeItem(item) {
    return btoa(encodeURIComponent(JSON.stringify(item)));
  },
  decodeItem(str) {
    return JSON.parse(decodeURIComponent(atob(str)));
  },
  resetCollapseBtns() {
    [
      ["w-col-left-btn", EXPAND_LEFT_SVG(18)],
      ["w-col-right-btn", EXPAND_RIGHT_SVG(18)],
      ["w-col-up-btn", EXPAND_UP_SVG(18)],
      ["w-col-down-btn", EXPAND_DOWN_SVG(18)],
    ].forEach(([id, svg]) => {
      const el = this.$g(id);
      if (el) el.innerHTML = svg;
    });
  },
  compNetTimer: null,
  rowSlideDelay: 2000,
  infiniteRows: [
    "row-trend-movies",
    "row-trend-series",
    "row-top-movies",
    "row-top-series",
  ],
  getFanartLogo(type, id, tvdbId) {
    const cacheKey = `${type}_${id}`;
    if (this.logoCache[cacheKey] !== undefined) {
      const val = this.logoCache[cacheKey];
      return Promise.resolve(val === "NONE" ? null : val);
    }
    return this._runInFlight("logoInFlight", cacheKey, async () => {
      const isMovie = type === "movie";
      const targetId = isMovie ? id : tvdbId;
      if (!targetId) {
        this.logoCache[cacheKey] = "NONE";
        return null;
      }
      const fKey = this.getFanartKey();
      try {
        const r = await this._fetchTimed(
          `https://webservice.fanart.tv/v3/${isMovie ? "movies" : "tv"}/${targetId}?api_key=${fKey}`,
          4500,
        );
        const f = await r.json();
        const url = isMovie
          ? (f.movielogo && f.movielogo[0]?.url) ||
            (f.hdmovielogo && f.hdmovielogo[0]?.url) ||
            null
          : (f.clearlogo && f.clearlogo[0]?.url) ||
            (f.hdtvlogo && f.hdtvlogo[0]?.url) ||
            null;
        if (url) {
          const img = new Image();
          img.src = url;
        }
        this.logoCache[cacheKey] = url || "NONE";
        this.saveMetaCache();
        return url;
      } catch (e) {
        this.logoCache[cacheKey] = "NONE";
        this.saveMetaCache();
        return null;
      }
    });
  },
  handlePosterError(imgEl) {
    if (!imgEl || !imgEl.src || imgEl.src.startsWith("data:")) return;
    imgEl.classList.remove("loaded");
    imgEl.style.opacity = "0";
    const retries = parseInt(imgEl.dataset.retryCount || "0", 10);
    if (retries >= 2) return;
    imgEl.dataset.retryCount = String(retries + 1);
    const baseSrc = imgEl.dataset.origSrc || imgEl.src;
    if (!imgEl.dataset.origSrc) imgEl.dataset.origSrc = baseSrc;
    const delay = retries === 0 ? 800 : 2000;
    setTimeout(() => {
      if (!imgEl.isConnected) return;
      let nextSrc = baseSrc;
      if (retries === 0 && nextSrc.includes("/w342/"))
        nextSrc = nextSrc.replace("/w342/", "/w500/");
      const sep = nextSrc.includes("?") ? "&" : "?";
      imgEl.src = nextSrc + sep + "_r=" + Date.now();
    }, delay);
  },
  setupImageFade() {
    const skipSel = "#view-home:not(.loaded) .scroll-row:not(#row-continue)";
    document.addEventListener(
      "load",
      (e) => {
        if (
          e.target &&
          e.target.tagName === "IMG" &&
          !e.target.closest(skipSel)
        ) {
          e.target.style.opacity = "";
          e.target.classList.add("loaded");
        }
      },
      true,
    );
    document.addEventListener(
      "error",
      (e) => {
        if (e.target && e.target.tagName === "IMG") {
          if (e.target.classList.contains("poster-img"))
            this.handlePosterError(e.target);
          else if (!e.target.closest(skipSel)) e.target.classList.add("loaded");
        }
      },
      true,
    );
    document.querySelectorAll("img").forEach((img) => {
      if (img.complete && img.naturalWidth > 0 && !img.closest(skipSel))
        img.classList.add("loaded");
    });
  },
  setupScrollRowArrows() {
    document.querySelectorAll(".scroll-row").forEach((row) => {
      const container = row.closest(".scroll-row-container");
      if (!container) return;
      const ensureBtn = (cls, label, svg, delta) => {
        let btn = container.querySelector(":scope > .scroll-arrow." + cls);
        if (!btn) {
          btn = document.createElement("button");
          btn.type = "button";
          btn.className = "scroll-arrow " + cls;
          btn.setAttribute("aria-label", label);
          btn.innerHTML = svg;
          container.appendChild(btn);
        }
        btn.onclick = (e) => {
          e.stopPropagation();
          app.scrollRow(btn, delta);
        };
      };
      ensureBtn("left", "Previous", SCROLL_ARROW_LEFT_SVG, -400);
      ensureBtn("right", "Next", SCROLL_ARROW_RIGHT_SVG, 400);
      if (!container._hasScrollArrowMoveListener) {
        container._hasScrollArrowMoveListener = true;
        container.addEventListener(
          "pointerenter",
          (e) => {
            if (e.pointerType === "touch") return;
            container.classList.add("is-hovered");
            this.checkScrollArrow(row);
          },
          { passive: true },
        );
        container.addEventListener("pointerleave", () => {
          container.classList.remove("is-hovered");
        });
      }
      this.checkScrollArrow(row);
    });
  },
  getCountryCode(item) {
    let c = item.country || "";
    if (!c && item.id) {
      const t = this.getMediaType(item);
      c =
        this.countryCache[`${t}_${item.id}`] ||
        this.countryCache[item.id] ||
        "";
    }
    if (!c && item.origin_country && item.origin_country.length > 0)
      c = item.origin_country[0];
    else if (
      !c &&
      item.production_countries &&
      item.production_countries.length > 0
    )
      c = item.production_countries[0].iso_3166_1;
    if (!c && item.original_language) {
      const l = item.original_language.toLowerCase();
      if (l === "en") {
        c = "US";
      } else if (l.length >= 2) {
        try {
          const reg = new Intl.Locale(l).maximize().region;
          if (reg) c = reg;
        } catch (e) {}
      }
    }
    if (c === "GB") c = "UK";
    return c;
  },
  getShowLanguageList: function (data) {
    if (!data) return "";
    if (data.languageList && typeof data.languageList === "string")
      return data.languageList;
    const rawLangs = [];
    const add = (n) => {
      if (n && !rawLangs.includes(n)) rawLangs.push(n);
    };
    if (
      Array.isArray(data.spoken_languages) &&
      data.spoken_languages.length > 0
    ) {
      data.spoken_languages.forEach((l) => {
        if (l)
          add(l.english_name || l.name || this.getLanguageName(l.iso_639_1));
      });
    } else if (Array.isArray(data.languages) && data.languages.length > 0) {
      data.languages.forEach((code) => add(this.getLanguageName(code)));
    } else if (data.original_language) {
      add(this.getLanguageName(data.original_language));
    } else if (data.Language && data.Language !== "N/A") {
      data.Language.split(",")
        .map((s) => s.trim())
        .forEach(add);
    }
    const validLangs = rawLangs.filter(
      (l) =>
        l &&
        typeof l === "string" &&
        l.toLowerCase() !== "no language" &&
        l.toLowerCase() !== "none" &&
        l.toLowerCase() !== "xx",
    );
    const res = validLangs.slice(0, 3).join(", ");
    data.languageList = res;
    return res;
  },
  formatSeriesType: function (typeStr, context = "card") {
    const isSi = context === "showinfo";
    if (!typeStr || String(typeStr).trim().toLowerCase() === "tv")
      return isSi ? "TV Series" : "SERIES";
    const raw = String(typeStr).trim(),
      k = raw.toLowerCase();
    const MAP = isSi
      ? {
          scripted: "TV Series",
          ona: "ONA",
          short: "Short",
          tv_short: "Short",
          documentary: "Documentary",
          "talk show": "Talk Show",
          miniseries: "Miniseries",
          news: "News",
          reality: "Reality",
          video: "Video",
        }
      : {
          scripted: "SERIES",
          ona: "ONA",
          short: "SHORT",
          tv_short: "SHORT",
          documentary: "DOC",
          "talk show": "TALK",
        };
    return MAP[k] || (isSi ? raw : raw.toUpperCase());
  },
  resolveMovieType: function (item) {
    if (!item) return "movie";
    const genres = item.genres || [],
      genreIds = this._getGenreIds(item);
    const hasGenre = (id, name) =>
      genreIds.includes(id) ||
      genres.some((g) => g?.name && String(g.name).toLowerCase() === name);
    if (hasGenre(99, "documentary")) return "documentary";
    if (hasGenre(10770, "tv movie")) return "tv_movie";
    const runtime = Number(item.runtime) || 0;
    return runtime > 0 && runtime <= 40 ? "short" : "movie";
  },
  formatMovieType: function (typeStr, context = "card") {
    const raw = String(typeStr || "")
      .trim()
      .toLowerCase();
    const isSi = context === "showinfo";
    const MAP = isSi
      ? {
          documentary: "Documentary",
          tv_movie: "TV Movie",
          short: "Short Movie",
        }
      : { documentary: "DOC", tv_movie: "TV MOVIE", short: "SHORT" };
    return MAP[raw] || (isSi ? "Movie" : "MOVIE");
  },
  initMetaCache() {
    const parsed = this.$storeGet("meta_details_cache");
    if (parsed) {
      [
        ["rating", "ratingCache"],
        ["starRating", "starRatingCache"],
        ["country", "countryCache"],
        ["tvType", "tvTypeCache"],
        ["logo", "logoCache"],
      ].forEach(([k, p]) => {
        if (parsed[k]) Object.assign(this[p], parsed[k]);
      });
      if (parsed.compNet) {
        for (const k in parsed.compNet) {
          if (!this.compNetCache[k]) {
            const v = parsed.compNet[k];
            if (v)
              this.compNetCache[k] = {
                comps: v.c ? v.c.split(",") : v.comps || [],
                nets: v.n ? v.n.split(",") : v.nets || [],
                provs: v.p ? v.p.split(",") : v.provs || [],
              };
          }
        }
      }
    }
  },
  saveMetaCache() {
    clearTimeout(this.saveMetaTimer);
    this.saveMetaTimer = setTimeout(
      () => this._runIdle(() => this.flushMetaCache()),
      800,
    );
  },
  queueMetaFetch(id, type) {
    if (!id) return;
    const t = type || "movie";
    const key = `${t}_${id}`;
    if (
      this.ratingCache[key] !== undefined &&
      this.starRatingCache[key] !== undefined &&
      this.compNetCache[key] !== undefined &&
      (this.countryCache[key] || t !== "movie") &&
      (this.tvTypeCache[key] !== undefined || t !== "tv")
    )
      return;
    if (!this.metaQueue) this.metaQueue = [];
    if (!this.metaPending) this.metaPending = new Set();
    if (this.metaPending.has(key)) return;
    this.metaPending.add(key);
    this.metaQueue.push({ id, type: t, key });
    this.processMetaQueue();
  },
  clearMetaQueue() {
    this.metaQueue = [];
    if (this.metaPending) this.metaPending.clear();
  },
  processMetaQueue: function () {
    const vh = this.$g("view-home");
    if (this.currentView === "watch") return;
    if (this._homeLoading && vh && !vh.classList.contains("loaded")) return;
    if (this.exploreLoading) return;
    if (!this.metaActive) this.metaActive = 0;
    while (this.metaActive < 2 && this.metaQueue && this.metaQueue.length > 0) {
      const task = this.metaQueue.shift();
      this.metaActive++;
      this.fetchMetaItem(task.id, task.type, task.key).finally(() => {
        this.metaActive--;
        this.processMetaQueue();
      });
    }
  },
  cacheShowMeta: function (data, type, id) {
    const key = `${type}_${id}`;
    let cRating = "";
    if (type === "movie" && data.release_dates?.results) {
      const usR =
        data.release_dates.results.find(
          (x) => x.iso_639_1 === "US" || x.iso_3166_1 === "US",
        ) || data.release_dates.results[0];
      const m = usR?.release_dates?.find(
        (x) => x.certification && x.certification.trim(),
      );
      if (m) cRating = m.certification.trim();
    } else if (type === "tv" && data.content_ratings?.results) {
      const usCr =
        data.content_ratings.results.find((x) => x.iso_639_1 === "US") ||
        data.content_ratings.results.find((x) => x.rating && x.rating.trim());
      if (usCr?.rating) cRating = usCr.rating.trim();
    }
    this.ratingCache[key] = cRating || "";
    data.rating = cRating;
    const provList = [];
    const usProv = data["watch/providers"]?.results?.US;
    if (usProv) {
      ["flatrate", "free", "ads"].forEach((k) => {
        (usProv[k] || []).forEach((p) => {
          if (p?.provider_id) provList.push(String(p.provider_id));
        });
      });
    }
    if (Array.isArray(data.networks)) {
      data.networks.forEach((nt) => this._recordDiscoveredNet(nt, true));
    }
    this.compNetCache[key] = {
      comps: [
        ...new Set(
          (data.production_companies || []).map((cp) => String(cp.id || cp)),
        ),
      ],
      nets: [
        ...new Set((data.networks || []).map((nt) => String(nt.id || nt))),
      ],
      provs: [...new Set(provList)],
    };
    this.saveMetaCache();
    return cRating;
  },
  setDropHtml(drop, html) {
    if (!drop) return;
    drop.style.minWidth = "";
    drop.style.width = "";
    drop.innerHTML =
      html ||
      '<div style="padding:10px;font-size:0.8rem;color:#999;text-align:center;">No matches found</div>';
    drop.style.display = "block";
    this.adjustDropPosition(drop);
  },
  showDropLoader(drop) {
    if (!drop) return;
    this.setDropHtml(drop, DOTS_HTML);
  },
  checkEmptySearch(q, drop) {
    if (!q) {
      this.setDropHtml(
        drop,
        '<div style="padding:8px 12px;font-size:0.85rem;color:#888;cursor:default;user-select:none;white-space:nowrap;" onmousedown="event.preventDefault()">Type to search...</div>',
      );
      if (drop) {
        drop.style.minWidth = "auto";
        drop.style.width = "max-content";
        this.adjustDropPosition(drop);
      }
      return true;
    }
    return false;
  },
  adjustDropPosition(drop) {
    if (!drop || drop.style.display === "none") return;
    drop.style.left = "0";
    drop.style.right = "auto";
    drop.style.maxWidth = "";
    const vw = window.innerWidth || document.documentElement.clientWidth || 360;
    const rect = drop.getBoundingClientRect();
    let clampLeft = rect.left < 10;
    if (rect.right > vw - 10) {
      drop.style.left = "auto";
      drop.style.right = "0";
      const r2 = drop.getBoundingClientRect();
      if (r2.right > vw - 10)
        drop.style.right = `${Math.round(r2.right - (vw - 10))}px`;
      clampLeft = r2.left < 10;
    }
    if (clampLeft) {
      const wrapRect = drop.parentElement
        ? drop.parentElement.getBoundingClientRect()
        : { left: 0 };
      drop.style.left = `${Math.round(10 - wrapRect.left)}px`;
      drop.style.right = "auto";
      drop.style.maxWidth = `${Math.round(vw - 20)}px`;
    }
  },
  _normScope(target) {
    return ["block", "person", "source"].includes(target) ? target : "explore";
  },
  isFilterItemSelected(cat, id, target) {
    const sc = this._normScope(target);
    if (sc === "block") return false;
    const list = this.getMultiList(
      cat,
      sc === "person" || sc === "source" ? null : this.exploreType,
      sc,
    );
    return list.some((item) => String(item.id) === String(id));
  },
  renderDropItemHtml(cat, id, name, tag, target) {
    const selCls = this.isFilterItemSelected(cat, id, target)
      ? " is-selected"
      : "";
    const safeId = String(id).replace(/'/g, "\\'");
    const safeName = (name || "").replace(/'/g, "\\'");
    const safeTag = (tag || "").replace(/'/g, "\\'");
    const safeOptId = String(id).replace(/"/g, "&quot;");
    const badge = tag
      ? '<span style="font-size:0.7rem;padding:2px 6px;border-radius:4px;background:#ffffff1a;color:#aaaaaa;">' +
        tag +
        "</span>"
      : "";
    return (
      '<div class="comp-net-item' +
      selCls +
      '" data-opt-id="' +
      safeOptId +
      '" onclick="app.selectFilterItem(\'' +
      cat +
      "','" +
      safeId +
      "','" +
      safeName +
      "','" +
      target +
      "','" +
      safeTag +
      "')\"><span>" +
      name +
      "</span>" +
      badge +
      "</div>"
    );
  },
  _isDropBlocked(drop) {
    const bar = drop?.closest(".filter-bar");
    return Boolean(
      bar &&
      Array.from(bar.querySelectorAll(".comp-net-dropdown")).some(
        (d) => d !== drop && d.style.display === "block",
      ),
    );
  },
  async getWatchProvidersList() {
    if (this.watchProvidersList && Array.isArray(this.watchProvidersList))
      return this.watchProvidersList;
    if (this._watchProvidersPromise) return await this._watchProvidersPromise;
    this._watchProvidersPromise = (async () => {
      try {
        const [mRes, tRes] = await Promise.all([
          this.api("/watch/providers/movie", { watch_region: "US" }),
          this.api("/watch/providers/tv", { watch_region: "US" }),
        ]);
        const rawList = [...(mRes?.results || []), ...(tRes?.results || [])];
        const provMap = {};
        const storefrontExclude =
          /^(?:google play|youtube|vudu|fandango|microsoft store|redbox|amc on demand)/i;
        const channelSuffix =
          /\s+(?:amazon|apple\s*tv|roku\s*premium)\s+channel.*$/i;
        const adsSuffix = /\s+(?:basic|standard)\s+with\s+ads$/i;
        rawList.forEach((p) => {
          if (!p || !p.provider_id || !p.provider_name) return;
          const name = p.provider_name.trim();
          if (storefrontExclude.test(name)) return;
          const baseName = name
            .replace(channelSuffix, "")
            .replace(adsSuffix, "")
            .trim();
          const normKey = baseName.toLowerCase();
          if (!provMap[normKey]) {
            provMap[normKey] = {
              id: String(p.provider_id),
              allIds: [String(p.provider_id)],
              name: baseName,
              display_priority: p.display_priority ?? 999,
            };
          } else {
            const entry = provMap[normKey];
            if (!entry.allIds.includes(String(p.provider_id))) {
              entry.allIds.push(String(p.provider_id));
            }
            if ((p.display_priority ?? 999) < entry.display_priority) {
              entry.display_priority = p.display_priority ?? 999;
            }
          }
        });
        const list = Object.values(provMap)
          .map((e) => ({
            id: e.allIds.length > 1 ? e.allIds.join(",") : e.id,
            name: e.name,
            display_priority: e.display_priority,
          }))
          .sort((a, b) => a.display_priority - b.display_priority);
        this.watchProvidersList = list;
        this.$storeSet("tmdb_watch_providers", { _ts: Date.now(), list });
        return list;
      } catch (e) {
        return [];
      } finally {
        this._watchProvidersPromise = null;
      }
    })();
    return await this._watchProvidersPromise;
  },
  _matchDiscoveredNets(qLower, bidir = false) {
    const out = [],
      seen = new Set();
    if (!this.discoveredNetworks) return out;
    Object.values(this.discoveredNetworks).forEach((net) => {
      const id = net && net.id != null ? String(net.id) : "";
      const name = String(net?.name || "").trim();
      if (!id || !name || seen.has(id)) return;
      seen.add(id);
      const nl = name.toLowerCase();
      if (nl.includes(qLower) || (bidir && qLower.includes(nl)))
        out.push({ id: `net_${net.id}`, name, tag: "Network" });
    });
    return out;
  },
  async discoverNetworksLive(query, preloadedCompRes = null) {
    const q = query.trim();
    if (!q || q.length < 2) return [];
    const qLower = q.toLowerCase();
    if (this.networkSearchCache && this.networkSearchCache[qLower])
      return this.networkSearchCache[qLower];
    const cachedNets = this._matchDiscoveredNets(qLower, true);
    if (cachedNets.length > 0) {
      if (!this.networkSearchCache) this.networkSearchCache = {};
      this.networkSearchCache[qLower] = cachedNets;
      return cachedNets;
    }
    const matchedNets = [],
      seenNetIds = new Set();
    const checkAndAddNet = (net) => {
      if (!net || !net.id || seenNetIds.has(String(net.id))) return;
      const nName = String(net.name || "").trim();
      if (!nName) return;
      seenNetIds.add(String(net.id));
      if (
        this._recordDiscoveredNet(net, true) &&
        (nName.toLowerCase().includes(qLower) ||
          qLower.includes(nName.toLowerCase()))
      )
        matchedNets.push({ id: `net_${net.id}`, name: nName, tag: "Network" });
    };
    try {
      const compPromise = preloadedCompRes
        ? Promise.resolve(preloadedCompRes)
        : this.api("/search/company", { query: q }).catch(() => null);
      const [compRes, tvRes] = await Promise.all([
        compPromise,
        this.api("/search/tv", { query: q }).catch(() => null),
      ]);
      const candidateShowIds = new Set();
      (tvRes?.results || []).slice(0, 3).forEach((s) => {
        if (s?.id) candidateShowIds.add(s.id);
      });
      const topComps = (compRes?.results || []).slice(0, 2);
      for (let c of topComps) {
        try {
          const discRes = await this.api("/discover/tv", {
            with_companies: c.id,
            sort_by: "popularity.desc",
            page: 1,
          });
          (discRes?.results || []).slice(0, 2).forEach((s) => {
            if (s?.id) candidateShowIds.add(s.id);
          });
        } catch (e) {}
      }
      const showIdsArr = Array.from(candidateShowIds).slice(0, 4);
      if (showIdsArr.length > 0) {
        const showDetails = await Promise.all(
          showIdsArr.map((sId) => this.api(`/tv/${sId}`).catch(() => null)),
        );
        showDetails.forEach((s) => {
          if (s && Array.isArray(s.networks)) {
            s.networks.forEach((net) => checkAndAddNet(net));
          }
        });
      }
    } catch (e) {}
    if (!this.networkSearchCache) this.networkSearchCache = {};
    this.networkSearchCache[qLower] = matchedNets;
    return matchedNets;
  },
  getScopePrefix(scope, dash = true) {
    const p =
      scope === "block"
        ? "bc"
        : scope === "person"
          ? "pf"
          : scope === "source"
            ? "sf"
            : "filter";
    return dash ? `${p}-` : p;
  },
  searchCompNet(query, target) {
    clearTimeout(this.compNetTimer);
    const drop = this.$g(`${this.getScopePrefix(target)}comp-net-drop`);
    const q = query.trim();
    if (this.checkEmptySearch(q, drop)) return;
    this.showDropLoader(drop);
    this.compNetReqId = (this.compNetReqId || 0) + 1;
    const reqId = this.compNetReqId;
    this.compNetTimer = setTimeout(async () => {
      const normNorm = (s) =>
        (s || "")
          .toLowerCase()
          .replace(/\+/g, "plus")
          .replace(/\s+/g, " ")
          .trim();
      const qLower = q.toLowerCase();
      const qNorm = normNorm(q);
      const provs = await this.getWatchProvidersList();
      if (reqId !== this.compNetReqId) return;
      let platMatches = [];
      if (
        target !== "explore" ||
        this.exploreType === "movie" ||
        this.exploreType === "tv"
      ) {
        platMatches = (provs || [])
          .filter((p) => {
            const pNorm = normNorm(p.name);
            return (
              pNorm.includes(qNorm) ||
              (qNorm.length >= 3 && pNorm.startsWith(qNorm))
            );
          })
          .map((p) => ({ id: `prov_${p.id}`, name: p.name, tag: "Platform" }));
      }
      const cachedNetMatches =
        target !== "explore" || this.exploreType === "tv"
          ? this._matchDiscoveredNets(qLower, false)
          : [];
      let studioMatches = [];
      let compSearchRes = null;
      try {
        const res = await this.api("/search/company", { query: q });
        compSearchRes = res;
        if (res && res.results) {
          const scored = res.results
            .map((c) => {
              let score = 0;
              const cName = (c.name || "").toLowerCase();
              if (cName === qLower) score += 100;
              else if (cName.startsWith(qLower)) score += 50;
              else if (cName.includes(qLower)) score += 20;
              if (c.logo_path) score += 25;
              if (c.origin_country) score += 15;
              return { c, score };
            })
            .sort((a, b) => b.score - a.score);
          scored
            .slice(0, 10)
            .forEach(({ c }) =>
              studioMatches.push({
                id: `comp_${c.id}`,
                name: c.name,
                tag: "Studio",
              }),
            );
        }
      } catch (e) {}
      if (reqId !== this.compNetReqId) return;
      const buildCombined = (nets) => {
        const combined = [];
        const seen = new Set();
        const add = (item) => {
          if (!item || !item.id) return;
          const k = `${item.tag}:${(item.name || "").toLowerCase()}`;
          if (!seen.has(k)) {
            seen.add(k);
            combined.push(item);
          }
        };
        platMatches.forEach(add);
        if (target !== "explore" || this.exploreType !== "movie")
          (nets || []).forEach(add);
        studioMatches.forEach(add);
        return combined;
      };
      const isDropActive = () =>
        reqId === this.compNetReqId &&
        Boolean(drop) &&
        drop.style.display !== "none" &&
        !this._isDropBlocked(drop);
      const renderCompDrop = (list) => {
        if (!isDropActive()) return;
        this.setDropHtml(
          drop,
          list
            .slice(0, 14)
            .map((m) =>
              this.renderDropItemHtml("compNet", m.id, m.name, m.tag, target),
            )
            .join(""),
        );
      };
      const phase1 = buildCombined(cachedNetMatches);
      if (phase1.length > 0) renderCompDrop(phase1);
      if (target !== "explore" || this.exploreType === "tv") {
        this.discoverNetworksLive(q, compSearchRes)
          .then((liveNets) => {
            if (!isDropActive()) return;
            renderCompDrop(buildCombined([...cachedNetMatches, ...liveNets]));
          })
          .catch(() => {
            if (isDropActive() && phase1.length === 0)
              this.setDropHtml(drop, "");
          });
      } else if (phase1.length === 0 && isDropActive())
        this.setDropHtml(drop, "");
    }, 280);
  },
  selectFilterItem: function (category, id, name, target, dept) {
    this.addMultiFilter(category, id, name, dept, this._normScope(target));
  },
  runDebouncedSearch: function (
    timerKey,
    dropEl,
    query,
    fetchAndMapFn,
    delay = 250,
  ) {
    clearTimeout(this[timerKey]);
    if (!dropEl) return;
    const q = (query || "").trim();
    if (this.checkEmptySearch(q, dropEl)) return;
    this.showDropLoader(dropEl);
    const rKey = timerKey + "ReqId";
    const reqId = (this[rKey] = (this[rKey] || 0) + 1);
    this[timerKey] = setTimeout(async () => {
      try {
        const html = await fetchAndMapFn(q);
        if (
          reqId !== this[rKey] ||
          dropEl.style.display === "none" ||
          this._isDropBlocked(dropEl)
        )
          return;
        this.setDropHtml(dropEl, html);
      } catch (e) {}
    }, delay);
  },
  searchPerson: function (query, target) {
    const drop = this.$g(`${this.getScopePrefix(target)}person-drop`);
    this.runDebouncedSearch("personTimer", drop, query, async (q) => {
      const res = await this.api("/search/person", { query: q });
      return (res?.results || [])
        .slice(0, 10)
        .map((p) =>
          this.renderDropItemHtml(
            "person",
            p.id,
            p.name,
            p.known_for_department || "Person",
            target,
          ),
        )
        .join("");
    });
  },
  isSeasonAired: function (s) {
    return Boolean(
      s &&
      s.season_number > 0 &&
      s.episode_count !== 0 &&
      !(s.air_date && new Date(s.air_date) > new Date()),
    );
  },
  setupFsTimer: function () {
    const c = this.$g("global-player-container");
    const r = () => {
      if (!document.fullscreenElement) return;
      c.classList.remove("controls-hidden");
      clearTimeout(this.fsTimer);
      this.fsTimer = setTimeout(() => {
        const e = this.$g("w-ep-panel");
        const s = this.$g("w-server-panel");
        if (
          !e.classList.contains("active") &&
          !s.classList.contains("active")
        ) {
          c.classList.add("controls-hidden");
        }
      }, 3000);
    };
    c.addEventListener("mousemove", r);
    c.addEventListener("touchstart", r);
    c.addEventListener("click", r);
    document.addEventListener("fullscreenchange", () => {
      if (!document.fullscreenElement) {
        clearTimeout(this.fsTimer);
        c.classList.remove("controls-hidden");
        const bar = this.$g("w-controls-bar");
        if (bar) {
          bar.classList.remove(
            "collapsed-left",
            "collapsed-right",
            "collapsed-up",
            "collapsed-down",
          );
          this.resetCollapseBtns();
        }
      } else {
        r();
      }
    });
  },
  _bindTouchHoldGesture: function ({
    selector,
    activeClass,
    threshold,
    vibrateStartMs,
    vibrateMoveMs,
    shouldIgnoreStart,
    isValidTarget,
    onStartHold,
    blurOnEnd,
  }) {
    let holdTimer = null,
      activeEl = null,
      startX = 0,
      startY = 0,
      didHold = false;
    const heldEls = new Set();
    const clearEl = (el) => {
      if (el) el.classList.remove(activeClass);
    };
    document.addEventListener(
      "touchstart",
      (e) => {
        if (shouldIgnoreStart && shouldIgnoreStart(e)) return;
        const el = e.target.closest(selector);
        clearTimeout(holdTimer);
        if (activeEl && activeEl !== el) clearEl(activeEl);
        if (!el || (isValidTarget && !isValidTarget(el))) {
          activeEl = null;
          didHold = false;
          return;
        }
        activeEl = el;
        didHold = false;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        holdTimer = setTimeout(() => {
          if (activeEl) {
            activeEl.classList.add(activeClass);
            didHold = true;
            heldEls.add(activeEl);
            if (navigator.vibrate) navigator.vibrate(vibrateStartMs);
            if (onStartHold) onStartHold(activeEl);
          }
        }, 140);
      },
      { passive: true },
    );
    document.addEventListener(
      "touchmove",
      (e) => {
        if (!activeEl && !didHold) return;
        const touch = e.touches[0];
        if (!touch) return;
        if (!didHold) {
          if (
            Math.abs(touch.clientX - startX) > threshold ||
            Math.abs(touch.clientY - startY) > threshold
          ) {
            clearTimeout(holdTimer);
            if (activeEl) clearEl(activeEl);
            activeEl = null;
          }
        } else {
          const target = document.elementFromPoint(
            touch.clientX,
            touch.clientY,
          );
          const newEl = target ? target.closest(selector) : null;
          if (newEl !== activeEl) {
            if (activeEl) clearEl(activeEl);
            activeEl = newEl;
            if (activeEl && (!isValidTarget || isValidTarget(activeEl))) {
              activeEl.classList.add(activeClass);
              heldEls.add(activeEl);
              if (navigator.vibrate) navigator.vibrate(vibrateMoveMs);
            }
          }
        }
      },
      { passive: true },
    );
    const finishTouch = () => {
      clearTimeout(holdTimer);
      const toReset = activeEl;
      const wasHeld = didHold;
      activeEl = null;
      didHold = false;
      if (toReset) clearEl(toReset);
      if (wasHeld && heldEls.size > 0) {
        heldEls.forEach((el) => {
          el._suppressClick = true;
          setTimeout(() => {
            el._suppressClick = false;
          }, 300);
        });
        heldEls.clear();
      }
      if (
        blurOnEnd &&
        document.activeElement &&
        typeof document.activeElement.blur === "function"
      ) {
        document.activeElement.blur();
      }
    };
    document.addEventListener("touchend", finishTouch, { passive: true });
    document.addEventListener("touchcancel", finishTouch, { passive: true });
    document.addEventListener(
      "click",
      (e) => {
        const el = e.target.closest(selector);
        if (el && el._suppressClick) {
          e.preventDefault();
          e.stopPropagation();
          el._suppressClick = false;
        }
      },
      true,
    );
  },
  setupCardPeekTouch: function () {
    this._bindTouchHoldGesture({
      selector: ".poster-card",
      activeClass: "is-peeking",
      threshold: 16,
      vibrateStartMs: 30,
      vibrateMoveMs: 20,
      shouldIgnoreStart: (e) =>
        Boolean(
          e.target.closest(".bookmark-btn") ||
          e.target.closest(".remove-btn") ||
          e.target.closest(".watched-badge"),
        ),
      onStartHold: (el) => {
        const pId = el.getAttribute("data-show-id");
        const pType = el.getAttribute("data-show-type");
        if (pId) this.prefetchShowinfo(pId, pType);
      },
    });
  },
  setupUniversalTouchHover: function () {
    const selector =
      'button, a, [role="button"], .scroll-arrow, .explore-card, .mylist-hub-card, .custom-list-card, .btn-icon, .btn-primary, .ep-card, .ep-page-btn, .custom-list-del-btn, .rating-hint-btn, .nav-btn, .si-media-arrow, .sheet-item, .search-recent-item, .recent-del-btn, .hero-dot, .btn-filter-toggle, .btn-anime, .btn-lucky, #filter-type-clear, .btn-new-list, .btn-rename-list, .btn-new-list-action, .popover-header, .popover-row, .storage-action-btn, .list-io-row, .list-io-select-all, .bookmark-btn, .remove-btn, .si-cast-card, .si-cast-toggle-title, .section-nav-title, .si-season-card, .si-media-card, .comp-net-item, [data-touch-hover], .clickable';
    this._bindTouchHoldGesture({
      selector,
      activeClass: "is-touch-hover",
      threshold: 14,
      vibrateStartMs: 20,
      vibrateMoveMs: 20,
      shouldIgnoreStart: (e) =>
        Boolean(
          e.target.closest(".poster-card") &&
          !e.target.closest(".bookmark-btn, .remove-btn"),
        ),
      isValidTarget: (el) =>
        Boolean(
          el &&
          !el.disabled &&
          !el.classList.contains("disabled") &&
          (!el.closest(".poster-card") ||
            el.closest(".bookmark-btn, .remove-btn")),
        ),
      blurOnEnd: true,
    });
  },
  resetPlayerIframe: function () {
    if (typeof this.clearWatchRetry === "function") this.clearWatchRetry();
    if (typeof this.setPlayerLoader === "function") this.setPlayerLoader(false);
    const c = document.querySelector(".iframe-container");
    if (c) {
      c.innerHTML =
        '<div id="w-player-loader" class="dots-loader w-player-loader" style="display:none;"><span class="dot"></span><span class="dot"></span><span class="dot"></span><div id="w-player-loader-msg" class="w-player-loader-msg" style="display:none;"></div></div><iframe id="main-iframe" src="" scrolling="no" referrerpolicy="origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope" style="background-color:#000000;"></iframe><button type="button" id="w-fs-overlay-btn" class="w-fs-overlay-btn" aria-label="Toggle Fullscreen" onclick="app.toggleFullscreen()"></button>';
    }
  },
  setupScrollEvents: function () {
    const upBtn = this.$g("upBtn");
    let upBtnTimer = null;
    window.addEventListener(
      "scroll",
      () => {
        if (window.scrollY > 300) {
          upBtn.classList.add("visible");
          clearTimeout(upBtnTimer);
          upBtnTimer = setTimeout(() => {
            upBtn.classList.remove("visible");
          }, 1800);
        } else {
          clearTimeout(upBtnTimer);
          upBtn.classList.remove("visible");
        }
        const nearBottom =
          window.innerHeight + window.scrollY >=
          document.body.offsetHeight - 800;
        if (nearBottom) {
          if (
            ["movies", "shows", "series", "people", "companies"].includes(
              this.currentView,
            ) &&
            !this.exploreLoading &&
            this.exploreHasMore !== false &&
            this.explorePage < 500
          ) {
            this.explorePage++;
            this.loadExplore();
          }
          if (
            this.currentView === "search" &&
            this.similarSearch &&
            !this.similarSearchLoading &&
            this.similarSearch.page < this.similarSearch.totalPages
          ) {
            this.loadNextSimilarPage();
          }
          if (this.currentView === "person") this.loadMorePersonFilmography();
          if (this.currentView === "source") this.loadMoreSourceCatalog();
        }
      },
      { passive: true },
    );
  },
  updateArrows: function () {
    document
      .querySelectorAll(".scroll-row")
      .forEach((row) => this.checkScrollArrow(row));
  },
  pauseRowSlide: function (row) {
    if (!row) return;
    row.dataset.userInteracting = "1";
    clearTimeout(row.interactTimer);
    row.interactTimer = setTimeout(() => {
      row.dataset.userInteracting = "0";
    }, this.rowSlideDelay);
  },
  startRowAutoSlide: function () {
    this.stopRowAutoSlide();
    if (this.uiPrefs && this.uiPrefs.turnOffAutoSlide) return;
    this.infiniteRows.forEach((id, idx) => {
      const row = this.$g(id);
      if (!row) return;
      if (!row.dataset.hasSlideEvents) {
        row.dataset.hasSlideEvents = "1";
        row.addEventListener(
          "touchstart",
          () => {
            row.dataset.userInteracting = "1";
          },
          { passive: true },
        );
        row.addEventListener(
          "touchend",
          () => {
            this.pauseRowSlide(row);
          },
          { passive: true },
        );
        row.addEventListener("mouseenter", () => {
          row.dataset.userInteracting = "1";
        });
        row.addEventListener("mouseleave", () => {
          row.dataset.userInteracting = "0";
        });
        setTimeout(() => {
          const unit = row.scrollWidth / 3;
          if (unit > 0) row.scrollLeft = unit + idx * 85;
        }, 150);
      }
      const rowInterval = 2800 + idx * 500;
      row.slideTimer = setInterval(() => {
        if (this.currentView !== "home") return;
        if (
          !row ||
          row.dataset.userInteracting === "1" ||
          row._isWrapping ||
          this.activePopoverShowId
        )
          return;
        if (this._wrapInfRow(row)) return;
        const card = row.firstElementChild;
        const cardWidth = card ? card.offsetWidth : 140;
        row.scrollBy({ left: (cardWidth + 15) * 2, behavior: "smooth" });
      }, rowInterval);
    });
  },
  stopRowAutoSlide: function () {
    this.infiniteRows.forEach((id) => {
      const row = this.$g(id);
      if (row && row.slideTimer) {
        clearInterval(row.slideTimer);
        row.slideTimer = null;
      }
    });
  },
  scrollRow: function (btn, amount) {
    const container = btn.closest(".scroll-row-container") || btn.parentElement;
    const row = container ? container.querySelector(".scroll-row") : null;
    if (row) {
      this.pauseRowSlide(row);
      if (this.infiniteRows.includes(row.id)) {
        const unit = row.scrollWidth / 3;
        if (unit > 0) {
          if (amount > 0 && row.scrollLeft >= unit * 1.9 - 50)
            row.scrollLeft -= unit;
          else if (amount < 0 && row.scrollLeft <= unit * 0.7 + 50)
            row.scrollLeft += unit;
        }
      }
      row.scrollBy({ left: amount, behavior: "smooth" });
    }
  },
  _wrapInfRow(row, allowBack = false) {
    if (!row || row._isWrapping) return false;
    const unit = row.scrollWidth / 3;
    if (!(unit > 0)) return false;
    const delta =
      row.scrollLeft >= unit * 1.9
        ? -unit
        : allowBack && row.scrollLeft <= unit * 0.7
          ? unit
          : 0;
    if (!delta) return false;
    row._isWrapping = true;
    row.scrollLeft += delta;
    requestAnimationFrame(() => {
      row._isWrapping = false;
    });
    return true;
  },
  checkScrollArrow: function (row) {
    if (!row) return;
    const isInf = this.infiniteRows.includes(row.id);
    const container = row.closest(".scroll-row-container") || row.parentElement;
    const leftBtn = container
      ? container.querySelector(":scope > .scroll-arrow.left")
      : null;
    const rightBtn = container
      ? container.querySelector(":scope > .scroll-arrow.right")
      : null;
    const setBtn = (b, show, edge) => {
      if (!b) return;
      b.style.display = show ? "flex" : "none";
      b.disabled = edge;
      b.classList.toggle("is-edge-hidden", edge);
    };
    if (isInf) {
      this._wrapInfRow(row, true);
      setBtn(leftBtn, true, false);
      setBtn(rightBtn, true, false);
      return;
    }
    const hasOverflow = row.scrollWidth > row.clientWidth + 5;
    if (!hasOverflow) {
      setBtn(leftBtn, false, true);
      setBtn(rightBtn, false, true);
      return;
    }
    setBtn(leftBtn, true, row.scrollLeft <= 5);
    setBtn(
      rightBtn,
      true,
      row.scrollLeft + row.clientWidth >= row.scrollWidth - 15,
    );
  },
  async api(
    endpoint,
    params = {},
    keyOverride = null,
    forceRefresh = false,
    extSignal = null,
  ) {
    const norm = this.normalizeParams(params);
    const cacheKey = norm ? `${endpoint}?${norm}` : endpoint;
    const isDetailAppend = Boolean(params && params.append_to_response);
    if (!forceRefresh) {
      if (isDetailAppend) {
        const m = endpoint.match(/^\/(movie|tv)\/(\d+)$/);
        if (m) {
          const cShow =
            this.getShowDetailsCache(`${m[1]}_${m[2]}`) ||
            this.getShowDetailsCache(m[2]);
          if (cShow && cShow.data) return cShow.data;
        }
      } else if (this.tmdbCache) {
        const c = this.lruGet(this.tmdbCache, cacheKey);
        if (c) {
          const isDynamic =
            endpoint.includes("/trending/") || endpoint.includes("/discover/");
          const isStale =
            isDynamic && c._ts && Date.now() - c._ts > 30 * 60 * 1000;
          if (isStale && (!this.apiInFlight || !this.apiInFlight[cacheKey])) {
            c._ts = Date.now();
            setTimeout(() => {
              this.api(endpoint, params, keyOverride, true).catch(() => {});
            }, 120);
          }
          return c;
        }
      }
    }
    const runApiReq = async () => {
      const u = new URL(`${BASE_URL}${endpoint}`);
      const activeKey = keyOverride || this.getTmdbKey();
      if (activeKey) u.searchParams.append("api_key", activeKey);
      for (let k in params) u.searchParams.append(k, params[k]);
      const cacheRes = (d) => {
        if (
          !isDetailAppend &&
          d &&
          (d.id ||
            (Array.isArray(d.results) && d.results.length > 0) ||
            Array.isArray(d.genres) ||
            Array.isArray(d))
        ) {
          d._ts = Date.now();
          this.lruSet(this.tmdbCache, cacheKey, d, "tmdb");
        }
        return d;
      };
      try {
        let res;
        try {
          res = await this._fetchTimed(u, 22000, extSignal);
        } catch (netErr) {
          if (extSignal && extSignal.aborted) throw netErr;
          await new Promise((r) => setTimeout(r, 700));
          if (extSignal && extSignal.aborted) throw netErr;
          res = await this._fetchTimed(u, 22000, extSignal);
        }
        if (!res.ok)
          return {
            results: [],
            _apiError: true,
            _status: res.status,
            _aborted: false,
          };
        return cacheRes(await res.json());
      } catch (e) {
        return {
          results: [],
          _apiError: true,
          _aborted: Boolean(extSignal && extSignal.aborted),
        };
      }
    };
    return extSignal
      ? runApiReq()
      : this._runInFlight("apiInFlight", cacheKey, runApiReq);
  },
  async fetchGenres() {
    const res = await this.loadCachedConfig(
      "tmdb_genres_cache",
      async () =>
        Promise.all([
          this.api("/genre/movie/list"),
          this.api("/genre/tv/list"),
        ]),
      ([mRes, tRes]) => ({
        movie: mRes && mRes.genres ? mRes.genres : this.genres.movie,
        tv: tRes && tRes.genres ? tRes.genres : this.genres.tv,
      }),
      "genres",
      (g) => Boolean(g),
    );
    if (res) this.genres = res;
  },
  async loadCachedConfig(
    storeKey,
    endpointOrFn,
    mapper,
    field = "list",
    validFn = (l) => Array.isArray(l) && l.length > 0,
  ) {
    const cached = this.$storeGet(storeKey);
    if (
      cached &&
      validFn(cached[field]) &&
      Date.now() - (cached.time || 0) < 7 * 86400000
    )
      return cached[field];
    const data =
      typeof endpointOrFn === "function"
        ? await endpointOrFn()
        : await this.api(endpointOrFn);
    if (data && (typeof endpointOrFn === "function" || data.length)) {
      const out = mapper(data);
      this.$storeSet(storeKey, { [field]: out, time: Date.now() });
      return out;
    }
    return field === "list" ? [] : null;
  },
  async fetchCountries() {
    this.countriesList = await this.loadCachedConfig(
      "tmdb_countries_cache",
      "/configuration/countries",
      (data) =>
        data
          .map((c) => ({
            code: c.iso_3166_1 === "GB" ? "UK" : c.iso_3166_1,
            name: c.english_name,
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
    );
    if (this.countriesList) {
      this.countriesList.forEach((c) => {
        this.countryMap[c.code] = c.name;
      });
      this.countryMap["GB"] = "United Kingdom";
      this.countryMap["UK"] = "United Kingdom";
    }
  },
  _getTargetItems: function (target) {
    return (
      (target === "person" ? this.personAllCredits : this.sourceAllTitles) || []
    );
  },
  _hasAnimeFilter: function (target = "explore") {
    const gList =
      target === "block"
        ? this.getBlockMultiList("genre")
        : this.getMultiList("genre", this.exploreType) || [];
    return gList.some((g) => g.id === "anime");
  },
  _collectTargetOpts: function (target, collectFn, sortFn) {
    const out = collectFn(this._getTargetItems(target));
    return sortFn ? out.sort(sortFn) : out;
  },
  getCountryOptions: function (target) {
    if (target === "person" || target === "source") {
      return this._collectTargetOpts(
        target,
        (list) => {
          const s = new Set();
          list.forEach((item) => {
            const code = this.getCountryCode(item);
            if (code) s.add(code);
          });
          return Array.from(s).map((code) => ({
            id: code,
            name: this.countryMap[code] || code,
            extra: code,
          }));
        },
        (a, b) => a.name.localeCompare(b.name),
      );
    }
    if (this._hasAnimeFilter(target))
      return [
        { id: "CN", name: "China", extra: "CN" },
        { id: "JP", name: "Japan", extra: "JP" },
        { id: "KR", name: "South Korea", extra: "KR" },
      ];
    if (!this.countriesList || this.countriesList.length === 0) return [];
    return this.countriesList.map((c) => ({
      id: c.code,
      name: c.name,
      extra: c.code,
    }));
  },
  async fetchLanguages() {
    this.languagesList = await this.loadCachedConfig(
      "tmdb_languages_cache",
      "/configuration/languages",
      (data) =>
        data
          .filter((l) => l && l.iso_639_1 && (l.english_name || l.name))
          .map((l) => ({
            code: l.iso_639_1.toLowerCase(),
            name: l.english_name || l.name,
          }))
          .filter((l) => l.name && l.name !== "No Language")
          .sort((a, b) => a.name.localeCompare(b.name)),
    );
    if (this.languagesList) {
      this.languagesList.forEach((l) => {
        this.languageMap[l.code] = l.name;
      });
      if (!this.tmdbLangMap) this.tmdbLangMap = {};
      Object.assign(this.tmdbLangMap, this.languageMap);
    }
  },
  getTypeOptions: function (target) {
    if (target === "block")
      return [
        { val: "movie", name: "Movies" },
        { val: "tv", name: "Shows" },
      ];
    if (target === "person")
      return [
        { val: "known_for", name: "Known For" },
        { val: "other", name: "Other" },
      ];
    if (target === "source")
      return [
        { val: "trending", name: "Trending" },
        { val: "top_rated", name: "Top Rated" },
      ];
    if (target === "explore" && this.exploreType === "person")
      return [
        { val: "popular", name: "Popular" },
        { val: "trending", name: "Trending" },
      ];
    if (target === "explore" && this.exploreType === "company")
      return [
        { val: "popular", name: "Popular" },
        { val: "trending", name: "Trending" },
        { val: "top_rated", name: "Top Rated" },
      ];
    const isShows = this.exploreType === "tv";
    const hasAnime = target === "explore" && this._hasAnimeFilter("explore");
    const opts = [];
    if (isShows) opts.push({ val: "airing", name: "Currently Airing" });
    opts.push({ val: "newest", name: "New Releases" });
    if (!hasAnime) opts.push({ val: "popular", name: "Popular" });
    opts.push({ val: "trending", name: "Trending" });
    if (!hasAnime && !isShows)
      opts.push({ val: "revenue", name: "Box Office" });
    opts.push({ val: hasAnime ? "popular" : "top_rated", name: "Top Rated" });
    if (hasAnime && isShows) opts.push({ val: "specials", name: "Specials" });
    return opts;
  },
  toggleTypeDropdown: function (target) {
    this.toggleFilterDropdown("type", target);
  },
  toggleFilterDropdown: function (key, target) {
    if (
      target === "explore" &&
      key === "genre" &&
      this._hasAnimeFilter("explore")
    )
      return;
    const fieldKey = this.getFieldKey(key);
    const prefix = this.getScopePrefix(target);
    const drop = this.$g(`${prefix}${fieldKey}-drop`);
    if (drop && drop.style.display === "block") {
      drop.style.display = "none";
      drop.innerHTML = "";
      drop.style.minWidth = "";
      drop.style.width = "";
    } else {
      const inp = this.$g(`${prefix}${fieldKey}-input`);
      if (inp) inp.focus();
      const val = inp ? inp.value : "";
      const dispatch = {
        compNet: () => this.searchCompNet(val, target),
        person: () => this.searchPerson(val, target),
        aniStudio: () => this.searchAniStudio(val, target),
        aniStaff: () => this.searchAniStaff(val, target),
        aniTag: () => this.searchAniTag(val, target),
        type: () => this.searchType("", target),
      };
      if (dispatch[key]) dispatch[key]();
      else this.searchFilterDropdown(key, "", target);
    }
  },
  activateMultiInput: function (key, target = "explore") {
    if (
      target === "explore" &&
      key === "genre" &&
      this._hasAnimeFilter("explore")
    )
      return;
    const fieldKey = this.getFieldKey(key);
    const inp = this.$g(`${this.getScopePrefix(target)}${fieldKey}-input`);
    this.syncMultiInputUI(inp, true);
    if (inp) inp.focus();
    this.toggleFilterDropdown(key, target);
  },
  updateTypeInputWidth: function (target = "explore") {
    const prefix = this.getScopePrefix(target);
    const inp = this.$g(`${prefix}type-input`);
    if (!inp) return;
    const clr = this.$g(`${prefix}type-clear`);
    const curVal = this.$g(`${prefix}type`)?.value;
    const hasClr =
      target === "explore"
        ? Boolean(curVal && curVal !== "all")
        : Boolean(curVal);
    if (target !== "block") {
      if (clr) clr.style.display = "none";
      inp.classList.toggle("has-selection", hasClr);
      inp.style.paddingRight = "12px";
      inp.style.paddingLeft = "12px";
      inp.style.textAlign = "left";
      inp.style.width = "84px";
      return;
    }
    if (clr) clr.style.display = hasClr ? "inline-flex" : "none";
    const defPh = "Type";
    const txt = inp.value || inp.placeholder || defPh;
    let textWidth = 0;
    try {
      if (!this._typeCanvas)
        this._typeCanvas = document.createElement("canvas");
      const ctx = this._typeCanvas.getContext("2d");
      if (ctx) {
        const compStyle = window.getComputedStyle(inp);
        ctx.font = `${compStyle.fontWeight || "400"} ${compStyle.fontSize || "13.76px"} ${compStyle.fontFamily || "sans-serif"}`;
        textWidth = ctx.measureText(txt).width;
      }
    } catch (e) {
      textWidth = 0;
    }
    if (!textWidth) textWidth = Math.round(txt.length * 8.6);
    inp.style.paddingRight = hasClr ? "28px" : "12px";
    inp.style.paddingLeft = "12px";
    inp.style.textAlign = "left";
    inp.style.width = hasClr ? Math.ceil(textWidth + 44) + "px" : "72px";
  },
  searchType: function (query, target) {
    const prefix = this.getScopePrefix(target);
    const drop = this.$g(`${prefix}type-drop`);
    this.updateTypeInputWidth(target);
    const q = query.trim().toLowerCase();
    const opts = this.getTypeOptions(target).filter(
      (o) => !q || o.name.toLowerCase().includes(q),
    );
    const curVal =
      this.$g(`${prefix}type`)?.value || (target === "explore" ? "all" : "");
    const items = opts.map((o) => {
      const selCls =
        target !== "block" && String(o.val) === String(curVal)
          ? " is-selected"
          : "";
      return (
        '<div class="comp-net-item' +
        selCls +
        '" data-opt-id="' +
        o.val +
        '" onclick="app.selectType(\'' +
        o.val +
        "','" +
        o.name +
        "','" +
        target +
        "')\"><span>" +
        o.name +
        "</span></div>"
      );
    });
    this.setDropHtml(drop, items.join(""));
  },
  selectType: function (val, name, target) {
    const prefix = this.getScopePrefix(target);
    const inp = this.$g(`${prefix}type-input`);
    const hiddenId = this.$g(`${prefix}type`);
    const drop = this.$g(`${prefix}type-drop`);
    if (target !== "block") {
      const curVal = hiddenId
        ? hiddenId.value
        : target === "explore"
          ? "all"
          : "";
      if (String(curVal) === String(val)) return;
    }
    if (hiddenId) hiddenId.value = val;
    if (inp) {
      const isDef = !val || (target === "explore" && val === "all");
      if (target === "block") inp.value = isDef ? "" : name;
      else {
        inp.dataset.selLabel = isDef ? "" : name;
        inp.value = "";
      }
    }
    this.updateTypeInputWidth(target);
    if (target === "block") {
      if (drop) {
        drop.style.display = "none";
        drop.innerHTML = "";
      }
      return;
    }
    if (drop) {
      drop.querySelectorAll(".comp-net-item").forEach((el) => {
        el.classList.toggle(
          "is-selected",
          el.getAttribute("data-opt-id") === String(val),
        );
      });
    }
    const uiFn = {
      explore: "updateExploreFilterToggleUI",
      person: "updatePersonFilterToggleUI",
      source: "updateSourceFilterToggleUI",
    }[target];
    if (uiFn) this[uiFn]();
  },
  clearType: function (target) {
    const defVal = target === "explore" ? "all" : "";
    this.selectType(defVal, "", target);
    const inp = this.$g(`${this.getScopePrefix(target)}type-input`);
    if (inp) inp.focus();
  },
  getGenreOptions: function (target) {
    if (target === "block") {
      const gMap = new Map();
      (this.genres.movie || []).forEach((g) => gMap.set(g.id, g.name));
      (this.genres.tv || []).forEach((g) => gMap.set(g.id, g.name));
      return [
        { id: "anime", name: "Anime" },
        ...Array.from(gMap.entries())
          .sort((a, b) => a[1].localeCompare(b[1]))
          .map(([id, name]) => ({ id: String(id), name })),
      ];
    }
    if (target === "person" || target === "source") {
      return this._collectTargetOpts(
        target,
        (items) => {
          const genreMap = new Map();
          items.forEach((c) => {
            (c.genres || []).forEach((g) => {
              if (g && g.id) genreMap.set(String(g.id), g.name || String(g.id));
            });
            (c.genre_ids || []).forEach((gid) => {
              const gName =
                (this.genres.movie || []).find((x) => x.id === gid)?.name ||
                (this.genres.tv || []).find((x) => x.id === gid)?.name;
              if (gName) genreMap.set(String(gid), gName);
            });
          });
          return Array.from(genreMap.entries()).map(([id, name]) => ({
            id,
            name,
          }));
        },
        (a, b) => a.name.localeCompare(b.name),
      );
    }
    return (this.genres[this.exploreType] || []).map((g) => ({
      id: String(g.id),
      name: g.name,
    }));
  },
  getGenre2Options: function (target = "explore") {
    const anilistGenres = [
      "Action",
      "Adventure",
      "Comedy",
      "Drama",
      "Ecchi",
      "Fantasy",
      "Horror",
      "Mahou Shoujo",
      "Mecha",
      "Music",
      "Mystery",
      "Psychological",
      "Romance",
      "Sci-Fi",
      "Slice of Life",
      "Sports",
      "Supernatural",
      "Thriller",
    ];
    if (this._hasAnimeFilter(target))
      return anilistGenres.map((g) => ({ id: g, name: g }));
    return (this.genres[this.exploreType] || [])
      .filter(
        (g) =>
          parseInt(g.id, 10) !== 16 &&
          (g.name || "").toLowerCase() !== "animation",
      )
      .map((g) => ({ id: String(g.id), name: g.name }));
  },
  getSeasonOptions: function () {
    return ["Winter", "Spring", "Summer", "Fall"].map((n) => ({
      id: n.toLowerCase(),
      name: n,
    }));
  },
  getExpRoleOptions: function () {
    if (this.exploreType === "person")
      return [
        "Acting",
        "Directing",
        "Writing",
        "Production",
        "Camera",
        "Editing",
        "Sound",
      ].map((x) => ({ id: x, name: x }));
    if (this.exploreType === "company")
      return [
        { id: "platform", name: "Platform" },
        { id: "movie_studio", name: "Studio" },
        { id: "tv_network", name: "Network" },
      ];
    return [];
  },
  getFilterOptions: function (key, target) {
    if (key === "genre") return this.getGenreOptions(target);
    if (key === "genre2") return this.getGenre2Options(target);
    if (key === "season") return this.getSeasonOptions();
    if (key === "year") return this.getYearOptions(target);
    if (key === "country") return this.getCountryOptions(target);
    if (key === "expRole" || key === "exp-role")
      return this.getExpRoleOptions();
    return [];
  },
  searchFilterDropdown: function (key, query, target) {
    const fieldKey = this.getFieldKey(key);
    const drop = this.$g(`${this.getScopePrefix(target)}${fieldKey}-drop`);
    if (!drop) return;
    const q = query.trim().toLowerCase();
    let opts = this.getFilterOptions(key, target);
    opts = opts.filter(
      (o) =>
        !q ||
        o.name.toLowerCase().includes(q) ||
        (o.extra && o.extra.toLowerCase().includes(q)),
    );
    this.setDropHtml(
      drop,
      opts
        .map((o) =>
          this.renderDropItemHtml(
            key,
            o.id !== undefined ? o.id : o.val,
            o.name,
            o.extra,
            target,
          ),
        )
        .join(""),
    );
  },
  getYearOptions: function (target) {
    if (target === "person" || target === "source") {
      return this._collectTargetOpts(
        target,
        (items) => {
          const s = new Set();
          items.forEach((c) => {
            const y =
              (target === "person" ? c.actingYear : "") || this.getItemYear(c);
            if (y && String(y).length === 4) s.add(String(y));
          });
          return Array.from(s).map((y) => ({ val: y, name: y }));
        },
        (a, b) => b.name.localeCompare(a.name),
      );
    }
    const arr = [];
    for (let y = new Date().getFullYear(); y >= 1900; y--)
      arr.push({ val: String(y), name: String(y) });
    return arr;
  },
  buildCard: function (item, typeOverride = null, isHistory = false) {
    if (!isHistory && item && item.id) {
      if (!this.cardItemCache) this.cardItemCache = {};
      this.lruSet(
        this.cardItemCache,
        String(item.id),
        this.sanitizeCardItem(item),
        "card",
      );
    }
    if (!item || !item.poster_path) return "";
    const type = this.getMediaType(item, typeOverride);
    if (isHistory ? this.isUserBlocked(item, type) : this.isBlocked(item, type))
      return "";
    const title = item.title || item.name;
    const year = this.getItemYear(item);
    const ctry = this.getCountryCode(item);
    const img = this.getImg(item.poster_path, "poster");
    const savedInfo = this.getSavedBtnInfo(item.id, false, item);
    const isWatched = Array.from(this.getEquivalentIds(item.id, item)).some(
      (eid) => Boolean(this.watchedList && this.watchedList[eid]),
    );
    const safeItem = this.encodeItem(this.toCardSummary(item, type));
    let rmCall = "";
    if (isHistory === "bookmark")
      rmCall = "removeFromBookmark('" + item.id + "')";
    else if (
      typeof isHistory === "string" &&
      isHistory.startsWith("custom_list:")
    )
      rmCall =
        "removeFromCustomList('" +
        isHistory.split(":")[1] +
        "','" +
        item.id +
        "')";
    else if (isHistory === "browsing")
      rmCall = "removeFromBrowsingHistory('" + item.id + "')";
    else if (
      isHistory &&
      !["mylist", "watched", "markedaswatched"].includes(isHistory)
    )
      rmCall = "removeFromHistory('" + item.id + "')";
    const rmBtn = rmCall
      ? '<div class="remove-btn" onclick="event.preventDefault();event.stopPropagation();app.' +
        rmCall +
        '">&times;</div>'
      : "";
    const btnClickAttr = `onclick="event.preventDefault();event.stopPropagation();app.handleBookmarkBtnClick('${safeItem}',this)"`;
    const watchedBadge = isWatched
      ? `<div class="watched-badge" title="Watched">${EYE_SVG(13, 13)}</div>`
      : "";
    const metaParts = [];
    if (type)
      metaParts.push(
        `<span class="badge-type-${type.toLowerCase() === "tv" ? "tv" : "movie"}-${item.id}">${this.getShowTypeText(item, "card")}</span>`,
      );
    if (year) metaParts.push(`<span>${year}</span>`);
    if (ctry) metaParts.push(`<span>${ctry}</span>`);
    let cardMetaHtml = metaParts.join(
      '<span class="card-meta-dot">&bull;</span>',
    );
    if (!ctry && item.id && type === "movie")
      cardMetaHtml += `<span class="badge-ctry-${type}-${item.id}" style="display:none;"></span>`;
    const titleSizeClass = this.getTitleSizeClass((title || "").length);
    const cachedRate =
      this.starRatingCache?.[`${type}_${item.id}`] ||
      this.starRatingCache?.[item.id];
    const rateVal = cachedRate || this._fmtVote(item.vote_average);
    const ovParts = [];
    if (year) ovParts.push(year);
    if (ctry) ovParts.push(ctry);
    const rateSep = ovParts.length > 0 ? " &bull; " : "";
    const rateHtml = `<span class="badge-rate-wrap-${type}-${item.id}" style="display:${rateVal ? "inline-flex" : "none"};align-items:center;gap:3px;color:#f5c518;"><span style="color:#f3f4f6;margin-right:2px;">${rateSep}</span>${STAR_SVG(11, 11)}<span class="badge-rate-${type}-${item.id}">${rateVal}</span></span>`;
    const overlayMetaHtml = `${ovParts.join(" &bull; ")}${rateHtml}`;
    const metaBlock =
      year || ctry || rateVal
        ? '<div class="poster-overlay-meta">' + overlayMetaHtml + "</div>"
        : "";
    const overlayHtml =
      '<div class="poster-overlay"><div class="poster-overlay-title ' +
      titleSizeClass +
      '">' +
      title +
      "</div>" +
      metaBlock +
      "</div>";
    if (item.id && !String(item.id).startsWith("ani_")) {
      this.queueMetaFetch(item.id, type);
    }
    const roleHtml = item.personRole
      ? '<div class="card-person-role" title="' +
        item.personRole +
        '">' +
        item.personRole +
        "</div>"
      : "";
    return `<a href="?view=showinfo&type=${type}&id=${this.encodeUrlId(item.id)}" class="poster-card" data-show-id="${item.id}" data-show-type="${type}" onmouseenter="app.prefetchShowinfo('${item.id}','${type}')" onpointerenter="app.prefetchShowinfo('${item.id}','${type}')" onclick="if(event.ctrlKey||event.metaKey||event.shiftKey)return;event.preventDefault();app.openShowinfo('${item.id}','${type}')"><div class="poster-img-container"><img src="${img}" class="poster-img" loading="lazy">${overlayHtml}${rmBtn}<div class="${savedInfo.btnClass}" ${btnClickAttr}>${savedInfo.icon}</div>${watchedBadge}</div><div class="card-title" title="${title}">${title}</div><div class="card-meta">${cardMetaHtml}</div>${roleHtml}</a>`;
  },
  extractCountryCodeFromBirthplace: function (place) {
    if (!place || typeof place !== "string") return "";
    const parts = place
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return "";
    const raw = parts[parts.length - 1].replace(/\.+$/, "").trim();
    const low = raw.toLowerCase();
    const aliases = {
      usa: "US",
      "u.s.a": "US",
      "u.s": "US",
      us: "US",
      "united states": "US",
      "united states of america": "US",
      uk: "UK",
      "u.k": "UK",
      "united kingdom": "UK",
      "great britain": "UK",
      england: "UK",
      scotland: "UK",
      wales: "UK",
      "northern ireland": "UK",
      "south korea": "KR",
      "republic of korea": "KR",
      korea: "KR",
      "north korea": "KP",
      russia: "RU",
      "russian federation": "RU",
      ussr: "RU",
      "soviet union": "RU",
      china: "CN",
      "people's republic of china": "CN",
      prc: "CN",
      "hong kong": "HK",
      taiwan: "TW",
      macau: "MO",
      japan: "JP",
      canada: "CA",
      australia: "AU",
      "new zealand": "NZ",
      france: "FR",
      germany: "DE",
      "west germany": "DE",
      italy: "IT",
      spain: "ES",
      india: "IN",
      mexico: "MX",
      brazil: "BR",
      argentina: "AR",
      colombia: "CO",
      chile: "CL",
      sweden: "SE",
      denmark: "DK",
      norway: "NO",
      finland: "FI",
      iceland: "IS",
      ireland: "IE",
      netherlands: "NL",
      holland: "NL",
      belgium: "BE",
      switzerland: "CH",
      austria: "AT",
      poland: "PL",
      czechia: "CZ",
      "czech republic": "CZ",
      turkey: "TR",
      indonesia: "ID",
      thailand: "TH",
      philippines: "PH",
      vietnam: "VN",
      malaysia: "MY",
      singapore: "SG",
      "south africa": "ZA",
      nigeria: "NG",
      egypt: "EG",
      israel: "IL",
      iran: "IR",
      greece: "GR",
      portugal: "PT",
      ukraine: "UA",
    };
    if (aliases[low]) return aliases[low];
    if (/^[a-z]{2}$/i.test(raw))
      return raw.toUpperCase() === "GB" ? "UK" : raw.toUpperCase();
    if (this.countriesList) {
      const match = this.countriesList.find(
        (c) => c.name && c.name.toLowerCase() === low,
      );
      if (match) return match.code;
    }
    return "";
  },
  getTitleSizeClass: function (len) {
    return len > 70
      ? "title-xxs"
      : len > 45
        ? "title-xs"
        : len > 25
          ? "title-sm"
          : "";
  },
  _buildEntityCard: function (
    cls,
    dataAttr,
    onclick,
    img,
    imgExtra,
    name,
    label,
    ctryMetaHtml,
    ovCtryHtml,
    href = "",
  ) {
    const safeNameAttr = name.replace(/"/g, "&quot;");
    const titleSizeClass = this.getTitleSizeClass(name.length);
    const overlayHtml =
      '<div class="poster-overlay"><div class="poster-overlay-title ' +
      titleSizeClass +
      '">' +
      name +
      '</div><div class="poster-overlay-meta">' +
      label +
      ovCtryHtml +
      "</div></div>";
    if (href) {
      return (
        '<a href="' +
        href +
        '" class="poster-card' +
        cls +
        '" ' +
        dataAttr +
        ' onclick="if(event.ctrlKey||event.metaKey||event.shiftKey)return;event.preventDefault();' +
        onclick +
        '"><div class="poster-img-container"><img src="' +
        img +
        '" class="poster-img" loading="lazy"' +
        imgExtra +
        ">" +
        overlayHtml +
        '</div><div class="card-title" title="' +
        safeNameAttr +
        '">' +
        name +
        '</div><div class="card-meta"><span>' +
        label +
        "</span>" +
        ctryMetaHtml +
        "</div></a>"
      );
    }
    return (
      '<div class="poster-card' +
      cls +
      '" ' +
      dataAttr +
      ' onclick="' +
      onclick +
      '"><div class="poster-img-container"><img src="' +
      img +
      '" class="poster-img" loading="lazy"' +
      imgExtra +
      ">" +
      overlayHtml +
      '</div><div class="card-title" title="' +
      safeNameAttr +
      '">' +
      name +
      '</div><div class="card-meta"><span>' +
      label +
      "</span>" +
      ctryMetaHtml +
      "</div></div>"
    );
  },
  buildPersonExploreCard: function (person) {
    if (!person || !person.id || !person.profile_path) return "";
    const dept = person.known_for_department || "Acting";
    const ctry = person._country || "";
    const ctryMetaSpan = ctry
      ? '<span class="card-meta-dot">&bull;</span><span>' + ctry + "</span>"
      : '<span class="badge-person-ctry-' +
        person.id +
        '" style="display:none;"></span>';
    const ovCtrySpan = ctry
      ? '<span class="badge-person-ov-ctry-' +
        person.id +
        '"> &bull; ' +
        ctry +
        "</span>"
      : '<span class="badge-person-ov-ctry-' +
        person.id +
        '" style="display:none;"></span>';
    const href =
      "?view=person&id=" +
      this.encodeUrlId(person.id) +
      (dept && dept !== "Acting" ? "&dept=" + encodeURIComponent(dept) : "");
    return this._buildEntityCard(
      "",
      'data-person-id="' + person.id + '"',
      "app.openPerson('" +
        person.id +
        "',true,false,'" +
        dept.replace(/'/g, "\\'") +
        "')",
      this.getImg(person.profile_path, "poster"),
      "",
      person.name || "Person",
      String(dept).toUpperCase(),
      ctryMetaSpan,
      ovCtrySpan,
      href,
    );
  },
  buildCompanyExploreCard: function (company) {
    if (!company || !company.id || !company.logo_path) return "";
    const name = company.name || "Company";
    const sourceType =
      company._sourceType === "network" ? "network" : "company";
    const typeLabel =
      company._catLabel || (sourceType === "network" ? "NETWORK" : "STUDIO");
    let ctry = company.origin_country || "";
    if (ctry === "GB") ctry = "UK";
    const safeNameJs = name.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const href =
      "?view=source&type=" + sourceType + "&id=" + this.encodeUrlId(company.id);
    return this._buildEntityCard(
      " poster-card-company",
      'data-source-id="' + company.id + '"',
      "app.openSource('" +
        company.id +
        "','" +
        sourceType +
        "','" +
        safeNameJs +
        "')",
      this.getImg(company.logo_path, "poster"),
      ' crossorigin="anonymous" onload="app.applyCompanyLogoBg(this)" onerror="this.classList.add(\'loaded\')"',
      name,
      typeLabel,
      ctry
        ? '<span class="card-meta-dot">&bull;</span><span>' + ctry + "</span>"
        : "",
      ctry ? " &bull; " + ctry : "",
      href,
    );
  },
  clearBrowserAndAppCaches: function (fullReset = false) {
    if ("caches" in window) {
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .catch(() => {});
    }
    try {
      sessionStorage.clear();
    } catch (e) {}
    if (fullReset) {
      try {
        localStorage.clear();
      } catch (e) {}
      window.location.href = window.location.pathname;
      return;
    }
    [
      "cardItemCache",
      "tmdbCache",
      "animeCache",
      "episodeCache",
      "showDetailsCache",
      "tvTypeCache",
      "starRatingCache",
      "discoveredNetworks",
      "networkSearchCache",
    ].forEach((k) => {
      this[k] = {};
    });
    this.watchProvidersList = null;
    this.$storeSet("tmdb_genres_cache", null);
    this.$storeSet("tmdb_countries_cache", null);
    this.$storeSet("sh_recent_searches", []);
  },
  executeBlockCurrentShow: function (skipGoBack = false) {
    if (!this.currentShow) return;
    const item = this.toCardSummary(this.currentShow);
    const idStr = String(item.id);
    if (
      !this.blocklist.some(
        (b) => String(b.id) === idStr && b.type === item.type,
      )
    ) {
      this.blocklist.push(item);
      this.$storeSet("sh_blocklist", this.blocklist);
    }
    document
      .querySelectorAll(`.poster-card[data-show-id="${idStr}"]`)
      .forEach((c) => c.remove());
    const title = item.title || item.name || "";
    if (title)
      this.showToast(
        `<span class="toast-title">${title}</span> added to Blocklist`,
      );
    if (!skipGoBack) this.goBack();
  },
  isBlocked: function (item, typeOverride = null) {
    if (!item) return false;
    const isObj = typeof item === "object",
      nowTs = Date.now(),
      nowYear = new Date().getFullYear();
    const id = isObj ? item.id : item;
    const rawIdStr = id != null ? String(id) : "";
    const numId = parseInt(
      rawIdStr.startsWith("ani_") ? rawIdStr.slice(4) : rawIdStr,
      10,
    );
    const isValidObj =
      isObj &&
      item.id &&
      (item.title || item.name) &&
      (item.poster_path || item.backdrop_path) &&
      !item.adult;
    if (
      isValidObj &&
      this.deadIds &&
      (this.deadIds.has(rawIdStr) || this.deadIds.has(numId))
    ) {
      this.deadIds.delete(rawIdStr);
      this.deadIds.delete(numId);
    }
    if (
      !isValidObj &&
      this.deadIds &&
      (this.deadIds.has(rawIdStr) || this.deadIds.has(numId))
    )
      return true;
    const type = isObj ? this.getMediaType(item, typeOverride) : typeOverride;
    if (isObj) {
      if (
        !item.poster_path &&
        (!item.backdrop_path ||
          (!item.overview && (!item.genres || item.genres.length === 0)))
      )
        return true;
      if (item.adult) return true;
      const oLang = item.original_language || "";
      const ctry = Array.isArray(item.origin_country)
        ? item.origin_country
        : [];
      const hasGenres =
        (Array.isArray(item.genre_ids) && item.genre_ids.length > 0) ||
        (Array.isArray(item.genres) && item.genres.length > 0);
      const noGenres = !hasGenres;
      const isZeroVote =
        typeof item.vote_count === "number" && item.vote_count === 0;
      const isZeroVoteLowPop = isZeroVote && (item.popularity || 0) < 1;
      if (
        type === "tv" &&
        (ctry.includes("US") || oLang === "en") &&
        noGenres &&
        isZeroVoteLowPop
      )
        return true;
      if (
        type === "tv" &&
        ctry.length === 0 &&
        (!item.overview || !item.overview.trim()) &&
        isZeroVoteLowPop
      )
        return true;
      const rawDateStr0 = String(
        item.release_date || item.first_air_date || item.air_date || "",
      ).trim();
      const relTs0 = rawDateStr0 ? Date.parse(rawDateStr0) : NaN;
      const hasDate = Boolean(
        rawDateStr0 || (item.year && String(item.year).trim()),
      );
      if (!hasDate && isZeroVote) {
        if (type === "tv") return true;
        if (type === "movie") {
          const noOverview = !item.overview || !item.overview.trim();
          const noChar = !item.character || !item.character.trim();
          const lowPop = (item.popularity || 0) < 3;
          if (noOverview || noChar || noGenres || lowPop) return true;
        }
      }
      if (noGenres && isZeroVote && (item.popularity || 0) < 0.5) return true;
      const itemYr = parseInt(this.getItemYear(item), 10);
      if (!isNaN(relTs0) && relTs0 - nowTs >= 365 * 86400000) return true;
      if (itemYr && itemYr > nowYear + 1) return true;
      if (this.isAnimeItem(item) && (!itemYr || itemYr > nowYear) && isZeroVote)
        return true;
    }
    return Boolean(this.isUserBlocked(item, typeOverride));
  },
  isUserBlocked: function (item, typeOverride = null) {
    if (!item) return false;
    const id = typeof item === "object" ? item.id : item;
    const type =
      typeof item === "object"
        ? this.getMediaType(item, typeOverride)
        : typeOverride;
    if (this.blocklist && Array.isArray(this.blocklist)) {
      if (
        this.blocklist.some(
          (b) =>
            String(b.id) === String(id) &&
            (!type || !b.type || b.type === type),
        )
      )
        return true;
    }
    if (
      typeof item === "object" &&
      this.catBlocklist &&
      Array.isArray(this.catBlocklist) &&
      this.catBlocklist.length > 0
    ) {
      const iYear = this.getItemYear(item);
      const iGen = this._getGenreIds(item);
      const iCtry = this.getCountryCode(item);
      for (let r of this.catBlocklist) {
        const [rGenres, rGenre2s, rYears, rCountries, rPersons, rCompNets] =
          this.blockRulePairs.map(([pl, s]) => this.toRuleArr(r[pl], r[s]));
        const hasRuleCriteria =
          (r.type && r.type !== "all") ||
          rGenres.length > 0 ||
          rGenre2s.length > 0 ||
          rYears.length > 0 ||
          rCountries.length > 0 ||
          rPersons.length > 0 ||
          rCompNets.length > 0;
        if (!hasRuleCriteria) continue;
        if (r.type && r.type !== "all" && r.type !== type) continue;
        if (rGenres.length > 0) {
          const hasGenreMatch = rGenres.some((g) =>
            g === "anime" ? this.isAnimeItem(item) : iGen.includes(parseInt(g)),
          );
          if (!hasGenreMatch) continue;
        }
        if (rGenre2s.length > 0) {
          const itemGNames = (item.genres || []).map((g) =>
            typeof g === "string"
              ? g.toLowerCase()
              : (g?.name || "").toLowerCase(),
          );
          const hasGenre2Match = rGenre2s.some((g2) => {
            const g2Int = parseInt(g2, 10);
            return (
              (!isNaN(g2Int) && iGen.includes(g2Int)) ||
              itemGNames.includes(String(g2).toLowerCase())
            );
          });
          if (!hasGenre2Match) continue;
        }
        if (rYears.length > 0 && !rYears.includes(iYear)) continue;
        if (rCountries.length > 0 && !rCountries.includes(iCtry)) continue;
        if (rPersons.length > 0) {
          const pIds = r.personMediaIds || [];
          const inCredits = rPersons.some(
            (pid) =>
              (item.credits?.cast || []).some(
                (c) => String(c.id) === String(pid),
              ) ||
              (item.credits?.crew || []).some(
                (c) => String(c.id) === String(pid),
              ),
          );
          if (!pIds.includes(item.id) && !inCredits) continue;
        }
        if (rCompNets.length > 0) {
          const cachedMeta = this.compNetCache
            ? this.compNetCache[`${type}_${item.id}`] ||
              this.compNetCache[`${item.id}`]
            : null;
          const mergeIds = (a, b) => [
            ...(a || []).map((x) => String(x.id || x)),
            ...(b || []),
          ];
          const comps = mergeIds(item.production_companies, cachedMeta?.comps),
            nets = mergeIds(item.networks, cachedMeta?.nets),
            provs = mergeIds(item.providers, cachedMeta?.provs);
          const matchFound = rCompNets.some((cn) => {
            const p = this.parseCompNetRule(cn);
            if (!p) return false;
            if (p.type === "comp") return comps.includes(p.id);
            if (p.type === "net")
              return nets.includes(p.id) || comps.includes(p.id);
            if (p.type === "prov")
              return (p.ids || [p.id]).some((pid) => provs.includes(pid));
            return comps.includes(p.id) || nets.includes(p.id);
          });
          if (!matchFound) continue;
        }
        return true;
      }
    }
    return false;
  },
  removeCatBlock: function (idx) {
    this.catBlocklist.splice(idx, 1);
    this.$storeSet("sh_cat_blocklist", this.catBlocklist);
    this.loadBlockList();
    this.triggerGlobalRefresh();
  },
  buildBlockCard: function (item, isSearch = false, isBlocked = false) {
    const parts = [];
    if (item.type) {
      if (item.type.toLowerCase() === "tv") {
        const rawTvType = this.getRawTvType(item);
        parts.push(this.formatSeriesType(rawTvType, "card"));
      } else {
        parts.push(item.type.toUpperCase());
      }
    }
    if (item.year) parts.push(item.year);
    if (item.country)
      parts.push(
        `<span style="font-size:${item.country.length > 3 ? "0.65rem" : "0.75rem"};">${item.country}</span>`,
      );
    const safeStr = this.encodeItem(item);
    const bCls = isBlocked ? "block-overlay-btn add" : "block-overlay-btn";
    const bTxt = isBlocked ? CHECK_SVG(14, 14) : PLUS_SVG(14, 14);
    const btnHtml = isSearch
      ? '<div class="' +
        bCls +
        '" onclick="app.toggleBlockItem(\'' +
        safeStr +
        "')\">" +
        bTxt +
        "</div>"
      : '<div class="block-overlay-btn remove" onclick="app.toggleBlockItem(\'' +
        safeStr +
        "')\">&times;</div>";
    const metaHtml = parts
      .map(function (p) {
        return "<span>" + p + "</span>";
      })
      .join('<span class="card-meta-dot">&bull;</span>');
    return (
      '<div class="poster-card"><div class="block-card-poster"><img src="' +
      this.getImg(item.poster_path, "poster") +
      '" loading="lazy">' +
      btnHtml +
      '</div><div class="card-title" title="' +
      item.title +
      '">' +
      item.title +
      '</div><div class="card-meta">' +
      metaHtml +
      "</div></div>"
    );
  },
  loadBlockList: function () {
    this.hidePageReloadOverlay();
    const catCont = this.$g("cat-blocklist-container");
    const clearBtn = this.$g("clear-blocklist-btn");
    const catLen = (this.catBlocklist || []).length;
    const titleLen = (this.blocklist || []).length;
    const setBadge = (id, n) => {
      const el = this.$g(id);
      if (el) {
        el.textContent = String(n);
        el.style.display = n > 0 ? "inline-flex" : "none";
      }
    };
    setBadge("block-cat-count", catLen);
    setBadge("block-title-count", titleLen);
    if (clearBtn) {
      clearBtn.style.display = catLen + titleLen > 0 ? "inline-flex" : "none";
    }
    if (catLen === 0) {
      catCont.innerHTML =
        '<div class="blocklist-empty-note">No category blocks added.</div>';
    } else {
      catCont.innerHTML = this.catBlocklist
        .map(
          (r, idx) =>
            '<div class="blocklist-cat-chip"><span class="blocklist-cat-chip-text">' +
            this.escListHtml(r.label) +
            '</span><button type="button" class="blocklist-cat-chip-del" onclick="app.removeCatBlock(' +
            idx +
            ')" title="Remove Rule">&times;</button></div>',
        )
        .join("");
    }
    const container = this.$g("blocklist-container");
    if (titleLen === 0) {
      container.innerHTML =
        '<div class="blocklist-empty-note" style="grid-column:1/-1;">No blocked items.</div>';
      return;
    }
    container.innerHTML = this.blocklist
      .map((item) => this.buildBlockCard(item, false))
      .join("");
  },
  async triggerBlockSearch() {
    const inp = this.$g("block-search-input");
    const query = inp.value.trim();
    if (!query) return;
    const sec = this.$g("block-search-section");
    const grid = this.$g("block-search-grid");
    if (sec) sec.style.display = "block";
    if (grid) grid.innerHTML = DOTS_HTML;
    const data = await this.api("/search/multi", {
      query: query,
    });
    const results = (data.results || []).filter(
      (i) =>
        (i.media_type === "movie" || i.media_type === "tv") && i.poster_path,
    );
    if (results.length === 0) {
      grid.innerHTML =
        '<div class="msg-box" style="text-align:left;padding:10px 0;">No results found.</div>';
    } else {
      grid.innerHTML = results
        .map((i) => {
          const itemObj = Object.assign(this.toCardSummary(i, i.media_type), {
            type_str: i.type,
          });
          return this.buildBlockCard(
            itemObj,
            true,
            this.isBlocked(i, i.media_type),
          );
        })
        .join("");
    }
  },
  toggleBlockItem: function (safeStr) {
    const item = this.decodeItem(safeStr);
    const idx = this.blocklist.findIndex(
      (b) => String(b.id) === String(item.id) && b.type === item.type,
    );
    const isRemoving = idx > -1;
    if (isRemoving) {
      this.blocklist.splice(idx, 1);
    } else {
      this.blocklist.push(item);
    }
    this.$storeSet("sh_blocklist", this.blocklist);
    this.loadBlockList();
    if (this.$g("block-search-section").style.display === "block") {
      this.triggerBlockSearch();
    }
    if (isRemoving) {
      this.triggerGlobalRefresh();
    } else {
      document
        .querySelectorAll(`.poster-card[data-show-id="${item.id}"]`)
        .forEach((c) => c.remove());
    }
    const title = item.title || item.name || "";
    if (title)
      this.showToast(
        `<span class="toast-title">${title}</span> ${isRemoving ? "removed from" : "added to"} Blocklist`,
      );
  },
  showToast: function (msg, top = false) {
    const el = this.$g("toast-notif");
    if (!el) return;
    el.innerHTML = msg;
    el.classList.toggle("toast-top", Boolean(top));
    el.classList.add("active");
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      el.classList.remove("active");
    }, 2200);
  },
  parseLocalReleaseDate: function (dateStr) {
    if (!dateStr) return null;
    const m = String(dateStr)
      .trim()
      .match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? null : d;
  },
  hasDigitalOrPhysicalRelease: function (data, now = new Date()) {
    const list = data?.release_dates?.results;
    if (!list) return false;
    return list.some((c) =>
      (c.release_dates || []).some((r) => {
        if (![4, 5].includes(r.type) || !r.release_date) return false;
        const d = new Date(r.release_date);
        return !isNaN(d.getTime()) && d <= now;
      }),
    );
  },
  isMovieInTheatricalWindow: function (data) {
    if (!data || !data.release_date) return false;
    const now = new Date();
    const relD = this.parseLocalReleaseDate(data.release_date);
    if (!relD) return false;
    const diffDays = (now - relD) / 86400000;
    return (
      diffDays >= 0 &&
      diffDays <= 45 &&
      !this.hasDigitalOrPhysicalRelease(data, now)
    );
  },
  isTitleReleased: function (data, typeOverride = null) {
    if (!data) return false;
    const type =
      typeOverride ||
      data.media_type ||
      (data.seasons || data.first_air_date ? "tv" : "movie");
    const status = String(data.status || "Unknown").toLowerCase();
    if (data.is_anilist)
      return ["finished", "releasing", "ended", "released"].includes(status);
    if (type === "movie") {
      if (status !== "released") return false;
      if (data.release_date) {
        const now = new Date();
        const relD = this.parseLocalReleaseDate(data.release_date);
        if (relD && now < relD && !this.hasDigitalOrPhysicalRelease(data, now))
          return false;
      }
      return true;
    }
    if (data.first_air_date) {
      const relD = this.parseLocalReleaseDate(data.first_air_date);
      if (relD && new Date() < relD) return false;
    }
    if (Array.isArray(data.seasons))
      return data.seasons.some((s) => this.isSeasonAired(s));
    return [
      "released",
      "returning series",
      "ended",
      "canceled",
      "cancelled",
      "pilot",
    ].includes(status);
  },
  isTitlePlayable: function (data, typeOverride = null) {
    if (!data) return false;
    const type =
      typeOverride ||
      data.media_type ||
      (data.seasons || data.first_air_date ? "tv" : "movie");
    if (!this.isTitleReleased(data, type)) return false;
    if (type === "movie" && this.isMovieInTheatricalWindow(data)) return false;
    return true;
  },
  async resolveHeroItem(it, type) {
    if (!it || !it.id) return null;
    try {
      const details = await this.api(`/${type}/${it.id}`, {
        append_to_response: `images,credits,external_ids${type === "movie" ? ",release_dates" : ""}`,
        include_image_language: "en,null",
      });
      if (details) {
        if (type === "tv" && details.type) {
          this.tvTypeCache[`tv_${it.id}`] = details.type;
          it.type = details.type;
        }
        const c =
          (details.origin_country && details.origin_country[0]) ||
          (details.production_countries &&
            details.production_countries[0] &&
            details.production_countries[0].iso_3166_1);
        if (c) {
          this.countryCache[`${type}_${it.id}`] = c;
          it.country = c;
        }
      }
      const logos = details?.images?.logos || [];
      const l =
        logos.find((x) => x.iso_639_1 === "en") ||
        logos.find((x) => !x.iso_639_1) ||
        logos[0];
      let logoPath = l ? l.file_path : null;
      let fanartUrl = null;
      if (!logoPath) {
        fanartUrl = await this.getFanartLogo(
          type,
          it.id,
          details?.external_ids?.tvdb_id,
        );
      }
      if (!logoPath && !fanartUrl) return null;
      return {
        ...it,
        media_type: type,
        status: details?.status || it.status || "",
        release_date: details?.release_date || it.release_date || "",
        first_air_date: details?.first_air_date || it.first_air_date || "",
        seasons: details?.seasons || it.seasons || [],
        release_dates: details?.release_dates || it.release_dates || null,
        logo_path: logoPath,
        fanart_logo: fanartUrl,
        credits: details?.credits || {
          cast: [],
        },
      };
    } catch (e) {
      return null;
    }
  },
  _getShowcaseLimit: function () {
    return Math.min(
      50,
      Math.max(10, parseInt(this.uiPrefs?.showcaseLimit || 24, 10) || 24),
    );
  },
  async fetchShowcaseItems(ep, params = {}, isRand = true, force = false) {
    const limit = this._getShowcaseLimit();
    let pg1 = 1,
      pg2 = 2;
    if (isRand && ep.startsWith("/discover")) {
      pg1 = Math.floor(Math.random() * 5) + 1;
      pg2 = pg1 + 1;
    }
    const fetches = [pg1, pg2, ...(limit > 25 ? [pg2 + 1] : [])].map((page) =>
      this.api(ep, { ...params, page }, null, force),
    );
    const pages = await Promise.all(fetches);
    let raw = [];
    pages.forEach((p) => {
      if (p?.results) raw.push(...p.results);
    });
    const seen = new Set();
    let list = raw.filter((i) => {
      if (!i || !i.id || seen.has(i.id)) return false;
      seen.add(i.id);
      return true;
    });
    if (isRand) {
      for (let idx = list.length - 1; idx > 0; idx--) {
        const rIdx = Math.floor(Math.random() * (idx + 1));
        [list[idx], list[rIdx]] = [list[rIdx], list[idx]];
      }
    }
    return list;
  },
  markImgsLoaded: function (imgs, staggerMs = 0) {
    imgs.forEach((img, i) => {
      if (!img) return;
      const mark = () => {
        if (staggerMs > 0)
          setTimeout(() => {
            if (img) {
              img.style.opacity = "";
              img.classList.add("loaded");
            }
          }, i * staggerMs);
        else {
          img.style.opacity = "";
          img.classList.add("loaded");
        }
      };
      if (img.complete && img.naturalWidth > 0) mark();
      else if (img.complete && img.naturalWidth === 0) {
        if (img.classList.contains("poster-img")) this.handlePosterError(img);
        else mark();
      } else {
        img.addEventListener("load", mark, { once: true });
        img.addEventListener(
          "error",
          () => {
            if (!img.classList.contains("poster-img")) mark();
          },
          { once: true },
        );
      }
    });
  },
  _sampleImgAvgHex: function (
    imgEl,
    minAlpha = 30,
    mult = 1,
    skipDark = false,
  ) {
    try {
      const c = document.createElement("canvas");
      c.width = 16;
      c.height = 16;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      if (!ctx || imgEl.naturalWidth <= 0) return null;
      ctx.drawImage(imgEl, 0, 0, 16, 16);
      const d = ctx.getImageData(0, 0, 16, 16).data;
      let r = 0,
        g = 0,
        b = 0,
        cnt = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] >= minAlpha) {
          r += d[i];
          g += d[i + 1];
          b += d[i + 2];
          cnt++;
        }
      }
      if (!cnt) return null;
      const avgR = (r / cnt) * mult,
        avgG = (g / cnt) * mult,
        avgB = (b / cnt) * mult;
      if (skipDark && avgR < 38 && avgG < 38 && avgB < 38) return "FALLBACK";
      const toHex = (n) =>
        Math.max(0, Math.min(255, Math.round(n)))
          .toString(16)
          .padStart(2, "0");
      return "#" + toHex(avgR) + toHex(avgG) + toHex(avgB);
    } catch (e) {
      return skipDark ? "FALLBACK" : null;
    }
  },
  applyCompanyLogoBg: function (imgEl) {
    if (!imgEl) return;
    const box = imgEl.closest(".poster-img-container, .explore-collage-item");
    const src = imgEl.currentSrc || imgEl.src || "";
    if (!this._companyBgCache) this._companyBgCache = {};
    let res = src ? this._companyBgCache[src] : undefined;
    if (res === undefined) {
      res = box ? this._sampleImgAvgHex(imgEl, 30, 1, true) : null;
      if (src && res) this._companyBgCache[src] = res;
    }
    if (box && res && res !== "FALLBACK") {
      box.style.background =
        "radial-gradient(circle at 50% 45%, " +
        res +
        "66 0%, " +
        res +
        "29 100%)";
    }
    imgEl.classList.add("loaded");
  },
  makeInfRow: function (items, type) {
    const seen = new Set();
    const unique = items.filter((i) => {
      if (!i || !i.id || seen.has(i.id) || this.isBlocked(i, type))
        return false;
      seen.add(i.id);
      return true;
    });
    const html = unique
      .slice(0, this._getShowcaseLimit())
      .map((i) => this.buildCard(i, type))
      .join("");
    return html + html + html;
  },
  getExploreFilterState: function (typeOverride = null) {
    const t = typeOverride || this.exploreType;
    const keys = [
      "genre",
      "year",
      "country",
      "compNet",
      "person",
      "genre2",
      "aniTag",
      "season",
      "aniStudio",
      "aniStaff",
    ];
    const lists = {};
    keys.forEach((k) => {
      lists[`${k}List`] = this.getMultiList(k, t);
    });
    const {
      genreList,
      yearList,
      countryList,
      compNetList,
      personList,
      genre2List,
      aniTagList,
      seasonList,
      aniStudioList,
      aniStaffList,
    } = lists;
    const genreIds = genreList.map((g) => g.id).filter(Boolean);
    const toNumIds = (arr) =>
      arr.map((s) => parseInt(s.id, 10)).filter((n) => !isNaN(n));
    return {
      t,
      ...lists,
      genreIds,
      years: yearList.map((y) => y.id).filter(Boolean),
      countries: countryList
        .map((c) => (c.id === "UK" ? "GB" : c.id))
        .filter(Boolean),
      personIds: personList.map((p) => p.id).filter(Boolean),
      hasAnime: genreIds.includes("anime"),
      normalGenreIds: genreIds.filter((g) => g !== "anime"),
      genre2Ids: genre2List.map((g) => g.id).filter(Boolean),
      aniTagIds: aniTagList.map((t) => t.id).filter(Boolean),
      seasonIds: seasonList.map((s) => s.id.toUpperCase()),
      aniStudioIds: toNumIds(aniStudioList),
      aniStaffIds: toNumIds(aniStaffList),
    };
  },
  buildTmdbDiscoverParams: function (f) {
    const t = f.t || this.exploreType;
    const baseParams = {};
    if (f.hasAnime) {
      baseParams.with_genres = ["16", ...f.normalGenreIds, ...f.genre2Ids].join(
        ",",
      );
      const validCtry = f.countries.filter((c) =>
        ["JP", "CN", "KR"].includes(c),
      );
      baseParams.with_origin_country =
        validCtry.length > 0 ? validCtry.join("|") : "JP|CN|KR";
    } else {
      if (f.normalGenreIds.length > 0)
        baseParams.with_genres = f.normalGenreIds.join(",");
      if (f.countries.length > 0)
        baseParams.with_origin_country = f.countries.join("|");
      if (
        f.normalGenreIds.includes("16") &&
        !(
          f.countries.length > 0 &&
          f.countries.every((c) => ["JP", "CN", "KR"].includes(c))
        )
      ) {
        baseParams.without_keywords = "210024";
      }
    }
    const parseCn = (cnId, pArr, nArr, cArr) => {
      const p = this.parseCompNetRule(cnId);
      if (!p) return;
      if (p.type === "prov") pArr.push(...(p.ids || []));
      else if (p.type === "net") (t === "tv" ? nArr : cArr).push(p.id);
      else cArr.push(p.id);
    };
    const blockComps = [],
      blockNets = [],
      blockProvs = [];
    if (this.catBlocklist && Array.isArray(this.catBlocklist)) {
      this.catBlocklist.forEach((r) => {
        if (!r.type || r.type === "all" || r.type === t) {
          this.toRuleArr(r.compNets, r.compNet).forEach((cn) =>
            parseCn(cn, blockProvs, blockNets, blockComps),
          );
        }
      });
    }
    const dPfx = this.getTmdbDatePrefix(t);
    if (f.years.length === 1) {
      baseParams[
        t === "movie" ? "primary_release_year" : "first_air_date_year"
      ] = f.years[0];
    } else if (f.years.length > 1) {
      const numYears = f.years.map(Number).filter((n) => !isNaN(n));
      const minY = Math.min(...numYears);
      const maxY = Math.max(...numYears);
      baseParams[`${dPfx}.gte`] = `${minY}-01-01`;
      baseParams[`${dPfx}.lte`] = `${maxY}-12-31`;
    }
    if (t === "movie" && f.personIds.length > 0) {
      baseParams.with_people = f.personIds.join(",");
    }
    if (f.compNetList.length > 0) {
      const pIds = [],
        netIds = [],
        compIds = [];
      f.compNetList.forEach((item) => parseCn(item.id, pIds, netIds, compIds));
      if (pIds.length > 0) {
        baseParams.with_watch_providers = pIds.join("|");
        baseParams.watch_region = "US";
        baseParams.with_watch_monetization_types = "flatrate|free|ads";
      }
      if (netIds.length > 0) baseParams.with_networks = netIds.join(",");
      if (compIds.length > 0) baseParams.with_companies = compIds.join(",");
    }
    const uniqCsv = (arr) => [...new Set(arr)].join(",");
    if (blockComps.length > 0)
      baseParams.without_companies = uniqCsv(blockComps);
    if (blockNets.length > 0 && t === "tv")
      baseParams.without_networks = uniqCsv(blockNets);
    if (blockProvs.length > 0) {
      baseParams.without_watch_providers = uniqCsv(blockProvs);
      if (!baseParams.watch_region) baseParams.watch_region = "US";
    }
    return baseParams;
  },
  buildTmdbTypeParams: function (tType, baseParams, page) {
    const p = { ...baseParams, page };
    const dPfx = this.getTmdbDatePrefix(this.exploreType);
    const hasYearBound = Boolean(
      baseParams.primary_release_year ||
      baseParams.first_air_date_year ||
      baseParams[`${dPfx}.gte`] ||
      baseParams[`${dPfx}.lte`],
    );
    const isoDay = (d) => d.toISOString().split("T")[0];
    if (tType === "popular") p.sort_by = "popularity.desc";
    else if (tType === "trending") {
      p.sort_by = "popularity.desc";
      if (!hasYearBound) {
        const d = new Date();
        d.setMonth(d.getMonth() - 2);
        p[`${dPfx}.gte`] = isoDay(d);
      }
    } else if (tType === "top_rated") p.sort_by = "vote_count.desc";
    else if (tType === "newest") {
      p.sort_by = `${dPfx}.desc`;
      if (!hasYearBound) p[`${dPfx}.lte`] = isoDay(new Date());
    } else if (tType === "revenue") p.sort_by = "revenue.desc";
    else if (tType === "airing") {
      if (!hasYearBound) {
        const now = Date.now();
        p["air_date.gte"] = isoDay(new Date(now - 7 * 86400000));
        p["air_date.lte"] = isoDay(new Date(now + 7 * 86400000));
      }
      p.sort_by = "popularity.desc";
    }
    return p;
  },
  zipInterleave: function (arrays, idFn = (x) => x?.id) {
    const out = [],
      seen = new Set(),
      max = Math.max(...(arrays || []).map((a) => a?.length || 0), 0);
    for (let i = 0; i < max; i++) {
      for (let j = 0; j < (arrays || []).length; j++) {
        const it = arrays[j]?.[i];
        if (!it) continue;
        const k = idFn ? idFn(it) : null;
        if (k) {
          if (!seen.has(k)) {
            seen.add(k);
            out.push(it);
          }
        } else {
          out.push(it);
        }
      }
    }
    return out;
  },
  getEquivalentIds: function (id, item = null) {
    const ids = new Set();
    if (!id && !item) return ids;
    const addAni = (v) => {
      const n = String(v).replace(/^ani_/, "");
      ids.add(n);
      ids.add("ani_" + n);
      return n;
    };
    if (id) {
      const sId = String(id);
      ids.add(sId);
      if (sId.startsWith("ani_")) {
        const num = addAni(sId);
        if (this.animeCache) {
          const c = this.animeCache["ani_" + num] || this.animeCache[num];
          if (c && c.tmdbId) ids.add(String(c.tmdbId));
          if (c && c._showId) ids.add(String(c._showId));
        }
      } else {
        if (this.animeCache) {
          const c = this.animeCache[sId] || this.animeCache[`${sId}_s1`];
          if (c && c.aniId) addAni(c.aniId);
        }
      }
    }
    if (item) {
      if (item.id) ids.add(String(item.id));
      if (item.ani_id) addAni(item.ani_id);
      if (item.source_id) ids.add(String(item.source_id));
    }
    if (this.currentShow) {
      const curId = String(this.currentShow.id);
      const curAniId = this.currentShow.ani_id
        ? String(this.currentShow.ani_id)
        : null;
      let isMatch = ids.has(curId);
      if (
        !isMatch &&
        curAniId &&
        (ids.has(curAniId) || ids.has("ani_" + curAniId))
      )
        isMatch = true;
      if (isMatch) {
        ids.add(curId);
        if (curAniId) addAni(curAniId);
      }
    }
    const checkLists = [this.myList, this.watchedList];
    if (this.customLists && Array.isArray(this.customLists)) {
      this.customLists.forEach((cl) => {
        if (cl && cl.items) checkLists.push(cl.items);
      });
    }
    for (const list of checkLists) {
      if (!list) continue;
      for (const k in list) {
        const it = list[k];
        if (!it) continue;
        const itId = String(it.id);
        const itAni = it.ani_id
          ? String(it.ani_id)
          : itId.startsWith("ani_")
            ? itId.replace("ani_", "")
            : null;
        if (
          ids.has(itId) ||
          (itAni && (ids.has(itAni) || ids.has("ani_" + itAni)))
        ) {
          ids.add(itId);
          if (itAni) addAni(itAni);
        }
      }
    }
    return ids;
  },
  getSavedStatus: function (id, item = null) {
    if (!id && !item) return { inBookmark: false, inCustom: false };
    const eqIds = this.getEquivalentIds(id, item);
    const hasEq = (m) => Boolean(m && [...eqIds].some((e) => m[e]));
    return {
      inBookmark: hasEq(this.myList),
      inCustom: Boolean(
        Array.isArray(this.customLists) &&
        this.customLists.some((cl) => hasEq(cl?.items)),
      ),
    };
  },
  getSavedBtnInfo: function (id, isShowinfo = false, item = null) {
    const { inBookmark, inCustom } = this.getSavedStatus(id, item);
    const isHero = isShowinfo === "hero";
    const sz = isHero ? 20 : isShowinfo ? 15 : 12;
    const baseCls = isHero
      ? "hero-action-btn hero-bookmark-btn"
      : "bookmark-btn";
    const cls =
      baseCls +
      (inBookmark
        ? inCustom
          ? " saved saved-both"
          : " saved"
        : inCustom
          ? " in-custom"
          : "");
    const icon = inCustom
      ? CHECK_SVG(isHero ? 19 : sz, isHero ? 19 : sz, isHero ? 3.3 : 2.8)
      : inBookmark
        ? STAR_SVG(isHero ? 18 : sz)
        : PLUS_SVG(sz, sz, isHero ? 3.3 : 4);
    const color = inBookmark
      ? "#378EF0"
      : inCustom || isShowinfo || isHero
        ? "#ffffff"
        : "";
    return { icon, color, btnClass: cls, inBookmark, inCustom };
  },
  applySavedBtnState: function (btn, info, isShowinfo = false) {
    if (!btn || !info) return;
    btn.innerHTML = info.icon;
    if (isShowinfo) btn.style.color = info.color || "#ffffff";
    btn.classList.toggle("saved", !!info.inBookmark);
    btn.classList.toggle("in-custom", !!(info.inCustom && !info.inBookmark));
    btn.classList.toggle("saved-both", !!(info.inBookmark && info.inCustom));
  },
  mutateSavedItem: function (action, listTarget, item) {
    if (!item || !item.id) return;
    const eqIds = this.getEquivalentIds(item.id, item);
    const idStr = String(item.id);
    const summary = this.toCardSummary(item);
    const title = summary.title || summary.name || "Item";
    const isBookmark = listTarget === "bookmark";
    const targetList = isBookmark
      ? null
      : (this.customLists || []).find(
          (l) => String(l.id) === String(listTarget),
        );
    const listName = isBookmark
      ? "Bookmark"
      : targetList
        ? targetList.name
        : "List";
    if (isBookmark && !this.myList) this.myList = {};
    if (!isBookmark && targetList && !targetList.items) targetList.items = {};
    const map = isBookmark ? this.myList : targetList?.items;
    let isRemoving = false;
    if (map) {
      const existingKey = Array.from(eqIds).find((eid) => Boolean(map[eid]));
      isRemoving = action === "remove" || Boolean(existingKey);
      eqIds.forEach((eid) => delete map[eid]);
      if (!isRemoving) {
        summary.addedAt = Date.now();
        map[idStr] = summary;
        if (
          isBookmark &&
          summary.poster_path &&
          typeof this.applyCardPosterBg === "function"
        )
          this.applyCardPosterBg(null, summary.poster_path);
      }
      if (isBookmark) {
        this.$storeSet("mySavedList", this.myList);
      } else {
        targetList.updatedAt = Date.now();
        this.$storeSet("sh_custom_lists", this.customLists);
      }
    }
    this.syncAllCardStars(idStr, item);
    if (this.currentView === "mylist") {
      const isSameCustom =
        this.myListSub === "custom_detail" &&
        !isBookmark &&
        String(this.activeCustomListId) === String(listTarget);
      const isSameBookmark = this.myListSub === "bookmark" && isBookmark;
      if (
        isRemoving &&
        this.activePopoverShowId &&
        eqIds.has(String(this.activePopoverShowId)) &&
        (isSameBookmark || isSameCustom)
      ) {
        this.closeAddToListPopover();
      } else if (this.myListSub === "hub") {
        this.renderMyListHub();
      } else if (isSameBookmark) {
        this.openMyListSub("bookmark", null, false);
      } else if (isSameCustom) {
        this.openMyListSub("custom_detail", listTarget, false);
      }
    }
    this.showToast(
      `<span class="toast-title">${title}</span> ${isRemoving ? "removed from" : "added to"} ${listName}`,
    );
    return !isRemoving;
  },
  syncAllCardStars: function (idStr = null, item = null) {
    const eqIds = idStr ? this.getEquivalentIds(idStr, item) : null;
    const selector =
      eqIds && eqIds.size > 0
        ? Array.from(eqIds)
            .map((id) => `.poster-card[data-show-id="${id}"]`)
            .join(", ")
        : ".poster-card";
    document.querySelectorAll(selector).forEach((card) => {
      const cardId = card.getAttribute("data-show-id");
      if (!cardId) return;
      const btn = card.querySelector(".bookmark-btn");
      if (btn)
        this.applySavedBtnState(
          btn,
          this.getSavedBtnInfo(cardId, false),
          false,
        );
    });
    const siBtn = this.$g("si-bookmark-btn");
    if (
      siBtn &&
      this.currentShow &&
      (!idStr || (eqIds && eqIds.has(String(this.currentShow.id))))
    ) {
      this.applySavedBtnState(
        siBtn,
        this.getSavedBtnInfo(this.currentShow.id, true, this.currentShow),
        true,
      );
    }
    const hBtn = this.$g("hero-bookmark-btn");
    const curHero = this.heroItems && this.heroItems[this.heroIdx];
    if (hBtn && curHero) {
      const heroMatches =
        !idStr ||
        (eqIds &&
          (eqIds.has(String(curHero.id)) ||
            Array.from(this.getEquivalentIds(curHero.id, curHero)).some((eid) =>
              eqIds.has(eid),
            )));
      if (heroMatches)
        this.applySavedBtnState(
          hBtn,
          this.getSavedBtnInfo(curHero.id, "hero", curHero),
          "hero",
        );
    }
  },
  sortMediaByYear: function (list, order, dateField = null) {
    if (!list || !order) return list;
    return list.sort((a, b) => {
      const yA = dateField ? a[dateField] || "" : this.getItemYear(a);
      const yB = dateField ? b[dateField] || "" : this.getItemYear(b);
      if (!yA && !yB) return 0;
      if (!yA) return 1;
      if (!yB) return -1;
      return order === "asc" ? yA.localeCompare(yB) : yB.localeCompare(yA);
    });
  },
  toRuleArr: function (arr, val) {
    return arr && arr.length > 0
      ? arr.filter((x) => x !== "all")
      : val && val !== "all"
        ? [val]
        : [];
  },
  hasCountryOrigin: function (item, code, name, lang) {
    if (!item) return false;
    const oc = item.origin_country || [];
    const pc = item.production_countries || [];
    return (
      oc.includes(code) ||
      pc.some(
        (c) =>
          c.iso_3166_1 === code ||
          (c.name && c.name.toLowerCase() === (name || "").toLowerCase()),
      ) ||
      (lang ? item.original_language === lang : false)
    );
  },
  syncMultiInputUI: function (inp, forceOpen = false) {
    if (!inp) return;
    const box = inp.closest(".filter-multi-box");
    if (!box) return;
    const hasTags = box.querySelectorAll(".filter-tag").length > 0;
    const btn = box.querySelector(".filter-add-btn");
    const isAnimeGenre =
      inp.id === "filter-genre-input" && this._hasAnimeFilter("explore");
    if (isAnimeGenre || (hasTags && !forceOpen && !inp.value)) {
      inp.style.display = "none";
      inp.style.width = "0px";
      inp.placeholder = "";
      inp.style.minWidth = "0px";
      inp.style.padding = "0";
      if (btn) btn.style.display = isAnimeGenre ? "none" : "inline-flex";
    } else if (hasTags) {
      inp.style.display = "inline-block";
      inp.style.width = inp.value
        ? Math.max(24, Math.round(inp.value.length * 8.5) + 8) + "px"
        : "24px";
      inp.placeholder = "...";
      inp.style.minWidth = "24px";
      inp.style.padding = "0 4px";
      if (btn) btn.style.display = "none";
    }
  },
  async handleLogoError(imgEl, type, id, tvdbId, fallbackText) {
    if (!imgEl) return;
    const fanartUrl = await this.getFanartLogo(type, id, tvdbId);
    if (fanartUrl) {
      imgEl.onerror = () => {
        imgEl.outerHTML = fallbackText;
      };
      imgEl.src = fanartUrl;
    } else {
      imgEl.outerHTML = fallbackText;
    }
  },
  createTtFallback(
    fId,
    title,
    overview,
    poster,
    backdrop,
    date,
    vote,
    genres,
    country,
    extra = {},
  ) {
    return {
      id: fId,
      imdb_id: fId,
      title: title,
      name: title,
      overview: overview || "",
      poster_path: poster || null,
      backdrop_path: backdrop || null,
      release_date: date || "",
      first_air_date: date || "",
      vote_average: vote || 0,
      genres: (genres || []).map((g) => ({ id: g, name: g })),
      country: country || "US",
      spoken_languages:
        extra.Language && extra.Language !== "N/A"
          ? extra.Language.split(",").map((l) => ({
              english_name: l.trim(),
              name: l.trim(),
            }))
          : extra.language
            ? [{ english_name: extra.language, name: extra.language }]
            : [],
      is_omdb: true,
      ...extra,
    };
  },
  fetchExternalFallbacks: async function (
    query,
    isImdb = false,
    fullPlot = false,
  ) {
    const qTrim = (query || "").trim();
    const results = [];
    const mapFallback = (
      fId,
      title,
      type,
      poster,
      date,
      plot = "",
      rating = 0,
      genres = [],
      country = "US",
      extra = {},
    ) =>
      this.createTtFallback(
        fId,
        title,
        plot,
        poster,
        null,
        date,
        rating,
        genres,
        country,
        { media_type: type, year: (date || "").substring(0, 4), ...extra },
      );
    const tryJson = async (fn) => {
      try {
        return await fn();
      } catch (e) {
        return null;
      }
    };
    const getTvm = (ep) =>
      tryJson(() =>
        fetch(`https://api.tvmaze.com/${ep}`).then((r) => r.json()),
      );
    if (isImdb) {
      const omdbRes = await tryJson(() =>
        this.fetchOmdb(
          `i=${encodeURIComponent(qTrim)}${fullPlot ? "&plot=full" : ""}`,
        ),
      );
      if (
        omdbRes &&
        omdbRes.Response === "True" &&
        (fullPlot || (omdbRes.Poster && omdbRes.Poster !== "N/A"))
      ) {
        const omdbDate =
          omdbRes.Released && omdbRes.Released !== "N/A"
            ? omdbRes.Released
            : omdbRes.Year;
        const omdbGenres =
          omdbRes.Genre && omdbRes.Genre !== "N/A"
            ? omdbRes.Genre.split(", ")
            : [];
        const poster =
          omdbRes.Poster && omdbRes.Poster !== "N/A" ? omdbRes.Poster : null;
        const plot = omdbRes.Plot && omdbRes.Plot !== "N/A" ? omdbRes.Plot : "";
        const type = omdbRes.Type === "series" ? "tv" : "movie";
        const country =
          omdbRes.Country && omdbRes.Country !== "N/A"
            ? omdbRes.Country.split(", ")[0]
            : "US";
        results.push(
          mapFallback(
            omdbRes.imdbID,
            omdbRes.Title,
            type,
            poster,
            omdbDate,
            plot,
            parseFloat(omdbRes.imdbRating) || 0,
            omdbGenres,
            country,
            {
              vote_count:
                parseInt((omdbRes.imdbVotes || "").replace(/,/g, "")) || 0,
              runtime: parseInt(omdbRes.Runtime) || 0,
              Language: omdbRes.Language || "",
            },
          ),
        );
      }
      if (results.length === 0) {
        const tvmRes = await getTvm(
          `lookup/shows?imdb=${encodeURIComponent(qTrim)}`,
        );
        if (tvmRes && tvmRes.id && (fullPlot || tvmRes.image?.medium)) {
          const poster = tvmRes.image?.medium || tvmRes.image?.original || null;
          const plot = (tvmRes.summary || "").replace(/<[^>]*>/g, "");
          results.push(
            mapFallback(
              qTrim,
              tvmRes.name,
              "tv",
              poster,
              tvmRes.premiered,
              plot,
              tvmRes.rating?.average || 0,
              tvmRes.genres || [],
              tvmRes.network?.country?.code || "US",
              { language: tvmRes.language || "" },
            ),
          );
        }
      }
    } else {
      const omdbRes = await tryJson(() =>
        this.fetchOmdb(`s=${encodeURIComponent(qTrim)}`),
      );
      if (
        omdbRes &&
        omdbRes.Response === "True" &&
        Array.isArray(omdbRes.Search)
      ) {
        const seenImdb = new Set();
        omdbRes.Search.forEach((o) => {
          if (
            o.Poster &&
            o.Poster !== "N/A" &&
            o.imdbID &&
            !seenImdb.has(o.imdbID)
          ) {
            seenImdb.add(o.imdbID);
            results.push(
              mapFallback(
                o.imdbID,
                o.Title,
                o.Type === "series" ? "tv" : "movie",
                o.Poster,
                o.Year,
              ),
            );
          }
        });
      }
      if (results.length === 0) {
        const tvmRes = await getTvm(
          `search/shows?q=${encodeURIComponent(qTrim)}`,
        );
        if (Array.isArray(tvmRes)) {
          tvmRes.forEach((t) => {
            if (t.show && t.show.image?.medium) {
              results.push(
                mapFallback(
                  t.show.externals?.imdb || "tvm_" + t.show.id,
                  t.show.name,
                  "tv",
                  t.show.image.medium,
                  t.show.premiered,
                ),
              );
            }
          });
        }
      }
    }
    return results;
  },
  showSiScrollOverlay: function (show) {
    const ov = this.$g("si-scroll-overlay");
    if (!ov) return;
    if (show) {
      ov.style.display = "flex";
      ov.classList.add("active");
      clearTimeout(this._siScrollOverlaySafetyTimer);
      this._siScrollOverlaySafetyTimer = setTimeout(() => {
        this.showSiScrollOverlay(false);
      }, 2500);
    } else {
      clearTimeout(this._siScrollOverlaySafetyTimer);
      ov.classList.remove("active");
      setTimeout(() => {
        if (!ov.classList.contains("active")) ov.style.display = "none";
      }, 220);
    }
  },
  toggleFullscreen: function () {
    const el = this.$g("global-player-container");
    if (!document.fullscreenElement) {
      if (el.requestFullscreen) el.requestFullscreen();
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    } else {
      if (document.exitFullscreen) document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    }
  },
  toggleAutoNext: function (enabled) {
    this.autoNextEnabled = Boolean(enabled);
    this.$storeSet("sh_auto_next", this.autoNextEnabled);
    const chk = this.$g("w-auto-next-toggle");
    if (chk) chk.checked = this.autoNextEnabled;
  },
  setupPlayerListeners: function () {
    this.autoNextEnabled = this.$storeGet("sh_auto_next", true) !== false;
    const toNum = (v) => parseFloat(v || "0");
    const posInt = (v) => {
      const n = parseInt(v, 10);
      return n >= 1 ? n : NaN;
    };
    const PROG_TYPES = [
      "video_progress",
      "cinelite_playback_progress",
      "vidly_player_event",
      "sync_history",
    ];
    const END_EVS = [
      "ended",
      "completed",
      "complete",
      "video_ended",
      "finished",
      "end",
    ];
    const PAUSE_EVS = ["pause", "paused"];
    const IGNORE_TYPES = [
      "next_episode_available",
      "cinelite_request_addons",
      "player_title",
      "player_billable_view",
      "storage_set",
      "cursor_hide",
      "cursor_show",
      "vidrift:ui-hidden",
      "vidrift:ui-visible",
      "vidrift:providers",
    ];
    const SWITCH_EVS = [
      "cinesrc:nextepisode",
      "vidrift:episode",
      "episode_change",
    ];
    const ACTIVE_EVS = ["timeupdate", "seek", "seeked", "pause", ...PROG_TYPES];
    const MD_PFXS = ["", "t", "tv-", "m", "movie-"];
    const STR_END = ["ended", "video_ended", "complete", "oncomplete", "end"];
    window.addEventListener("message", (event) => {
      let data = event.data;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch (e) {}
      }
      if (
        data &&
        (data.event === "onReady" ||
          (data.info && (data.info.playerState === 1 || data.info === 1)))
      ) {
        const tl = this.$g("trailer-loader");
        if (tl) tl.style.display = "none";
        if (this.trailerTimer) {
          clearTimeout(this.trailerTimer);
          this.trailerTimer = null;
        }
      }
      if (
        this.currentView !== "watch" ||
        !this.watchState ||
        !this.watchState.id ||
        !data
      )
        return;
      let triggerNext = false;
      const isTvWatch = this._isTvType(this.watchState.type);
      const curIdStr = String(this.watchState.id),
        wsKey = `${this.watchState.id}_${this.watchState.season}_${this.watchState.episode}`;
      const org = event.origin || "";
      const isEmbedMaster = Boolean(
        data.source === "embedmaster_player" ||
        org.includes("embdmstrplayer.com") ||
        org.includes("embedmaster.link"),
      );
      const handleProg = (
        prog,
        dur,
        evType,
        s = this.watchState.season,
        e = this.watchState.episode,
      ) => {
        const pKey = isTvWatch
          ? `progress_${curIdStr}_s${s}_e${e}`
          : `progress_${curIdStr}`;
        const isEnded = END_EVS.includes(evType),
          isPause = PAUSE_EVS.includes(evType);
        const hasDur = !isNaN(dur) && dur > 0;
        if (
          !isNaN(prog) &&
          prog > 10 &&
          !isEnded &&
          !(hasDur && prog > dur + 30)
        ) {
          if (hasDur && dur - prog <= 15) this.removeWatchProgress(pKey);
          else this.saveWatchProgress(pKey, prog, isPause, dur);
        }
        const nearEnd =
          hasDur &&
          !isNaN(prog) &&
          prog > 0 &&
          dur - prog >= -30 &&
          dur - prog <= (isPause ? 2 : 1.5);
        if (isEnded || nearEnd) {
          this.removeWatchProgress(pKey);
          triggerNext = true;
        }
      };
      if (isEmbedMaster) {
        const emEv = String(data.event || "").toLowerCase();
        if (this.watchState._emKey !== wsKey) {
          this.watchState._emKey = wsKey;
          this.watchState._emDur = 0;
          this.watchState._emTime = 0;
        }
        if (emEv === "duration") {
          const emDur = toNum(data.info);
          if (emDur > 0) this.watchState._emDur = emDur;
        } else if (emEv === "time" || emEv === "seek") {
          const emProg = toNum(data.info);
          if (emProg > 0) this.watchState._emTime = emProg;
          handleProg(emProg, this.watchState._emDur || 0, emEv);
        } else if (emEv === "pause" || emEv === "ended") {
          handleProg(
            this.watchState._emTime || 0,
            this.watchState._emDur || 0,
            emEv,
          );
        }
      } else if (data.type === "MEDIA_DATA" && data.data) {
        let rawMd = data.data;
        if (typeof rawMd === "string") {
          try {
            rawMd = JSON.parse(rawMd);
          } catch (e) {}
        }
        let cur = null;
        if (Array.isArray(rawMd)) {
          cur = rawMd.find((m) => m && String(m.id) === curIdStr) || null;
        } else if (rawMd && typeof rawMd === "object") {
          cur =
            rawMd.id !== undefined && String(rawMd.id) === curIdStr
              ? rawMd
              : MD_PFXS.map((p) => rawMd[p + curIdStr]).find(Boolean) ||
                Object.values(rawMd).find(
                  (m) =>
                    m && typeof m === "object" && String(m.id) === curIdStr,
                ) ||
                null;
        }
        if (cur) {
          const isTv = cur.type ? this._isTvType(cur.type) : isTvWatch;
          const sp = (
            isTv && cur.show_progress
              ? cur.show_progress[
                  "s" + this.watchState.season + "e" + this.watchState.episode
                ]
              : cur
          )?.progress;
          const mdProg = toNum(sp?.watched ?? cur.progress?.watched);
          const mdDur = toNum(sp?.duration ?? cur.progress?.duration);
          const mdNow = Date.now();
          if (
            (!isNaN(mdDur) &&
              mdDur > 0 &&
              !isNaN(mdProg) &&
              mdDur - mdProg <= 15) ||
            mdNow - (this._lastMediaDataTick || 0) >= 1000
          ) {
            this._lastMediaDataTick = mdNow;
            handleProg(mdProg, mdDur, "");
          }
        }
      } else if (typeof data === "object" && data !== null) {
        const outerType = String(data.type || "").toLowerCase();
        const outerEv = String(data.event || "").toLowerCase();
        if (outerEv === "status" || IGNORE_TYPES.includes(outerType)) return;
        let d =
          data.data !== undefined && data.data !== null
            ? data.data
            : data.payload && typeof data.payload === "object"
              ? data.payload
              : data.event && typeof data.event === "object"
                ? data.event
                : null;
        if (typeof d === "string") {
          try {
            d = JSON.parse(d);
          } catch (e) {}
        }
        if (!d || typeof d !== "object") d = data;
        const pInfo = d.player_info || {};
        let rawEv =
          d.event ||
          d.action ||
          (outerType === "player_event" ? "" : data.event || data.type) ||
          data.name ||
          data.action ||
          d.player_status ||
          "";
        let evType = rawEv.toString().toLowerCase();
        if (d.completed === true) evType = "completed";
        if (evType === "episodes-open") return;
        const validTs =
          d.timestamp !== undefined &&
          d.timestamp !== null &&
          !isNaN(Number(d.timestamp)) &&
          Number(d.timestamp) >= 0 &&
          Number(d.timestamp) < 1e9
            ? d.timestamp
            : undefined;
        const rawProg =
          d.currentTime ??
          d.player_progress ??
          d.time ??
          validTs ??
          d.position ??
          d.current ??
          d.watched ??
          d.progress?.watched ??
          data.currentTime ??
          data.time;
        const rawDur =
          d.duration ??
          d.player_duration ??
          d.totalTime ??
          d.total ??
          d.progress?.duration ??
          data.duration ??
          data.totalTime;
        let prog = typeof rawProg === "number" ? rawProg : toNum(rawProg);
        let dur = typeof rawDur === "number" ? rawDur : toNum(rawDur);
        if (dur > 10000 && prog > 10000) {
          prog /= 1000;
          dur /= 1000;
        }
        if (this.watchState._lastDurKey !== wsKey) {
          this.watchState._lastDurKey = wsKey;
          this.watchState._lastDur = 0;
        }
        if (dur > 0) this.watchState._lastDur = dur;
        else if (this.watchState._lastDur > 0) dur = this.watchState._lastDur;
        const msgId =
          d.tmdbId ??
          d.mediaId ??
          d.media_id ??
          d.tmdb_id ??
          d.id ??
          data.tmdbId ??
          data.mediaId;
        const msgIdStr =
          msgId !== undefined && msgId !== null && msgId !== ""
            ? String(msgId)
            : "";
        const rawCurId = curIdStr.replace(/^ani_/, "");
        const idMatches =
          !msgIdStr ||
          msgIdStr === curIdStr ||
          msgIdStr === rawCurId ||
          Boolean(
            this.watchState.aniId && msgIdStr === String(this.watchState.aniId),
          ) ||
          Boolean(
            this.watchState.malId && msgIdStr === String(this.watchState.malId),
          );
        const isSwitchEv =
          outerType.endsWith(":episode") ||
          outerType.endsWith(":nextepisode") ||
          SWITCH_EVS.includes(evType);
        const isActivePlayEv =
          isSwitchEv ||
          evType === "play" ||
          outerType === "vidrift:unpaused" ||
          ((ACTIVE_EVS.includes(evType) ||
            PROG_TYPES.includes(outerType) ||
            outerType.endsWith(":progress") ||
            evType.endsWith(":progress")) &&
            prog > 0);
        const isAnimeMsg = Boolean(
          this.watchState.isAnime ||
          String(
            d.mediaType || d.media_type || data.mediaType || "",
          ).toLowerCase() === "anime",
        );
        let effS = posInt(
          d.season ??
            d.seasonNumber ??
            d.season_number ??
            pInfo.season ??
            data.season,
        );
        let effE = posInt(
          d.episode ??
            d.episodeNumber ??
            d.episode_number ??
            pInfo.episode ??
            data.episode,
        );
        let aniEpArg = null;
        if (isAnimeMsg && isNaN(effS) && effE > 0) {
          effS = parseInt(this.watchState.season, 10) || 1;
          aniEpArg = effE;
          if (
            this.watchState.animeEp &&
            this.watchState.episode &&
            Number(this.watchState.animeEp) !== Number(this.watchState.episode)
          ) {
            effE = Math.max(
              1,
              effE -
                parseInt(this.watchState.animeEp, 10) +
                parseInt(this.watchState.episode, 10),
            );
          }
        }
        if (
          isTvWatch &&
          idMatches &&
          effS > 0 &&
          effE > 0 &&
          (effS !== parseInt(this.watchState.season, 10) ||
            effE !== parseInt(this.watchState.episode, 10)) &&
          isActivePlayEv &&
          Date.now() - (this._lastWatchOpenTime || 0) >= 1500 &&
          typeof this.syncWatchEpisodeFromIframe === "function"
        ) {
          this.syncWatchEpisodeFromIframe(effS, effE, aniEpArg);
        }
        if (isSwitchEv && (isNaN(prog) || prog <= 0)) return;
        handleProg(
          prog,
          dur,
          evType,
          effS > 0 && idMatches ? effS : this.watchState.season,
          effE > 0 && idMatches ? effE : this.watchState.episode,
        );
      } else if (typeof data === "string") {
        if (STR_END.includes(data.toLowerCase())) triggerNext = true;
      }
      if (
        triggerNext &&
        this.autoNextEnabled !== false &&
        isTvWatch &&
        this.watchState.epCount > 0
      ) {
        const now = Date.now();
        if (now - (this.lastAutoNextTime || 0) < 5000) return;
        this.autoNextTriggered = true;
        this.lastAutoNextTime = now;
        const mainFrame = this.$g("main-iframe");
        if (mainFrame) {
          mainFrame.src = "about:blank";
        }
        this.watchNextPrev(1);
      }
    });
  },
  applyNavPosition: function () {
    const isPort = window.matchMedia("(orientation: portrait)").matches;
    const isRot = this.lastPort !== null && this.lastPort !== isPort;
    this.lastPort = isPort;
    const saved = this.$storeGet(
      isPort ? "sh_nav_pos_portrait" : "sh_nav_pos_landscape",
      null,
    );
    const pos = saved || (isPort ? "top-mid" : "top-right");
    this.setNavPosition(pos, false, isRot ? "fade" : false);
  },
  setupMinNavIdle: function () {
    const trigger = () => this.resetMinNavTimer();
    [
      "touchstart",
      "touchmove",
      "touchend",
      "click",
      "mousemove",
      "mousedown",
      "keydown",
      "scroll",
      "resize",
      "orientationchange",
    ].forEach((evt) => {
      window.addEventListener(evt, trigger, { passive: true });
    });
  },
  collapseSideNav: function () {
    const nav = document.querySelector(".glass-nav");
    if (!nav) return;
    if (
      nav.classList.contains("pos-mid-left") ||
      nav.classList.contains("pos-mid-right")
    ) {
      if (
        !nav.classList.contains("is-minimized") &&
        !nav.classList.contains("nav-collapsing")
      ) {
        nav.classList.add("nav-collapsing");
        setTimeout(() => {
          nav.classList.remove("nav-collapsing");
          nav.classList.add("is-minimized");
          nav.classList.remove("is-idle-hidden");
          const isLeft = nav.classList.contains("pos-mid-left");
          const btn = this.$g("nav-min-btn");
          if (btn) btn.innerHTML = isLeft ? "&#9654;" : "&#9664;";
          this.resetMinNavTimer();
        }, 180);
      }
    }
  },
  setupNavDrag: function () {
    const nav = document.querySelector(".glass-nav");
    if (!nav) return;
    let timer = null,
      startX = 0,
      startY = 0,
      currentX = 0,
      currentY = 0,
      isDragging = false,
      justDragged = false,
      currentNearestZone = null,
      startPos = null,
      dragZones = [];
    let touchPoint = this.$g("nav-touch-point");
    if (!touchPoint) {
      touchPoint = document.createElement("div");
      touchPoint.id = "nav-touch-point";
      touchPoint.className = "nav-touch-point";
      document.body.appendChild(touchPoint);
    }
    nav.addEventListener("contextmenu", (e) => e.preventDefault());
    nav.addEventListener("selectstart", (e) => e.preventDefault());
    nav.addEventListener(
      "click",
      (e) => {
        if (justDragged) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (nav.classList.contains("is-minimized")) {
          app.restoreNav();
        }
      },
      true,
    );
    const clearSel = () => {
      if (window.getSelection) window.getSelection().removeAllRanges();
    };
    const setSel = (v) => {
      document.body.style.userSelect = v;
      document.body.style.webkitUserSelect = v;
    };
    const moveDot = (x, y) => {
      touchPoint.style.left = `${x}px`;
      touchPoint.style.top = `${y}px`;
    };
    const getDropZones = () => {
      const isPort = window.matchMedia("(orientation: portrait)").matches;
      const w = window.innerWidth,
        h = window.innerHeight;
      const base = [
        { id: "top-mid", x: w * 0.5, y: isPort ? 35 : 30 },
        { id: "bottom-mid", x: w * 0.5, y: isPort ? h - 32 : h - 30 },
        { id: "mid-left", x: 25, y: h * 0.5 },
        { id: "mid-right", x: w - 25, y: h * 0.5 },
      ];
      let list = isPort
        ? base
        : [
            { id: "top-left", x: 100, y: 30 },
            base[0],
            { id: "top-right", x: w - 100, y: 30 },
            { id: "bottom-left", x: 100, y: h - 30 },
            base[1],
            { id: "bottom-right", x: w - 100, y: h - 30 },
            base[2],
            base[3],
          ];
      if (nav.classList.contains("pos-mid-left"))
        list = list.filter((z) => z.id !== "mid-left");
      else if (nav.classList.contains("pos-mid-right"))
        list = list.filter((z) => z.id !== "mid-right");
      return list;
    };
    const renderOverlay = () => {
      let overlay = this.$g("nav-drop-overlay");
      if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "nav-drop-overlay";
        overlay.className = "nav-drop-overlay";
        document.body.appendChild(overlay);
      }
      const zones = dragZones.length ? dragZones : getDropZones();
      const midX =
          "left:50%;transform:translateX(-50%);width:200px;height:44px;",
        sideSz = "width:180px;height:44px;",
        midY = "top:50%;transform:translateY(-50%);width:34px;height:65px;";
      const zoneStyles = {
        "top-mid": `top:10px;${midX}`,
        "top-left": `top:10px;left:15px;${sideSz}`,
        "top-right": `top:10px;right:15px;${sideSz}`,
        "bottom-mid": `bottom:10px;${midX}`,
        "bottom-left": `bottom:10px;left:15px;${sideSz}`,
        "bottom-right": `bottom:10px;right:15px;${sideSz}`,
        "mid-left": `${midY}left:0;border-radius:0 12px 12px 0;border-left:none;`,
        "mid-right": `${midY}right:0;border-radius:12px 0 0 12px;border-right:none;`,
      };
      overlay.innerHTML = zones
        .map(
          (z) =>
            `<div class="nav-drop-zone" id="dz-${z.id}" style="${zoneStyles[z.id] || ""}"></div>`,
        )
        .join("");
      overlay.classList.add("active");
    };
    const hideOverlay = () => {
      const overlay = this.$g("nav-drop-overlay");
      if (overlay) overlay.classList.remove("active");
    };
    const onStart = (cx, cy) => {
      startX = cx;
      startY = cy;
      clearTimeout(timer);
      timer = setTimeout(() => {
        isDragging = true;
        justDragged = true;
        clearSel();
        setSel("none");
        if (navigator.vibrate) navigator.vibrate(40);
        startPos =
          Array.from(nav.classList)
            .find((c) => c.startsWith("pos-"))
            ?.slice(4) || null;
        currentNearestZone = startPos;
        dragZones = getDropZones();
        renderOverlay();
        moveDot(startX, startY);
        touchPoint.classList.add("active");
        nav.classList.add("is-dragging");
      }, 280);
    };
    const onMove = (cx, cy, e) => {
      currentX = cx;
      currentY = cy;
      if (!isDragging) {
        if (Math.hypot(currentX - startX, currentY - startY) > 8)
          clearTimeout(timer);
        return;
      }
      clearSel();
      if (e && e.cancelable) e.preventDefault();
      moveDot(currentX, currentY);
      const zones = dragZones.length ? dragZones : getDropZones();
      let closest = null,
        minDist = Infinity;
      zones.forEach((z) => {
        const d = Math.hypot(currentX - z.x, currentY - z.y);
        if (d < minDist) {
          minDist = d;
          closest = z;
        }
      });
      currentNearestZone = closest && minDist < 180 ? closest.id : startPos;
      document
        .querySelectorAll(".nav-drop-zone")
        .forEach((el) => el.classList.remove("active-target"));
      if (currentNearestZone) {
        const el = this.$g(`dz-${currentNearestZone}`);
        if (el) el.classList.add("active-target");
      }
    };
    const onEnd = () => {
      clearTimeout(timer);
      if (!isDragging) return;
      isDragging = false;
      setSel("");
      clearSel();
      touchPoint.classList.remove("active");
      hideOverlay();
      nav.classList.remove("is-dragging");
      if (currentNearestZone && currentNearestZone !== startPos) {
        app.setNavPosition(currentNearestZone, true, "slide");
        setTimeout(() => {
          justDragged = false;
        }, 200);
      } else {
        justDragged = false;
        if (
          nav.classList.contains("is-minimized") &&
          Math.hypot(currentX - startX, currentY - startY) < 12
        )
          app.restoreNav();
      }
    };
    nav.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length === 1)
          onStart(e.touches[0].clientX, e.touches[0].clientY);
      },
      { passive: true },
    );
    window.addEventListener(
      "touchmove",
      (e) => {
        if (e.touches.length)
          onMove(e.touches[0].clientX, e.touches[0].clientY, e);
      },
      { passive: false },
    );
    window.addEventListener("touchend", onEnd, { passive: true });
    window.addEventListener("touchcancel", onEnd, { passive: true });
    nav.addEventListener("mousedown", (e) => {
      if (e.button === 0) onStart(e.clientX, e.clientY);
    });
    window.addEventListener("mousemove", (e) =>
      onMove(e.clientX, e.clientY, e),
    );
    window.addEventListener("mouseup", onEnd);
  },
};
window.app = app;
