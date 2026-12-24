var app = window.app || {};
Object.assign(app, {
  exploreType: "movie",
  lastExploreType: "movie",
  explorePage: 1,
  exploreLoading: false,
  currentShow: null,
  watchState: {
    id: null,
    type: null,
    season: 1,
    episode: 1,
    epCount: 0,
    isAnime: false,
    aniId: null,
    malId: null,
    animeFormat: null,
  },
  blockWatchOnBack: false,
  exploreFilterExpanded: false,
  exploreEntitySearchOpen: false,
  exploreEntitySearchQuery: "",
  exploreEntitySearchTimer: null,
  personSearchOpen: false,
  personSearchQuery: "",
  personSearchTimer: null,
  sourceSearchOpen: false,
  sourceSearchQuery: "",
  sourceSearchTimer: null,
  scrollDownOnReturnToShowinfo: false,
  movieMediaState: { active: false, items: [], page: 0, id: null },
  showSeasons: {},
  currentEpisodes: [],
  currentOmdbEpisodes: {},
  explorePrefs: { movie: {}, tv: {}, person: {}, company: {} },
  exploreRandomActive: false,
  exploreRandomPool: [],
  exploreRandomAniPool: [],
  exploreRandomPersonList: null,
  closeTrailer(e = null, fromPopState = false) {
    this.toggleAppModal("trailer", false, e, fromPopState);
  },
  _syncExploreHeaderUI(type) {
    const titleMap = {
      movie: "Movies",
      tv: "Shows",
      company: "Companies",
      person: "People",
    };
    const title = titleMap[type] || "Movies";
    const tEl = this.$g("explore-title");
    if (tEl) tEl.innerText = title;
    ["tv", "movie", "company", "person"].forEach((k) => {
      const sw = this.$g("explore-switch-" + k);
      if (sw) {
        sw.style.display = "";
        sw.classList.toggle("active", k === type);
      }
    });
    return title;
  },
  selectExploreCategory(
    type,
    pushState = true,
    restoreScroll = false,
    replaceState = false,
  ) {
    const viewMap = {
      movie: "movies",
      tv: "shows",
      company: "companies",
      person: "people",
    };
    const viewId = viewMap[type] || "movies";
    this.setActiveView("explore", viewId);
    const isSameType = this.exploreType === type;
    if (!isSameType) this.resetExploreRandom();
    this.exploreType = type;
    this.$g("explore-hub").style.display = "none";
    const ehHeader = this.$g("explore-hub-header");
    if (ehHeader) ehHeader.style.display = "none";
    this.$g("explore-catalog").style.display = "block";
    const title = this._syncExploreHeaderUI(type);
    this.syncHistoryUrl(
      { view: viewId },
      title,
      `?view=${viewId}`,
      pushState,
      replaceState,
    );
    this.currentView = viewId;
    this.updateBackBtn(this.currentView);
    const grid = this.$g("explore-grid");
    const hasCards = Boolean(grid && grid.children && grid.children.length > 0);
    if (this.returnFromShowinfoToExplore) {
      this.returnFromShowinfoToExplore = false;
    } else {
      this.exploreFilterExpanded = false;
      if (!restoreScroll || !isSameType || !hasCards) {
        this.exploreEntitySearchOpen = false;
        this.exploreEntitySearchQuery = "";
        const esInp = this.$g("explore-entity-search-input");
        if (esInp) esInp.value = "";
      }
    }
    this.updateExploreFilterToggleUI();
    if (restoreScroll && isSameType && hasCards) {
      this.exploreLoading = false;
      const targetY =
        (this.exploreScrollPos && this.exploreScrollPos[type]) || 0;
      this.restoreScroll(targetY);
      return;
    }
    window.scrollTo(0, 0);
    this.resetExplore(true);
  },
  showExploreHub(pushState = false) {
    this.resetExploreRandom();
    this.$g("explore-hub").style.display = "grid";
    const ehHeader = this.$g("explore-hub-header");
    if (ehHeader) ehHeader.style.display = "block";
    this.$g("explore-catalog").style.display = "none";
    this.syncHistoryUrl(
      { view: "explore" },
      "Explore",
      "?view=explore",
      pushState,
    );
    this.currentView = "explore";
    this.updateBackBtn("explore");
    this.populateExploreHubPosters();
  },
  _ensureExploreCollageIdxMap() {
    if (!this.exploreCollageIdxMap) {
      const savedIdx = this.$storeGet("str_c_explore_collage_idx", null);
      this.exploreCollageIdxMap =
        savedIdx && savedIdx.idxMap
          ? savedIdx.idxMap
          : { movie: 0, tv: 0, company: 0, person: 0 };
    }
    return this.exploreCollageIdxMap;
  },
  advanceExploreCollageSets() {
    if (!this.exploreSets) return;
    const idxMap = this._ensureExploreCollageIdxMap();
    ["movie", "tv", "company", "person"].forEach((k) => {
      const catSets = this.exploreSets[k];
      if (catSets && catSets.length > 1)
        idxMap[k] = ((idxMap[k] || 0) + 1) % catSets.length;
    });
    this.$storeSet("str_c_explore_collage_idx", { idxMap });
    this.$clear([
      "explore-movies-collage",
      "explore-series-collage",
      "explore-companies-collage",
      "explore-people-collage",
    ]);
  },
  async populateExploreHubPosters() {
    const mCol = this.$g("explore-movies-collage");
    const sCol = this.$g("explore-series-collage");
    const cCol = this.$g("explore-companies-collage");
    const pCol = this.$g("explore-people-collage");
    if (!mCol || !sCol || !cCol || !pCol) return;
    if (
      mCol.children.length > 0 &&
      sCol.children.length > 0 &&
      cCol.children.length > 0 &&
      pCol.children.length > 0
    ) {
      return;
    }
    const makeGrid = (urls, isComp = false) =>
      '<div class="explore-collage-grid">' +
      urls
        .map(
          (u) =>
            '<div class="explore-collage-item"><img src="' +
            u +
            '" class="explore-collage-img" alt=""' +
            (isComp
              ? ' crossorigin="anonymous" onload="app.applyCompanyLogoBg(this)"'
              : "") +
            "></div>",
        )
        .join("") +
      "</div>";
    const revealExploreSet = () => {
      const cols = [mCol, sCol, cCol, pCol];
      const imgs = cols.flatMap((col) =>
        Array.from(col.querySelectorAll(".explore-collage-img")),
      );
      if (imgs.length === 0) return;
      const waits = imgs.map(
        (img) =>
          new Promise((res) => {
            if (img.complete) return res();
            img.addEventListener("load", res, { once: true });
            img.addEventListener("error", res, { once: true });
          }),
      );
      Promise.race([
        Promise.all(waits),
        new Promise((res) => setTimeout(res, 4000)),
      ]).then(() => {
        requestAnimationFrame(() =>
          imgs.forEach((img) => img.classList.add("loaded")),
        );
      });
    };
    if (!this.exploreSets)
      this.exploreSets =
        this.$storeGet("str_c_exploresets_v9", null) ||
        this.$sessGet("str_c_exploresets_v9", null);
    const idxMap = this._ensureExploreCollageIdxMap();
    const slots = [
      [mCol, "movie", false],
      [sCol, "tv", false],
      [cCol, "company", true],
      [pCol, "person", false],
    ];
    if (slots.every(([, k]) => this.exploreSets?.[k]?.length > 0)) {
      const getIdx = (k) => (idxMap[k] || 0) % this.exploreSets[k].length;
      slots.forEach(([col, k, isComp]) => {
        if (col.children.length === 0)
          col.innerHTML = makeGrid(this.exploreSets[k][getIdx(k)], isComp);
      });
      revealExploreSet();
      return;
    }
    try {
      const [m1, s1, wp] = await Promise.all([
        this.api("/trending/movie/day", { page: 1 }).catch(() => ({
          results: [],
        })),
        this.api("/trending/tv/day", { page: 1 }).catch(() => ({
          results: [],
        })),
        Promise.all(
          this._PLAT_NET_IDS
            .slice(0, 12)
            .map((nid) => this.api("/network/" + nid, {}).catch(() => null)),
        ),
      ]);
      const mItems = (m1.results || [])
        .filter((i) => i.poster_path && !this.isBlocked(i, "movie"))
        .slice(0, 12);
      const sItems = (s1.results || [])
        .filter((i) => i.poster_path && !this.isBlocked(i, "tv"))
        .slice(0, 12);
      const usedPersonIds = new Set();
      const pTargets = [
        ...mItems.slice(0, 4).map((m) => "/movie/" + m.id + "/credits"),
        ...sItems.slice(0, 4).map((s) => "/tv/" + s.id + "/credits"),
      ];
      const pCreds = await Promise.all(
        pTargets.map((ep) => this.api(ep, {}).catch(() => null)),
      );
      const pBuckets = (pCreds || []).map((cr) =>
        (cr?.cast || [])
          .filter((p) => p && p.id && p.profile_path && !p.adult)
          .slice(0, 4),
      );
      const mixedPeople = this.zipInterleave(pBuckets);
      const actors = [];
      for (let i = 0; i < mixedPeople.length && actors.length < 12; i++) {
        const p = mixedPeople[i];
        if (p && p.profile_path && !usedPersonIds.has(p.id)) {
          usedPersonIds.add(p.id);
          actors.push(IMG_BASE + "w185" + p.profile_path);
        }
      }
      const personUrls = actors.slice(0, 12);
      const seenLogos = new Set();
      const companyUrls = [];
      (wp || []).forEach((p) => {
        const path = p && p.logo_path;
        if (path && companyUrls.length < 12 && !seenLogos.has(path)) {
          seenLogos.add(path);
          companyUrls.push(IMG_BASE + "w185" + path);
        }
      });
      const chunkList = (urls) => {
        const unique = [...new Set((urls || []).filter(Boolean))];
        let sets = [];
        for (let i = 0; i < unique.length; i += 4) {
          const chunk = unique.slice(i, i + 4);
          if (chunk.length >= 4) sets.push(chunk);
        }
        return sets;
      };
      this.exploreSets = {
        movie: chunkList(
          mItems.map((it) => IMG_BASE + "w154" + it.poster_path),
        ),
        tv: chunkList(sItems.map((it) => IMG_BASE + "w154" + it.poster_path)),
        company: chunkList(companyUrls),
        person: chunkList(personUrls),
      };
      this.$storeSet("str_c_exploresets_v9", this.exploreSets);
      slots.forEach(([col, k, isComp]) => {
        if (this.exploreSets[k].length > 0)
          col.innerHTML = makeGrid(this.exploreSets[k][0], isComp);
      });
      revealExploreSet();
    } catch (e) {}
  },
  homeLoaded: false,
  dominoTimer: null,
  dominoSteps: [
    {
      id: "row-trend-movies",
      type: "movie",
      ep: "/trending/movie/day",
      params: {},
      delayAfter: 60000,
    },
    {
      id: "row-trend-series",
      type: "tv",
      ep: "/trending/tv/day",
      params: {},
      delayAfter: 60000,
    },
    {
      id: "row-top-movies",
      type: "movie",
      ep: "/discover/movie",
      params: { sort_by: "revenue.desc" },
      delayAfter: 60000,
    },
    {
      id: "row-top-series",
      type: "tv",
      ep: "/discover/tv",
      params: { sort_by: "vote_count.desc" },
      delayAfter: 120000,
    },
  ],
  yearSortOrder: "desc",
  exploreScrollPos: { movie: 0, tv: 0, person: 0, company: 0 },
  heroItems: [],
  heroIdx: 0,
  heroTimer: null,
  heroSourceItems: null,
  heroDominoTimer: null,
  _EXPLORE_SHUFFLE_MS: 60 * 60 * 1000,
  _getExploreShuffleBucket: function () {
    return Math.floor(Date.now() / this._EXPLORE_SHUFFLE_MS);
  },
  _makeExploreShuffleRand: function (salt = 0) {
    let seed =
      ((this._getExploreShuffleBucket() * 2654435761) ^ (salt * 2246822519)) >>>
      0;
    return () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  },
  _loadExploreDefaultShuffleTag: function (
    type,
    isYearSortActive,
    isRandMode,
    hasNarrow,
  ) {
    return type === "all" && !isYearSortActive && !isRandMode && !hasNarrow
      ? "|sb" + this._getExploreShuffleBucket()
      : "";
  },
  _PLAT_NET_IDS: [
    "213",
    "1024",
    "2739",
    "2552",
    "453",
    "6703",
    "3186",
    "4330",
    "3353",
    "1112",
    "318",
    "67",
    "4353",
    "6219",
    "4883",
    "2542",
    "2700",
    "2697",
    "2707",
    "4692",
    "3626",
    "3343",
    "3039",
    "3475",
    "1081",
  ],
  _hasHeroLogo: function (it) {
    return Boolean(
      it &&
      it.id &&
      (it.logo_path || it.fanart_logo) &&
      !this.isBlocked(it, it.media_type || (it.name ? "tv" : "movie")),
    );
  },
  _cleanAniDesc: function (s) {
    return String(s || "")
      .replace(/<[^>]*>/g, "")
      .replace(
        /\s*[\(\[]?\s*\b(?:Source\s*:|Written by\b)[^\)\n\r\]]+[\)\]]?\s*/gi,
        "\n",
      )
      .replace(/\n\s*\n\s*\n+/g, "\n\n")
      .trim();
  },
  _findTmdbByImdb: async function (imdbId, preferTv = false, key = null) {
    const fRes = await this.api(
      `/find/${imdbId}`,
      { external_source: "imdb_id" },
      key,
    );
    if (!fRes || fRes._apiError) return fRes && fRes._apiError ? fRes : null;
    const m = fRes.movie_results?.[0];
    const t = fRes.tv_results?.[0];
    return (preferTv ? t || m : m || t) || null;
  },
  _getShowAniId: function (showData, seasonNum = 1) {
    if (!showData) return null;
    const sKey = `${showData.id}_s${seasonNum}`;
    return (
      showData.ani_id ||
      this.animeCache?.[sKey]?.aniId ||
      this.currentAnimeInfo?.aniId ||
      this.animeCache?.[String(showData.id)]?.aniId ||
      this.animeCache?.[`${showData.id}_s1`]?.aniId ||
      null
    );
  },
  _preloadGridTopImgs: function (grid, count = 4) {
    const imgs = grid
      ? Array.from(grid.querySelectorAll("img")).slice(0, count)
      : [];
    return Promise.all(imgs.map((img) => this.preloadImgUrl(img.src, 450)));
  },
  _getWatchHybridList: function (validSeasons, animeInfo) {
    return this.watchState.isAnime &&
      validSeasons.length > 1 &&
      animeInfo?.sequelChain?.length > validSeasons.length
      ? this.buildHybridSeasonList(
          validSeasons,
          animeInfo.sequelChain,
          this.currentShow,
        )
      : null;
  },
  heroDominoSteps: [
    { slot: 0, type: "movie", delayAfter: 30000 },
    { slot: 1, type: "tv", delayAfter: 30000 },
    { slot: 2, type: "movie", delayAfter: 30000 },
    { slot: 3, type: "tv", delayAfter: 30000 },
    { slot: 4, type: "movie", delayAfter: 30000 },
    { slot: 5, type: "tv", delayAfter: 120000 },
  ],
  filterKeys: [
    "genre",
    "genre2",
    "aniTag",
    "season",
    "year",
    "country",
    "compNet",
    "person",
    "aniStudio",
    "aniStaff",
    "exp-role",
  ],
  updateBackBtn(v) {
    const b = this.$g("global-back-btn");
    if (!b) return;
    b.style.display = "";
    const hideBack =
      v === "home" ||
      v === "explore" ||
      (v === "search" && !this.similarSearch) ||
      (v === "mylist" && (!this.myListSub || this.myListSub === "hub"));
    b.classList.toggle("nav-back-hidden", hideBack);
    const nav = document.querySelector(".glass-nav");
    if (nav) nav.classList.toggle("has-back-btn", !hideBack);
  },
  updatePlayerDropdown: function (selectedType, selectedIndex) {
    const typeSel = this.$g("w-player-type-sel");
    const numSel = this.$g("w-server-num-sel");
    if (!numSel) return;
    const isAni = Boolean(this.watchState && this.watchState.isAnime);
    let sType = selectedType;
    if (isAni) {
      const currentVariant =
        selectedType || this.$storeGet("preferredAnimeVariant", "sub") || "sub";
      sType = currentVariant === "dub" ? "dub" : "sub";
      if (typeSel) {
        typeSel.style.display = "";
        typeSel.innerHTML =
          '<option value="sub">Sub</option><option value="dub">Dub</option>';
        typeSel.value = sType;
      }
    } else {
      if (typeSel) typeSel.style.display = "none";
      sType = "embed";
    }
    const serverGroup = isAni
      ? animeServers[sType] || animeServers.sub
      : embedServers;
    const disabledGroup =
      (this.disabledServers && this.disabledServers[sType]) || [];
    let opts = "";
    Object.keys(serverGroup).forEach((i) => {
      if (disabledGroup.includes(String(i))) return;
      const pName =
        serverGroup[i] && serverGroup[i].name
          ? serverGroup[i].name
          : `Player ${i}`;
      opts += `<option value="${i}">${pName}</option>`;
    });
    const curWatchType = (this.watchState && this.watchState.type) || "movie";
    (this.customServers || [])
      .filter(
        (s) =>
          s.category === sType &&
          (!s.mediaType ||
            s.mediaType === "all" ||
            s.mediaType === curWatchType),
      )
      .forEach((cs) => {
        opts += `<option value="${cs.id}">${cs.name}</option>`;
      });
    numSel.innerHTML = opts || '<option value="1">No players enabled</option>';
    const prefKey = isAni
      ? sType === "dub"
        ? "preferredAnimeDubPlayer"
        : "preferredAnimePlayer"
      : "preferredPlayer";
    numSel.value = selectedIndex || this.$storeGet(prefKey, "1") || "1";
  },
  playerGoBack: function () {
    if (document.fullscreenElement) return;
    this.resetPlayerIframe();
    const showId =
      this.watchState.id || (this.currentShow && this.currentShow.id);
    const showType =
      this.watchState.type ||
      (this.currentShow &&
        (this.currentShow.media_type || this.currentShow.type)) ||
      "tv";
    this.blockWatchOnBack = true;
    const isTv = Boolean(
      showType === "tv" ||
      (this.currentShow &&
        (this.currentShow.media_type === "tv" ||
          this.currentShow.type === "tv")),
    );
    this.scrollDownOnReturnToShowinfo = isTv;
    this.scrollOverlayOnReturnToShowinfo = isTv;
    if (isTv) this.showSiScrollOverlay(true);
    if (showId) {
      this.openShowinfo(showId, showType, false, true, isTv, isTv);
    } else {
      this.showSiScrollOverlay(false);
      this.navigate("home", false, true);
    }
  },
  toggleWatched: function (item) {
    if (!item || !item.id) return false;
    const eqIds = this.getEquivalentIds(item.id, item);
    const idStr = String(item.id);
    if (!this.watchedList) this.watchedList = {};
    const existingKey = Array.from(eqIds).find((eid) =>
      Boolean(this.watchedList[eid]),
    );
    eqIds.forEach((eid) => delete this.watchedList[eid]);
    const isW = !existingKey;
    if (isW) {
      const summary = this.toCardSummary(item);
      summary.addedAt = Date.now();
      this.watchedList[idStr] = summary;
      if (item.poster_path && typeof this.applyCardPosterBg === "function")
        this.applyCardPosterBg(null, item.poster_path);
    }
    this.$storeSet("sh_watched_list", this.watchedList);
    const selector = Array.from(eqIds)
      .map((id) => `.poster-card[data-show-id="${id}"]`)
      .join(", ");
    const cards = document.querySelectorAll(selector);
    cards.forEach((card) => {
      const imgContainer = card.querySelector(".poster-img-container");
      if (!imgContainer) return;
      const existingBadge = imgContainer.querySelector(".watched-badge");
      if (isW) {
        if (!existingBadge) {
          const badge = document.createElement("div");
          badge.className = "watched-badge";
          badge.title = "Watched";
          badge.innerHTML = EYE_SVG(13, 13);
          imgContainer.appendChild(badge);
        }
      } else {
        if (existingBadge) existingBadge.remove();
      }
    });
    if (this.currentView === "markedaswatched") this.loadMarkedAsWatch();
    return isW;
  },
  _dropHeroAt: function (idx, nextSeed = idx) {
    if (!this.heroItems || idx < 0 || idx >= this.heroItems.length) return;
    this.heroItems.splice(idx, 1);
    if (this.heroItems.length > 0) {
      const nextIdx = nextSeed % this.heroItems.length;
      this._renderHeroDots(nextIdx);
      this.setHero(nextIdx);
    } else {
      this._renderHeroDots(-1);
    }
  },
  setHero: function (idx) {
    if (!this.heroItems || idx < 0 || idx >= this.heroItems.length) return;
    clearTimeout(this.heroTimer);
    this.heroTimer = null;
    const hero = this.heroItems[idx];
    if (!hero) return;
    const hName = hero.title || hero.name || "";
    const logoSrc = hero.logo_path
      ? this.getImg(hero.logo_path, "logo")
      : hero.fanart_logo;
    if (!logoSrc) {
      this._dropHeroAt(idx, idx);
      return;
    }
    const reqId = ++this.heroReqId;
    const hc = document.querySelector(".hero-content");
    const hBg = this.$g("hero-bg");
    const hBlur = this.$g("hero-blur-bg");
    const heroTitle = this.$g("hero-title");
    const heroBanner = this.$g("home-hero");
    const hasCurrentBg = Boolean(
      hBg && hBg.style.backgroundImage && hBg.style.backgroundImage !== "none",
    );
    const applyHeroContent = () => {
      if (reqId !== this.heroReqId) return;
      this.heroIdx = idx;
      this._renderedHeroId = String(hero.id);
      const ctry = this.getCountryCode(hero);
      const fullCtry =
        this.countryMap && this.countryMap[ctry] ? this.countryMap[ctry] : ctry;
      const heroYear = this.getItemYear(hero);
      const heroParts = [];
      if (hero.media_type) {
        if (hero.media_type === "movie") {
          heroParts.push(
            this.formatMovieType(this.resolveMovieType(hero), "card"),
          );
        } else {
          heroParts.push(this.getShowTypeText(hero, "card"));
        }
      }
      if (heroYear) heroParts.push(heroYear);
      if (fullCtry) heroParts.push(fullCtry);
      const hMeta = this.$g("hero-meta");
      if (hMeta) hMeta.innerHTML = heroParts.join(" &bull; ");
      const hDesc = this.$g("hero-desc");
      if (hDesc) hDesc.innerText = (hero.overview || "").replace(/—/g, " ");
      if (heroBanner) {
        this.setupHeroSwipe(heroBanner);
      }
      this.syncHeroActions();
      document
        .querySelectorAll(".hero-dot")
        .forEach((d, i) => d.classList.toggle("active", i === idx));
      if (heroTitle) {
        const safeAlt = hName.replace(/"/g, "&quot;");
        heroTitle.innerHTML =
          '<img src="' +
          logoSrc +
          '" class="title-logo hero-title-logo loaded" alt="' +
          safeAlt +
          '" onerror="app.handleHeroLogoError(\'' +
          hero.id +
          "')\">";
      }
      const revealHero = () => {
        if (reqId !== this.heroReqId) return;
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (reqId === this.heroReqId && hc)
              hc.classList.remove("is-transitioning");
          });
        });
      };
      const logoImg = heroTitle ? heroTitle.querySelector("img") : null;
      if (logoImg && !logoImg.complete) {
        let revealed = false;
        const done = () => {
          if (!revealed) {
            revealed = true;
            revealHero();
          }
        };
        logoImg.addEventListener("load", done, { once: true });
        logoImg.addEventListener("error", done, { once: true });
        setTimeout(done, 1500);
      } else {
        revealHero();
      }
      const bgUrl = hero.backdrop_path
        ? this.getImg(hero.backdrop_path, "backdrop")
        : "";
      let bgDone = false;
      const finishBg = (applySrc) => {
        if (bgDone || reqId !== this.heroReqId) return;
        bgDone = true;
        [hBg, hBlur].forEach((el) => {
          if (!el) return;
          if (applySrc && bgUrl) el.style.backgroundImage = `url('${bgUrl}')`;
          else if (!bgUrl) el.style.backgroundImage = "none";
          el.style.opacity = "1";
        });
        if (heroBanner) heroBanner.classList.remove("is-loading");
        if (
          this.currentView === "home" &&
          this.heroItems &&
          this.heroItems.length > 1
        )
          this.startHeroTimer();
      };
      if (bgUrl) {
        const bgImg = new Image();
        bgImg.onload = () => finishBg(true);
        bgImg.onerror = () => finishBg(false);
        bgImg.src = bgUrl;
        if (bgImg.complete && bgImg.naturalWidth > 0) finishBg(true);
        setTimeout(() => finishBg(true), 8000);
      } else {
        finishBg(false);
      }
    };
    if (hc) hc.classList.add("is-transitioning");
    if (heroBanner) heroBanner.classList.add("is-loading");
    if (hasCurrentBg) {
      if (hBg) hBg.style.opacity = "0";
      if (hBlur) hBlur.style.opacity = "0";
      setTimeout(applyHeroContent, 300);
    } else {
      applyHeroContent();
    }
  },
  setupHeroSwipe: function (heroBanner) {
    if (!heroBanner || heroBanner._swipeBound) return;
    heroBanner._swipeBound = true;
    const IGNORE_SEL =
      "#hero-indicators, .hero-dot, #hero-bottom-bar, .hero-bottom-bar, #hero-actions, .hero-action-pill, .hero-action-btn";
    let startX = 0,
      startY = 0,
      active = false,
      isTouch = false;
    const endSwipe = (pt) => {
      active = false;
      if (!pt || !this.heroItems || this.heroItems.length <= 1) return;
      const dx = pt.clientX - startX;
      if (Math.abs(dx) <= Math.abs(pt.clientY - startY) || Math.abs(dx) < 40)
        return;
      this._heroJustSwiped = true;
      setTimeout(() => {
        this._heroJustSwiped = false;
      }, 320);
      this.setHero(
        (this.heroIdx + (dx < 0 ? 1 : this.heroItems.length - 1)) %
          this.heroItems.length,
      );
    };
    heroBanner.addEventListener(
      "touchstart",
      (e) => {
        if (
          !e.touches ||
          e.touches.length !== 1 ||
          (e.target && e.target.closest(IGNORE_SEL))
        )
          return;
        isTouch = true;
        active = true;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
      },
      { passive: true },
    );
    heroBanner.addEventListener(
      "touchend",
      (e) => {
        if (active && isTouch)
          endSwipe(e.changedTouches && e.changedTouches[0]);
      },
      { passive: true },
    );
    heroBanner.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || (e.target && e.target.closest(IGNORE_SEL))) return;
      isTouch = false;
      active = true;
      startX = e.clientX;
      startY = e.clientY;
    });
    window.addEventListener("mouseup", (e) => {
      if (active && !isTouch) endSwipe(e);
    });
  },
  handleHeroLogoError: function (heroId) {
    if (!this.heroItems || this.heroItems.length === 0) return;
    const idx = this.heroItems.findIndex(
      (h) => String(h.id) === String(heroId),
    );
    if (idx > -1) this._dropHeroAt(idx, this.heroIdx);
  },
  _renderHeroDots: function (activeIdx = -1) {
    const indEl = this.$g("hero-indicators");
    if (!indEl) return;
    const cnt = Math.max(6, (this.heroItems || []).length);
    const h = [];
    for (let i = 0; i < cnt; i++) {
      h.push(
        '<div class="hero-dot' +
          (i === activeIdx ? " active" : "") +
          '" onclick="app.setHero(' +
          i +
          ')"></div>',
      );
    }
    indEl.innerHTML = h.join("");
  },
  syncHeroActions: function () {
    const hero = this.heroItems && this.heroItems[this.heroIdx];
    if (!hero) return;
    const hType = hero.media_type || (hero.name ? "tv" : "movie");
    const hPlayBtn = this.$g("hero-play-btn");
    const hPlayDiv = this.$g("hero-play-divider");
    if (!hero.status || (hType === "movie" && !hero.release_dates)) {
      if (!hero._statusFetching) {
        hero._statusFetching = true;
        const reqId = this.heroReqId;
        this.api(
          `/${hType}/${hero.id}`,
          hType === "movie" ? { append_to_response: "release_dates" } : {},
        )
          .then((det) => {
            if (!det) return;
            if (det.status) hero.status = det.status;
            if (det.release_date) hero.release_date = det.release_date;
            if (det.first_air_date) hero.first_air_date = det.first_air_date;
            if (det.seasons) hero.seasons = det.seasons;
            if (det.release_dates) hero.release_dates = det.release_dates;
            if (
              reqId === this.heroReqId &&
              this.heroItems &&
              this.heroItems[this.heroIdx] === hero
            ) {
              this.syncHeroActions();
            }
          })
          .catch(() => {});
      }
    }
    const canPlay = this.isTitlePlayable(hero, hType);
    if (hPlayBtn) {
      hPlayBtn.style.display = "";
      if (hPlayDiv) hPlayDiv.style.display = "";
      hPlayBtn.classList.toggle("hero-play-hidden", !canPlay);
      if (hPlayDiv) hPlayDiv.classList.toggle("hero-play-hidden", !canPlay);
      if (!canPlay) {
        hPlayBtn.onclick = null;
      } else {
        const hist = this.getHistory();
        const inHist = hist.find((x) => String(x.id) === String(hero.id));
        const hasResume =
          hType === "movie"
            ? Boolean(inHist)
            : Boolean(
                inHist &&
                inHist.last_season !== undefined &&
                inHist.last_season !== null,
              );
        hPlayBtn.innerHTML = hasResume
          ? HERO_PAUSE_SVG(20, 20)
          : HERO_PLAY_SVG(20, 20);
        hPlayBtn.title = hasResume ? "Resume" : "Play";
        hPlayBtn.onclick = (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          if (hType === "tv" && hasResume) {
            app.openWatch(
              hero.id,
              hType,
              inHist.last_season,
              inHist.last_episode,
              true,
              false,
              inHist.last_hybrid_season || null,
            );
          } else {
            const firstS =
              hType === "tv" && Array.isArray(hero.seasons)
                ? hero.seasons.find(
                    (s) => s && s.season_number > 0 && this.isSeasonAired(s),
                  )?.season_number ||
                  hero.seasons.find((s) => s && s.season_number > 0)
                    ?.season_number ||
                  1
                : 1;
            app.openWatch(hero.id, hType, firstS, 1);
          }
        };
      }
    }
    const hBmBtn = this.$g("hero-bookmark-btn");
    if (hBmBtn) {
      this.applySavedBtnState(
        hBmBtn,
        this.getSavedBtnInfo(hero.id, "hero", hero),
        "hero",
      );
      hBmBtn.onclick = (e) => {
        if (e && e.stopPropagation) e.stopPropagation();
        app.handleBookmarkBtnClick(this.toCardSummary(hero, hType), hBmBtn);
      };
    }
    const hInfoBtn = this.$g("hero-info-btn");
    if (hInfoBtn) {
      hInfoBtn.innerHTML = HERO_DETAILS_SVG(20, 20);
      hInfoBtn.onclick = (e) => {
        if (e && e.stopPropagation) e.stopPropagation();
        app.openShowinfo(hero.id, hType);
      };
    }
  },
  startHeroTimer: function () {
    clearTimeout(this.heroTimer);
    this.heroTimer = null;
    if (!this.heroItems || this.heroItems.length <= 1) return;
    const pop = this.$g("add-to-list-popover");
    if (this.activePopoverShowId || (pop && pop.style.display !== "none"))
      return;
    this.heroTimer = setTimeout(() => {
      if (
        this.currentView === "home" &&
        this.heroItems &&
        this.heroItems.length > 1
      ) {
        this.heroIdx = (this.heroIdx + 1) % this.heroItems.length;
        this.setHero(this.heroIdx);
      }
    }, 6000);
  },
  _toCwLogoUrl: function (logoPath) {
    return logoPath
      ? logoPath.startsWith("http")
        ? logoPath
        : this.getImg(logoPath, "logo")
      : "";
  },
  _pickContinueWideMedia: function (
    images,
    cKey,
    extraBd = "",
    extraPoster = "",
  ) {
    const backdrops = images?.backdrops || [];
    const posters = images?.posters || [];
    const logos = images?.logos || [];
    const cleanBd = backdrops.find(
      (b) => b.file_path && (!b.iso_639_1 || b.iso_639_1 === "xx"),
    );
    const plainBd =
      cleanBd?.file_path || extraBd || backdrops[0]?.file_path || "";
    const posterFb = extraPoster || posters[0]?.file_path || "";
    const chosenLogo =
      logos.find((l) => l.iso_639_1 === "en") ||
      logos.find((l) => !l.iso_639_1) ||
      logos[0];
    const cachedFanart =
      this.logoCache && this.logoCache[cKey] && this.logoCache[cKey] !== "NONE"
        ? this.logoCache[cKey]
        : "";
    const logoPath = chosenLogo?.file_path || cachedFanart || "";
    if (plainBd) return { path: plainBd, kind: "backdrop", logoPath };
    if (posterFb) return { path: posterFb, kind: "poster", logoPath };
    return null;
  },
  resolveContinueWideMedia: function (item, type, idStr) {
    if (!this._cwBannerCache)
      this._cwBannerCache = this.$storeGet("sh_cw_banner_cache_v3", {}) || {};
    const cKey = `${type}_${idStr}`;
    const cached = this._cwBannerCache[cKey];
    if (cached && cached.path) {
      return {
        img: this.getImg(cached.path, cached.kind || "backdrop"),
        logoSrc: this._toCwLogoUrl(cached.logoPath),
      };
    }
    const detailsEntry = this.getShowDetailsCache
      ? this.getShowDetailsCache(cKey) || this.getShowDetailsCache(idStr)
      : null;
    const data = detailsEntry?.data || null;
    const picked = this._pickContinueWideMedia(
      data?.images,
      cKey,
      data?.backdrop_path || item.backdrop_path || "",
      item.poster_path || data?.poster_path || "",
    );
    if (data?.images && picked) {
      this._cwBannerCache[cKey] = picked;
      this.$storeSet("sh_cw_banner_cache_v3", this._cwBannerCache);
    }
    return {
      img: picked ? this.getImg(picked.path, picked.kind) : "",
      logoSrc: this._toCwLogoUrl(picked?.logoPath || ""),
    };
  },
  buildContinueWideCenterHtml: function (title, logoUrl) {
    const t = title || "";
    const safeTitle = t.replace(/"/g, "&quot;");
    const safeJsTitle = t.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const tLen = t.length;
    const ftCls =
      "cw-wide-fallback-title" +
      (tLen > 42 ? " is-extra-long" : tLen > 24 ? " is-long" : "");
    if (logoUrl) {
      return (
        '<img src="' +
        logoUrl +
        '" class="cw-wide-logo loaded" alt="' +
        safeTitle +
        "\" onerror=\"this.outerHTML='<div class=\\'" +
        ftCls +
        "\\'>" +
        safeJsTitle +
        "</div>'\">"
      );
    }
    return '<div class="' + ftCls + '">' + t + "</div>";
  },
  hydrateContinueWideCards: function (container) {
    if (!container) return;
    container
      .querySelectorAll(".cw-wide-card[data-show-id]")
      .forEach((card) => {
        const sId = card.getAttribute("data-show-id");
        const sTitle = card.getAttribute("data-show-title") || "";
        const sType = card.getAttribute("onclick")?.includes("'tv'")
          ? "tv"
          : "movie";
        this.hydrateContinueWideImg(card, sId, sType, sTitle);
      });
  },
  hydrateContinueWideImg: async function (cardEl, idStr, type, title) {
    if (
      !cardEl ||
      !idStr ||
      String(idStr).startsWith("ani_") ||
      String(idStr).startsWith("tt")
    )
      return;
    if (!this._cwBannerCache)
      this._cwBannerCache = this.$storeGet("sh_cw_banner_cache_v3", {}) || {};
    const cKey = `${type}_${idStr}`;
    if (this._cwBannerCache[cKey]) return;
    try {
      const imgData = await this.api(
        `/${type}/${idStr}/images`,
        { include_image_language: "en,null,ja,ko,zh" },
        this.getTmdbMediaKey(),
      );
      const entry = imgData ? this._pickContinueWideMedia(imgData, cKey) : null;
      if (!entry) return;
      if (!entry.logoPath && type === "movie") {
        const fUrl = await this.getFanartLogo("movie", idStr);
        if (fUrl) entry.logoPath = fUrl;
      }
      this._cwBannerCache[cKey] = entry;
      this.$storeSet("sh_cw_banner_cache_v3", this._cwBannerCache);
      const newUrl = this.getImg(entry.path, entry.kind);
      const imgEl = cardEl.querySelector(".cw-wide-bg-img");
      if (imgEl && imgEl.src !== newUrl) imgEl.src = newUrl;
      const innerEl = cardEl.querySelector(".cw-wide-inner");
      if (innerEl) innerEl.classList.add("has-center-title");
      const bodyEl = cardEl.querySelector(".cw-wide-body");
      if (bodyEl)
        bodyEl.innerHTML = this.buildContinueWideCenterHtml(
          title,
          this._toCwLogoUrl(entry.logoPath),
        );
    } catch (e) {}
  },
  buildContinueWideCard: function (item) {
    if (!item || !item.id || (!item.poster_path && !item.backdrop_path))
      return "";
    const type = item.media_type || (item.name ? "tv" : "movie");
    if (this.isUserBlocked(item, type)) return "";
    const idStr = String(item.id);
    const title = item.title || item.name || "";
    const safeTitle = title.replace(/"/g, "&quot;");
    const media = this.resolveContinueWideMedia(item, type, idStr);
    const img = media.img;
    let watchS = 1;
    let watchE = 1;
    let hybridArg = "null";
    let btnLabel = "Resume Movie";
    if (type === "tv") {
      watchS = parseInt(item.last_season, 10) || 1;
      watchE = parseInt(item.last_episode, 10) || 1;
      if (
        item.last_hybrid_season !== null &&
        item.last_hybrid_season !== undefined
      ) {
        hybridArg = String(item.last_hybrid_season);
      }
      const dispInfo = this.resolveHistoryDisplayEp(item);
      const epPrefix = dispInfo
        ? dispInfo.label
        : item.is_special
          ? "E" + watchE
          : "S" + watchS + " E" + watchE;
      btnLabel = "Resume " + epPrefix;
    }
    const centerHtml = this.buildContinueWideCenterHtml(title, media.logoSrc);
    const playSvg = PAUSE_BTN_SVG(14, 14);
    const posterAttr = img ? ' data-bg-src="' + img + '"' : "";
    return (
      '<div class="cw-wide-card clickable" data-show-id="' +
      idStr +
      '" data-show-title="' +
      safeTitle +
      '"' +
      posterAttr +
      " onclick=\"app.openShowinfo('" +
      idStr +
      "','" +
      type +
      "')\">" +
      '<div class="cw-wide-top">' +
      '<div class="cw-wide-inner has-center-title">' +
      '<img src="' +
      img +
      '" class="cw-wide-bg-img poster-img" loading="lazy" alt="' +
      safeTitle +
      '">' +
      '<div class="cw-wide-overlay"></div>' +
      '<div class="cw-wide-body">' +
      centerHtml +
      "</div>" +
      '<button type="button" class="cw-wide-rm-btn" onclick="event.stopPropagation();app.removeFromHistory(\'' +
      idStr +
      '\')" title="Remove">&times;</button>' +
      "</div>" +
      "</div>" +
      '<button type="button" class="cw-wide-play-btn" onclick="event.stopPropagation();app.openWatch(\'' +
      idStr +
      "','" +
      type +
      "'," +
      watchS +
      "," +
      watchE +
      ",true,false," +
      hybridArg +
      ')">' +
      playSvg +
      "<span>" +
      btnLabel +
      "</span></button>" +
      "</div>"
    );
  },
  updateContinueWatching: function () {
    const hist = this.getHistory();
    const sec = this.$g("continue-watching-section");
    const row = this.$g("row-continue");
    if (hist.length > 0) {
      if (sec) sec.style.display = "block";
      if (row) {
        row.classList.add("cw-wide-mode");
        row.classList.toggle("cw-count-1", hist.length === 1);
        row.classList.toggle("cw-count-2", hist.length === 2);
        const newHtml = hist
          .slice(0, 10)
          .map((i) => this.buildContinueWideCard(i))
          .join("");
        if (row.innerHTML !== newHtml) {
          row.innerHTML = newHtml;
          this.markImgsLoaded(row.querySelectorAll("img"));
          this.hydrateContinueWideCards(row);
        }
      }
    } else if (sec) {
      sec.style.display = "none";
    }
    if (row) setTimeout(() => this.checkScrollArrow(row), 150);
  },
  startDominoTimer(delay = 3 * 60 * 1000) {
    this.stopDominoTimer();
    if (!this.uiPrefs || !this.uiPrefs.randomHome) return;
    this.dominoTimer = setTimeout(() => this.runDominoStep(0), delay);
  },
  stopDominoTimer() {
    if (this.dominoTimer) {
      clearTimeout(this.dominoTimer);
      this.dominoTimer = null;
    }
  },
  async runDominoStep(stepIdx) {
    this.stopDominoTimer();
    if (!this.uiPrefs || !this.uiPrefs.randomHome) return;
    const step = this.dominoSteps[stepIdx];
    if (!step) return;
    try {
      const items = await this.fetchShowcaseItems(step.ep, step.params, true);
      await this.renderSingleShowcaseRow(step.id, items, step.type);
      if (step.id === "row-trend-movies") {
        if (!this.heroSourceItems) this.heroSourceItems = {};
        this.heroSourceItems.movie = items;
      } else if (step.id === "row-trend-series") {
        if (!this.heroSourceItems) this.heroSourceItems = {};
        this.heroSourceItems.tv = items;
      }
    } catch (e) {}
    const nextIdx = (stepIdx + 1) % this.dominoSteps.length;
    this.dominoTimer = setTimeout(
      () => this.runDominoStep(nextIdx),
      step.delayAfter,
    );
  },
  startHeroDominoTimer(delay = 2 * 60 * 1000) {
    this.stopHeroDominoTimer();
    this.heroDominoTimer = setTimeout(() => this.runHeroDominoStep(0), delay);
  },
  stopHeroDominoTimer() {
    if (this.heroDominoTimer) {
      clearTimeout(this.heroDominoTimer);
      this.heroDominoTimer = null;
    }
  },
  preloadImgUrl(url, timeoutMs = 0) {
    if (!url) return Promise.resolve();
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      const img = new Image();
      img.onload = finish;
      img.onerror = finish;
      img.src = url;
      if (img.complete && (!timeoutMs || img.naturalWidth > 0)) finish();
      else if (timeoutMs > 0) setTimeout(finish, timeoutMs);
    });
  },
  preloadHeroMedia(hero, timeoutMs = 4000) {
    if (!hero) return Promise.resolve();
    if (!this._preloadedHeroUrls) this._preloadedHeroUrls = new Set();
    const urls = [];
    const logoSrc = hero.logo_path
      ? this.getImg(hero.logo_path, "logo")
      : hero.fanart_logo;
    const bgUrl = hero.backdrop_path
      ? this.getImg(hero.backdrop_path, "backdrop")
      : "";
    if (logoSrc && !this._preloadedHeroUrls.has(logoSrc)) urls.push(logoSrc);
    if (bgUrl && !this._preloadedHeroUrls.has(bgUrl)) urls.push(bgUrl);
    if (urls.length === 0) return Promise.resolve();
    return Promise.all(
      urls.map((u) =>
        this.preloadImgUrl(u, timeoutMs).then(() =>
          this._preloadedHeroUrls.add(u),
        ),
      ),
    );
  },
  preloadRemainingHeroSlots(activeIdx = 0) {
    if (!Array.isArray(this.heroItems) || this.heroItems.length <= 1) return;
    this.heroItems.forEach((item, i) => {
      if (i !== activeIdx && item) this.preloadHeroMedia(item, 8000);
    });
  },
  waitForVisibleRowImgs(rowIds, timeoutMs = 3500) {
    const urls = new Set();
    (rowIds || []).slice(0, 2).forEach((id) => {
      const row = this.$g(id);
      if (!row) return;
      Array.from(row.querySelectorAll(".poster-img"))
        .slice(0, 6)
        .forEach((img) => {
          const u = img.getAttribute("src") || img.dataset?.src;
          if (u) urls.add(u);
        });
    });
    if (urls.size === 0) return Promise.resolve();
    return Promise.all(
      Array.from(urls).map((u) => this.preloadImgUrl(u, timeoutMs)),
    );
  },
  async _preloadHomeUrlsBatch(urls, timeoutMs = 0) {
    for (let i = 0; i < urls.length; i += 6) {
      if (this.currentView !== "home") return false;
      await Promise.all(
        urls.slice(i, i + 6).map((u) => this.preloadImgUrl(u, timeoutMs)),
      );
    }
    return true;
  },
  async preloadHomeRowImgs(rowIds) {
    const urls = [];
    const seen = new Set();
    (rowIds || []).forEach((id) => {
      const row = this.$g(id);
      if (!row) return;
      row.querySelectorAll(".poster-img").forEach((img) => {
        if (img.loading === "lazy") img.loading = "eager";
        const u = img.getAttribute("src") || img.dataset?.src;
        if (u && !img.complete && !seen.has(u)) {
          seen.add(u);
          urls.push(u);
        }
      });
    });
    await this._preloadHomeUrlsBatch(urls, 0);
  },
  async runHeroDominoStep(stepIdx) {
    this.stopHeroDominoTimer();
    const step = this.heroDominoSteps[stepIdx];
    if (!step) return;
    try {
      let pool = this.heroSourceItems && this.heroSourceItems[step.type];
      if (!pool || pool.length === 0) {
        pool = await this.fetchShowcaseItems(
          step.type === "movie" ? "/trending/movie/day" : "/trending/tv/day",
          {},
          true,
        );
        if (!this.heroSourceItems) this.heroSourceItems = {};
        this.heroSourceItems[step.type] = pool;
      }
      const existingIds = new Set(
        (this.heroItems || []).map((h) => String(h.id)),
      );
      const candidates = [...pool]
        .filter(
          (i) =>
            !existingIds.has(String(i.id)) && !this.isBlocked(i, step.type),
        )
        .sort(() => Math.random() - 0.5);
      let newItem = null;
      for (const cand of candidates) {
        const res = await this.resolveHeroItem(cand, step.type);
        if (res) {
          newItem = res;
          break;
        }
      }
      if (newItem) {
        await this.preloadHeroMedia(newItem, 4000);
        if (!this.heroItems) this.heroItems = [];
        if (step.slot < this.heroItems.length) {
          this.heroItems[step.slot] = newItem;
          if (this.heroIdx === step.slot && this.currentView === "home") {
            this.setHero(step.slot);
          }
        } else if (this.heroItems.length < 6) {
          this.heroItems.push(newItem);
          this._renderHeroDots(this.heroIdx);
          if (
            this.currentView === "home" &&
            this.heroItems.length > 1 &&
            !this.heroTimer
          )
            this.startHeroTimer();
        }
        const scHero = this.$storeGet("cached_home_showcase", null);
        if (scHero) {
          scHero.cachedHeroItems = this.heroItems;
          this.$storeSet("cached_home_showcase", scHero);
        }
      }
    } catch (e) {}
    const nextIdx = (stepIdx + 1) % this.heroDominoSteps.length;
    this.heroDominoTimer = setTimeout(
      () => this.runHeroDominoStep(nextIdx),
      step.delayAfter,
    );
  },
  async renderSingleShowcaseRow(rowId, items, type) {
    const row = this.$g(rowId);
    if (!row) return;
    const urls = (items || [])
      .map((it) =>
        it && it.poster_path ? this.getImg(it.poster_path, "poster") : "",
      )
      .filter(Boolean);
    if (!(await this._preloadHomeUrlsBatch(urls, 6000))) return;
    row.innerHTML = this.makeInfRow(items, type);
    row.querySelectorAll(".poster-img").forEach((img) => {
      if (img.loading === "lazy") img.loading = "eager";
    });
    const unit = row.scrollWidth / 3;
    if (unit > 0) row.scrollLeft = unit;
    this.markImgsLoaded(row.querySelectorAll(".poster-img"));
  },
  async animateRowLeftToRight(rowEl) {
    if (!rowEl) return;
    if (this.uiPrefs && this.uiPrefs.turnOffAnim) {
      this.markImgsLoaded(rowEl.querySelectorAll(".poster-img"));
      return;
    }
    const cards = Array.from(rowEl.querySelectorAll(".poster-card"));
    if (cards.length === 0) return;
    const vpWidth =
      window.innerWidth || document.documentElement.clientWidth || 800;
    const visibleCards = [];
    const otherImgs = [];
    cards.forEach((c) => {
      const rect = c.getBoundingClientRect();
      const img = c.querySelector(".poster-img");
      if (rect.right >= -40 && rect.left <= vpWidth + 60) {
        visibleCards.push({ left: rect.left, img: img });
      } else if (img) {
        otherImgs.push(img);
      }
    });
    visibleCards.sort((a, b) => a.left - b.left);
    const targets = (
      visibleCards.length > 0
        ? visibleCards.map((v) => v.img)
        : cards.slice(0, 10).map((c) => c.querySelector(".poster-img"))
    ).filter(Boolean);
    this.markImgsLoaded(otherImgs);
    this.markImgsLoaded(targets, 30);
  },
  async loadHome(force = false) {
    clearTimeout(this._homeLoadedSafetyTimer);
    this._homeLoadedSafetyTimer = setTimeout(() => {
      const vh = this.$g("view-home");
      if (vh && !vh.classList.contains("loaded")) {
        vh.classList.add("loaded");
        this.markImgsLoaded(vh.querySelectorAll(".poster-img"));
        const hHero = this.$g("home-hero");
        if (
          hHero &&
          hHero.classList.contains("is-loading") &&
          this.heroItems &&
          this.heroItems.length > 0
        ) {
          this.setHero(0);
        }
        if (this.currentView === "home") {
          const homeBtn = document.querySelector(
            '.glass-nav .nav-btn[data-icon="home"]',
          );
          if (homeBtn) homeBtn.classList.add("active");
        }
        setTimeout(() => this.processMetaQueue(), 800);
      }
    }, 10000);
    this.updateContinueWatching();
    const isRand = !!(this.uiPrefs && this.uiPrefs.randomHome);
    if (
      !force &&
      this.homeLoaded &&
      this.$g("row-trend-movies").innerHTML !== ""
    ) {
      this.startRowAutoSlide();
      const curHero = this.heroItems && this.heroItems[this.heroIdx];
      if (
        curHero &&
        String(this._renderedHeroId || "") !== String(curHero.id)
      ) {
        this.setHero(this.heroIdx);
      } else {
        this.startHeroTimer();
      }
      return;
    }
    if (!force && this._homeLoading) return;
    this._homeLoading = true;
    try {
      this.stopDominoTimer();
      this.stopHeroDominoTimer();
      const now = Date.now();
      const pickCands = (list, fb, type) => {
        const primary = (list || []).filter(
          (i) => i && !this.isBlocked(i, type),
        );
        if (primary.length >= 6) return primary.slice(0, 10);
        const seen = new Set(primary.map((i) => i.id));
        return primary
          .concat(
            (fb || []).filter(
              (i) => i && !seen.has(i.id) && !this.isBlocked(i, type),
            ),
          )
          .slice(0, 10);
      };
      const hasHeroLogo = (it) => this._hasHeroLogo(it);
      const cached = this.$storeGet("cached_home_showcase", null);
      const hasData = !!(
        cached &&
        Array.isArray(cached.trM) &&
        cached.trM.length > 0
      );
      if (
        !force &&
        hasData &&
        now - (cached.timestamp || 0) <
          (isRand ? 5 * 60 * 1000 : 15 * 60 * 1000)
      ) {
        const mC =
          cached.heroCandidatesM && cached.heroCandidatesM.length > 0
            ? cached.heroCandidatesM
            : pickCands(cached.trM, cached.topM, "movie");
        const sC =
          cached.heroCandidatesS && cached.heroCandidatesS.length > 0
            ? cached.heroCandidatesS
            : pickCands(cached.trS, cached.topS, "tv");
        await this.renderHomeContent(
          cached.trM,
          cached.trS,
          cached.topM,
          cached.topS,
          mC,
          sC,
          cached.cachedHeroItems || null,
        );
        this.homeLoaded = true;
        this.startDominoTimer(3 * 60 * 1000);
        return;
      }
      const [trM, trS, topM, topS] = await Promise.all([
        this.fetchShowcaseItems("/trending/movie/day", {}, isRand, force),
        this.fetchShowcaseItems("/trending/tv/day", {}, isRand, force),
        this.fetchShowcaseItems(
          "/discover/movie",
          {
            sort_by: "revenue.desc",
          },
          isRand,
          force,
        ),
        this.fetchShowcaseItems(
          "/discover/tv",
          {
            sort_by: "vote_count.desc",
          },
          isRand,
          force,
        ),
      ]);
      const mCandidates = pickCands(trM, topM, "movie");
      const sCandidates = pickCands(trS, topS, "tv");
      await this.renderHomeContent(
        trM,
        trS,
        topM,
        topS,
        mCandidates,
        sCandidates,
      );
      const scData = {
        timestamp: now,
        trM,
        trS,
        topM,
        topS,
        heroCandidatesM: mCandidates,
        heroCandidatesS: sCandidates,
        cachedHeroItems: (this.heroItems || []).filter(hasHeroLogo),
      };
      this.$storeSet("cached_home_showcase", scData);
      this.homeLoaded = true;
      this.startDominoTimer(3 * 60 * 1000);
    } finally {
      this._homeLoading = false;
      setTimeout(() => this.processMetaQueue(), 800);
    }
  },
  async renderHomeContent(
    trM,
    trS,
    topM,
    topS,
    mCandidates,
    sCandidates,
    cachedHeroItems = null,
  ) {
    const rows = [
      ["row-trend-movies", trM, "movie"],
      ["row-trend-series", trS, "tv"],
      ["row-top-movies", topM, "movie"],
      ["row-top-series", topS, "tv"],
    ];
    const rowIds = rows.map((r) => r[0]);
    rows.forEach(([id, items, type]) => {
      const row = this.$g(id);
      if (row) row.innerHTML = this.makeInfRow(items, type);
    });
    this.heroSourceItems = {
      movie: trM || [],
      tv: trS || [],
    };
    const hasHeroLogo = (it) => this._hasHeroLogo(it);
    const validCached = Array.isArray(cachedHeroItems)
      ? cachedHeroItems.filter(hasHeroLogo)
      : [];
    const mRaw = (
      mCandidates && mCandidates.length > 0 ? mCandidates : trM || topM || []
    ).filter((i) => i && !this.isBlocked(i, "movie"));
    const sRaw = (
      sCandidates && sCandidates.length > 0 ? sCandidates : trS || topS || []
    ).filter((i) => i && !this.isBlocked(i, "tv"));
    let mPool = [];
    let sPool = [];
    let firstHero = null;
    let preResolvedS = null;
    let bgHeroPending = false;
    if (validCached.length >= 6) {
      this.heroItems = validCached.slice(0, 6);
    } else if (validCached.length > 0) {
      this.heroItems = validCached.slice();
      firstHero = this.heroItems[0];
      bgHeroPending = mRaw.length > 0 || sRaw.length > 0;
    } else {
      bgHeroPending = true;
      mPool = this.shuffleArray([...mRaw]);
      sPool = this.shuffleArray([...sRaw]);
      const headM = mPool.slice(0, 2);
      const headTasks = headM.map((it) => this.resolveHeroItem(it, "movie"));
      if (sPool[0]) headTasks.push(this.resolveHeroItem(sPool[0], "tv"));
      const headResolved = await Promise.race([
        Promise.all(headTasks),
        new Promise((r) => setTimeout(() => r([]), 3500)),
      ]);
      const headMov =
        (headResolved || []).slice(0, headM.length).find(Boolean) || null;
      preResolvedS =
        sPool[0] && headResolved && headResolved[headM.length]
          ? headResolved[headM.length]
          : null;
      firstHero = headMov || preResolvedS || null;
      if (!firstHero) {
        const rawFb = mPool[0] || sPool[0];
        if (rawFb) {
          const fbType = mPool[0] ? "movie" : "tv";
          firstHero = {
            ...rawFb,
            media_type: fbType,
            logo_path: null,
            fanart_logo: null,
            credits: { cast: [] },
          };
        }
      }
      this.heroItems = firstHero ? [firstHero] : [];
    }
    if (bgHeroPending && mPool.length === 0 && sPool.length === 0) {
      mPool = this.shuffleArray([...mRaw]);
      sPool = this.shuffleArray([...sRaw]);
    }
    await Promise.all([
      this.heroItems.length > 0
        ? this.preloadHeroMedia(this.heroItems[0], 3500)
        : Promise.resolve(),
      this.waitForVisibleRowImgs(rowIds, 3500),
    ]);
    clearTimeout(this._homeLoadedSafetyTimer);
    this.$g("view-home")?.classList.add("loaded");
    if (this.currentView === "home") {
      const homeBtn = document.querySelector(
        '.glass-nav .nav-btn[data-icon="home"]',
      );
      if (homeBtn) homeBtn.classList.add("active");
    }
    this.updateArrows();
    if (typeof this.initAndroidPromoBanner === "function")
      this.initAndroidPromoBanner();
    this.startRowAutoSlide();
    if (this.heroItems.length > 0) {
      this._renderHeroDots(-1);
      this.heroIdx = 0;
      this.setHero(0);
      this.preloadRemainingHeroSlots(0);
    }
    this.startHeroDominoTimer();
    await Promise.all(
      rowIds.map((id) => this.animateRowLeftToRight(this.$g(id))),
    );
    this.preloadHomeRowImgs(rowIds);
    setTimeout(() => this.processMetaQueue(), 800);
    if (bgHeroPending && (mPool.length > 0 || sPool.length > 0)) {
      (async () => {
        const curValid = (this.heroItems || []).filter(hasHeroLogo);
        const seenKey = new Set(
          curValid.map(
            (x) => (x.media_type || (x.name ? "tv" : "movie")) + "_" + x.id,
          ),
        );
        if (preResolvedS && !seenKey.has("tv_" + preResolvedS.id)) {
          seenKey.add("tv_" + preResolvedS.id);
          curValid.push(preResolvedS);
        }
        const curM = curValid.filter(
          (x) => (x.media_type || (x.name ? "tv" : "movie")) === "movie",
        );
        const curS = curValid.filter(
          (x) => (x.media_type || (x.name ? "tv" : "movie")) === "tv",
        );
        const needM = Math.max(0, 3 - curM.length);
        const needS = Math.max(0, 3 - curS.length);
        const remM = mPool
          .filter((x) => x && x.id && !seenKey.has("movie_" + x.id))
          .slice(0, needM > 0 ? Math.max(needM * 2 + 2, 5) : 0);
        const remS = sPool
          .filter((x) => x && x.id && !seenKey.has("tv_" + x.id))
          .slice(0, needS > 0 ? Math.max(needS * 2 + 2, 6) : 0);
        const [mRes, sRes] = await Promise.all([
          Promise.all(remM.map((it) => this.resolveHeroItem(it, "movie"))),
          Promise.all(remS.map((it) => this.resolveHeroItem(it, "tv"))),
        ]);
        const allM = curM.concat((mRes || []).filter(Boolean));
        const allS = curS.concat((sRes || []).filter(Boolean));
        const mergedHero = [];
        const usedMerged = new Set();
        const pushHero = (h) => {
          if (!h || !h.id) return;
          const k = (h.media_type || (h.name ? "tv" : "movie")) + "_" + h.id;
          if (usedMerged.has(k)) return;
          usedMerged.add(k);
          mergedHero.push(h);
        };
        let mi = 0,
          si = 0;
        while (
          mergedHero.length < 6 &&
          (mi < allM.length || si < allS.length)
        ) {
          if (mi < allM.length) pushHero(allM[mi++]);
          if (mergedHero.length < 6 && si < allS.length) pushHero(allS[si++]);
        }
        if (
          mergedHero.length > 0 &&
          this.heroSourceItems &&
          this.heroSourceItems.movie === trM
        ) {
          const hadValid = curValid.length > 0;
          const activeHero =
            (this.heroItems && this.heroItems[this.heroIdx || 0]) || null;
          this.heroItems = mergedHero;
          let nextIdx = activeHero
            ? mergedHero.findIndex(
                (h) =>
                  String(h.id) === String(activeHero.id) &&
                  (h.media_type || "") === (activeHero.media_type || ""),
              )
            : 0;
          if (nextIdx < 0) nextIdx = 0;
          this.heroIdx = nextIdx;
          this._renderHeroDots(nextIdx);
          if (!hadValid) {
            this.setHero(0);
          } else {
            this.preloadRemainingHeroSlots(nextIdx);
            if (
              this.currentView === "home" &&
              mergedHero.length > 1 &&
              !this.heroTimer
            )
              this.startHeroTimer();
          }
          if (mergedHero.length > 1) {
            const scStored = this.$storeGet("cached_home_showcase", null);
            if (
              scStored &&
              Array.isArray(scStored.trM) &&
              scStored.trM[0]?.id === trM?.[0]?.id
            ) {
              scStored.cachedHeroItems = mergedHero;
              this.$storeSet("cached_home_showcase", scStored);
            }
          }
        }
      })().catch(() => {});
    }
  },
  initExploreMulti: function () {
    if (!this.exploreMulti) {
      const def = () => Object.fromEntries(this.filterKeys.map((k) => [k, []]));
      this.exploreMulti = {
        movie: def(),
        tv: def(),
        person: def(),
        company: def(),
      };
    }
    const p = this.$storeGet("explorePrefs", null);
    if (p) {
      ["movie", "tv", "person", "company"].forEach((t) => {
        if (p && p[t]) {
          this.filterKeys.forEach((k) => {
            if (Array.isArray(p[t][k])) {
              this.exploreMulti[t][k] = p[t][k];
            } else if (
              p[t][k] &&
              typeof p[t][k] === "string" &&
              p[t][k] !== "all"
            ) {
              const nameKey = k + "Name";
              this.exploreMulti[t][k] = [
                {
                  id: p[t][k],
                  name: p[t][nameKey] || p[t][k],
                },
              ];
            }
          });
        }
      });
    }
  },
  getMultiList: function (key, typeOverride = null, scope = "explore") {
    const scopeCfg = {
      block: ["blockMulti", this.blockKeys],
      person: ["personMulti", this.personFilterKeys],
      source: ["sourceMulti", this.sourceFilterKeys],
    }[typeOverride === "block" ? "block" : scope];
    if (scopeCfg) {
      const [prop, keys] = scopeCfg;
      if (!this[prop])
        this[prop] = Object.fromEntries(keys.map((k) => [k, []]));
      return this[prop][key] || (this[prop][key] = []);
    }
    const t = typeOverride || this.exploreType;
    if (!this.exploreMulti) this.initExploreMulti();
    if (!this.exploreMulti[t])
      this.exploreMulti[t] = Object.fromEntries(
        this.filterKeys.map((k) => [k, []]),
      );
    return this.exploreMulti[t][key] || [];
  },
  resetExploreKeys(t, keysToClear, invalidTypes = []) {
    keysToClear.forEach((k) => {
      if (this.exploreMulti?.[t]) this.exploreMulti[t][k] = [];
      this.renderFilterTags(k, "explore");
    });
    if (
      invalidTypes.length > 0 &&
      invalidTypes.includes(this.$g("filter-type")?.value)
    ) {
      const tInp = this.$g("filter-type-input"),
        tClr = this.$g("filter-type-clear"),
        tHidden = this.$g("filter-type");
      if (tHidden) tHidden.value = "all";
      if (tInp) {
        tInp.value = "";
        tInp.dataset.selLabel = "";
      }
      if (tClr) tClr.style.display = "none";
      this.updateTypeInputWidth("explore");
    }
  },
  _appliedFilterSnap: { explore: "", person: "", source: "" },
  _appliedFilterState: { explore: null, person: null, source: null },
  _filterScopeCfg: function (scope) {
    if (scope === "person")
      return {
        barId: "person-catalog-filter-bar",
        btnId: "pf-confirm-btn",
        expKey: "personFilterExpanded",
        uiFn: "updatePersonFilterToggleUI",
        pfx: "pf",
        keys: this.personFilterKeys,
        multiProp: "personMulti",
        mtypeProp: "personTypeFilter",
        defType: "",
      };
    if (scope === "source")
      return {
        barId: "source-catalog-filter-bar",
        btnId: "sf-confirm-btn",
        expKey: "sourceFilterExpanded",
        uiFn: "updateSourceFilterToggleUI",
        pfx: "sf",
        keys: this.sourceFilterKeys,
        multiProp: "sourceMulti",
        mtypeProp: "sourceTypeFilter",
        defType: "",
      };
    return {
      barId: "explore-filter-bar",
      btnId: "filter-confirm-btn",
      expKey: "exploreFilterExpanded",
      uiFn: "updateExploreFilterToggleUI",
      pfx: "filter",
      keys: this.filterKeys,
      multiProp: "exploreMulti",
      defType: "all",
    };
  },
  _getFilterSnapshot: function (scope) {
    if (!["explore", "person", "source"].includes(scope)) return "";
    const cfg = this._filterScopeCfg(scope);
    const isExp = scope === "explore";
    const snap = {
      type: this.$g(`${cfg.pfx}-type`)?.value || cfg.defType,
      m: cfg.keys.map((k) =>
        this.getMultiList(k, isExp ? this.exploreType : null, scope)
          .map((i) => String(i.id))
          .sort()
          .join(","),
      ),
    };
    if (isExp) {
      snap.t = this.exploreType;
      snap.ys = this.yearSortOrder || "";
    } else snap.mt = this[cfg.mtypeProp] || "all";
    return JSON.stringify(snap);
  },
  syncFilterConfirmBtn: function (scope) {
    const cfg = this._filterScopeCfg(scope);
    const btn = this.$g(cfg.btnId);
    if (!btn) return;
    const snap = this._appliedFilterSnap[scope];
    btn.style.display =
      Boolean(snap && this._getFilterSnapshot(scope) !== snap) &&
      this[cfg.expKey]
        ? "inline-flex"
        : "none";
  },
  _closeScopeFilterDrops: function (scope) {
    const bar = this.$g(this._filterScopeCfg(scope).barId);
    if (!bar) return;
    bar.querySelectorAll(".comp-net-dropdown").forEach((d) => {
      d.style.display = "none";
      d.innerHTML = "";
      d.style.minWidth = "";
      d.style.width = "";
    });
    bar
      .querySelectorAll("input.filter-multi-input:not([readonly])")
      .forEach((inp) => {
        if (inp.value) {
          inp.value = "";
          this.syncMultiInputUI(inp, false);
        }
      });
  },
  _syncDropSelected: function (key, scope) {
    if (scope === "block") return;
    const fieldKey = this.getFieldKey(key);
    const drop = this.$g(this.getScopePrefix(scope) + fieldKey + "-drop");
    if (!drop || drop.style.display !== "block") return;
    const t =
      scope === "person" || scope === "source" ? null : this.exploreType;
    const ids = new Set(
      this.getMultiList(key, t, scope).map((i) => String(i.id)),
    );
    drop.querySelectorAll(".comp-net-item").forEach((el) => {
      el.classList.toggle(
        "is-selected",
        ids.has(el.getAttribute("data-opt-id")),
      );
    });
  },
  _captureAppliedFilterState: function (scope) {
    this._appliedFilterSnap[scope] = this._getFilterSnapshot(scope);
    const cfg = this._filterScopeCfg(scope);
    const isExp = scope === "explore";
    const multi = {};
    cfg.keys.forEach((k) => {
      multi[k] = this.getMultiList(
        k,
        isExp ? this.exploreType : null,
        scope,
      ).map((it) => ({ ...it }));
    });
    const tInp = this.$g(`${cfg.pfx}-type-input`);
    const st = {
      type: this.$g(`${cfg.pfx}-type`)?.value || cfg.defType,
      typeName: tInp?.dataset?.selLabel || tInp?.value || "",
      multi,
    };
    if (isExp) {
      st.t = this.exploreType;
      st.ys = this.yearSortOrder || null;
    } else st.mtype = this[cfg.mtypeProp] || "all";
    this._appliedFilterState[scope] = st;
  },
  _hasAppliedFilters: function (scope) {
    const st = this._appliedFilterState[scope];
    if (!st) return true;
    if (!["explore", "person", "source"].includes(scope)) return false;
    const cfg = this._filterScopeCfg(scope);
    const isExp = scope === "explore";
    if (isExp)
      return Boolean(
        (st.type && st.type !== "all") ||
        st.ys ||
        cfg.keys.some((k) => {
          const l = st.multi[k] || [];
          return k === "genre"
            ? l.some((it) => it.id !== "anime")
            : l.length > 0;
        }),
      );
    return Boolean(
      st.type ||
      (st.mtype && st.mtype !== "all") ||
      cfg.keys.some((k) => (st.multi[k] || []).length > 0),
    );
  },
  _revertUnappliedFilters: function (scope) {
    this._closeScopeFilterDrops(scope);
    const snap = this._appliedFilterSnap[scope];
    const st = this._appliedFilterState[scope];
    if (!snap || !st || this._getFilterSnapshot(scope) === snap) return;
    const cfg = this._filterScopeCfg(scope);
    const tId = this.$g(`${cfg.pfx}-type`),
      tInp = this.$g(`${cfg.pfx}-type-input`);
    if (tId) tId.value = st.type || cfg.defType;
    if (tInp) {
      tInp.value = "";
      tInp.dataset.selLabel = st.typeName || "";
    }
    this.updateTypeInputWidth(scope);
    if (scope === "explore") {
      this.yearSortOrder = st.ys || null;
      this.syncYearSortBtns("year-sort", this.yearSortOrder);
      this.initExploreMulti();
      const mMap = this.exploreMulti?.[this.exploreType];
      if (mMap)
        cfg.keys.forEach((k) => {
          mMap[k] = (st.multi[k] || []).map((it) => ({ ...it }));
        });
    } else {
      if (this[cfg.multiProp])
        cfg.keys.forEach((k) => {
          this[cfg.multiProp][k] = (st.multi[k] || []).map((it) => ({ ...it }));
        });
      this._setCatalogTypeFilter(scope, st.mtype || "all", false);
    }
    this.renderAllFilterTags(scope);
  },
  _confirmScopeFilters: function (scope, applyFn) {
    this._closeScopeFilterDrops(scope);
    this._captureAppliedFilterState(scope);
    this.syncFilterConfirmBtn(scope);
    applyFn();
    this.closeActiveFilterModal();
  },
  confirmExploreFilters: function () {
    this._confirmScopeFilters("explore", () => {
      this.saveExplorePrefs();
      this.resetExplore();
    });
  },
  confirmPersonFilters: function () {
    this._confirmScopeFilters("person", () => this.applyPersonFilters());
  },
  confirmSourceFilters: function () {
    this._confirmScopeFilters("source", () => this.applySourceFilters());
  },
  _clearFilterInputDrop: function (key, scope = "explore") {
    const fieldKey = this.getFieldKey(key);
    const pfx = this.getScopePrefix(scope);
    const drop = this.$g(`${pfx}${fieldKey}-drop`);
    if (drop) {
      drop.style.display = "none";
      drop.innerHTML = "";
    }
    const inp = this.$g(`${pfx}${fieldKey}-input`);
    if (inp) inp.value = "";
  },
  _afterMultiFilterChange: function (key, scope) {
    if (scope !== "person" && scope !== "source") this.updateGenre2Visibility();
    this.renderFilterTags(key, scope);
    if (scope === "person") {
      this.updatePersonFilterToggleUI();
    } else if (scope === "source") {
      this.updateSourceFilterToggleUI();
    } else if (scope !== "block") {
      this.updateExploreFilterToggleUI();
    }
  },
  addMultiFilter: function (key, id, name, dept = "", scope = "explore") {
    const isBlock = scope === "block";
    const isPerson = scope === "person";
    const isSource = scope === "source";
    const t = this.exploreType;
    if (isBlock) this._clearFilterInputDrop(key, scope);
    if (!id || id === "all") {
      const mMap = isBlock
        ? this.blockMulti
        : isPerson
          ? this.personMulti
          : isSource
            ? this.sourceMulti
            : this.exploreMulti?.[t];
      if (mMap) mMap[key] = [];
      if (key === "genre") {
        if (isBlock && this.blockMulti) {
          this.blockMulti.genre2 = [];
          this.renderFilterTags("genre2", "block");
        } else if (!isPerson && !isSource) {
          this.resetExploreKeys(
            t,
            ["genre2", "aniTag", "season", "aniStudio", "aniStaff"],
            ["specials"],
          );
        }
      }
      if (!isBlock) this._syncDropSelected(key, scope);
      this._afterMultiFilterChange(key, scope);
      return;
    }
    if (
      !isBlock &&
      !isPerson &&
      !isSource &&
      key === "genre" &&
      id === "anime"
    ) {
      this.exploreMulti[t][key] = [
        { id: "anime", name: String(name || "Anime") },
      ];
      this.resetExploreKeys(t, ["compNet", "person"], ["top_rated", "revenue"]);
      this.exploreMulti[t].country = (
        this.exploreMulti[t].country || []
      ).filter((c) => ["CN", "JP", "KR"].includes(c.id));
      this.renderFilterTags("country", "explore");
    } else {
      const list = this.getMultiList(
        key,
        isBlock ? "block" : isPerson || isSource ? null : t,
        scope,
      );
      if (list.some((item) => String(item.id) === String(id))) return;
      list.push(
        isBlock
          ? { id: String(id), name: String(name || id) }
          : {
              id: String(id),
              name: String(name || id),
              dept: String(dept || ""),
            },
      );
    }
    if (!isBlock) this._syncDropSelected(key, scope);
    this._afterMultiFilterChange(key, scope);
  },
  removeMultiFilter: function (key, id, scope = "explore") {
    const isBlock = scope === "block",
      isPerson = scope === "person",
      isSource = scope === "source";
    const t = this.exploreType;
    const list = this.getMultiList(
      key,
      isBlock ? "block" : isPerson || isSource ? null : t,
      scope,
    );
    const idx = list.findIndex((item) => String(item.id) === String(id));
    if (idx > -1) {
      list.splice(idx, 1);
      if (
        !isBlock &&
        !isPerson &&
        !isSource &&
        key === "genre" &&
        id === "anime"
      ) {
        if (!list.some((item) => item.id === "anime")) {
          this.resetExploreKeys(
            t,
            ["genre2", "aniTag", "season", "aniStudio", "aniStaff"],
            ["specials"],
          );
        }
      }
      if (!isBlock) this._syncDropSelected(key, scope);
      this._afterMultiFilterChange(key, scope);
    }
  },
  _resetExploreFilterInputs: function (preserveAnime = false) {
    const tId = this.$g("filter-type"),
      tInp = this.$g("filter-type-input"),
      tClr = this.$g("filter-type-clear");
    if (tId) tId.value = "all";
    if (tInp) {
      tInp.value = "";
      tInp.dataset.selLabel = "";
    }
    if (tClr) tClr.style.display = "none";
    this.updateTypeInputWidth();
    const t = this.exploreType;
    const animeEntry =
      preserveAnime &&
      this.exploreMulti &&
      this.exploreMulti[t] &&
      Array.isArray(this.exploreMulti[t].genre)
        ? this.exploreMulti[t].genre.find((item) => item.id === "anime")
        : null;
    if (this.exploreMulti && this.exploreMulti[t])
      this.filterKeys.forEach((k) => {
        this.exploreMulti[t][k] = [];
      });
    if (animeEntry) this.exploreMulti[t].genre = [animeEntry];
    this.filterKeys.forEach((k) => {
      const inp = this.$g(`filter-${this.getFieldKey(k)}-input`);
      if (inp) inp.value = "";
    });
    this.yearSortOrder = null;
  },
  toggleAnimeExplore: function () {
    const t = this.exploreType;
    const hasAnime = this.getMultiList("genre").some(
      (item) => item.id === "anime",
    );
    if (!this._exploreModeSaved) this._exploreModeSaved = {};
    const snapKey = t + "_" + (hasAnime ? "anime" : "tmdb");
    const nextKey = t + "_" + (hasAnime ? "tmdb" : "anime");
    const curMulti = {};
    this.filterKeys.forEach((k) => {
      curMulti[k] = this.getMultiList(k, t).map((it) => ({ ...it }));
    });
    this._exploreModeSaved[snapKey] = {
      type: this.$g("filter-type")?.value || "all",
      typeName:
        this.$g("filter-type-input")?.dataset?.selLabel ||
        this.$g("filter-type-input")?.value ||
        "",
      ys: this.yearSortOrder || null,
      multi: curMulti,
    };
    const restored = this._exploreModeSaved[nextKey] || null;
    this._resetExploreFilterInputs();
    if (restored) {
      const tId = this.$g("filter-type"),
        tInp = this.$g("filter-type-input");
      if (tId) tId.value = restored.type || "all";
      if (tInp) {
        tInp.value = "";
        tInp.dataset.selLabel = restored.typeName || "";
      }
      this.updateTypeInputWidth("explore");
      this.yearSortOrder = restored.ys || null;
      this.syncYearSortBtns("year-sort", this.yearSortOrder);
      this.initExploreMulti();
      const mMap = this.exploreMulti?.[t];
      if (mMap)
        this.filterKeys.forEach((k) => {
          mMap[k] = (restored.multi[k] || []).map((it) => ({ ...it }));
        });
    }
    if (
      !hasAnime &&
      !this.getMultiList("genre", t).some((it) => it.id === "anime")
    ) {
      this.initExploreMulti();
      if (this.exploreMulti?.[t])
        this.exploreMulti[t].genre.push({ id: "anime", name: "Anime" });
    }
    this.updateGenre2Visibility();
    this.renderAllFilterTags();
    this._captureAppliedFilterState("explore");
    this.saveExplorePrefs();
    this.updateExploreFilterToggleUI();
    this.resetExplore();
  },
  updateAnimeBtnUI: function () {
    const btn = this.$g("btn-explore-anime");
    if (!btn) return;
    const hasAnime = this.getMultiList("genre").some(
      (item) => item.id === "anime",
    );
    btn.classList.toggle("active", hasAnime);
  },
  shuffleArray: function (arr, rand = Math.random) {
    if (!Array.isArray(arr)) return arr;
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  },
  updateRandomBtnUI: function () {
    const btn = this.$g("btn-explore-random");
    if (!btn) return;
    btn.classList.toggle("active", Boolean(this.exploreRandomActive));
  },
  resetExploreRandom: function (skipUI = false) {
    this.exploreRandomActive = false;
    this.exploreRandomPool = [];
    this.exploreRandomAniPool = [];
    this.exploreRandomPersonList = null;
    if (!skipUI) this.updateRandomBtnUI();
  },
  toggleExploreRandom: function () {
    const next = !this.exploreRandomActive;
    this.resetExploreRandom(true);
    this.exploreRandomActive = next;
    this.updateRandomBtnUI();
    this.resetExplore(false);
  },
  updateGenre2Visibility: function () {
    const hasAnime = this.getMultiList("genre").some(
      (item) => item.id === "anime",
    );
    this.updateAnimeBtnUI();
    const bcHasAnime = this.getMultiList("genre", "block").some(
      (item) => item.id === "anime",
    );
    const map = {
      "filter-genre-wrap": !hasAnime,
      "filter-genre2-wrap": hasAnime,
      "filter-ani-tag-wrap": hasAnime,
      "filter-season-wrap": hasAnime,
      "filter-ani-studio-wrap": hasAnime,
      "filter-ani-staff-wrap": hasAnime,
      "filter-comp-net-wrap": !hasAnime,
      "filter-person-wrap": !hasAnime,
      "bc-genre2-wrap": bcHasAnime,
    };
    for (const id in map) {
      const el = this.$g(id);
      if (el) {
        if (id.startsWith("filter-")) {
          if (this.exploreType === "person" || this.exploreType === "company")
            continue;
          el.style.display =
            this.exploreFilterExpanded && map[id] ? "inline-flex" : "none";
        } else {
          el.style.display = map[id] ? "inline-flex" : "none";
        }
      }
    }
  },
  _buildGroupedFilterTagsHtml: function (groups, interactive = false) {
    const out = [];
    for (let i = 0; i < groups.length; i++) {
      const items = groups[i];
      if (!items || items.length === 0) continue;
      for (let j = 0; j < items.length; j++) {
        const it = items[j];
        if (interactive) {
          out.push(
            '<span class="filter-minimized-tag"><span class="filter-min-item"><span>' +
              it.label +
              "</span>" +
              (it.delCall
                ? '<button type="button" class="filter-tag-del" onclick="event.stopPropagation();' +
                  it.delCall +
                  '">&times;</button>'
                : "") +
              "</span></span>",
          );
        } else {
          out.push(
            '<span class="filter-minimized-tag">' + it.label + "</span>",
          );
        }
      }
    }
    return out.join("");
  },
  renderFilterTags: function (key, scope = "explore") {
    const isBlock = scope === "block";
    const isPerson = scope === "person";
    const isSource = scope === "source";
    const fieldKey = this.getFieldKey(key);
    const prefix = this.getScopePrefix(scope, false);
    const cont = this.$g(`${prefix}-${fieldKey}-tags`);
    if (!cont) return;
    const list = this.getMultiList(key, null, scope);
    const isAnimeGenre =
      !isBlock &&
      !isPerson &&
      !isSource &&
      key === "genre" &&
      list.some((item) => item.id === "anime");
    const effectiveList =
      !isBlock && !isPerson && !isSource && key === "genre"
        ? list.filter((item) => item.id !== "anime")
        : list;
    const defaults = {
      season: "Season",
      genre: "Genre",
      genre2: "Genre",
      aniTag: "Tags",
      "exp-role": this.exploreType === "company" ? "Type" : "Department",
      year: "Year",
      country: "Country",
      compNet: isPerson
        ? "Network"
        : isBlock
          ? "Studio / Network"
          : this.exploreType === "movie"
            ? "Studio"
            : "Network",
      person: "Cast & Crew",
      aniStudio: "Studios",
      aniStaff: "Staff",
    };
    const defText = defaults[key] || "";
    if (isBlock) {
      const tagsHtml = list
        .map(
          (item) =>
            '<span class="filter-tag"><span style="pointer-events:none;">' +
            item.name +
            '</span><button type="button" class="filter-tag-del" onclick="event.stopPropagation();app.removeBlockFilter(\'' +
            key +
            "','" +
            item.id +
            "')\">&times;</button></span>",
        )
        .join("");
      const addBtnHtml =
        list.length > 0
          ? `<span class="filter-add-btn" id="${prefix}-${fieldKey}-add-btn">${PLUS_SVG(11, 11, 4)}</span>`
          : "";
      cont.innerHTML = tagsHtml + addBtnHtml;
    } else {
      const addBtnHtml =
        effectiveList.length > 0 && !isAnimeGenre
          ? `<span class="filter-add-btn" id="${prefix}-${fieldKey}-add-btn">${PLUS_SVG(11, 11, 3.2)}</span>`
          : "";
      cont.innerHTML = addBtnHtml;
    }
    const inp = this.$g(`${prefix}-${fieldKey}-input`);
    const box = inp ? inp.closest(".filter-multi-box") : null;
    const boxWidthMap = {
      season: "84px",
      year: "72px",
      genre: "84px",
      genre2: "84px",
      aniTag: "74px",
      "exp-role": this.exploreType === "company" ? "84px" : "114px",
      compNet: isPerson ? "98px" : isBlock ? "140px" : "98px",
      country: "98px",
      person: "126px",
      aniStudio: "98px",
      aniStaff: "98px",
    };
    const defBoxWidth =
      key === "aniTag" && inp && document.activeElement === inp
        ? "112px"
        : boxWidthMap[key] || "88px";
    if (box) {
      box.classList.toggle(
        "has-selections",
        effectiveList.length > 0 && !isBlock,
      );
      box.style.width =
        isBlock && effectiveList.length > 0 ? "fit-content" : defBoxWidth;
    }
    if (inp) {
      this.syncMultiInputUI(inp);
      if (!isBlock || effectiveList.length === 0) {
        inp.style.display = "inline-block";
        inp.placeholder =
          key === "aniTag" &&
          document.activeElement === inp &&
          effectiveList.length === 0
            ? 'e.g. "Isekai"'
            : defText;
        if (key === "aniTag" && !inp._hasAniTagPlaceholder) {
          inp._hasAniTagPlaceholder = true;
          inp.addEventListener("focus", () => {
            const b = inp.closest(".filter-multi-box");
            if (
              b &&
              !b.classList.contains("has-selections") &&
              b.querySelectorAll(".filter-tag").length === 0
            ) {
              inp.placeholder = 'e.g. "Isekai"';
              b.style.width = "112px";
            }
          });
          inp.addEventListener("blur", () => {
            const b = inp.closest(".filter-multi-box");
            if (
              b &&
              !b.classList.contains("has-selections") &&
              b.querySelectorAll(".filter-tag").length === 0
            ) {
              inp.placeholder = "Tags";
              b.style.width = inp.value ? "fit-content" : "74px";
            }
          });
        }
        const compact = !isBlock && effectiveList.length > 0;
        inp.style.width = compact ? "" : "100%";
        inp.style.minWidth = "0";
        inp.style.padding = compact ? "0" : "0 4px";
      }
    }
  },
  renderAllFilterTags: function (scope = "explore") {
    if (scope === "explore" || scope === "block") this.updateGenre2Visibility();
    const keyMap = {
      person: this.personFilterKeys,
      source: this.sourceFilterKeys,
      block: this.blockKeys,
    };
    (keyMap[scope] || this.filterKeys).forEach((k) =>
      this.renderFilterTags(k, scope),
    );
  },
  personFilterKeys: ["genre", "year", "country"],
  sourceFilterKeys: ["genre", "year", "country", "person"],
  _openFilterModal: function (scope) {
    const ovl = this.$g("filter-modal-overlay");
    this._activeFilterModalScope = scope;
    if (scope === "block") {
      const menu = this.$g("cat-block-menu");
      if (menu) {
        menu.style.display = "flex";
        menu.classList.add("filter-modal-open");
      }
    } else {
      const cfg = this._filterScopeCfg(scope);
      this[cfg.expKey] = true;
      const bar = this.$g(cfg.barId);
      if (bar) bar.classList.add("filter-modal-open");
      this[cfg.uiFn]();
    }
    if (ovl) ovl.classList.add("active");
    document.body.classList.add("modal-open");
    if (
      !window.history.state ||
      window.history.state.modal !== "filter_modal"
    ) {
      window.history.pushState(
        {
          ...(window.history.state || {}),
          modal: "filter_modal",
          view: this.currentView,
        },
        "",
        window.location.href,
      );
    }
  },
  closeActiveFilterModal: function (e = null, fromPopState = false) {
    if (e && e.target && e.target.id !== "filter-modal-overlay") return;
    const ovl = this.$g("filter-modal-overlay");
    const scope = this._activeFilterModalScope;
    const isAnyOpen = Boolean(
      scope || (ovl && ovl.classList.contains("active")),
    );
    if (!isAnyOpen) return;
    if (
      !fromPopState &&
      window.history.state &&
      window.history.state.modal === "filter_modal"
    ) {
      window.history.back();
      return;
    }
    this._activeFilterModalScope = null;
    if (ovl) ovl.classList.remove("active");
    if (scope === "block") {
      const menu = this.$g("cat-block-menu");
      const btn = this.$g("btn-toggle-cat-block");
      if (menu) {
        menu.classList.remove("filter-modal-open");
        menu.style.display = "none";
        menu.querySelectorAll(".comp-net-dropdown").forEach((d) => {
          d.style.display = "none";
          d.innerHTML = "";
        });
      }
      if (btn) btn.classList.remove("active");
    } else {
      ["explore", "person", "source"].forEach((sc) => {
        const cfg = this._filterScopeCfg(sc);
        const bar = this.$g(cfg.barId);
        if (
          this[cfg.expKey] ||
          (bar && bar.classList.contains("filter-modal-open"))
        ) {
          this[cfg.expKey] = false;
          if (bar) bar.classList.remove("filter-modal-open");
          this._revertUnappliedFilters(sc);
          this[cfg.uiFn]();
        }
      });
    }
    this.syncModalOpen();
  },
  _toggleFilterBar: function (scope, forceState = null) {
    const expKey = this._filterScopeCfg(scope).expKey;
    if (forceState !== null ? Boolean(forceState) : !this[expKey])
      this._openFilterModal(scope);
    else this.closeActiveFilterModal();
  },
  togglePersonFilterBar: function (forceState = null) {
    this._toggleFilterBar("person", forceState);
  },
  _syncMinimizedFilterBar: function (
    bar,
    infoWrap,
    clearBtn,
    exp,
    hasActive,
    groups,
    clearFn,
    minClearId = "",
  ) {
    if (!exp) {
      bar.querySelectorAll(".comp-net-dropdown").forEach((d) => {
        d.style.display = "none";
        d.innerHTML = "";
      });
    }
    const modalTagsEl = bar.querySelector(".filter-modal-tags");
    if (modalTagsEl) {
      if (exp && hasActive && groups && groups.length > 0) {
        modalTagsEl.innerHTML = this._buildGroupedFilterTagsHtml(groups, true);
        modalTagsEl.style.display = "flex";
      } else {
        modalTagsEl.innerHTML = "";
        modalTagsEl.style.display = "none";
      }
    }
    if (infoWrap) {
      if (!exp && hasActive && groups && groups.length > 0) {
        const idAttr = minClearId ? ' id="' + minClearId + '"' : "";
        const tagsHtml = this._buildGroupedFilterTagsHtml(groups, false);
        const clrHtml =
          '<button type="button" class="filter-clear-all-btn"' +
          idAttr +
          ' onclick="app.' +
          clearFn +
          '()">&times;</button>';
        infoWrap.innerHTML = tagsHtml + clrHtml;
        infoWrap.style.display = "inline-flex";
      } else if (!exp) {
        infoWrap.innerHTML = "";
        infoWrap.style.display = "none";
      }
    }
    if (clearBtn)
      clearBtn.style.display = hasActive && exp ? "inline-flex" : "none";
    bar.classList.toggle("has-active-filters", Boolean(hasActive));
    bar.classList.toggle("minimized", !exp);
  },
  _updateCatalogFilterToggleUI: function (scope) {
    const isSrc = scope === "source";
    const pfx = isSrc ? "sf" : "pf";
    const keys = isSrc ? this.sourceFilterKeys : this.personFilterKeys;
    const exp = isSrc ? this.sourceFilterExpanded : this.personFilterExpanded;
    const clearFn = isSrc ? "clearSourceFilters" : "clearPersonFilters";
    const toggleBtn = this.$g("btn-" + scope + "-filter-toggle");
    const bar = this.$g(scope + "-catalog-filter-bar");
    const infoWrap = this.$g(scope + "-filter-minimized-info");
    const clearBtn = this.$g(pfx + "-clear-all-btn");
    if (!toggleBtn || !bar) return;
    const curType = this.$g(pfx + "-type")?.value || "";
    const curMType =
      (isSrc ? this.sourceTypeFilter : this.personTypeFilter) || "all";
    const isTypeCustom = Boolean(curType);
    const isMTypeCustom = Boolean(curMType && curMType !== "all");
    const hasMulti = keys.some(
      (k) => this.getMultiList(k, null, scope).length > 0,
    );
    const hasActive = isTypeCustom || isMTypeCustom || hasMulti;
    toggleBtn.classList.toggle("active", Boolean(exp));
    const groups = [];
    if (hasActive && infoWrap) {
      if (isTypeCustom) {
        const fallbackName =
          curType === "known_for"
            ? "Known For"
            : curType === "other"
              ? "Other"
              : curType;
        const tName =
          this.$g(pfx + "-type-input")?.dataset?.selLabel ||
          this.$g(pfx + "-type-input")?.value ||
          fallbackName;
        if (tName)
          groups.push([
            { label: tName, delCall: "app.clearType('" + scope + "')" },
          ]);
      }
      if (isMTypeCustom)
        groups.push([
          {
            label: curMType === "movie" ? "Movies" : "Shows",
            delCall: "app.clearCatalogMediaType('" + scope + "')",
          },
        ]);
      keys.forEach((k) => {
        const items = [];
        this.getMultiList(k, null, scope).forEach((it) => {
          if (it && it.name)
            items.push({
              label: it.name,
              delCall:
                "app.removeMultiFilter('" +
                k +
                "','" +
                it.id +
                "','" +
                scope +
                "')",
            });
        });
        if (items.length > 0) groups.push(items);
      });
    }
    this._syncMinimizedFilterBar(
      bar,
      infoWrap,
      clearBtn,
      Boolean(exp),
      Boolean(hasActive),
      groups,
      clearFn,
    );
    this.syncFilterConfirmBtn(scope);
  },
  updatePersonFilterToggleUI: function () {
    this._updateCatalogFilterToggleUI("person");
  },
  _clearCatalogFilters: function (scope) {
    const hadApplied = this._hasAppliedFilters(scope);
    const isSrc = scope === "source";
    const pfx = isSrc ? "sf" : "pf";
    const keys = isSrc ? this.sourceFilterKeys : this.personFilterKeys;
    const multi = isSrc ? this.sourceMulti : this.personMulti;
    const tHidden = this.$g(pfx + "-type");
    const tInp = this.$g(pfx + "-type-input");
    const tClr = this.$g(pfx + "-type-clear");
    if (tHidden) tHidden.value = "";
    if (tInp) {
      tInp.value = "";
      tInp.dataset.selLabel = "";
    }
    if (tClr) tClr.style.display = "none";
    this.updateTypeInputWidth(scope);
    if (multi)
      keys.forEach((k) => {
        multi[k] = [];
      });
    keys.forEach((k) => {
      const inp = this.$g(pfx + "-" + this.getFieldKey(k) + "-input");
      if (inp) inp.value = "";
    });
    document
      .querySelectorAll("#" + scope + "-catalog-filter-bar .comp-net-dropdown")
      .forEach((d) => {
        d.style.display = "none";
        d.innerHTML = "";
      });
    this.renderAllFilterTags(scope);
    this._setCatalogTypeFilter(scope, "all", false);
    if (hadApplied) {
      if (isSrc) this.applySourceFilters();
      else this.applyPersonFilters();
    } else {
      this._updateCatalogFilterToggleUI(scope);
    }
    if (this._activeFilterModalScope === scope) this.closeActiveFilterModal();
  },
  clearPersonFilters: function () {
    this._clearCatalogFilters("person");
  },
  _filterCatalogList: function (scope, list, searchQ, typeTab) {
    const isPerson = scope === "person";
    if (searchQ)
      list = list.filter((it) =>
        (it.title || it.name || it.original_title || it.original_name || "")
          .toLowerCase()
          .includes(searchQ),
      );
    if (typeTab !== "all")
      list = list.filter(
        (it) => (it.media_type || (it.title ? "movie" : "tv")) === typeTab,
      );
    const genreList = this.getMultiList("genre", null, scope);
    if (genreList.length > 0) {
      list = list.filter((it) => {
        const gIds = (it.genre_ids || []).map(String);
        const gNames = (it.genres || []).map((g) => String(g.id || g));
        return genreList.every(
          (g) => gIds.includes(String(g.id)) || gNames.includes(String(g.id)),
        );
      });
    }
    const yearList = this.getMultiList("year", null, scope);
    if (yearList.length > 0) {
      const yStrs = yearList.map((y) => String(y.id || y.val || y));
      list = list.filter((it) =>
        yStrs.includes(
          String((isPerson ? it.actingYear : "") || this.getItemYear(it) || ""),
        ),
      );
    }
    const countryList = this.getMultiList("country", null, scope);
    if (countryList.length > 0) {
      const cCodes = countryList.map((c) => String(c.id || c));
      list = list.filter((it) => cCodes.includes(this.getCountryCode(it)));
    }
    return list;
  },
  applyPersonFilters: function () {
    if (!this.personAllCredits) return;
    const typeTab = this.personTypeFilter || "all";
    let list = this._filterCatalogList(
      "person",
      this.personAllCredits,
      (this.personSearchQuery || "").trim().toLowerCase(),
      typeTab,
    );
    const sOrder = this.personYearSort || "desc";
    const pSortType = this.$g("pf-type")?.value || "";
    if (pSortType === "known_for") {
      list = this.filterPersonKnownFor(list, sOrder);
    } else if (pSortType === "other") {
      const kfKeys = new Set(
        this.filterPersonKnownFor(list, sOrder).map(
          (c) => (c.media_type || (c.title ? "movie" : "tv")) + "_" + c.id,
        ),
      );
      list = this.sortMediaByYear(
        list.filter(
          (c) =>
            !kfKeys.has(
              (c.media_type || (c.title ? "movie" : "tv")) + "_" + c.id,
            ),
        ),
        sOrder,
        "actingYear",
      );
    } else {
      list = this.sortMediaByYear([...list], sOrder, "actingYear");
    }
    this.personFilteredCredits = list;
    const countHeading = this.$g("person-titles-heading");
    if (countHeading) {
      const count = list.length;
      countHeading.textContent =
        count +
        (typeTab === "movie"
          ? " Movies"
          : typeTab === "tv"
            ? " Shows"
            : " Titles");
      countHeading.style.display = "block";
    }
    this._renderCatalogInitialBatch(
      "person-filmography-grid",
      "personRenderedCount",
      list,
      typeTab,
      () => this.bindPersonTvCardClicks(),
    );
    this._captureAppliedFilterState("person");
    this.updatePersonFilterToggleUI();
  },
  _renderCatalogInitialBatch: function (
    gridId,
    countProp,
    list,
    typeTab,
    afterFn = null,
  ) {
    const grid = this.$g(gridId);
    if (!grid) return;
    const initialBatch = list.slice(0, 30);
    this[countProp] = initialBatch.length;
    if (initialBatch.length === 0) {
      grid.innerHTML =
        '<div class="msg-box">No ' +
        (typeTab === "movie"
          ? "movies"
          : typeTab === "tv"
            ? "shows"
            : "titles") +
        " found.</div>";
    } else {
      grid.innerHTML = initialBatch
        .map((it) =>
          this.buildCard(it, it.media_type || (it.title ? "movie" : "tv")),
        )
        .join("");
      this.markImgsLoaded(grid.querySelectorAll("img"));
      if (afterFn) afterFn();
    }
  },
  toggleSourceFilterBar: function (forceState = null) {
    this._toggleFilterBar("source", forceState);
  },
  updateSourceFilterToggleUI: function () {
    this._updateCatalogFilterToggleUI("source");
  },
  clearSourceFilters: function () {
    this._clearCatalogFilters("source");
  },
  applySourceFilters: async function () {
    if (!this.sourceAllTitles) return;
    const typeTab = this.sourceTypeFilter || "all";
    let list = this._filterCatalogList(
      "source",
      this.sourceAllTitles,
      (this.sourceSearchQuery || "").trim().toLowerCase(),
      typeTab,
    );
    const personList = this.getMultiList("person", null, "source");
    if (personList.length > 0) {
      const pCreditsSets = await Promise.all(
        personList.map(async (p) => {
          try {
            const key = this.getTmdbAnimeKey();
            const [mCred, tCred] = await Promise.all([
              this.api(`/person/${p.id}/movie_credits`, {}, key).catch(
                () => null,
              ),
              this.api(`/person/${p.id}/tv_credits`, {}, key).catch(() => null),
            ]);
            const pIds = new Set();
            [mCred?.cast, mCred?.crew, tCred?.cast, tCred?.crew].forEach(
              (arr) =>
                (arr || []).forEach((c) => {
                  if (c?.id) pIds.add(String(c.id));
                }),
            );
            return pIds;
          } catch (e) {
            return new Set();
          }
        }),
      );
      list = list.filter((item) =>
        pCreditsSets.every((pSet) => pSet.has(String(item.id))),
      );
    }
    const sOrder = this.sourceYearSort || "desc";
    const sortType = this.$g("sf-type")?.value;
    if (sortType === "trending" || sortType === "top_rated") {
      list = [...list].sort((a, b) => {
        let diff =
          sortType === "trending"
            ? (b.popularity || 0) +
              (b.vote_count || 0) * 0.1 -
              ((a.popularity || 0) + (a.vote_count || 0) * 0.1)
            : (b.vote_average || 0) - (a.vote_average || 0);
        if (diff === 0 && sortType === "top_rated")
          diff = (b.vote_count || 0) - (a.vote_count || 0);
        if (diff !== 0) return sOrder === "asc" ? -diff : diff;
        const yA = this.getItemYear(a) || "",
          yB = this.getItemYear(b) || "";
        return sOrder === "asc" ? yA.localeCompare(yB) : yB.localeCompare(yA);
      });
    } else {
      list = this.sortMediaByYear([...list], sOrder);
    }
    this.sourceFilteredTitles = list;
    const countHeading = this.$g("source-titles-heading");
    if (countHeading) {
      const count = list.length;
      const hasFilterActive =
        this.sourceFilterKeys.some(
          (k) => this.getMultiList(k, null, "source").length > 0,
        ) ||
        Boolean(this.$g("sf-type")?.value) ||
        Boolean((this.sourceSearchQuery || "").trim());
      if (typeTab === "movie")
        countHeading.textContent =
          (hasFilterActive ? count : this.sourceMovieTotalResults || count) +
          " Movies";
      else if (typeTab === "tv")
        countHeading.textContent =
          (hasFilterActive ? count : this.sourceTvTotalResults || count) +
          " Shows";
      else
        countHeading.textContent =
          (hasFilterActive ? count : this.sourceTotalResults || count) +
          " Titles";
    }
    this._renderCatalogInitialBatch(
      "source-titles-grid",
      "sourceRenderedCount",
      list,
      typeTab,
    );
    this._captureAppliedFilterState("source");
    this.updateSourceFilterToggleUI();
  },
  syncYearSortBtns: function (prefix, order) {
    const isExplore = prefix === "year-sort";
    const isSearch = prefix === "search-year-sort";
    const isActive = Boolean(order === "desc" || order === "asc");
    const pairVal = isExplore ? null : order;
    ["desc", "asc"].forEach((opt) => {
      const el = this.$g(`${prefix}-${opt}-btn`);
      if (el) el.classList.toggle("active", pairVal === opt);
    });
    const btn = this.$g(`${prefix}-btn`);
    const lbl = this.$g(`${prefix}-label`);
    if (btn) {
      btn.classList.toggle("has-active-sort", !isExplore && isActive);
      btn.classList.toggle("has-active-border", isExplore && isActive);
    }
    if (lbl) {
      const txt = isExplore
        ? "Order"
        : order === "desc"
          ? "Newest"
          : order === "asc"
            ? "Oldest"
            : "Order";
      lbl.textContent = isSearch ? "" : txt;
      lbl.style.display = isSearch ? "none" : "";
    }
  },
  cycleExploreYearSort: function () {
    const next = !this.yearSortOrder
      ? "desc"
      : this.yearSortOrder === "desc"
        ? "asc"
        : null;
    this.setYearSort(next);
  },
  cyclePersonYearSort: function () {
    this.setPersonYearSort(
      (this.personYearSort || "desc") === "desc" ? "asc" : "desc",
    );
  },
  cycleSourceYearSort: function () {
    this.setSourceYearSort(
      (this.sourceYearSort || "desc") === "desc" ? "asc" : "desc",
    );
  },
  setYearSort: function (order) {
    this.yearSortOrder = !order || this.yearSortOrder === order ? null : order;
    this.syncYearSortBtns("year-sort", this.yearSortOrder);
    this.updateExploreFilterToggleUI();
  },
  updateYearSortVisibility: function () {
    const wrap = this.$g("year-sort-wrap");
    if (!wrap) return;
    const t = this.exploreType;
    if (t === "person" || t === "company") {
      wrap.style.display = "none";
      this.yearSortOrder = null;
      return;
    }
    wrap.style.display = "inline-flex";
    this.syncYearSortBtns("year-sort", this.yearSortOrder);
  },
  saveExplorePrefs: function () {
    const t = this.exploreType;
    if (!this.explorePrefs) this.explorePrefs = { movie: {}, tv: {} };
    if (!this.explorePrefs[t]) this.explorePrefs[t] = {};
    this.explorePrefs[t].type = this.$g("filter-type")?.value || "all";
    this.explorePrefs[t].typeName =
      this.$g("filter-type-input")?.dataset?.selLabel ||
      this.$g("filter-type-input")?.value ||
      "";
    this.filterKeys.forEach((k) => {
      this.explorePrefs[t][k] = this.getMultiList(k, t);
    });
    this.$storeSet("explorePrefs", this.explorePrefs);
    this.updateExploreFilterToggleUI();
  },
  toggleExploreFilterBar: function (forceState = null) {
    this._toggleFilterBar("explore", forceState);
  },
  updateExploreFilterToggleUI: function () {
    const toggleBtn = this.$g("btn-filter-toggle");
    const bar = this.$g("explore-filter-bar");
    const infoWrap = this.$g("filter-minimized-info");
    const clearBtn = this.$g("filter-clear-all-btn");
    if (!toggleBtn || !bar) return;
    const isTypeCustom = (this.$g("filter-type")?.value || "all") !== "all";
    const hasMulti = this.filterKeys.some((k) => {
      const list = this.getMultiList(k);
      return k === "genre"
        ? list.some((item) => item.id !== "anime")
        : list.length > 0;
    });
    const hasYearSort = Boolean(
      this.yearSortOrder === "desc" || this.yearSortOrder === "asc",
    );
    const hasActive = isTypeCustom || hasMulti || hasYearSort;
    toggleBtn.classList.toggle("active", Boolean(this.exploreFilterExpanded));
    const isEntity =
      this.exploreType === "person" || this.exploreType === "company";
    const expRoleInp = this.$g("filter-exp-role-input");
    if (expRoleInp && isEntity)
      expRoleInp.placeholder =
        this.exploreType === "person" ? "Department" : "Type";
    const aniBtn = this.$g("btn-explore-anime");
    const randBtn = this.$g("btn-explore-random");
    if (aniBtn) aniBtn.style.display = isEntity ? "none" : "";
    if (randBtn) randBtn.style.display = isEntity ? "none" : "";
    const selectors = bar.querySelectorAll(".comp-net-wrap");
    const groups = [];
    if (this.exploreFilterExpanded) {
      const hasAnime = this.getMultiList("genre").some(
        (item) => item.id === "anime",
      );
      selectors.forEach((el) => {
        if (isEntity) {
          el.style.display = [
            "filter-type-wrap",
            "filter-exp-role-wrap",
            "filter-country-wrap",
          ].includes(el.id)
            ? "inline-flex"
            : "none";
        } else if (el.id === "filter-exp-role-wrap") {
          el.style.display = "none";
        } else if (
          [
            "filter-genre2-wrap",
            "filter-ani-tag-wrap",
            "filter-season-wrap",
            "filter-ani-studio-wrap",
            "filter-ani-staff-wrap",
          ].includes(el.id)
        ) {
          el.style.display = hasAnime ? "inline-flex" : "none";
        } else if (
          [
            "filter-genre-wrap",
            "filter-comp-net-wrap",
            "filter-person-wrap",
          ].includes(el.id)
        ) {
          el.style.display = !hasAnime ? "inline-flex" : "none";
        } else {
          el.style.display = "inline-flex";
        }
      });
    } else {
      selectors.forEach((el) => {
        el.style.display = "none";
      });
    }
    if (hasActive && infoWrap) {
      if (isTypeCustom) {
        const tName =
          this.$g("filter-type-input")?.dataset?.selLabel ||
          this.$g("filter-type-input")?.value ||
          this.$g("filter-type")?.value;
        if (tName)
          groups.push([{ label: tName, delCall: "app.clearType('explore')" }]);
      }
      if (hasYearSort) {
        groups.push([
          {
            label: this.yearSortOrder === "desc" ? "Newest" : "Oldest",
            delCall: "app.setYearSort(null)",
          },
        ]);
      }
      this.filterKeys.forEach((k) => {
        const items = [];
        this.getMultiList(k).forEach((it) => {
          if (!it || !it.name || (k === "genre" && it.id === "anime")) return;
          items.push({
            label: it.name,
            delCall:
              "app.removeMultiFilter('" + k + "','" + it.id + "','explore')",
          });
        });
        if (items.length > 0) groups.push(items);
      });
    }
    this._syncMinimizedFilterBar(
      bar,
      infoWrap,
      clearBtn,
      Boolean(this.exploreFilterExpanded),
      Boolean(hasActive),
      groups,
      "clearAllFilters",
      "filter-clear-all-btn-min",
    );
    this.updateExploreEntitySearchUI();
    this.updateAnimeBtnUI();
    this.updateRandomBtnUI();
    this.updateYearSortVisibility();
    this.syncFilterConfirmBtn("explore");
  },
  clearAllFilters: function () {
    const hadApplied = this._hasAppliedFilters("explore");
    this._resetExploreFilterInputs(true);
    this._closeScopeFilterDrops("explore");
    this.renderAllFilterTags();
    if (hadApplied) {
      this.saveExplorePrefs();
      this.resetExplore(true);
    } else {
      this.updateExploreFilterToggleUI();
    }
    if (this._activeFilterModalScope === "explore")
      this.closeActiveFilterModal();
  },
  scheduleTmdbAutoRetry: function (grid, reqId) {
    this._tmdbFailCount = (this._tmdbFailCount || 0) + 1;
    const waitMs = Math.min(3 * this._tmdbFailCount, 12) * 1000;
    if (grid) {
      grid.innerHTML =
        '<div class="msg-box"><div id="tmdb-retry-msg" style="margin-bottom:8px;"></div>' +
        DOTS_HTML +
        "</div>";
    }
    this._scheduleAutoRetry(
      "_tmdbAutoRetryTimer",
      "_tmdbCountdownInterval",
      waitMs,
      "Connection timed out. Retrying in ",
      () =>
        reqId === this.exploreReqId &&
        Boolean(this.$g("view-explore")?.classList.contains("active")),
      (msg) => {
        const msgEl = this.$g("tmdb-retry-msg");
        if (msgEl) msgEl.textContent = msg;
      },
      () => {
        this.exploreHasMore = true;
        this.exploreLoading = false;
        this.loadExplore();
      },
    );
  },
  resetExplore: function (forceClear = false) {
    this._clearRetryTimers("_aniAutoRetryTimer", "_aniCountdownInterval");
    this._aniRetryAfter = 0;
    this._aniFailCount = 0;
    this._clearRetryTimers("_tmdbAutoRetryTimer", "_tmdbCountdownInterval");
    this._tmdbFailCount = 0;
    this.exploreLoading = false;
    this.exploreHasMore = true;
    this.explorePage = 1;
    this._personExploreRawPage = 0;
    this.exploreSeenIds = new Set();
    this.exploreSeenTitles = new Set();
    this.exploreRandomPool = [];
    this.exploreRandomAniPool = [];
    this.exploreRandomPersonList = null;
    this.exploreReqId = (this.exploreReqId || 0) + 1;
    this._lastExploreApiErr = false;
    if (this._exploreAbortCtrl) {
      try {
        this._exploreAbortCtrl.abort();
      } catch (e) {}
    }
    this._exploreAbortCtrl =
      typeof AbortController !== "undefined" ? new AbortController() : null;
    if (this.cancelPendingPrefetches) this.cancelPendingPrefetches();
    if (this.clearMetaQueue) this.clearMetaQueue();
    if (forceClear && this.exploreScrollPos)
      this.exploreScrollPos[this.exploreType] = 0;
    this.initExploreMulti();
    const tId = this.$g("filter-type"),
      tInp = this.$g("filter-type-input"),
      tClr = this.$g("filter-type-clear");
    if (forceClear || this.lastExploreType !== this.exploreType) {
      this.lastActiveAnime = false;
      this.yearSortOrder = null;
      const p =
        this.explorePrefs && this.explorePrefs[this.exploreType]
          ? this.explorePrefs[this.exploreType]
          : {};
      let curType = p.type || "all";
      const typeOpts = this.getTypeOptions("explore");
      if (
        (curType === "specials" ||
          curType === "cgi_3d" ||
          curType === "top_rated" ||
          curType === "revenue") &&
        !typeOpts.some((o) => o.val === curType)
      ) {
        curType = "all";
        if (p) p.type = "all";
      }
      if (tId) tId.value = curType;
      const tMatch = typeOpts.find((o) => o.val === curType);
      if (tInp) {
        tInp.value = "";
        tInp.dataset.selLabel =
          curType && curType !== "all"
            ? tMatch
              ? tMatch.name
              : p.typeName || ""
            : "";
      }
      if (tClr) tClr.style.display = "none";
      this.lastExploreType = this.exploreType;
    } else {
      this.saveExplorePrefs();
    }
    this.updateTypeInputWidth();
    this.renderAllFilterTags();
    this._captureAppliedFilterState("explore");
    this.updateExploreFilterToggleUI();
    this.$g("explore-grid").innerHTML = "";
    this.loadExplore();
  },
  appendExploreGridHtml(grid, html, isReplace) {
    if (!grid) return;
    if (isReplace) {
      grid.innerHTML = html;
      return;
    }
    const bLoader = grid.querySelector(".dots-loader");
    if (bLoader && bLoader.parentNode === grid) {
      bLoader.insertAdjacentHTML("beforebegin", html);
      bLoader.remove();
    } else {
      grid.insertAdjacentHTML("beforeend", html);
    }
  },
  async runExploreBatched(items, concurrency, currentReqId, workerFn) {
    const out = [];
    for (let i = 0; i < items.length; i += concurrency) {
      if (currentReqId !== this.exploreReqId) return null;
      const batch = items.slice(i, i + concurrency);
      const res = await Promise.all(batch.map(workerFn));
      if (currentReqId !== this.exploreReqId) return null;
      out.push(...res);
    }
    return out;
  },
  async enrichExplorePersonCountry(p) {
    if (!p || !p.id) return "";
    if (!this._personCountryCache) this._personCountryCache = {};
    if (!this._personEraHiddenCache) this._personEraHiddenCache = {};
    const pid = String(p.id);
    if (this._personCountryCache[pid] !== undefined) {
      p._country = this._personCountryCache[pid];
      return p._country;
    }
    try {
      const det = await this.api("/person/" + pid, {}, this.getTmdbAnimeKey());
      const code = this.extractCountryCodeFromBirthplace(
        det && det.place_of_birth,
      );
      this._personCountryCache[pid] = code;
      p._country = code;
      const bYr =
        parseInt(String((det && det.birthday) || "").slice(0, 4), 10) || 0;
      const dYr =
        parseInt(String((det && det.deathday) || "").slice(0, 4), 10) || 0;
      const isClassicEra = Boolean(
        (bYr > 0 && bYr < 1930) || (dYr > 0 && dYr < 1980),
      );
      this._personEraHiddenCache[pid] = isClassicEra;
      if (
        isClassicEra &&
        this.currentView === "people" &&
        !(this.exploreEntitySearchQuery || "").trim()
      ) {
        document
          .querySelectorAll(
            '#explore-grid .poster-card[data-person-id="' + pid + '"]',
          )
          .forEach((el) => el.remove());
        return code;
      }
      if (code) {
        document.querySelectorAll(".badge-person-ctry-" + pid).forEach((el) => {
          el.innerHTML =
            '<span class="card-meta-dot">&bull;</span><span>' +
            code +
            "</span>";
          el.style.display = "inline";
        });
        document
          .querySelectorAll(".badge-person-ov-ctry-" + pid)
          .forEach((el) => {
            el.innerHTML = " &bull; " + code;
            el.style.display = "inline";
          });
      }
      return code;
    } catch (e) {
      this._personCountryCache[pid] = "";
      return "";
    }
  },
  async enrichPeopleCountriesQueue(peopleList, currentReqId) {
    const pending = (peopleList || []).filter(
      (p) => p && p._country === undefined,
    );
    for (let i = 0; i < pending.length; i += 4) {
      if (currentReqId !== this.exploreReqId || this.currentView !== "people")
        return;
      await Promise.all(
        pending.slice(i, i + 4).map((p) => this.enrichExplorePersonCountry(p)),
      );
    }
  },
  _renderExploreEntityBatch: function (
    grid,
    items,
    pg,
    buildFn,
    afterFn = null,
  ) {
    this.exploreLoading = false;
    if (items.length > 0) {
      this.appendExploreGridHtml(
        grid,
        items.map(buildFn).join(""),
        pg === 1 || !grid.querySelector(".poster-card"),
      );
      this.markImgsLoaded(grid.querySelectorAll("img"));
      if (afterFn) afterFn(items);
      return true;
    }
    if (pg === 1 && !grid.querySelector(".poster-card"))
      grid.innerHTML = '<div class="msg-box">Nothing to show.</div>';
    return false;
  },
  _handleExploreEntityError: function (grid, currentReqId) {
    if (currentReqId === this.exploreReqId) {
      this.exploreLoading = false;
      if (this.explorePage === 1)
        grid.innerHTML = '<div class="msg-box">Error loading content.</div>';
    }
  },
  _filterExplorePeople(list, roles) {
    return (list || []).filter(
      (p) =>
        p &&
        p.id &&
        p.profile_path &&
        !p.adult &&
        !this.exploreSeenIds.has(String(p.id)) &&
        !(
          this._personEraHiddenCache && this._personEraHiddenCache[String(p.id)]
        ) &&
        (roles.length === 0 ||
          roles.includes(p.known_for_department || "Acting")),
    );
  },
  async _collectExplorePeopleBatch(
    items,
    countries,
    collected,
    currentReqId,
    enrichLimit = 20,
  ) {
    if (countries.length > 0) {
      const enriched = await this.runExploreBatched(
        items.slice(0, enrichLimit),
        5,
        currentReqId,
        (p) => this.enrichExplorePersonCountry(p),
      );
      if (!enriched || currentReqId !== this.exploreReqId) return false;
      for (let i = 0; i < items.length && collected.length < 20; i++) {
        const p = items[i],
          pid = String(p.id);
        if (
          !this.exploreSeenIds.has(pid) &&
          p._country &&
          countries.includes(p._country)
        ) {
          this.exploreSeenIds.add(pid);
          collected.push(p);
        }
      }
    } else {
      items.forEach((p) => {
        const pid = String(p.id);
        if (this.exploreSeenIds.has(pid)) return;
        this.exploreSeenIds.add(pid);
        if (
          this._personCountryCache &&
          this._personCountryCache[pid] !== undefined
        )
          p._country = this._personCountryCache[pid];
        collected.push(p);
      });
    }
    return true;
  },
  async loadExplorePeople(currentReqId, grid) {
    let bottomLoader = null;
    try {
      const sortType = this.$g("filter-type")?.value || "all";
      const roles = this.getMultiList("exp-role", "person", "explore").map(
        (r) => r.id,
      );
      const countries = this.getMultiList("country", "person", "explore").map(
        (c) => c.id,
      );
      const pg = this.explorePage;
      const mixBucketMs = 60 * 60 * 1000;
      const mixBucket = Math.floor(Date.now() / mixBucketMs);
      const mixRegional =
        pg >= 2 &&
        countries.length === 0 &&
        (roles.length === 0 || roles.includes("Acting"));
      const cacheKey =
        sortType +
        "|" +
        roles.slice().sort().join(",") +
        "|" +
        countries.slice().sort().join(",") +
        "|" +
        pg +
        (mixRegional ? "|m" + mixBucket : "");
      if (!this._explorePeopleCache)
        this._explorePeopleCache =
          this.$sessGet("str_c_people_cache_v4", {}) || {};
      if (this._explorePeopleCache[cacheKey]) {
        const cachedList = this._explorePeopleCache[cacheKey].filter(
          (p) => !this.exploreSeenIds.has(String(p.id)),
        );
        cachedList.forEach((p) => {
          this.exploreSeenIds.add(String(p.id));
          if (
            this._personCountryCache &&
            this._personCountryCache[String(p.id)] !== undefined
          ) {
            p._country = this._personCountryCache[String(p.id)];
          }
        });
        this._personExploreRawPage = Math.max(
          this._personExploreRawPage || 0,
          pg,
        );
        this._renderExploreEntityBatch(
          grid,
          cachedList,
          pg,
          (p) => this.buildPersonExploreCard(p),
          (list) => {
            if (countries.length === 0)
              this.enrichPeopleCountriesQueue(list, currentReqId);
          },
        );
        this.hidePageReloadOverlay();
        return;
      }
      bottomLoader = this._prepExploreGridLoader(grid, pg);
      const key = this.getTmdbAnimeKey();
      const ep =
        sortType === "trending" ? "/trending/person/week" : "/person/popular";
      const collected = [];
      const candidates = [];
      const needsCreditSeeding =
        sortType !== "trending" ||
        countries.length > 0 ||
        roles.some((r) => r !== "Acting");
      if (needsCreditSeeding) {
        const cParam =
          countries.length > 0
            ? {
                with_origin_country: countries
                  .map((c) => (c === "UK" ? "GB" : c))
                  .join("|"),
              }
            : {};
        const discSort =
          sortType === "trending"
            ? "popularity.desc"
            : pg % 2 === 1
              ? "popularity.desc"
              : "vote_count.desc";
        const useDailyTrending = countries.length === 0 && pg <= 2;
        const [dm, dt] = await Promise.all([
          useDailyTrending
            ? this.api("/trending/movie/day", { page: pg }, key).catch(() => ({
                results: [],
              }))
            : this.api(
                "/discover/movie",
                { sort_by: discSort, page: pg, ...cParam },
                key,
              ).catch(() => ({ results: [] })),
          useDailyTrending
            ? this.api("/trending/tv/day", { page: pg }, key).catch(() => ({
                results: [],
              }))
            : this.api(
                "/discover/tv",
                { sort_by: discSort, page: pg, ...cParam },
                key,
              ).catch(() => ({ results: [] })),
        ]);
        if (currentReqId !== this.exploreReqId) return;
        const credTargets = [
          ...(dm.results || [])
            .slice(0, 8)
            .map((m) => ({ ep: "/movie/" + m.id + "/credits" })),
          ...(dt.results || [])
            .slice(0, 5)
            .map((s) => ({ ep: "/tv/" + s.id + "/credits" })),
        ];
        const creds = await this.runExploreBatched(
          credTargets,
          5,
          currentReqId,
          (t) => this.api(t.ep, {}, key).catch(() => null),
        );
        if (!creds || currentReqId !== this.exploreReqId) return;
        const seenCand = new Set();
        const titleBuckets = [];
        creds.forEach((cr) => {
          if (!cr) return;
          const crewList = (cr.crew || []).map((w) => {
            let dpt = w.department || w.known_for_department || "";
            if (w.job === "Director") dpt = "Directing";
            else if (/writer|screenplay|story/i.test(w.job || ""))
              dpt = "Writing";
            else if (/producer/i.test(w.job || "")) dpt = "Production";
            return {
              ...w,
              known_for_department:
                dpt || w.known_for_department || "Production",
            };
          });
          const combined = roles.some((r) => r !== "Acting")
            ? [...crewList, ...(cr.cast || []).slice(0, 6)]
            : [...(cr.cast || []).slice(0, 8), ...crewList];
          const bucket = [];
          combined.forEach((p) => {
            if (
              p &&
              p.id &&
              p.profile_path &&
              !p.adult &&
              !seenCand.has(p.id)
            ) {
              seenCand.add(p.id);
              bucket.push(p);
            }
          });
          if (bucket.length > 0) titleBuckets.push(bucket);
        });
        candidates.push(...this.zipInterleave(titleBuckets));
      }
      let scans = 0;
      const maxScans = roles.length > 0 || countries.length > 0 ? 2 : 1;
      const fetchRegionalMix = async () => {
        if (!mixRegional) return { kr: [], jp: [] };
        try {
          let seed = ((mixBucket * 2654435761) ^ (pg * 2246822519)) >>> 0;
          const nextRand = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
          };
          const seededShuffle = (arr) =>
            this.shuffleArray((arr || []).slice(), nextRand);
          const baseDisc = Math.ceil((pg - 1) / 3) - 1;
          const krTvPg = ((baseDisc + Math.floor(nextRand() * 8)) % 8) + 1;
          const krMovPg = ((baseDisc + Math.floor(nextRand() * 8)) % 8) + 1;
          const jpAniPg = ((baseDisc + Math.floor(nextRand() * 8)) % 8) + 1;
          const regSort =
            mixBucket % 2 === 0 ? "popularity.desc" : "vote_count.desc";
          const [krTv, krMov, jpAni] = await Promise.all([
            this.api(
              "/discover/tv",
              { with_origin_country: "KR", sort_by: regSort, page: krTvPg },
              key,
            ).catch(() => ({ results: [] })),
            this.api(
              "/discover/movie",
              { with_origin_country: "KR", sort_by: regSort, page: krMovPg },
              key,
            ).catch(() => ({ results: [] })),
            this.api(
              "/discover/tv",
              {
                with_genres: "16",
                with_original_language: "ja",
                sort_by: regSort,
                page: jpAniPg,
              },
              key,
            ).catch(() => ({ results: [] })),
          ]);
          if (currentReqId !== this.exploreReqId) return { kr: [], jp: [] };
          const krTvList = seededShuffle(krTv?.results);
          const krMovList = seededShuffle(krMov?.results);
          const jpAniList = seededShuffle(jpAni?.results);
          const krTargets = [];
          if (krTvList[0]?.id)
            krTargets.push("/tv/" + krTvList[0].id + "/aggregate_credits");
          if (krMovList[0]?.id)
            krTargets.push("/movie/" + krMovList[0].id + "/credits");
          const jpTargets = [];
          if (jpAniList[0]?.id)
            jpTargets.push("/tv/" + jpAniList[0].id + "/aggregate_credits");
          if (jpAniList[1]?.id)
            jpTargets.push("/tv/" + jpAniList[1].id + "/aggregate_credits");
          const [krCreds, jpCreds] = await Promise.all([
            Promise.all(
              krTargets.map((u) => this.api(u, {}, key).catch(() => null)),
            ),
            Promise.all(
              jpTargets.map((u) => this.api(u, {}, key).catch(() => null)),
            ),
          ]);
          const pickActors = (credsList, ctryCode, limit) => {
            const out = [];
            const localSeen = new Set();
            for (const cr of credsList || []) {
              const castPool = seededShuffle((cr?.cast || []).slice(0, 15));
              for (const p of castPool) {
                if (!p || !p.id || !p.profile_path || p.adult) continue;
                const pid = String(p.id);
                if (this.exploreSeenIds.has(pid) || localSeen.has(pid))
                  continue;
                localSeen.add(pid);
                out.push({
                  ...p,
                  known_for_department: p.known_for_department || "Acting",
                  _country: ctryCode,
                });
                if (out.length >= limit) return out;
              }
            }
            return out;
          };
          return {
            kr: pickActors(krCreds, "KR", 4),
            jp: pickActors(jpCreds, "JP", 4),
          };
        } catch (e) {
          return { kr: [], jp: [] };
        }
      };
      while (collected.length < 20 && scans < maxScans) {
        scans++;
        this._personExploreRawPage = (this._personExploreRawPage || 0) + 1;
        const skipPopEp =
          sortType !== "trending" && scans === 1 && candidates.length >= 20;
        const [res, regMix] = await Promise.all([
          skipPopEp
            ? Promise.resolve({ results: [] })
            : this.api(ep, { page: this._personExploreRawPage }, key).catch(
                () => null,
              ),
          scans === 1 && mixRegional
            ? fetchRegionalMix()
            : Promise.resolve({ kr: [], jp: [] }),
        ]);
        if (currentReqId !== this.exploreReqId) return;
        const rawList = (res && res.results) || [];
        const basePool =
          scans === 1 && candidates.length > 0
            ? [...candidates, ...rawList]
            : rawList;
        const pool =
          scans === 1 && (regMix.kr.length > 0 || regMix.jp.length > 0)
            ? this.zipInterleave([basePool, regMix.kr, regMix.jp])
            : basePool;
        const filtered = this._filterExplorePeople(pool, roles);
        let sourceBatch = filtered;
        if (countries.length > 0) {
          const seenBatch = new Set();
          sourceBatch = filtered.filter((p) => {
            const pid = String(p.id);
            if (seenBatch.has(pid)) return false;
            seenBatch.add(pid);
            return true;
          });
        }
        if (
          !(await this._collectExplorePeopleBatch(
            sourceBatch,
            countries,
            collected,
            currentReqId,
            24,
          ))
        )
          return;
        if (
          !skipPopEp &&
          (!res ||
            !res.results ||
            res.results.length === 0 ||
            (res.total_pages && this._personExploreRawPage >= res.total_pages))
        ) {
          this.exploreHasMore = false;
          break;
        }
      }
      if (currentReqId !== this.exploreReqId) return;
      if (collected.length > 0) {
        const curTag = "|m" + mixBucket;
        Object.keys(this._explorePeopleCache).forEach((k) => {
          if (k.includes("|m") && !k.endsWith(curTag))
            delete this._explorePeopleCache[k];
        });
        this.lruSet(this._explorePeopleCache, cacheKey, collected, null, 20);
        this.$sessSet("str_c_people_cache_v4", this._explorePeopleCache);
      }
      this._renderExploreEntityBatch(
        grid,
        collected,
        pg,
        (p) => this.buildPersonExploreCard(p),
        (list) => {
          if (countries.length === 0)
            this.enrichPeopleCountriesQueue(list, currentReqId);
        },
      );
    } catch (err) {
      this._handleExploreEntityError(grid, currentReqId);
    } finally {
      this._finishExploreLoader(grid, bottomLoader, currentReqId);
    }
  },
  _prepExploreGridLoader: function (grid, pg) {
    if (pg === 1) {
      grid.innerHTML = DOTS_HTML;
      return null;
    }
    const oldL = grid.querySelector(".dots-loader");
    if (oldL) oldL.remove();
    return this.appendGridBottomLoader(grid);
  },
  _finishExploreLoader: function (grid, bottomLoader, currentReqId) {
    if (bottomLoader && bottomLoader.parentNode) bottomLoader.remove();
    if (currentReqId === this.exploreReqId) {
      const lingeringL = grid ? grid.querySelector(".dots-loader") : null;
      if (lingeringL) lingeringL.remove();
      this.exploreLoading = false;
      this.hidePageReloadOverlay();
    }
  },
  appendGridBottomLoader: function (grid, pad = "16px 0 28px") {
    const oldL = grid.querySelector(".dots-loader");
    if (oldL) oldL.remove();
    const l = document.createElement("div");
    l.className = "dots-loader";
    l.style.gridColumn = "1 / -1";
    l.style.minHeight = "0";
    l.style.padding = pad;
    l.innerHTML =
      '<span class="dot"></span><span class="dot"></span><span class="dot"></span>';
    grid.appendChild(l);
    return l;
  },
  async loadExploreCompanies(currentReqId, grid) {
    let bottomLoader = null;
    try {
      const sortType = this.$g("filter-type")?.value || "all";
      const types = this.getMultiList("exp-role", "company", "explore").map(
        (r) => r.id,
      );
      const countries = this.getMultiList("country", "company", "explore").map(
        (c) => c.id,
      );
      const tmdbC = countries.map((c) => (c === "UK" ? "GB" : c)).join("|");
      const hasTypeFilter = types.length > 0;
      const incPlatform = !hasTypeFilter || types.includes("platform");
      const incMovie = !hasTypeFilter || types.includes("movie_studio");
      const incTv = !hasTypeFilter || types.includes("tv_network");
      const pg = this.explorePage;
      const isDefaultTiered = !hasTypeFilter && countries.length === 0;
      const isRandPage = pg >= 4;
      const cacheKey =
        sortType +
        "|" +
        types.slice().sort().join(",") +
        "|" +
        countries.slice().sort().join(",") +
        "|" +
        pg;
      if (!this._exploreCompaniesCache)
        this._exploreCompaniesCache =
          this.$sessGet("str_c_comp_cache_v6", {}) || {};
      if (!isRandPage && this._exploreCompaniesCache[cacheKey]) {
        const cachedList = this._exploreCompaniesCache[cacheKey].filter(
          (c) => !this.exploreSeenIds.has(c._seenKey),
        );
        cachedList.forEach((c) => this.exploreSeenIds.add(c._seenKey));
        if (
          this._renderExploreEntityBatch(grid, cachedList, pg, (c) =>
            this.buildCompanyExploreCard(c),
          ) &&
          hasTypeFilter &&
          types.length === 1 &&
          types[0] === "platform"
        ) {
          this.exploreHasMore = false;
        }
        this.hidePageReloadOverlay();
        return;
      }
      bottomLoader = this._prepExploreGridLoader(grid, pg);
      const key = this.getTmdbAnimeKey();
      const cParam = tmdbC ? { with_origin_country: tmdbC } : {};
      const randPg = () => Math.floor(Math.random() * 25) + 2;
      const reqs = [];
      const isPlatRe = this._PLAT_NET_RE;
      const jpTvNetRe =
        /\b(tv\s*tokyo|fuji\s*tv|fuji\s*television|tokyo\s*broadcasting|tbs|nippon\s*tv|nippon\s*television|tv\s*asahi|nhk|mainichi\s*broadcasting|mbs|tokyo\s*mx|at-x|bs11|bs\s*fuji|kansai\s*tv|kansai\s*telecasting|yomiuri\s*telecasting|ytv|chubu-nippon|cbc|tv\s*aichi|tv\s*osaka|hokkaido\s*television|animax|wowow)\b/i;
      const platNetIds = this._PLAT_NET_IDS;
      const mSort =
        sortType === "revenue"
          ? "revenue.desc"
          : sortType === "top_rated"
            ? "vote_count.desc"
            : "popularity.desc";
      const tSort =
        sortType === "top_rated" ? "vote_count.desc" : "popularity.desc";
      const shouldResolvePlatNets =
        incPlatform &&
        pg === 1 &&
        (countries.length === 0 ||
          countries.some((c) => ["US", "UK", "CA", "AU"].includes(c)));
      const isOnlyPlat =
        hasTypeFilter && types.length === 1 && types[0] === "platform";
      const pushDisc = (tier, epPath, params, sliceN = 0) =>
        reqs.push(
          this.api(epPath, { ...params, ...cParam }, key)
            .then((r) => ({
              tier,
              list: sliceN
                ? ((r && r.results) || []).slice(0, sliceN)
                : (r && r.results) || [],
            }))
            .catch(() => ({ tier, list: [] })),
        );
      if (isRandPage) {
        const sortPool = ["popularity.desc", "vote_count.desc", "revenue.desc"];
        const rmSort =
          sortType === "top_rated"
            ? "vote_count.desc"
            : sortPool[Math.floor(Math.random() * sortPool.length)];
        const rtSort =
          sortType === "top_rated"
            ? "vote_count.desc"
            : Math.random() < 0.5
              ? "popularity.desc"
              : "vote_count.desc";
        if (incMovie)
          pushDisc("movie", "/discover/movie", {
            sort_by: rmSort,
            without_genres: "16",
            page: randPg(),
          });
        if (incTv || incPlatform)
          pushDisc("tv", "/discover/tv", {
            sort_by: rtSort,
            without_genres: "16",
            page: randPg(),
          });
        if (incMovie && (countries.length === 0 || countries.includes("JP")))
          pushDisc("anime", "/discover/tv", {
            with_genres: "16",
            with_original_language: "ja",
            sort_by: rtSort,
            page: Math.floor(Math.random() * 10) + 2,
          });
      } else if (isDefaultTiered) {
        if (pg === 1) {
          if (sortType === "trending")
            pushDisc("platform", "/trending/tv/week", { page: 1 }, 10);
          else
            pushDisc(
              "platform",
              "/discover/tv",
              {
                sort_by: tSort,
                with_networks: platNetIds.slice(0, 14).join("|"),
                without_genres: "16",
                page: 1,
              },
              10,
            );
        } else if (pg === 2) {
          if (sortType === "trending") {
            [1, 2].forEach((p) => {
              pushDisc("movie", "/trending/movie/week", { page: p });
              pushDisc("tv", "/trending/tv/week", { page: p });
            });
          } else {
            pushDisc("movie", "/discover/movie", {
              sort_by: mSort,
              without_genres: "16",
              page: 1,
            });
            pushDisc("movie", "/discover/movie", {
              sort_by:
                sortType === "top_rated" ? "vote_count.desc" : "revenue.desc",
              without_genres: "16",
              page: sortType === "top_rated" ? 2 : 1,
            });
            pushDisc("tv", "/discover/tv", {
              sort_by: tSort,
              without_genres: "16",
              page: 1,
            });
            pushDisc("tv", "/discover/tv", {
              sort_by: "vote_count.desc",
              without_genres: "16",
              page: sortType === "top_rated" ? 2 : 1,
            });
          }
        } else if (pg === 3) {
          pushDisc("anime", "/discover/tv", {
            with_genres: "16",
            with_original_language: "ja",
            sort_by: tSort,
            page: 1,
          });
          pushDisc("anime", "/discover/tv", {
            with_genres: "16",
            with_original_language: "ja",
            sort_by: tSort,
            page: 2,
          });
          pushDisc("anime", "/discover/tv", {
            with_genres: "16",
            with_original_language: "ja",
            sort_by: "vote_count.desc",
            page: 1,
          });
          pushDisc("anime_movie", "/discover/movie", {
            with_genres: "16",
            with_original_language: "ja",
            sort_by: tSort,
            page: 1,
          });
        }
      } else {
        if (!isOnlyPlat) {
          if (incMovie)
            pushDisc("movie", "/discover/movie", {
              sort_by: mSort,
              without_genres: "16",
              page: pg,
            });
          if (incTv)
            pushDisc("tv", "/discover/tv", {
              sort_by: tSort,
              without_genres: "16",
              page: pg,
            });
          if (
            incMovie &&
            (countries.length === 0 || countries.includes("JP"))
          ) {
            pushDisc("anime", "/discover/tv", {
              with_genres: "16",
              with_original_language: "ja",
              sort_by: tSort,
              page: pg,
            });
            pushDisc("anime_movie", "/discover/movie", {
              with_genres: "16",
              with_original_language: "ja",
              sort_by: tSort,
              page: pg,
            });
          }
        } else if (pg === 1) {
          pushDisc(
            "platform",
            "/discover/tv",
            {
              sort_by: tSort,
              with_networks: platNetIds.slice(0, 14).join("|"),
              without_genres: "16",
              page: 1,
            },
            10,
          );
        }
      }
      const [discRes, resolvedPlatNets] = await Promise.all([
        Promise.all(reqs),
        shouldResolvePlatNets
          ? this.runExploreBatched(platNetIds, 6, currentReqId, (nid) =>
              this.api("/network/" + nid, {}, key).catch(() => null),
            )
          : Promise.resolve([]),
      ]);
      if (!resolvedPlatNets || currentReqId !== this.exploreReqId) return;
      const detailMap = new Map();
      const sliceCount =
        isDefaultTiered && pg === 1
          ? 8
          : isDefaultTiered || (hasTypeFilter && types.length === 1)
            ? 12
            : 10;
      for (let idx = 0; idx < sliceCount; idx++) {
        discRes.forEach((group) => {
          const item = group.list && group.list[idx];
          if (!item || !item.id) return;
          const mType =
            group.tier === "movie" || group.tier === "anime_movie"
              ? "movie"
              : "tv";
          const dKey = mType + "_" + item.id;
          if (!detailMap.has(dKey)) {
            detailMap.set(dKey, {
              mType,
              id: item.id,
              tiers: new Set([group.tier]),
            });
          } else {
            detailMap.get(dKey).tiers.add(group.tier);
          }
        });
      }
      const maxDet = isDefaultTiered && pg === 1 ? 8 : 32;
      const detailTargets = Array.from(detailMap.values()).slice(0, maxDet);
      const details =
        detailTargets.length > 0
          ? await this.runExploreBatched(
              detailTargets,
              6,
              currentReqId,
              (entry) =>
                this.api("/" + entry.mType + "/" + entry.id, {}, key)
                  .then((d) => ({ tiers: entry.tiers, data: d }))
                  .catch(() => null),
            )
          : [];
      if (!details || currentReqId !== this.exploreReqId) return;
      const poolPlatform = new Map();
      const seenPlatNames = new Set();
      const poolMain = new Map();
      const poolAnime = new Map();
      const normPlatName = (name) =>
        String(name || "")
          .toLowerCase()
          .replace(/^hbo\s+max$/, "max")
          .replace(/\s+plus$/, "")
          .replace(/\+$/, "")
          .trim();
      const addToPool = (pool, c, sourceType, catLabel, baseScore = 1) => {
        if (!c || !c.id || !c.logo_path) return;
        const seenKey = sourceType + "_" + c.id;
        if (this.exploreSeenIds.has(seenKey)) return;
        let normCtry = this._normCountry(
          c.origin_country ||
            (c.headquarters
              ? this.extractCountryCodeFromBirthplace(c.headquarters)
              : ""),
        );
        if (!normCtry && catLabel === "PLATFORM") normCtry = "US";
        if (countries.length > 0 && !countries.includes(normCtry)) return;
        if (catLabel === "PLATFORM") {
          const nKey = normPlatName(c.name);
          if (seenPlatNames.has(nKey) && !pool.has(seenKey)) return;
          seenPlatNames.add(nKey);
        }
        const existing = pool.get(seenKey);
        if (existing) {
          existing._score += baseScore;
        } else {
          pool.set(seenKey, {
            id: c.id,
            name: c.name,
            logo_path: c.logo_path,
            origin_country: normCtry,
            _sourceType: sourceType,
            _catLabel: catLabel,
            _seenKey: seenKey,
            _score: baseScore,
          });
        }
      };
      const westernCodes = new Set(["US", "UK", "GB", "CA", "AU", ""]);
      if (shouldResolvePlatNets && Array.isArray(resolvedPlatNets)) {
        resolvedPlatNets.forEach((n, idx) => {
          if (!n || !n.id || !n.logo_path) return;
          const ctry =
            n.origin_country ||
            this.extractCountryCodeFromBirthplace(n.headquarters) ||
            "US";
          if (!this.discoveredNetworks) this.discoveredNetworks = {};
          this.discoveredNetworks[n.id] = {
            ...n,
            origin_country: this._normCountry(ctry),
          };
          addToPool(
            poolPlatform,
            n,
            "network",
            "PLATFORM",
            Math.max(1, platNetIds.length - idx),
          );
        });
      }
      details.forEach((entry) => {
        const d = entry && entry.data;
        if (!d) return;
        const tiers = entry.tiers;
        if (tiers.has("platform")) {
          (d.networks || []).forEach((n) => {
            const nCtry = (n && n.origin_country) || "";
            if (
              n &&
              String(n.id) !== "247" &&
              String(n.id) !== "1436" &&
              isPlatRe.test(n.name || "") &&
              westernCodes.has(nCtry)
            ) {
              addToPool(poolPlatform, n, "network", "PLATFORM", 30);
            }
          });
        }
        if (tiers.has("movie")) {
          (d.production_companies || []).forEach((c) => {
            if (c && !isPlatRe.test(c.name || ""))
              addToPool(poolMain, c, "company", "STUDIO", 1);
          });
        }
        if (tiers.has("tv")) {
          (d.networks || []).forEach((n) => {
            const isPlat = n && isPlatRe.test(n.name || "");
            if (
              isPlat &&
              incPlatform &&
              !isDefaultTiered &&
              String(n.id) !== "247" &&
              String(n.id) !== "1436" &&
              westernCodes.has((n && n.origin_country) || "")
            ) {
              addToPool(poolPlatform, n, "network", "PLATFORM", 5);
            } else if (
              incTv &&
              !isPlat &&
              !jpTvNetRe.test((n && n.name) || "")
            ) {
              addToPool(poolMain, n, "network", "NETWORK", 1);
            }
          });
        }
        if (tiers.has("anime") || tiers.has("anime_movie")) {
          (d.production_companies || []).forEach((c) => {
            if (
              c &&
              !jpTvNetRe.test(c.name || "") &&
              !isPlatRe.test(c.name || "")
            ) {
              addToPool(poolAnime, c, "company", "STUDIO", 1);
            }
          });
        }
      });
      let pageItems;
      if (isRandPage) {
        pageItems = this.shuffleArray([
          ...poolPlatform.values(),
          ...poolMain.values(),
          ...poolAnime.values(),
        ]);
      } else {
        const byScore = (a, b) => b._score - a._score;
        const platList = Array.from(poolPlatform.values())
          .sort(byScore)
          .slice(0, 28);
        const mainList = Array.from(poolMain.values())
          .sort(byScore)
          .slice(0, 32);
        const animeList = Array.from(poolAnime.values())
          .sort(byScore)
          .slice(0, 32);
        pageItems =
          isDefaultTiered && pg === 1
            ? platList
            : isDefaultTiered && pg === 2
              ? mainList
              : isDefaultTiered && pg === 3
                ? animeList
                : [...platList, ...mainList, ...animeList];
      }
      const collected = [];
      pageItems.forEach((item) => {
        if (!this.exploreSeenIds.has(item._seenKey)) {
          this.exploreSeenIds.add(item._seenKey);
          collected.push(item);
        }
      });
      if (currentReqId !== this.exploreReqId) return;
      if (!isRandPage && collected.length > 0) {
        this.lruSet(this._exploreCompaniesCache, cacheKey, collected, null, 20);
        this.$sessSet("str_c_comp_cache_v6", this._exploreCompaniesCache);
      }
      if (isOnlyPlat) this.exploreHasMore = false;
      if (collected.length > 0) {
        this._renderExploreEntityBatch(grid, collected, pg, (c) =>
          this.buildCompanyExploreCard(c),
        );
      } else if (isDefaultTiered && pg < 4) {
        this.exploreLoading = false;
        this.explorePage++;
        return this.loadExploreCompanies(currentReqId, grid);
      } else {
        if (details.length === 0) this.exploreHasMore = false;
        this._renderExploreEntityBatch(grid, [], pg, (c) =>
          this.buildCompanyExploreCard(c),
        );
      }
    } catch (err) {
      this._handleExploreEntityError(grid, currentReqId);
    } finally {
      this._finishExploreLoader(grid, bottomLoader, currentReqId);
    }
  },
  _catalogSearchCfg(scope) {
    if (scope === "exploreEntity") {
      return {
        openKey: "exploreEntitySearchOpen",
        queryKey: "exploreEntitySearchQuery",
        timerKey: "exploreEntitySearchTimer",
        btnId: "btn-explore-search",
        wrapId: "explore-entity-search-wrap",
        inpId: "explore-entity-search-input",
        delay: 380,
        apply: () => this.resetExplore(false),
      };
    }
    return {
      openKey: scope + "SearchOpen",
      queryKey: scope + "SearchQuery",
      timerKey: scope + "SearchTimer",
      btnId: "btn-" + scope + "-search",
      wrapId: scope + "-search-wrap",
      inpId: scope + "-search-input",
      delay: 280,
      apply: () =>
        scope === "person"
          ? this.applyPersonFilters()
          : this.applySourceFilters(),
    };
  },
  toggleExploreEntitySearch() {
    this.toggleCatalogSearch("exploreEntity");
  },
  closeExploreEntitySearch() {
    this.closeCatalogSearch("exploreEntity");
  },
  updateExploreEntitySearchUI() {
    this.updateCatalogSearchUI("exploreEntity");
  },
  onExploreEntitySearchInput(val) {
    this.onCatalogSearchInput("exploreEntity", val);
  },
  triggerExploreEntitySearch() {
    this.triggerCatalogSearch("exploreEntity");
  },
  toggleCatalogSearch(scope) {
    const c = this._catalogSearchCfg(scope);
    this[c.openKey] = true;
    this.updateCatalogSearchUI(scope);
    const inp = this.$g(c.inpId);
    if (inp) setTimeout(() => inp.focus(), 20);
  },
  closeCatalogSearch(scope) {
    this.clearCatalogSearch(scope, true);
  },
  updateCatalogSearchUI(scope) {
    const c = this._catalogSearchCfg(scope);
    const btn = this.$g(c.btnId);
    const wrap = this.$g(c.wrapId);
    const inp = this.$g(c.inpId);
    if (scope === "exploreEntity") {
      const isEntity =
        this.exploreType === "person" || this.exploreType === "company";
      if (!isEntity) {
        if (btn) {
          btn.style.display = "none";
          btn.classList.remove("active");
        }
        if (wrap) wrap.style.display = "none";
        return;
      }
      if (inp)
        inp.placeholder =
          this.exploreType === "company"
            ? "Search companies..."
            : "Search people...";
    }
    const isOpen = Boolean(this[c.openKey]);
    if (btn) {
      btn.style.display = isOpen ? "none" : "inline-flex";
      btn.classList.remove("active");
    }
    if (wrap) wrap.style.display = isOpen ? "inline-flex" : "none";
  },
  onCatalogSearchInput(scope, val) {
    const c = this._catalogSearchCfg(scope);
    const q = String(val || "").trim();
    clearTimeout(this[c.timerKey]);
    if (q === (this[c.queryKey] || "")) return;
    this[c.timerKey] = setTimeout(() => {
      this[c.queryKey] = q;
      c.apply();
    }, c.delay);
  },
  triggerCatalogSearch(scope) {
    const c = this._catalogSearchCfg(scope);
    clearTimeout(this[c.timerKey]);
    const inp = this.$g(c.inpId);
    this[c.queryKey] = inp ? inp.value.trim() : "";
    c.apply();
  },
  clearCatalogSearch(scope, keepClosed = false) {
    const c = this._catalogSearchCfg(scope);
    clearTimeout(this[c.timerKey]);
    const hadQuery = Boolean((this[c.queryKey] || "").trim());
    this[c.queryKey] = "";
    if (keepClosed) this[c.openKey] = false;
    const inp = this.$g(c.inpId);
    if (inp) inp.value = "";
    this.updateCatalogSearchUI(scope);
    if (!keepClosed && this[c.openKey] && inp) inp.focus();
    if (hadQuery) c.apply();
  },
  _PLAT_NET_RE:
    /\b(netflix|apple\s*tv\+?|disney\+?|prime\s*video|amazon|hulu|peacock|paramount\+?|max|hbo\s*max|crunchyroll|youtube|tubi|pluto|mgm\+?|starz|showtime|discovery\+?|espn\+?|shudder|mubi|britbox|acorn\s*tv|roku|freevee|crackle|bet\+|amc\+|epix)\b/i,
  _normCountry: (c) => (c === "GB" ? "UK" : c || ""),
  async loadExploreEntitySearch(currentReqId, grid) {
    let bottomLoader = null;
    try {
      const q = (this.exploreEntitySearchQuery || "").trim();
      if (!q) return;
      const isCompany = this.exploreType === "company";
      const pg = this.explorePage;
      if (pg === 1) this._entitySearchRawPage = 0;
      bottomLoader = this._prepExploreGridLoader(grid, pg);
      const collected = [];
      if (isCompany) {
        const types = this.getMultiList("exp-role", "company", "explore").map(
          (r) => r.id,
        );
        const countries = this.getMultiList(
          "country",
          "company",
          "explore",
        ).map((c) => c.id);
        const hasTypeFilter = types.length > 0;
        const incPlatform = !hasTypeFilter || types.includes("platform");
        const incMovie = !hasTypeFilter || types.includes("movie_studio");
        const incTv = !hasTypeFilter || types.includes("tv_network");
        const qLow = q.toLowerCase();
        const matchesType = (cat) =>
          (cat === "PLATFORM" && incPlatform) ||
          (cat === "NETWORK" && incTv) ||
          (cat === "STUDIO" && incMovie);
        if (pg === 1) {
          if (!this._exploreCompaniesCache)
            this._exploreCompaniesCache =
              this.$sessGet("str_c_comp_cache_v6", {}) || {};
          const localPool = [];
          Object.values(this._exploreCompaniesCache).forEach((arr) => {
            if (Array.isArray(arr)) localPool.push(...arr);
          });
          Object.values(this.discoveredNetworks || {}).forEach((n) => {
            if (n && n.id && n.logo_path && n.name) {
              const isPlat = this._PLAT_NET_RE.test(n.name);
              localPool.push({
                id: n.id,
                name: n.name,
                logo_path: n.logo_path,
                origin_country: n.origin_country || "",
                _sourceType: "network",
                _catLabel: isPlat ? "PLATFORM" : "NETWORK",
                _seenKey: "network_" + n.id,
              });
            }
          });
          localPool.sort((a, b) => {
            const aStart = (a.name || "").toLowerCase().startsWith(qLow)
              ? 0
              : 1;
            const bStart = (b.name || "").toLowerCase().startsWith(qLow)
              ? 0
              : 1;
            return aStart - bStart;
          });
          const seenLocalPlatNames = new Set();
          localPool.forEach((c) => {
            if (!c || !c.id || !c.logo_path || !c.name) return;
            if (!c.name.toLowerCase().includes(qLow)) return;
            const cat =
              c._catLabel ||
              (c._sourceType === "network" ? "NETWORK" : "STUDIO");
            if (!matchesType(cat)) return;
            const normCtry = this._normCountry(c.origin_country);
            if (countries.length > 0 && !countries.includes(normCtry)) return;
            if (cat === "PLATFORM") {
              const normN = c.name.toLowerCase().trim();
              if (seenLocalPlatNames.has(normN)) return;
              seenLocalPlatNames.add(normN);
            }
            const seenKey =
              c._seenKey || (c._sourceType || "company") + "_" + c.id;
            if (this.exploreSeenIds.has(seenKey)) return;
            this.exploreSeenIds.add(seenKey);
            collected.push({
              ...c,
              origin_country: normCtry,
              _seenKey: seenKey,
              _catLabel: cat,
            });
          });
        }
        if (incMovie) {
          let scans = 0;
          const maxScans = countries.length > 0 ? 4 : 3;
          while (collected.length < 24 && scans < maxScans) {
            scans++;
            this._entitySearchRawPage = (this._entitySearchRawPage || 0) + 1;
            const res = await this.api(
              "/search/company",
              { query: q, page: this._entitySearchRawPage },
              this.getTmdbAnimeKey(),
            ).catch(() => null);
            if (currentReqId !== this.exploreReqId) return;
            const list = (res && res.results) || [];
            list.forEach((c) => {
              if (!c || !c.id || !c.logo_path) return;
              const normCtry = this._normCountry(c.origin_country);
              if (countries.length > 0 && !countries.includes(normCtry)) return;
              const seenKey = "company_" + c.id;
              if (this.exploreSeenIds.has(seenKey)) return;
              this.exploreSeenIds.add(seenKey);
              collected.push({
                id: c.id,
                name: c.name,
                logo_path: c.logo_path,
                origin_country: normCtry,
                _sourceType: "company",
                _catLabel: "STUDIO",
                _seenKey: seenKey,
              });
            });
            if (
              !res ||
              !res.results ||
              res.results.length === 0 ||
              (res.total_pages && this._entitySearchRawPage >= res.total_pages)
            ) {
              this.exploreHasMore = false;
              break;
            }
          }
        } else {
          this.exploreHasMore = false;
        }
        if (currentReqId !== this.exploreReqId) return;
        this._renderExploreEntityBatch(grid, collected, pg, (c) =>
          this.buildCompanyExploreCard(c),
        );
      } else {
        const roles = this.getMultiList("exp-role", "person", "explore").map(
          (r) => r.id,
        );
        const countries = this.getMultiList("country", "person", "explore").map(
          (c) => c.id,
        );
        let scans = 0;
        const maxScans = roles.length > 0 || countries.length > 0 ? 4 : 2;
        while (collected.length < 20 && scans < maxScans) {
          scans++;
          this._entitySearchRawPage = (this._entitySearchRawPage || 0) + 1;
          const res = await this.api(
            "/search/person",
            { query: q, page: this._entitySearchRawPage },
            this.getTmdbAnimeKey(),
          ).catch(() => null);
          if (currentReqId !== this.exploreReqId) return;
          const rawList = (res && res.results) || [];
          const filtered = this._filterExplorePeople(rawList, roles);
          if (
            !(await this._collectExplorePeopleBatch(
              filtered,
              countries,
              collected,
              currentReqId,
              20,
            ))
          )
            return;
          if (
            !res ||
            !res.results ||
            res.results.length === 0 ||
            (res.total_pages && this._entitySearchRawPage >= res.total_pages)
          ) {
            this.exploreHasMore = false;
            break;
          }
        }
        if (currentReqId !== this.exploreReqId) return;
        this._renderExploreEntityBatch(
          grid,
          collected,
          pg,
          (p) => this.buildPersonExploreCard(p),
          (list) => {
            if (countries.length === 0)
              this.enrichPeopleCountriesQueue(list, currentReqId);
          },
        );
      }
    } catch (err) {
      this._handleExploreEntityError(grid, currentReqId);
    } finally {
      this._finishExploreLoader(grid, bottomLoader, currentReqId);
    }
  },
  _getAniRetryMeta: function (isRateLim, failCount) {
    const steps = [4000, 6000, 10000, 15000];
    const waitMs = isRateLim
      ? Math.max(5000, this.getAniRateLimitRemainingMs() + 1000)
      : steps[Math.min(Math.max((failCount || 1) - 1, 0), steps.length - 1)];
    const baseMsg = isRateLim
      ? "AniList rate limit reached. Retrying automatically in "
      : "AniList is taking longer than usual. Retrying automatically in ";
    return { waitMs, baseMsg, initSec: Math.max(1, Math.ceil(waitMs / 1000)) };
  },
  _seedAniExploreItem: function (item, isMovie) {
    if (!item || !item.id) return;
    const idStr = String(item.id);
    if (
      !this.isAnimeOvaOrSpecial?.(item) &&
      this.animeCache?.[idStr]?.tmdbPoster
    ) {
      item.poster_path = this.animeCache[idStr].tmdbPoster;
    }
    if (!this.cardItemCache) this.cardItemCache = {};
    this.lruSet(this.cardItemCache, idStr, item, "card");
    if (!isMovie) {
      [item.title, item.name, item.romaji].filter(Boolean).forEach((t) => {
        const n = this.normTitle(t);
        const b = this.normTitle(this.getAnimeBaseTitle(t));
        if (n) this.exploreSeenTitles.add(n);
        if (b) this.exploreSeenTitles.add(b);
      });
    }
  },
  _tryAniEmptySkip: function (isRandMode) {
    if (
      this.exploreHasMore &&
      this.explorePage < 50 &&
      (!isRandMode || this.exploreRandomAniPool.length > 0)
    ) {
      this._aniEmptySkips = (this._aniEmptySkips || 0) + 1;
      if (this._aniEmptySkips <= 5) {
        this.explorePage++;
        this.exploreLoading = false;
        this.loadExplore();
        return true;
      }
    }
    return false;
  },
  async loadExplore() {
    if (this.exploreLoading) return;
    this.exploreLoading = true;
    const currentReqId = ++this.exploreReqId;
    this._syncExploreHeaderUI(this.exploreType);
    const grid = this.$g("explore-grid");
    this._clearRetryTimers("_aniAutoRetryTimer", "_aniCountdownInterval");
    const existingRetry = grid
      ? grid.querySelector(".ani-retry-wrap, .ani-auto-retry-box")
      : null;
    if (existingRetry) existingRetry.remove();
    if (!this.exploreSeenIds || this.explorePage === 1) {
      this.exploreSeenIds = new Set();
      grid.innerHTML = "";
      this._aniEmptySkips = 0;
      this._aniRetryAfter = 0;
    }
    if (
      (this.exploreType === "person" || this.exploreType === "company") &&
      (this.exploreEntitySearchQuery || "").trim()
    ) {
      await this.loadExploreEntitySearch(currentReqId, grid);
      return;
    }
    if (this.exploreType === "person") {
      await this.loadExplorePeople(currentReqId, grid);
      return;
    }
    if (this.exploreType === "company") {
      await this.loadExploreCompanies(currentReqId, grid);
      return;
    }
    const type = this.$g("filter-type")?.value || "all";
    const fState = this.getExploreFilterState();
    const {
      hasAnime,
      normalGenreIds,
      genre2Ids,
      years,
      countries,
      personIds,
      seasonIds,
      aniStudioIds,
      aniStaffIds,
      compNetList,
    } = fState;
    const isKrNormalAnim =
      !hasAnime &&
      normalGenreIds.includes("16") &&
      countries.length === 1 &&
      countries[0] === "KR";
    const isAsian3dAnim =
      !hasAnime &&
      !isKrNormalAnim &&
      normalGenreIds.includes("16") &&
      countries.length > 0 &&
      countries.every((c) => ["JP", "CN", "KR"].includes(c)) &&
      personIds.length === 0 &&
      (!compNetList || compNetList.length === 0);
    const useAniExplore = hasAnime || isAsian3dAnim;
    const currentYear = new Date().getFullYear();
    const baseParams = this.buildTmdbDiscoverParams(fState);
    const isTypeTrigger =
      (this.exploreType === "movie" &&
        (type === "revenue" ||
          type === "top_rated" ||
          (hasAnime && type === "popular"))) ||
      (this.exploreType === "tv" &&
        (type === "top_rated" ||
          (hasAnime && (type === "popular" || type === "specials"))));
    const hasFilter =
      ["genre", "compNet", "country", "person", "aniStudio", "aniStaff"].some(
        (k) => this.getMultiList(k, this.exploreType).length > 0,
      ) ||
      years.length > 1 ||
      isTypeTrigger;
    const isAllOrMultiYears = years.length === 0 || years.length > 1;
    const isYearSortActive =
      hasFilter && isAllOrMultiYears && Boolean(this.yearSortOrder);
    if (isYearSortActive) {
      const sortOrder = this.yearSortOrder;
      const dPfx = this.getTmdbDatePrefix(this.exploreType);
      baseParams.sort_by = sortOrder === "asc" ? `${dPfx}.asc` : `${dPfx}.desc`;
      if (sortOrder === "desc") {
        const today = new Date().toISOString().split("T")[0];
        if (!baseParams[`${dPfx}.lte`]) baseParams[`${dPfx}.lte`] = today;
      } else {
        if (!baseParams[`${dPfx}.gte`])
          baseParams[`${dPfx}.gte`] =
            this.exploreType === "movie" ? "1900-01-01" : "1940-01-01";
        baseParams["vote_count.gte"] = this.exploreType === "movie" ? 5 : 2;
      }
      if (type === "top_rated") {
        baseParams["vote_count.gte"] = Math.max(
          baseParams["vote_count.gte"] || 0,
          this.exploreType === "movie" ? 100 : 50,
        );
      }
    }
    try {
      let results = [];
      let aniPageCacheKey = "";
      const isRandMode = Boolean(this.exploreRandomActive);
      const isExploreActive = () =>
        ["movies", "shows", "series", "explore"].includes(this.currentView);
      const rmLoader = () => {
        const l = grid ? grid.querySelector(".dots-loader") : null;
        if (l) l.remove();
      };
      if (!useAniExplore) this.lastActiveAnime = false;
      if (useAniExplore) {
        const isMovie = this.exploreType === "movie";
        const tmdbToAniGenre = {
          28: "Action",
          10759: "Action",
          12: "Adventure",
          35: "Comedy",
          18: "Drama",
          14: "Fantasy",
          10765: "Fantasy",
          27: "Horror",
          9648: "Mystery",
          10749: "Romance",
          878: "Sci-Fi",
          53: "Thriller",
          10402: "Music",
        };
        const effGenre2Ids = isAsian3dAnim
          ? [
              ...new Set(
                normalGenreIds
                  .filter((g) => g !== "16")
                  .map((g) => tmdbToAniGenre[String(g)])
                  .filter(Boolean),
              ),
            ]
          : genre2Ids;
        const effAniTagIds = isAsian3dAnim
          ? ["Full CGI"]
          : fState.aniTagIds || [];
        const aniFState = isAsian3dAnim
          ? {
              ...fState,
              genre2Ids: effGenre2Ids,
              aniTagIds: effAniTagIds,
              isCgi3d: true,
            }
          : fState;
        const aniTagIds = aniFState.aniTagIds || [];
        const hasAniNarrow = Boolean(
          years.length ||
          countries.length ||
          effGenre2Ids.length ||
          aniTagIds.length ||
          seasonIds.length ||
          aniStudioIds.length ||
          aniStaffIds.length,
        );
        aniPageCacheKey = !isRandMode
          ? [
              (isAsian3dAnim ? "cgi3d|" : "") + this.exploreType,
              type,
              isYearSortActive ? this.yearSortOrder || "desc" : "",
              years.slice().sort().join(","),
              countries.slice().sort().join(","),
              effGenre2Ids.slice().sort().join(","),
              aniTagIds.slice().sort().join(","),
              seasonIds.slice().sort().join(","),
              aniStudioIds.slice().sort().join(","),
              aniStaffIds.slice().sort().join(","),
              this.explorePage,
            ].join("|") +
            this._loadExploreDefaultShuffleTag(
              type,
              isYearSortActive,
              isRandMode,
              hasAniNarrow,
            )
          : "";
        if (aniPageCacheKey) {
          if (!this._exploreAnimeCache)
            this._exploreAnimeCache =
              this.$sessGet("str_c_ani_explore_v6") || {};
          const cachedPage = this._exploreAnimeCache[aniPageCacheKey];
          if (
            cachedPage &&
            Array.isArray(cachedPage.items) &&
            cachedPage.items.length > 0
          ) {
            const cachedItems = [];
            cachedPage.items.forEach((item) => {
              if (
                !item ||
                !item.id ||
                this.exploreSeenIds.has(String(item.id)) ||
                this.isBlocked(item, this.exploreType)
              )
                return;
              this.exploreSeenIds.add(String(item.id));
              this._seedAniExploreItem(item, isMovie);
              cachedItems.push(item);
            });
            this.lastActiveAnime = true;
            this.exploreHasMore = cachedPage.hasMore !== false;
            this.exploreLoading = false;
            this._aniEmptySkips = 0;
            this._aniRetryAfter = 0;
            this._aniFailCount = 0;
            this._tmdbFailCount = 0;
            if (cachedItems.length > 0) {
              const html = cachedItems
                .map((i) => this.buildCard(i, this.exploreType))
                .join("");
              this.appendExploreGridHtml(
                grid,
                html,
                this.explorePage === 1 || !grid.querySelector(".poster-card"),
              );
            } else rmLoader();
            this.hidePageReloadOverlay();
            return;
          }
        }
        if (
          this.explorePage === 1 &&
          grid &&
          !grid.querySelector(".poster-card")
        ) {
          grid.innerHTML = DOTS_HTML;
        }
        if (
          this.explorePage > 1 &&
          this._aniRetryAfter &&
          Date.now() < this._aniRetryAfter
        ) {
          const waitMs = Math.max(0, this._aniRetryAfter - Date.now());
          const waitLoader =
            grid && !grid.querySelector(".dots-loader")
              ? this.appendGridBottomLoader(grid, "10px 0 16px")
              : null;
          await new Promise((r) => setTimeout(r, waitMs));
          if (currentReqId !== this.exploreReqId) {
            if (waitLoader && waitLoader.parentNode) waitLoader.remove();
            return;
          }
          this._aniRetryAfter = 0;
        }
        const scheduleAniAutoRetry = (isRateLim) => {
          const { waitMs, baseMsg, initSec } = this._getAniRetryMeta(
            isRateLim,
            this._aniFailCount,
          );
          const isP1 = this.explorePage === 1;
          if (!isP1) this.explorePage = Math.max(1, this.explorePage - 1);
          this.exploreHasMore = true;
          this.exploreLoading = true;
          this.hidePageReloadOverlay();
          if (grid)
            grid
              .querySelectorAll(
                ".dots-loader, .ani-retry-wrap, .ani-auto-retry-box",
              )
              .forEach((el) => el.remove());
          if (grid) {
            const msgHtml =
              DOTS_HTML +
              '<div class="ani-retry-msg" style="margin-top:' +
              (isP1
                ? "12px;color:#aaaaaa;font-size:0.9rem;"
                : "8px;color:#aaaaaa;font-size:0.86rem;") +
              '">' +
              baseMsg +
              initSec +
              "s...</div>";
            if (isP1)
              grid.innerHTML =
                '<div class="msg-box ani-auto-retry-box" style="padding:24px 16px;">' +
                msgHtml +
                "</div>";
            else {
              const retryEl = document.createElement("div");
              retryEl.className = "ani-auto-retry-box";
              retryEl.style.cssText =
                "grid-column:1 / -1;text-align:center;padding:12px 0 24px;";
              retryEl.innerHTML = msgHtml;
              grid.appendChild(retryEl);
            }
          }
          const isRetryOk = () =>
            currentReqId === this.exploreReqId && isExploreActive();
          this._scheduleAutoRetry(
            "_aniAutoRetryTimer",
            "_aniCountdownInterval",
            waitMs,
            baseMsg,
            isRetryOk,
            (msg) => {
              const msgEl = grid ? grid.querySelector(".ani-retry-msg") : null;
              if (msgEl) msgEl.textContent = msg;
            },
            () => {
              if (isP1) {
                if (grid) grid.innerHTML = DOTS_HTML;
              } else {
                const strayBox = grid
                  ? grid.querySelector(".ani-auto-retry-box")
                  : null;
                if (strayBox) strayBox.remove();
              }
              this.exploreLoading = false;
              if (!isP1) this.explorePage++;
              this.loadExplore();
            },
          );
        };
        const waitAniDelay = async (ms, checkView = false) => {
          const isP1 = this.explorePage <= 1;
          let bL = grid ? grid.querySelector(".dots-loader") : null;
          if (!isP1) {
            if (!bL) bL = this.appendGridBottomLoader(grid, "10px 0 16px");
          } else if (grid && !bL) grid.innerHTML = DOTS_HTML;
          await new Promise((r) => setTimeout(r, ms));
          if (
            currentReqId !== this.exploreReqId ||
            (checkView && !isExploreActive())
          ) {
            if (!isP1 && bL && bL.parentNode) bL.remove();
            else rmLoader();
            return false;
          }
          return true;
        };
        let didPreAniBuffer = false;
        if (aniStudioIds.length > 0 || aniStaffIds.length > 0) {
          const stSfKey = `st_sf_v4_${(aniStudioIds || []).join(",")}_${(aniStaffIds || []).join(",")}`;
          const stSfCached = Boolean(
            this.animeCache && this.animeCache[stSfKey],
          );
          if (!stSfCached) {
            if (
              this.isAniRateLimited() &&
              this.getAniRateLimitRemainingMs() > 5000
            ) {
              scheduleAniAutoRetry(true);
              return;
            }
            if (this.explorePage > 1 || this.lastActiveAnime || isRandMode) {
              if (
                !(await waitAniDelay(
                  Math.max(1000, this.getAniRateLimitRemainingMs()),
                  true,
                ))
              )
                return;
              didPreAniBuffer = true;
            }
          }
        }
        let allowedAniIds = await this.resolveAniStudioStaffIds(
          aniStudioIds,
          aniStaffIds,
          () => currentReqId !== this.exploreReqId,
        );
        if (currentReqId !== this.exploreReqId) return;
        if (
          (aniStudioIds.length > 0 || aniStaffIds.length > 0) &&
          allowedAniIds === null
        ) {
          this._aniFailCount = (this._aniFailCount || 0) + 1;
          scheduleAniAutoRetry(this.isAniRateLimited());
          return;
        }
        if (allowedAniIds !== null && allowedAniIds.length === 0) {
          this.exploreLoading = false;
          if (this.explorePage === 1)
            grid.innerHTML = '<div class="msg-box">Nothing to show.</div>';
          this.hidePageReloadOverlay();
          return;
        }
        const isKrAnimeOnly =
          hasAnime && countries.length === 1 && countries[0] === "KR";
        const isAllTypesCombined =
          hasAnime && !isKrAnimeOnly && type === "all" && !isYearSortActive;
        const useCurSeason = Boolean(
          !isMovie && seasonIds.length === 0 && years.length === 0,
        );
        const useAiringSched = Boolean(
          !isMovie && type === "airing" && !isRandMode,
        );
        const nowSec = Math.floor(Date.now() / 1000);
        const airingMin = nowSec - 30 * 86400;
        const today = new Date();
        const todayInt =
          today.getFullYear() * 10000 +
          (today.getMonth() + 1) * 100 +
          today.getDate();
        const currentYrStr = String(currentYear);
        const includeAiring =
          !isMovie && (years.length === 0 || years.includes(currentYrStr));
        const perPage =
          allowedAniIds !== null || seasonIds.length > 0
            ? isMovie
              ? 45
              : 50
            : isMovie
              ? 20
              : 24;
        const subPerPage =
          allowedAniIds !== null
            ? 50
            : seasonIds.length > 0
              ? isMovie
                ? 16
                : 14
              : 12;
        let aniReqPage = this.explorePage;
        if (isRandMode) {
          if (
            !Array.isArray(this.exploreRandomAniPool) ||
            this.explorePage === 1 ||
            this.exploreRandomAniPool.length === 0
          ) {
            const hasNarrowAni =
              allowedAniIds !== null ||
              seasonIds.length > 0 ||
              years.length > 0 ||
              effGenre2Ids.length > 0 ||
              countries.length > 0 ||
              aniStudioIds.length > 0 ||
              aniStaffIds.length > 0;
            const maxAniPg = hasNarrowAni ? 3 : 8;
            this.exploreRandomAniPool = this.shuffleArray(
              Array.from({ length: maxAniPg }, (_, idx) => idx + 1),
            );
          }
          aniReqPage = this.exploreRandomAniPool.shift() || 1;
        }
        const prepAniVars = (v, newestLesser) => {
          if (allowedAniIds !== null) v.id_in = allowedAniIds;
          if (isAllTypesCombined) {
            delete v.sort;
            delete v.status_not_in;
            delete v.status;
            v.newest_lesser = newestLesser;
            if (!v.startDate_greater) v.startDate_greater = 19000101;
            if (!isMovie) {
              v.airingMin = airingMin;
              v.airingMax = nowSec;
              if (useCurSeason) {
                const curS = this._getCurrentAniSeason();
                v.curSeason = curS.season;
                v.curSeasonYear = curS.seasonYear;
              }
            }
          }
          return v;
        };
        const gqlVars = this.buildAniExploreVars(
          aniFState,
          type,
          isYearSortActive,
          this.yearSortOrder,
          aniReqPage,
          isAllTypesCombined ? subPerPage : perPage,
        );
        prepAniVars(
          gqlVars,
          gqlVars.startDate_lesser && gqlVars.startDate_lesser < todayInt
            ? gqlVars.startDate_lesser
            : todayInt,
        );
        const aniFields =
          "id idMal format status episodes duration season seasonYear title { romaji english userPreferred } coverImage { extraLarge large } startDate { year month day } averageScore countryOfOrigin genres tags { name } studios(isMain: true) { nodes { name isAnimationStudio } } relations { edges { relationType node { id format title { romaji english userPreferred } } } }";
        const schedVars = useAiringSched
          ? {
              page: aniReqPage,
              perPage: 50,
              airingMin,
              airingMax: nowSec,
              schedSort:
                isYearSortActive && this.yearSortOrder === "asc"
                  ? ["TIME"]
                  : ["TIME_DESC"],
            }
          : null;
        const gqlQuery = isAllTypesCombined
          ? this.buildAniExploreAllGql(
              aniFields,
              isMovie,
              includeAiring,
              useCurSeason,
            )
          : useAiringSched
            ? this.buildAniAiringScheduleGql(aniFields)
            : this.buildAniCatalogGql(aniFields, true);
        const activeVars = useAiringSched ? schedVars : gqlVars;
        const isCached = this.isAniCached(gqlQuery, activeVars);
        if ((!isCached || isRandMode) && !didPreAniBuffer) {
          if (this.isAniRateLimited()) {
            const rem = this.getAniRateLimitRemainingMs();
            if (rem > 5000) {
              scheduleAniAutoRetry(true);
              return;
            }
            if (
              !(await waitAniDelay(Math.max(1000, rem), this.explorePage <= 1))
            )
              return;
          } else if (this.explorePage > 1) {
            if (!(await waitAniDelay(1000, false))) return;
          } else if (this.lastActiveAnime || isRandMode) {
            if (!(await waitAniDelay(3000, true))) return;
          }
        }
        this.lastActiveAnime = true;
        let aniRes = await this.aniApi(gqlQuery, activeVars, false, {
          isCancelled: () => currentReqId !== this.exploreReqId,
        });
        if (currentReqId !== this.exploreReqId) {
          rmLoader();
          return;
        }
        if (isRandMode && aniReqPage > 1) {
          const emptyCombined =
            isAllTypesCombined &&
            !(
              aniRes?.data?.pop?.media?.length ||
              aniRes?.data?.trend?.media?.length ||
              aniRes?.data?.newest?.media?.length ||
              aniRes?.data?.airing?.airingSchedules?.length ||
              aniRes?.data?.airing?.media?.length
            );
          const emptySingle =
            !isAllTypesCombined && !aniRes?.data?.Page?.media?.length;
          if (emptyCombined || emptySingle) {
            this.exploreRandomAniPool = (
              this.exploreRandomAniPool || []
            ).filter((p) => p < aniReqPage);
            if (this.explorePage === 1) {
              const p1Vars = prepAniVars(
                this.buildAniExploreVars(
                  aniFState,
                  type,
                  isYearSortActive,
                  this.yearSortOrder,
                  1,
                  isAllTypesCombined ? subPerPage : perPage,
                ),
                gqlVars.newest_lesser,
              );
              aniRes = await this.aniApi(gqlQuery, p1Vars, false, {
                isCancelled: () => currentReqId !== this.exploreReqId,
              });
              if (currentReqId !== this.exploreReqId) {
                rmLoader();
                return;
              }
            }
          }
        }
        if (!aniRes || !aniRes.data) {
          this._aniFailCount = (this._aniFailCount || 0) + 1;
          if (this.explorePage > 1) this._aniRetryAfter = Date.now() + 4000;
          scheduleAniAutoRetry(this.isAniRateLimited());
          return;
        }
        const airingFilterOpts = {
          formatIn: gqlVars.format_in,
          season: gqlVars.season,
          seasonYear: gqlVars.seasonYear,
          countryOfOrigin: gqlVars.countryOfOrigin,
          genreIn: gqlVars.genre_in,
          idIn: allowedAniIds,
          tagNotIn: gqlVars.tag_not_in,
        };
        let mediaList = [];
        if (isAllTypesCombined) {
          const rawPopBase = aniRes?.data?.pop?.media || [];
          const hasAniShuffleBlock = Boolean(
            years.length ||
            countries.length ||
            effGenre2Ids.length ||
            aniTagIds.length ||
            seasonIds.length ||
            aniStudioIds.length ||
            aniStaffIds.length,
          );
          const doShuffleAni = !isRandMode && !hasAniShuffleBlock;
          const rawPop = doShuffleAni
            ? this.shuffleArray(
                rawPopBase.slice(),
                this._makeExploreShuffleRand(this.explorePage * 31 + 1),
              )
            : rawPopBase;
          const rawTrendBase = aniRes?.data?.trend?.media || [];
          const rawTrend =
            !isMovie && doShuffleAni
              ? this.shuffleArray(
                  rawTrendBase.slice(),
                  this._makeExploreShuffleRand(this.explorePage * 31 + 2),
                )
              : rawTrendBase;
          const rawNewestBase = aniRes?.data?.newest?.media || [];
          const rawNewest =
            !isMovie && doShuffleAni
              ? this.shuffleArray(
                  rawNewestBase.slice(),
                  this._makeExploreShuffleRand(this.explorePage * 31 + 3),
                )
              : rawNewestBase;
          const rawAiringBase =
            !isMovie && includeAiring
              ? aniRes?.data?.airing?.airingSchedules
                ? this._extractAniAiringList(
                    aniRes.data.airing.airingSchedules,
                    airingFilterOpts,
                  )
                : aniRes?.data?.airing?.media || []
              : [];
          const rawAiring =
            !isMovie && doShuffleAni
              ? this.shuffleArray(
                  rawAiringBase.slice(),
                  this._makeExploreShuffleRand(this.explorePage * 31 + 4),
                )
              : rawAiringBase;
          const buckets = isMovie
            ? [rawPop, rawTrend, rawNewest]
            : [rawPop, rawTrend, rawNewest, rawAiring];
          mediaList = this.zipInterleave(buckets);
          const pageInfos = [
            aniRes?.data?.pop?.pageInfo,
            aniRes?.data?.trend?.pageInfo,
            aniRes?.data?.newest?.pageInfo,
          ];
          if (!isMovie && includeAiring)
            pageInfos.push(aniRes?.data?.airing?.pageInfo);
          this.exploreHasMore = isRandMode
            ? this.exploreRandomAniPool.length > 0
            : pageInfos.some((pi) => pi?.hasNextPage === true);
        } else if (useAiringSched) {
          mediaList = this._extractAniAiringList(
            aniRes?.data?.Page?.airingSchedules,
            airingFilterOpts,
          );
          this.exploreHasMore =
            aniRes?.data?.Page?.pageInfo?.hasNextPage !== false;
          if (
            mediaList.length === 0 &&
            this.explorePage === 1 &&
            !this.isAniRateLimited()
          ) {
            const fbRes = await this.aniApi(
              this.buildAniCatalogGql(aniFields, true),
              gqlVars,
              false,
              { isCancelled: () => currentReqId !== this.exploreReqId },
            );
            if (currentReqId !== this.exploreReqId) {
              rmLoader();
              return;
            }
            mediaList = fbRes?.data?.Page?.media || [];
            this.exploreHasMore =
              fbRes?.data?.Page?.pageInfo?.hasNextPage !== false;
          }
        } else {
          mediaList = aniRes?.data?.Page?.media || [];
          this.exploreHasMore = isRandMode
            ? this.exploreRandomAniPool.length > 0
            : aniRes?.data?.Page?.pageInfo?.hasNextPage !== false;
        }
        if (seasonIds.length > 0) {
          mediaList = mediaList.filter((m) => {
            const s = this.resolveAnimeSeason(m);
            return s && seasonIds.includes(s);
          });
        }
        if (effGenre2Ids.length > 1) {
          mediaList = mediaList.filter((item) =>
            effGenre2Ids.every((g) => (item.genres || []).includes(g)),
          );
        }
        if (!this.exploreSeenTitles || this.explorePage === 1) {
          this.exploreSeenTitles = new Set();
        }
        results = [];
        mediaList.forEach((m) => {
          if (m.isAdult || (m.genres && m.genres.includes("Hentai"))) return;
          if (
            hasAnime &&
            !isAsian3dAnim &&
            countries.length === 0 &&
            (m.countryOfOrigin === "CN" || m.countryOfOrigin === "KR")
          )
            return;
          if (hasAnime && !isMovie && this.isAniKidsShort(m)) return;
          if (hasAnime && this.isKr3dKidsAni(m)) return;
          if (this.isUnreleasedAniMedia(m)) return;
          const startYr = m.startDate?.year;
          if (!startYr) return;
          if (startYr > currentYear + 1) return;
          const yStr = String(startYr);
          const syStr = m.seasonYear ? String(m.seasonYear) : "";
          if (
            years.length > 0 &&
            !years.includes(yStr) &&
            (!syStr || !years.includes(syStr))
          )
            return;
          if (isMovie) {
            const isRecap =
              (m.relations?.edges || []).some(
                (e) => e.relationType === "SUMMARY",
              ) ||
              /\b(?:recap|summary|compilation)\b/i.test(
                m.title?.english ||
                  m.title?.romaji ||
                  m.title?.userPreferred ||
                  "",
              );
            if (isRecap) return;
          } else {
            const rawTitles = [
              m.title?.english,
              m.title?.romaji,
              m.title?.userPreferred,
            ].filter(Boolean);
            const mNorms = rawTitles
              .map((t) => this.normTitle(t))
              .filter(Boolean);
            if (mNorms.some((t) => this.exploreSeenTitles.has(t))) return;
            if (type !== "specials" && type !== "airing" && !isAsian3dAnim) {
              if (rawTitles.some((rt) => this.isAnimeSeasonSequel(rt))) return;
              const mBases = rawTitles
                .map((rt) => this.normTitle(this.getAnimeBaseTitle(rt)))
                .filter(Boolean);
              const allowedSet = allowedAniIds ? new Set(allowedAniIds) : null;
              const isSequelOrSpinoff = (m.relations?.edges || []).some((e) => {
                if (
                  !["TV", "TV_SHORT", "ONA"].includes(e.node?.format) ||
                  (e.relationType !== "PREQUEL" && e.relationType !== "PARENT")
                )
                  return false;
                if (!allowedSet) return true;
                if (!allowedSet.has(e.node?.id)) return false;
                const relBases = [
                  e.node?.title?.english,
                  e.node?.title?.romaji,
                  e.node?.title?.userPreferred,
                ]
                  .filter(Boolean)
                  .map((rt) => this.normTitle(this.getAnimeBaseTitle(rt)))
                  .filter(Boolean);
                return relBases.some((rb) => mBases.includes(rb));
              });
              if (
                isSequelOrSpinoff ||
                mBases.some((b) => this.exploreSeenTitles.has(b))
              )
                return;
              mBases.forEach((b) => this.exploreSeenTitles.add(b));
            }
            mNorms.forEach((t) => this.exploreSeenTitles.add(t));
          }
          const aItem = this.toAniCard(m, isMovie);
          if (
            years.length > 0 &&
            years.includes(syStr) &&
            !years.includes(yStr)
          ) {
            aItem.year = syStr;
          }
          if (!this.cardItemCache) this.cardItemCache = {};
          this.lruSet(this.cardItemCache, aItem.id, aItem, "card");
          results.push(aItem);
        });
        if (countries.length > 1) {
          results = results.filter((i) => countries.includes(i.country));
        }
        if (isRandMode) {
          this.shuffleArray(results);
        }
        if (results.length === 0) {
          if (this._tryAniEmptySkip(isRandMode)) return;
          if (
            this.exploreHasMore &&
            this.explorePage < 50 &&
            (!isRandMode || this.exploreRandomAniPool.length > 0)
          ) {
            rmLoader();
            if (this.explorePage === 1 && !grid.querySelector(".poster-card"))
              grid.innerHTML = '<div class="msg-box">Nothing to show.</div>';
            this.exploreHasMore = false;
            this.exploreLoading = false;
            return;
          }
        }
      } else {
        this._lastExploreApiErr = false;
        const expSig = this._exploreAbortCtrl
          ? this._exploreAbortCtrl.signal
          : null;
        let normalBottomLoader = null;
        if (this.explorePage === 1 && !grid.querySelector(".poster-card")) {
          grid.innerHTML = DOTS_HTML;
        } else if (this.explorePage > 1) {
          normalBottomLoader = this.appendGridBottomLoader(
            grid,
            isRandMode ? "10px 0 16px" : "16px 0 36px",
          );
        }
        const randBufferPromise = isRandMode
          ? new Promise((r) => setTimeout(r, 1000))
          : Promise.resolve();
        const isTmdbAborted = () => {
          if (currentReqId === this.exploreReqId) return false;
          if (normalBottomLoader && normalBottomLoader.parentNode)
            normalBottomLoader.remove();
          return true;
        };
        if (
          (this.exploreType === "tv" || this.exploreType === "movie") &&
          personIds.length > 0
        ) {
          if (
            isRandMode &&
            Array.isArray(this.exploreRandomPersonList) &&
            this.explorePage > 1
          ) {
            results = this.exploreRandomPersonList.slice(
              (this.explorePage - 1) * 20,
              this.explorePage * 20,
            );
          } else {
            const isTv = this.exploreType === "tv";
            const credEndpoint = isTv ? "tv_credits" : "movie_credits";
            const creditsArr = await Promise.all(
              personIds.map((pId) =>
                this.api(
                  `/person/${pId}/${credEndpoint}`,
                  {},
                  null,
                  false,
                  expSig,
                ),
              ),
            );
            if (isTmdbAborted()) return;
            this._lastExploreApiErr =
              creditsArr.length > 0 &&
              creditsArr.every((c) => c && c._apiError && !c._aborted);
            let list = [];
            creditsArr.forEach((cData) => {
              if (!cData) return;
              list.push(...(cData.cast || []));
              list.push(...(cData.crew || []));
            });
            if (personIds.length > 1) {
              const idSets = creditsArr.map((cData) => {
                const s = new Set();
                (cData?.cast || []).forEach((i) => i?.id && s.add(i.id));
                (cData?.crew || []).forEach((i) => i?.id && s.add(i.id));
                return s;
              });
              list = list.filter((i) => idSets.every((s) => s.has(i.id)));
            }
            const seen = new Set();
            list = list.filter((i) => {
              if (
                !i ||
                !i.id ||
                seen.has(i.id) ||
                this.isBlocked(i, this.exploreType)
              )
                return false;
              seen.add(i.id);
              return true;
            });
            if (normalGenreIds.length > 0) {
              const gInts = normalGenreIds.map((g) => parseInt(g, 10));
              list = list.filter(
                (i) =>
                  gInts.every((gid) => (i.genre_ids || []).includes(gid)) &&
                  !this.isAnimeItem(i),
              );
            }
            const dField = isTv ? "first_air_date" : "release_date";
            if (years.length > 0) {
              list = list.filter((i) =>
                years.some((y) => (i[dField] || "").startsWith(y)),
              );
            }
            if (countries.length > 0 && isTv) {
              list = list.filter((i) =>
                (i.origin_country || []).some((ctry) =>
                  countries.includes(ctry),
                ),
              );
            }
            if (isRandMode) {
              this.shuffleArray(list);
              this.exploreRandomPersonList = list;
            } else if (isYearSortActive) {
              this.sortMediaByYear(list, this.yearSortOrder || "desc", dField);
            } else if (type === "top_rated")
              list.sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0));
            else if (type === "newest")
              list.sort((a, b) =>
                (b[dField] || "").localeCompare(a[dField] || ""),
              );
            else list.sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
            results = list.slice(
              (this.explorePage - 1) * 20,
              this.explorePage * 20,
            );
          }
        } else {
          let reqPage = this.explorePage;
          let preFetchedRes = null;
          if (isRandMode) {
            if (
              !Array.isArray(this.exploreRandomPool) ||
              this.explorePage === 1 ||
              this.exploreRandomPool.length === 0
            ) {
              const probeParams = isYearSortActive
                ? { ...baseParams, page: 1 }
                : this.buildTmdbTypeParams(
                    type === "all" ? "popular" : type,
                    baseParams,
                    1,
                  );
              preFetchedRes = await this.api(
                `/discover/${this.exploreType}`,
                probeParams,
                null,
                false,
                expSig,
              ).catch(() => null);
              if (isTmdbAborted()) return;
              const maxPg = Math.max(
                1,
                Math.min(preFetchedRes?.total_pages || 1, 35),
              );
              this.exploreRandomPool = this.shuffleArray(
                Array.from({ length: maxPg }, (_, idx) => idx + 1),
              );
            }
            reqPage = this.exploreRandomPool.shift() || 1;
          }
          const fetchTmdbDiscoverPage = async (pg, allowPreFetch = false) => {
            const usePre = allowPreFetch && pg === 1 && preFetchedRes;
            if (isYearSortActive && type === "all") {
              const res = usePre
                ? preFetchedRes
                : await this.api(
                    `/discover/${this.exploreType}`,
                    { ...baseParams, page: pg },
                    null,
                    false,
                    expSig,
                  );
              return {
                items: (res && res.results) || [],
                maxPages: res?.total_pages || 1,
                failed: Boolean(res && res._apiError && !res._aborted),
              };
            }
            if (type === "all") {
              const hasFilter = Boolean(
                normalGenreIds.length ||
                countries.length ||
                years.length ||
                compNetList.length ||
                personIds.length,
              );
              const types = hasFilter
                ? ["popular", "top_rated"]
                : this.exploreType === "movie"
                  ? ["popular", "trending", "revenue", "top_rated"]
                  : ["popular", "trending", "top_rated"];
              const queries = types.map((k, kIdx) =>
                usePre && kIdx === 0
                  ? Promise.resolve(preFetchedRes)
                  : this.api(
                      `/discover/${this.exploreType}`,
                      this.buildTmdbTypeParams(k, baseParams, pg),
                      null,
                      false,
                      expSig,
                    ),
              );
              const responses = await Promise.all(queries);
              const maxP = responses.reduce(
                (mx, r) => Math.max(mx, r?.total_pages || 1),
                1,
              );
              const failed =
                responses.length > 0 &&
                responses.every((r) => r && r._apiError && !r._aborted);
              const lists = responses.map((r, rIdx) => {
                const arr = (r && r.results) || [];
                return !isRandMode && !hasFilter
                  ? this.shuffleArray(
                      arr.slice(),
                      this._makeExploreShuffleRand(pg * 31 + rIdx),
                    )
                  : arr;
              });
              return {
                items: this.zipInterleave(lists),
                maxPages: maxP,
                failed,
              };
            }
            const params = isYearSortActive
              ? { ...baseParams, page: pg }
              : this.buildTmdbTypeParams(type, baseParams, pg);
            const data = usePre
              ? preFetchedRes
              : await this.api(
                  `/discover/${this.exploreType}`,
                  params,
                  null,
                  false,
                  expSig,
                );
            return {
              items: (data && data.results) || [],
              maxPages: data?.total_pages || 1,
              failed: Boolean(data && data._apiError && !data._aborted),
            };
          };
          const countValidTmdb = (arr) => {
            if (!Array.isArray(arr) || arr.length === 0) return 0;
            const tmpSeen = new Set();
            let c = 0;
            for (let i = 0; i < arr.length; i++) {
              const it = arr[i];
              if (!it || !it.id) continue;
              const idStr = String(it.id);
              if (
                tmpSeen.has(idStr) ||
                this.exploreSeenIds.has(idStr) ||
                this.isBlocked(it, this.exploreType)
              )
                continue;
              if (
                !isKrNormalAnim &&
                normalGenreIds.length > 0 &&
                this.isAnimeItem(it)
              )
                continue;
              if (years.length > 1 && !years.includes(this.getItemYear(it)))
                continue;
              tmpSeen.add(idStr);
              c++;
            }
            return c;
          };
          const firstBatch = await fetchTmdbDiscoverPage(reqPage, true);
          if (isTmdbAborted()) return;
          this._lastExploreApiErr = firstBatch.failed;
          results = firstBatch.items;
          if (!isRandMode) {
            const maxTotalPages = Math.min(firstBatch.maxPages || 1, 500);
            if (
              !firstBatch.failed &&
              reqPage < maxTotalPages &&
              countValidTmdb(results) < 12
            ) {
              const extraPages = [];
              for (
                let pg = reqPage + 1;
                pg <= Math.min(maxTotalPages, reqPage + 3);
                pg++
              )
                extraPages.push(pg);
              if (extraPages.length > 0) {
                const extraBatches = await Promise.all(
                  extraPages.map((pg) => fetchTmdbDiscoverPage(pg, false)),
                );
                if (isTmdbAborted()) return;
                extraBatches.forEach((b) => {
                  if (b && b.items && b.items.length) results.push(...b.items);
                });
                this.explorePage = extraPages[extraPages.length - 1];
              }
            }
            if (!firstBatch.failed && this.explorePage >= maxTotalPages) {
              this.exploreHasMore = false;
            }
          }
          if (isRandMode && this.exploreRandomPool.length === 0) {
            this.exploreHasMore = false;
          }
        }
        if (isRandMode) {
          await randBufferPromise;
          if (currentReqId !== this.exploreReqId || !isExploreActive()) {
            if (normalBottomLoader && normalBottomLoader.parentNode)
              normalBottomLoader.remove();
            else rmLoader();
            return;
          }
          this.shuffleArray(results);
        }
      }
      if (currentReqId !== this.exploreReqId) return;
      if (!useAniExplore && !isKrNormalAnim && normalGenreIds.length > 0)
        results = results.filter((i) => !this.isAnimeItem(i));
      if (years.length > 1)
        results = results.filter((i) => years.includes(this.getItemYear(i)));
      if (this.exploreType === "movie" && countries.length > 0) {
        if (countries.length === 1) {
          results.forEach((i) => {
            if (
              !i.country &&
              (!i.origin_country || i.origin_country.length === 0)
            )
              i.country = countries[0];
          });
        } else {
          results.forEach((i) => {
            if (!i.country) {
              const code = this.getCountryCode(i);
              if (countries.includes(code)) i.country = code;
            }
          });
        }
      }
      this.exploreLoading = false;
      const showEmptyGrid = () => {
        rmLoader();
        this.exploreHasMore = false;
        if (this.explorePage === 1 && !grid.querySelector(".poster-card")) {
          if (!useAniExplore && this._lastExploreApiErr) {
            this.scheduleTmdbAutoRetry(grid, currentReqId);
          } else {
            grid.innerHTML = '<div class="msg-box">Nothing to show.</div>';
          }
        }
      };
      const tryTmdbEmptyContinue = () => {
        if (
          !useAniExplore &&
          !isRandMode &&
          this.exploreHasMore &&
          !this._lastExploreApiErr &&
          this.explorePage < 8
        ) {
          this.explorePage++;
          this.loadExplore();
          return true;
        }
        return false;
      };
      if (results.length > 0) {
        const unique = results.filter((i) => {
          if (
            !i ||
            !i.id ||
            this.exploreSeenIds.has(String(i.id)) ||
            this.isBlocked(i, this.exploreType)
          )
            return false;
          this.exploreSeenIds.add(String(i.id));
          return true;
        });
        if (unique.length === 0) {
          if (useAniExplore && this._tryAniEmptySkip(isRandMode)) return;
          if (tryTmdbEmptyContinue()) return;
          showEmptyGrid();
        } else {
          this._aniEmptySkips = 0;
          this._aniRetryAfter = 0;
          this._aniFailCount = 0;
          this._tmdbFailCount = 0;
          if (isRandMode) this.shuffleArray(unique);
          if (useAniExplore) {
            this.exploreLoading = true;
            await this.enrichAnimeTmdbPosters(unique, currentReqId);
            if (currentReqId !== this.exploreReqId) return;
          }
          const visibleItems = unique.filter(
            (i) => !i._blockedByTmdb && !this.isBlocked(i, this.exploreType),
          );
          const html = visibleItems
            .map((i) => this.buildCard(i, this.exploreType))
            .join("");
          this.appendExploreGridHtml(
            grid,
            html,
            this.explorePage === 1 || !grid.querySelector(".poster-card"),
          );
          if (
            !useAniExplore &&
            !isRandMode &&
            this.exploreHasMore &&
            !this._lastExploreApiErr &&
            this.explorePage < 8
          ) {
            requestAnimationFrame(() => {
              if (
                currentReqId !== this.exploreReqId ||
                this.exploreLoading ||
                !this.exploreHasMore
              )
                return;
              const ve = this.$g("view-explore");
              if (!ve || !ve.classList.contains("active")) return;
              if (document.body.offsetHeight <= window.innerHeight + 200) {
                this.explorePage++;
                this.loadExplore();
              }
            });
          }
          if (useAniExplore && aniPageCacheKey) {
            if (!this._exploreAnimeCache)
              this._exploreAnimeCache =
                this.$sessGet("str_c_ani_explore_v6") || {};
            const cachedEntries = visibleItems.map((i) => ({
              ...this.sanitizeCardItem(i),
              animeFormat: i.animeFormat || null,
            }));
            this._exploreAnimeCache[aniPageCacheKey] = {
              items: cachedEntries,
              hasMore: this.exploreHasMore,
            };
            const expKeys = Object.keys(this._exploreAnimeCache);
            if (expKeys.length > 40) delete this._exploreAnimeCache[expKeys[0]];
            this.$sessSet("str_c_ani_explore_v6", this._exploreAnimeCache);
          }
        }
      } else {
        if (tryTmdbEmptyContinue()) return;
        showEmptyGrid();
      }
    } catch (err) {
      if (currentReqId === this.exploreReqId) {
        rmLoader();
        this.exploreLoading = false;
        if (
          this.explorePage === 1 ||
          !this.exploreSeenIds ||
          this.exploreSeenIds.size === 0
        ) {
          if (!useAniExplore) {
            this.scheduleTmdbAutoRetry(grid, currentReqId);
          } else {
            grid.innerHTML =
              '<div class="msg-box">Error loading content.</div>';
          }
        }
      }
    }
    if (currentReqId === this.exploreReqId) {
      this.exploreLoading = false;
      this.hidePageReloadOverlay();
      if (this.processMetaQueue) this.processMetaQueue();
    }
  },
  _mapTmdbCastList: function (list, isAnimShow, includeRoles = false) {
    return (list || []).slice(0, 60).map((c) => ({
      id: c.id,
      name: c.name,
      character: includeRoles
        ? this.formatCastCharacter(c, isAnimShow)
        : Array.isArray(c.roles) && c.roles.length > 0
          ? c.roles
              .map((r) => r.character)
              .filter(Boolean)
              .join(" / ")
          : c.character || "",
      ...(includeRoles
        ? { roles: Array.isArray(c.roles) ? c.roles.slice(0, 5) : undefined }
        : {}),
      profile_path: c.profile_path,
    }));
  },
  async openShowinfo(
    id,
    type,
    pushState = true,
    replaceState = false,
    scrollToEpisodes = false,
    showOverlay = false,
  ) {
    this.castViewMode = "min";
    if (this.uiPrefs) delete this.uiPrefs.castViewMode;
    this.updateCastTitleUI();
    if (pushState) this.blockWatchOnBack = false;
    if (
      this.currentView === "movies" ||
      this.currentView === "shows" ||
      this.currentView === "series" ||
      (this.currentView === "explore" &&
        this.$g("explore-catalog")?.style.display !== "none")
    ) {
      const curT =
        this.exploreType ||
        (this.currentView === "shows" || this.currentView === "series"
          ? "tv"
          : "movie");
      if (!this.exploreScrollPos) this.exploreScrollPos = {};
      this.exploreScrollPos[curT] = this.getScrollY();
      this.returnFromShowinfoToExplore = true;
    } else if (
      this.currentView !== "showinfo" &&
      this.currentView !== "watch"
    ) {
      this.returnFromShowinfoToExplore = false;
    }
    this.captureLeavingViewState("showinfo");
    this.setActiveView("showinfo", null);
    const vsi = this.$g("view-showinfo");
    const wantBd = this.uiPrefs?.showBackdrop !== false;
    const siHeroEl = this.$g("si-hero");
    const siContentEl = vsi?.querySelector(".showinfo-content");
    if (siHeroEl) siHeroEl.style.transition = "none";
    if (siContentEl) siContentEl.style.transition = "none";
    if (vsi) vsi.classList.toggle("no-backdrop", !wantBd);
    document.body.classList.toggle("showinfo-no-backdrop", !wantBd);
    if (vsi) void vsi.offsetHeight;
    if (siHeroEl) siHeroEl.style.transition = "";
    if (siContentEl) siContentEl.style.transition = "";
    window.scrollTo(0, 0);
    this.currentView = "showinfo";
    this.updateBackBtn("showinfo");
    this.resetPlayerIframe();
    this.applySeasonViewMode();
    this.clearSiScrollTimers();
    this.pendingSeasonAnchorScroll = false;
    this._needsSeasonAnchorAlign = false;
    this.pendingScrollToEpisode = false;
    this.pendingScrollToEpTop = false;
    if (!scrollToEpisodes) {
      this.showSiScrollOverlay(false);
      if (!this.currentShow || String(this.currentShow.id) !== String(id)) {
        this.siSeasonScrollY =
          (this.showSeasonScrollY && this.showSeasonScrollY[id]) || 0;
      }
    }
    this.$display(
      [
        "si-seasons-section",
        "si-back-to-seasons",
        "si-episodes-section",
        "si-ep-pagination",
        "si-play-wrap",
        "si-play-btn",
        "si-media-section",
        "si-trailer-btn",
        "si-trailer-wrap",
        "si-bookmark-btn",
        "si-watched-btn",
        "si-block-btn",
        "si-cast-section",
        "si-similar-section",
        "si-lower-loader",
      ],
      "none",
    );
    const initialMediaSec = this.$g("si-media-section");
    if (initialMediaSec) {
      initialMediaSec.classList.remove("slide-down", "is-collapsing");
      initialMediaSec.style.height = "";
      initialMediaSec.style.overflow = "";
      initialMediaSec.style.pointerEvents = "";
      initialMediaSec.style.transition = "";
      if (this._mediaEndHandler) {
        initialMediaSec.removeEventListener(
          "transitionend",
          this._mediaEndHandler,
        );
        this._mediaEndHandler = null;
      }
    }
    clearTimeout(this._mediaAnimTimer);
    this.$clear([
      "si-seasons-grid",
      "si-ep-grid",
      "si-ep-pagination",
      "si-cast-row",
      "si-media-grid",
      "si-similar-row",
      "si-title",
      "si-desc",
      "si-extra-meta",
      "si-meta",
    ]);
    this.$display(["si-initial-loader"], "flex");
    this.setEpHeading("Episodes");
    this.currentEpisodes = [];
    this.currentOmdbEpisodes = {};
    this.currentAnimeInfo = null;
    this.currentShowSeasonList = null;
    this.closeMediaLightbox();
    this.movieMediaState = {
      active: false,
      items: [],
      page: 0,
      id: null,
    };
    const simSec = this.$g("si-similar-section");
    if (simSec) simSec.style.marginTop = "";
    const currentShowinfoReqId = ++this.siReqId;
    const trailerBtn = this.$g("si-trailer-btn");
    const trailerWrap = this.$g("si-trailer-wrap");
    const watchedBtn = this.$g("si-watched-btn");
    ["si-hero", "si-bg", "si-blur-bg"].forEach((elId) => {
      const el = this.$g(elId);
      if (el) {
        el.style.backgroundImage = "none";
        el.style.opacity = "0";
      }
    });
    const siPoster = this.$g("si-poster");
    const siPosterWrap = this.$g("si-poster-wrap");
    siPoster.classList.remove("loaded");
    if (siPosterWrap) siPosterWrap.classList.remove("loaded");
    siPoster.src =
      "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxIiBoZWlnaHQ9IjEiLz4=";
    const castRowInit = this.$g("si-cast-row");
    if (castRowInit) castRowInit.scrollLeft = 0;
    this._resetScrollRow("si-similar-row", false);
    try {
      let resolvedId = id;
      let resolvedType = type;
      const showCacheKey = `${type}_${id}`;
      if (!this.showDetailsCache) this.showDetailsCache = {};
      let cachedShow =
        this.getShowDetailsCache(showCacheKey) ||
        this.getShowDetailsCache(id) ||
        null;
      if (
        cachedShow &&
        typeof id === "string" &&
        id.startsWith("ani_") &&
        String(cachedShow.resolvedId).startsWith("ani_")
      ) {
        if (!cachedShow.data?._noTmdb) cachedShow = null;
      }
      let data = cachedShow?.data || null;
      let anilistMedia = cachedShow?.anilistMedia || null;
      if (cachedShow) {
        resolvedId = cachedShow.resolvedId;
        resolvedType = cachedShow.resolvedType;
      }
      if (!data) {
        if (typeof id === "string" && id.startsWith("tt")) {
          const fItem = await this._findTmdbByImdb(id);
          if (fItem && fItem.id) {
            resolvedId = fItem.id;
            resolvedType = fItem.title ? "movie" : "tv";
          }
        }
        if (typeof id === "string" && id.startsWith("ani_")) {
          const aniNum = parseInt(id.replace("ani_", ""), 10);
          const pre =
            this.animeCache?.[`ani_${aniNum}`] || this.animeCache?.[String(id)];
          const cardItem =
            (this.cardItemCache && this.cardItemCache[String(id)]) || null;
          const knownFmt =
            pre?.animeFormat || cardItem?.animeFormat || cardItem?.type || "";
          const makeFallbackAniMedia = (overrides = {}) =>
            Object.assign(
              {
                id: aniNum,
                idMal: aniNum,
                format: "TV",
                season: null,
                seasonYear: null,
                studios: { nodes: [] },
                title: { romaji: "", english: "", userPreferred: "" },
                bannerImage: null,
                coverImage: { extraLarge: "", large: "" },
                description: "",
                episodes: 1,
                duration: 24,
                averageScore: 0,
                status: "Finished",
                startDate: { year: null },
                genres: [],
                countryOfOrigin: "JP",
                trailer: null,
                relations: { edges: [] },
              },
              overrides,
            );
          const hasKnownRelations = Boolean(
            pre?.relations?.edges?.length || cardItem?.relations?.edges?.length,
          );
          const isMainstream =
            ["TV", "MOVIE", "movie"].includes(knownFmt) ||
            (["TV_SHORT", "ONA", "Scripted"].includes(knownFmt) &&
              hasKnownRelations);
          if (isMainstream) {
            anilistMedia = makeFallbackAniMedia({
              idMal: pre?.malId || cardItem?.mal_id || aniNum,
              format:
                pre?.animeFormat ||
                cardItem?.animeFormat ||
                (cardItem?.media_type === "movie" || cardItem?.type === "movie"
                  ? "MOVIE"
                  : "TV"),
              season: pre?.season || cardItem?.season || null,
              seasonYear:
                pre?.seasonYear ||
                (cardItem?.year ? parseInt(cardItem.year, 10) : null),
              studios: {
                nodes: (pre?.studios || cardItem?.studios || []).map(
                  (name) => ({ name, isAnimationStudio: true }),
                ),
              },
              title: {
                romaji:
                  pre?.romaji || cardItem?.romaji || cardItem?.title || "",
                english: cardItem?.title || "",
                userPreferred: cardItem?.title || "",
              },
              bannerImage: cardItem?.backdrop_path || null,
              coverImage: {
                extraLarge: cardItem?.poster_path || "",
                large: cardItem?.poster_path || "",
              },
              description: cardItem?.overview || "",
              startDate: {
                year:
                  pre?.seasonYear ||
                  (cardItem?.year ? parseInt(cardItem.year, 10) : null),
              },
              genres: pre?.genres?.length ? pre.genres : cardItem?.genres || [],
              trailer: pre?.trailer || cardItem?.trailer || null,
              relations: pre?.relations || cardItem?.relations || { edges: [] },
            });
          } else {
            const isCardAniCached = this.isAniCached(this.ANI_MEDIA_QUERY, {
              id: aniNum,
            });
            if (!isCardAniCached) {
              const okBuf =
                await this.waitShowinfoAniBuffer(currentShowinfoReqId);
              if (!okBuf) return;
            }
            if (!this.isAniRateLimited()) {
              try {
                const aRes = await this.aniApi(
                  this.ANI_MEDIA_QUERY,
                  { id: aniNum },
                  false,
                  { isCancelled: () => currentShowinfoReqId !== this.siReqId },
                );
                anilistMedia = aRes?.data?.Media;
              } catch (e) {}
            }
          }
          if (!anilistMedia) {
            const fallbackMalId = cardItem?.mal_id || null;
            const fallbackTitle = cardItem?.title || cardItem?.name || null;
            if (fallbackMalId) {
              const jCached = this.jikanCache && this.jikanCache[fallbackMalId];
              let jData = jCached || null;
              if (
                !jData &&
                Date.now() >= (this.jikanCooldownUntil || 0) &&
                currentShowinfoReqId === this.siReqId
              ) {
                try {
                  const jr = await fetch(
                    `https://api.jikan.moe/v4/anime/${fallbackMalId}`,
                  ).catch(() => null);
                  if (jr && jr.ok) {
                    const jRes = await jr.json().catch(() => null);
                    jData = jRes?.data || null;
                    if (jData) {
                      if (!this.jikanCache) this.jikanCache = {};
                      this.jikanCache[fallbackMalId] = jData;
                    }
                  }
                } catch (e) {}
                if (!jData) this.jikanCooldownUntil = Date.now() + 10000;
              }
              if (jData) {
                const jYear =
                  jData.year ||
                  (jData.aired?.from
                    ? parseInt(jData.aired.from.substring(0, 4), 10)
                    : null);
                anilistMedia = makeFallbackAniMedia({
                  idMal: jData.mal_id,
                  format: jData.type,
                  seasonYear: jYear,
                  studios: {
                    nodes: (jData.studios || []).map((s) => ({
                      name: s.name,
                      isAnimationStudio: true,
                    })),
                  },
                  title: {
                    romaji: jData.title,
                    english: jData.title_english,
                    userPreferred: jData.title,
                  },
                  coverImage: {
                    extraLarge:
                      jData.images?.jpg?.large_image_url ||
                      cardItem?.poster_path,
                    large:
                      jData.images?.jpg?.image_url || cardItem?.poster_path,
                  },
                  description: jData.synopsis || cardItem?.overview || "",
                  episodes: jData.episodes || 1,
                  duration: jData.duration ? parseInt(jData.duration, 10) : 24,
                  averageScore: jData.score
                    ? Math.round(jData.score * 10)
                    : cardItem?.vote_average
                      ? Math.round(cardItem.vote_average * 10)
                      : 0,
                  status: jData.status || "Finished",
                  startDate: { year: jYear },
                  genres: (jData.genres || []).map((g) => g.name),
                  trailer: { id: jData.trailer?.youtube_id, site: "youtube" },
                });
              }
            }
            if (
              !anilistMedia &&
              fallbackTitle &&
              currentShowinfoReqId === this.siReqId
            ) {
              try {
                const kRes = await fetch(
                  `https://kitsu.io/api/edge/anime?filter[text]=${encodeURIComponent(fallbackTitle)}&page[limit]=1`,
                )
                  .then((r) => r.json())
                  .catch(() => null);
                const kAttr = kRes?.data?.[0]?.attributes;
                if (kAttr) {
                  const kYear = kAttr.startDate
                    ? parseInt(kAttr.startDate.substring(0, 4), 10)
                    : null;
                  anilistMedia = makeFallbackAniMedia({
                    idMal: fallbackMalId || aniNum,
                    format: (kAttr.subtype || "TV").toUpperCase(),
                    seasonYear: kYear,
                    title: {
                      romaji: kAttr.canonicalTitle,
                      english: kAttr.titles?.en || kAttr.canonicalTitle,
                      userPreferred: kAttr.canonicalTitle,
                    },
                    bannerImage: kAttr.coverImage?.original || null,
                    coverImage: {
                      extraLarge:
                        kAttr.posterImage?.original || cardItem?.poster_path,
                      large: kAttr.posterImage?.large || cardItem?.poster_path,
                    },
                    description: kAttr.synopsis || cardItem?.overview || "",
                    episodes: kAttr.episodeCount || 1,
                    duration: kAttr.episodeLength || 24,
                    averageScore: kAttr.averageRating
                      ? Math.round(parseFloat(kAttr.averageRating))
                      : 0,
                    status:
                      kAttr.status === "current" ? "Releasing" : "Finished",
                    startDate: { year: kYear },
                    genres: cardItem?.genres || [],
                    trailer: { id: kAttr.youtubeVideoId, site: "youtube" },
                  });
                }
              } catch (e) {}
            }
            if (
              !anilistMedia &&
              cardItem &&
              (cardItem.title || cardItem.name)
            ) {
              const cTitle = cardItem.title || cardItem.name;
              const cYear = parseInt(cardItem.year, 10) || null;
              anilistMedia = makeFallbackAniMedia({
                idMal: cardItem.mal_id || aniNum,
                format: type === "movie" ? "MOVIE" : "TV",
                seasonYear: cYear,
                title: {
                  romaji: cTitle,
                  english: cTitle,
                  userPreferred: cTitle,
                },
                coverImage: {
                  extraLarge: cardItem.poster_path,
                  large: cardItem.poster_path,
                },
                description: cardItem.overview || "",
                averageScore: cardItem.vote_average
                  ? Math.round(cardItem.vote_average * 10)
                  : 0,
                startDate: { year: cYear },
                genres: cardItem.genres || [],
                countryOfOrigin: cardItem.country || "JP",
              });
            }
          }
          if (anilistMedia) {
            let foundTmdb = null;
            let matchedViaParent = false;
            const relEdges = anilistMedia.relations?.edges || [];
            const hasParentRelation = relEdges.some(
              (e) => e.relationType === "PARENT",
            );
            const isOvaOrSpecial =
              ["OVA", "SPECIAL"].includes(anilistMedia.format) ||
              ["OVA", "Special"].includes(cardItem?.type);
            const isShortOrSpinoff =
              isOvaOrSpecial ||
              anilistMedia.format === "TV_SHORT" ||
              (anilistMedia.duration && anilistMedia.duration <= 15) ||
              hasParentRelation;
            const cleanAnimeTitle = (s) =>
              (s || "")
                .replace(
                  /\s*[:\-–—~]?\s*\((?:tv|tv\s+series|ona|ova|special|specials|web)\)\s*$/i,
                  "",
                )
                .replace(/\s*\b(?:tv|ona|ova)\b\s*$/i, "")
                .trim();
            const norm = (s) => this.normTitle(cleanAnimeTitle(s));
            const getBase = (s) =>
              cleanAnimeTitle(s)
                .split(/[:\-–—~]/)[0]
                .replace(
                  /\b(?:season\s*\d+|\d+(?:st|nd|rd|th)\s+season|part\s*\d+|cour\s*\d+|new\s+world|stone\s+wars|eternal\s+summer|dive\s+to\s+the\s+future|thousand\s*year\s*blood\s*war).*$/i,
                  "",
                )
                .trim();
            const rawSearchTitle =
              anilistMedia.title?.english ||
              anilistMedia.title?.romaji ||
              anilistMedia.title?.userPreferred;
            const searchTitle =
              cleanAnimeTitle(rawSearchTitle) || rawSearchTitle;
            if (searchTitle && !(isOvaOrSpecial && resolvedType === "tv")) {
              try {
                const rawTitles = [
                  anilistMedia.title?.english,
                  anilistMedia.title?.romaji,
                  anilistMedia.title?.userPreferred,
                ].filter(Boolean);
                const tNorms = [
                  ...new Set(rawTitles.map(norm).filter(Boolean)),
                ];
                const baseTitles = [
                  ...new Set(
                    rawTitles.map(getBase).filter((b) => b && b.length >= 2),
                  ),
                ];
                const baseNorms = [
                  ...new Set(baseTitles.map(norm).filter(Boolean)),
                ];
                const aYr = anilistMedia.startDate?.year;
                const isNat = (h) =>
                  Boolean(
                    anilistMedia?.title?.native &&
                    (h.original_name === anilistMedia.title.native ||
                      h.original_title === anilistMedia.title.native),
                  );
                const pickBestHit = (hits, allowParent = false) => {
                  const animeHits = (hits || []).filter((h) => {
                    if (this.isAnimeItem(h)) return true;
                    if (anilistMedia) {
                      const hLang = h.original_language || "";
                      const hOc = h.origin_country || [];
                      const isJp =
                        hLang === "ja" ||
                        hOc.includes("JP") ||
                        this.hasCountryOrigin(h, "JP", "Japan", "ja");
                      if (isJp) {
                        const hName = norm(h.title || h.name);
                        const hOrig = norm(h.original_title || h.original_name);
                        const hYr = parseInt(this.getItemYear(h), 10);
                        if (
                          (tNorms.includes(hName) ||
                            tNorms.includes(hOrig) ||
                            isNat(h)) &&
                          (!aYr || !hYr || Math.abs(hYr - aYr) <= 2)
                        )
                          return true;
                      }
                    }
                    return false;
                  });
                  const exact = animeHits.filter((h) => {
                    if (
                      isOvaOrSpecial &&
                      (h.media_type === "tv" || (!h.title && h.name))
                    )
                      return false;
                    const hName = norm(h.title || h.name);
                    const hOrig = norm(h.original_title || h.original_name);
                    if (
                      isNat(h) ||
                      tNorms.includes(hName) ||
                      tNorms.includes(hOrig)
                    )
                      return true;
                    if (!isShortOrSpinoff) {
                      const parts = (h.title || h.name || "")
                        .split(/[:\-–—~]/)
                        .map(norm)
                        .filter(Boolean);
                      if (parts.some((p) => tNorms.includes(p))) return true;
                    }
                    return false;
                  });
                  if (exact.length > 0) {
                    if (aYr) {
                      const yrHit = exact.find((h) => {
                        const hYr = parseInt(this.getItemYear(h), 10);
                        return hYr && Math.abs(hYr - aYr) <= 2;
                      });
                      if (yrHit) return { hit: yrHit, isParent: false };
                      const natHit = exact.find(isNat);
                      if (natHit) return { hit: natHit, isParent: false };
                    } else {
                      return { hit: exact[0], isParent: false };
                    }
                  }
                  if (!allowParent || resolvedType !== "tv") return null;
                  const parentHits = animeHits.filter((h) => {
                    const hN = norm(h.title || h.name);
                    const hBase = norm(getBase(h.title || h.name));
                    const hOn = norm(h.original_title || h.original_name);
                    const matchesName =
                      hN &&
                      (baseNorms.includes(hN) ||
                        baseNorms.includes(hBase) ||
                        (hN.length >= 4 &&
                          tNorms.some(
                            (tn) => tn.startsWith(hN) || tn.endsWith(hN),
                          )) ||
                        tNorms.some(
                          (tn) =>
                            tn.length >= 4 &&
                            (hN.startsWith(tn) ||
                              hN.endsWith(tn) ||
                              hBase === tn),
                        ));
                    const matchesOrig =
                      (hOn &&
                        (baseNorms.includes(hOn) ||
                          (hOn.length >= 4 &&
                            tNorms.some(
                              (tn) => tn.startsWith(hOn) || tn.endsWith(hOn),
                            )) ||
                          tNorms.some(
                            (tn) =>
                              tn.length >= 4 &&
                              (hOn.startsWith(tn) || hOn.endsWith(tn)),
                          ))) ||
                      isNat(h);
                    return matchesName || matchesOrig;
                  });
                  if (parentHits.length > 0) {
                    if (aYr) {
                      const yrHit = parentHits.find((h) => {
                        const hYr = parseInt(this.getItemYear(h), 10);
                        return hYr && hYr <= aYr;
                      });
                      if (yrHit) return { hit: yrHit, isParent: true };
                    }
                    return { hit: parentHits[0], isParent: true };
                  }
                  return null;
                };
                const sRes = await this.api(
                  `/search/${resolvedType}`,
                  { query: searchTitle },
                  this.getTmdbAnimeKey(),
                );
                let picked = pickBestHit(sRes?.results, !isShortOrSpinoff);
                if (!picked) {
                  for (const altTitle of rawTitles) {
                    if (norm(altTitle) === norm(searchTitle)) continue;
                    const altRes = await this.api(
                      `/search/${resolvedType}`,
                      { query: altTitle },
                      this.getTmdbAnimeKey(),
                    );
                    picked = pickBestHit(altRes?.results, !isShortOrSpinoff);
                    if (picked) break;
                  }
                }
                if (!picked && anilistMedia?.title?.native) {
                  const natRes = await this.api(
                    `/search/${resolvedType}`,
                    { query: anilistMedia.title.native },
                    this.getTmdbAnimeKey(),
                  );
                  picked = pickBestHit(natRes?.results, !isShortOrSpinoff);
                }
                if (!picked && resolvedType === "tv" && !isShortOrSpinoff) {
                  for (const bTitle of baseTitles) {
                    if (norm(bTitle) === norm(searchTitle)) continue;
                    const bRes = await this.api(
                      `/search/tv`,
                      { query: bTitle },
                      this.getTmdbAnimeKey(),
                    );
                    picked = pickBestHit(bRes?.results, true);
                    if (picked) break;
                  }
                }
                if (!picked && resolvedType === "tv" && !isShortOrSpinoff) {
                  if (
                    !anilistMedia.relations?.edges?.length &&
                    !this.isAniRateLimited()
                  ) {
                    const fullAni = await this.aniApi(this.ANI_MEDIA_QUERY, {
                      id: aniNum,
                    });
                    if (fullAni?.data?.Media) anilistMedia = fullAni.data.Media;
                  }
                  const preEdge = (anilistMedia.relations?.edges || []).find(
                    (e) => e.relationType === "PREQUEL" && e.node?.title,
                  );
                  const preTitle =
                    preEdge?.node?.title?.english ||
                    preEdge?.node?.title?.romaji ||
                    preEdge?.node?.title?.userPreferred;
                  if (preTitle) {
                    const pBase = getBase(preTitle) || preTitle;
                    const pRes = await this.api(
                      `/search/tv`,
                      { query: pBase },
                      this.getTmdbAnimeKey(),
                    );
                    const pNorm = norm(pBase);
                    const pHit = (pRes?.results || []).find(
                      (h) =>
                        this.isAnimeItem(h) &&
                        (norm(h.title || h.name) === pNorm ||
                          norm(h.original_title || h.original_name) === pNorm ||
                          (norm(h.title || h.name).length >= 4 &&
                            pNorm.startsWith(norm(h.title || h.name)))),
                    );
                    if (pHit) picked = { hit: pHit, isParent: true };
                  }
                }
                if (picked && picked.hit?.id) {
                  const tData = await this.api(
                    `/${resolvedType}/${picked.hit.id}`,
                    {
                      append_to_response:
                        "credits,videos,images,release_dates,external_ids,content_ratings,alternative_titles,keywords,watch/providers",
                      include_image_language: "en,null",
                      include_video_language: "en,null",
                    },
                    this.getTmdbAnimeKey(),
                  );
                  if (
                    tData &&
                    tData.id &&
                    (resolvedType !== "tv" ||
                      (tData.seasons && tData.seasons.length > 0))
                  ) {
                    foundTmdb = tData;
                    matchedViaParent = picked.isParent;
                  }
                }
              } catch (e) {}
            }
            if (foundTmdb) {
              data = foundTmdb;
              if (anilistMedia.genres?.length) {
                const animGenre = (foundTmdb.genres || []).find(
                  (g) =>
                    g.id === 16 ||
                    (g.name && g.name.toLowerCase() === "animation"),
                ) || { id: 16, name: "Animation" };
                const aniGList = anilistMedia.genres
                  .filter((g) => g.toLowerCase() !== "animation")
                  .map((g) => ({ id: g, name: g }));
                data.genres = [animGenre, ...aniGList];
                data.ani_genres = anilistMedia.genres;
              }
              if (matchedViaParent) {
                anilistMedia = null;
              } else {
                data.ani_id = anilistMedia.id;
                data.mal_id = anilistMedia.idMal || anilistMedia.id;
                if (!this.animeCache) this.animeCache = {};
                const aniKey = "ani_" + anilistMedia.id;
                const aniCached =
                  this.animeCache[aniKey] || (this.animeCache[aniKey] = {});
                aniCached.tmdbId = foundTmdb.id;
                const hasRelations = Array.isArray(aniCached.relations?.edges);
                const hasTvSequelEdge =
                  hasRelations &&
                  aniCached.relations.edges.some(
                    (e) =>
                      e.relationType === "SEQUEL" &&
                      ["TV", "TV_SHORT", "ONA"].includes(e.node?.format),
                  );
                const copyPayload = { ...aniCached, aniId: anilistMedia.id };
                if (
                  hasRelations &&
                  !hasTvSequelEdge &&
                  (aniCached.episodes || aniCached.episodes === 0)
                ) {
                  if (
                    !Array.isArray(copyPayload.sequelChain) ||
                    copyPayload.sequelChain.length === 0
                  ) {
                    copyPayload.sequelChain = [
                      {
                        id: anilistMedia.id,
                        idMal: anilistMedia.idMal || anilistMedia.id,
                        episodes: aniCached.episodes,
                        format:
                          aniCached.animeFormat || anilistMedia.format || "TV",
                        season: 1,
                        broadcastSeason:
                          aniCached.season || anilistMedia.season || null,
                        startDate:
                          anilistMedia.startDate ||
                          (aniCached.seasonYear
                            ? { year: aniCached.seasonYear }
                            : null),
                        title: anilistMedia.title || {
                          romaji: aniCached.romaji || "",
                        },
                        poster_path: aniCached.poster_path || "",
                      },
                    ];
                  }
                  copyPayload._chainComplete = true;
                }
                [foundTmdb.id, `${foundTmdb.id}_s1`].forEach((k) => {
                  this.animeCache[k] = {
                    ...(this.animeCache[k] || {}),
                    ...copyPayload,
                  };
                });
                if (this.isBlocked(foundTmdb, resolvedType)) {
                  this.persistCache("anime");
                  document
                    .querySelectorAll(
                      `.poster-card[data-show-id="${id}"], .poster-card[data-show-id="${foundTmdb.id}"]`,
                    )
                    .forEach((c) => c.remove());
                }
              }
              data.isAnime = true;
              resolvedId = foundTmdb.id;
            } else {
              if (
                (!anilistMedia.description || !anilistMedia.episodes) &&
                !this.isAniRateLimited()
              ) {
                try {
                  const aRes = await this.aniApi(this.ANI_MEDIA_QUERY, {
                    id: aniNum,
                  });
                  if (aRes?.data?.Media) anilistMedia = aRes.data.Media;
                } catch (e) {}
              }
              const aTitle =
                anilistMedia.title?.english ||
                anilistMedia.title?.romaji ||
                anilistMedia.title?.userPreferred ||
                "";
              const aDate = anilistMedia.startDate?.year
                ? `${anilistMedia.startDate.year}-${String(anilistMedia.startDate.month || 1).padStart(2, "0")}-${String(anilistMedia.startDate.day || 1).padStart(2, "0")}`
                : "";
              const epCount = anilistMedia.episodes || 1;
              const aCtry = anilistMedia.countryOfOrigin || "JP";
              const [cIso, cLangName, cCtryName] = {
                JP: ["ja", "Japanese", "Japan"],
                KR: ["ko", "Korean", "South Korea"],
                CN: ["zh", "Chinese", "China"],
              }[aCtry] || ["zh", "Chinese", "China"];
              data = {
                id: "ani_" + anilistMedia.id,
                ani_id: anilistMedia.id,
                mal_id: anilistMedia.idMal || anilistMedia.id,
                title: aTitle,
                name: aTitle,
                overview: this._cleanAniDesc(anilistMedia.description),
                poster_path:
                  anilistMedia.coverImage?.extraLarge ||
                  anilistMedia.coverImage?.large,
                backdrop_path:
                  anilistMedia.bannerImage ||
                  anilistMedia.coverImage?.extraLarge,
                release_date: aDate,
                first_air_date: aDate,
                vote_average: anilistMedia.averageScore
                  ? anilistMedia.averageScore / 10
                  : 0,
                vote_count: 0,
                genres: (anilistMedia.genres || []).map((g) => ({
                  id: g,
                  name: g,
                })),
                runtime: anilistMedia.duration || 24,
                country: aCtry,
                origin_country: [aCtry],
                original_language: cIso,
                spoken_languages: [
                  { iso_639_1: cIso, english_name: cLangName, name: cLangName },
                ],
                production_countries: [{ iso_3166_1: aCtry, name: cCtryName }],
                status: anilistMedia.status || "Finished",
                type:
                  anilistMedia.format === "OVA"
                    ? "OVA"
                    : anilistMedia.format === "ONA"
                      ? "ONA"
                      : anilistMedia.format === "SPECIAL"
                        ? "Special"
                        : anilistMedia.format === "TV_SHORT"
                          ? "Short"
                          : "Scripted",
                season: anilistMedia.season || null,
                seasonYear:
                  anilistMedia.seasonYear ||
                  anilistMedia.startDate?.year ||
                  null,
                is_anilist: true,
                isAnime: true,
                _noTmdb: true,
                number_of_seasons: 1,
                number_of_episodes: epCount,
                seasons:
                  resolvedType === "tv"
                    ? [
                        {
                          season_number: 1,
                          name: "Season 1",
                          episode_count: epCount,
                        },
                      ]
                    : [],
                credits: { cast: [], crew: [] },
                videos: { results: [] },
                images: {
                  backdrops: anilistMedia.bannerImage
                    ? [{ file_path: anilistMedia.bannerImage }]
                    : [],
                  posters: [
                    {
                      file_path:
                        anilistMedia.coverImage?.extraLarge ||
                        anilistMedia.coverImage?.large,
                    },
                  ],
                  logos: [],
                },
              };
              const pLogo = await Promise.race([
                this.fetchAnimeParentLogo(anilistMedia, aTitle),
                new Promise((r) => setTimeout(() => r(null), 1800)),
              ]);
              if (pLogo && pLogo.file_path) {
                data.images.logos = [pLogo];
              }
              resolvedId = "ani_" + anilistMedia.id;
            }
          }
        }
        if (
          !data &&
          (typeof resolvedId === "number" ||
            (!String(resolvedId).startsWith("tt") &&
              !String(resolvedId).startsWith("ani_")))
        ) {
          data = await this.api(`/${resolvedType}/${resolvedId}`, {
            append_to_response:
              (resolvedType === "tv" ? "aggregate_credits," : "") +
              "credits,videos,images,release_dates,external_ids,content_ratings,alternative_titles,keywords,watch/providers",
            include_image_language: "en,null",
            include_video_language: "en,null",
          });
          if (
            data &&
            data.aggregate_credits?.cast &&
            Array.isArray(data.aggregate_credits.cast) &&
            data.aggregate_credits.cast.length > 0
          ) {
            if (!data.credits) data.credits = {};
            data.credits.cast = this._mapTmdbCastList(
              data.aggregate_credits.cast,
              this.isAnimData(data),
              true,
            );
          }
        }
        if (!data || !data.id) {
          if (typeof id === "string" && id.startsWith("tt")) {
            const fallbacks = await this.fetchExternalFallbacks(id, true, true);
            if (fallbacks.length > 0) {
              data = fallbacks[0];
              resolvedId = data.id;
              resolvedType = data.media_type;
            }
          }
        }
      }
      const resetSiInitLoader = (el) => {
        if (el && el.querySelector(".si-ani-retry-msg")) {
          el.style.flexDirection = "";
          el.style.gap = "";
          el.innerHTML = DOTS_HTML;
        }
      };
      if (!data || !data.id) {
        if (
          currentShowinfoReqId !== this.siReqId ||
          this.currentView !== "showinfo"
        )
          return;
        this._clearRetryTimers("_siAniRetryTimer", "_siAniCountdownInterval");
        const isAniId = String(id).startsWith("ani_");
        const isRetryableTmdb =
          !isAniId && (!data || (data._apiError && data._status !== 404));
        if (isAniId || isRetryableTmdb) {
          this._siAniFailCount = (this._siAniFailCount || 0) + 1;
          const meta = isAniId
            ? this._getAniRetryMeta(
                this.isAniRateLimited(),
                this._siAniFailCount,
              )
            : {
                waitMs: Math.min(8000, this._siAniFailCount * 2000),
                baseMsg: "Connection timed out. Retrying in ",
              };
          const initLoader = this.$g("si-initial-loader");
          if (initLoader) {
            initLoader.style.display = "flex";
            initLoader.style.flexDirection = "column";
            initLoader.style.gap = "12px";
            initLoader.innerHTML =
              DOTS_HTML +
              '<div class="si-ani-retry-msg" style="color:#aaaaaa;font-size:0.9rem;text-align:center;"></div>';
          }
          this.hidePageReloadOverlay();
          const isSiRetryActive = () =>
            currentShowinfoReqId === this.siReqId &&
            this.currentView === "showinfo";
          this._scheduleAutoRetry(
            "_siAniRetryTimer",
            "_siAniCountdownInterval",
            meta.waitMs,
            meta.baseMsg,
            isSiRetryActive,
            (msg) => {
              const msgEl = initLoader
                ? initLoader.querySelector(".si-ani-retry-msg")
                : null;
              if (msgEl) msgEl.textContent = msg;
            },
            () => {
              resetSiInitLoader(initLoader);
              this.openShowinfo(id, type, false, false, false, false);
            },
          );
          return;
        }
        this.$g("si-title").innerText = "Error loading data";
        this.$display(["si-initial-loader"], "none");
        this.hidePageReloadOverlay();
        return;
      }
      this._clearRetryTimers("_siAniRetryTimer", "_siAniCountdownInterval");
      this._clearRetryTimers("_epRetryTimer", "_epCountdownInterval");
      this._siAniFailCount = 0;
      this._epFailCount = 0;
      resetSiInitLoader(this.$g("si-initial-loader"));
      id = resolvedId;
      type = resolvedType;
      if (!this.showDetailsCache) this.showDetailsCache = {};
      const canonKey = `${resolvedType || type}_${resolvedId || data.id || id}`;
      const cleanEntry = this.sanitizeShowDetails({
        data,
        anilistMedia,
        resolvedId,
        resolvedType,
      });
      this.lruSet(this.showDetailsCache, canonKey, cleanEntry);
      new Set([
        `${type}_${id}`,
        showCacheKey,
        data.id ? `${type}_${data.id}` : "",
      ]).forEach((k) => {
        if (k && k !== canonKey)
          this.lruSet(this.showDetailsCache, k, { _ref: canonKey });
      });
      this.persistCache("show");
      if (
        currentShowinfoReqId !== this.siReqId ||
        this.currentView !== "showinfo"
      )
        return;
      if (this.animeDotsTimer) {
        clearTimeout(this.animeDotsTimer);
        this.animeDotsTimer = null;
      }
      const initSeasonsHeader = this.$g("si-seasons-header");
      if (initSeasonsHeader) initSeasonsHeader.style.display = "";
      const metaKey = `${type}_${id}`;
      if (data.type && type === "tv") this.tvTypeCache[metaKey] = data.type;
      const isAnim =
        data.is_anilist ||
        data.isAnime ||
        this.isAnimeItem(data) ||
        (data.genres || []).some(
          (g) =>
            g.id === 16 || (g.name && g.name.toLowerCase() === "animation"),
        );
      const isJapan = this.hasCountryOrigin(data, "JP", "Japan", "ja");
      const isAnimeShowMeta = this.isAnimeItem(data);
      if (isAnimeShowMeta) {
        data.isAnime = true;
        if (!data.genres) data.genres = [];
        if (
          !data.genres.some(
            (g) =>
              g.id === 16 || (g.name && g.name.toLowerCase() === "animation"),
          )
        ) {
          data.genres.unshift({ id: 16, name: "Animation" });
        }
      }
      const cPair = [
        this.animeCache?.[String(data.id)],
        this.animeCache?.[`${data.id}_s1`],
      ].filter(Boolean);
      const cachedAnimeInfo =
        cPair.find((c) => c._chainComplete) ||
        cPair.find((c) => c.sequelChain) ||
        cPair.find((c) => c.aniId) ||
        cPair[0];
      if (
        cachedAnimeInfo &&
        (String(data.id) === "42511" ||
          cachedAnimeInfo.aniId === 849 ||
          (cachedAnimeInfo.romaji &&
            /suzumiya\s*haruhi/i.test(cachedAnimeInfo.romaji)))
      ) {
        if (
          !cachedAnimeInfo.sequelChain ||
          cachedAnimeInfo.sequelChain.length <= 1
        ) {
          cachedAnimeInfo.sequelChain = [
            {
              id: 849,
              idMal: 849,
              episodes: 14,
              format: "TV",
              season: 1,
              title: { romaji: "Suzumiya Haruhi no Yuutsu" },
            },
            {
              id: 4382,
              idMal: 4382,
              episodes: 14,
              format: "TV",
              season: 2,
              title: { romaji: "Suzumiya Haruhi no Yuutsu (2009)" },
            },
          ];
        }
      }
      const validSeasons =
        type === "tv"
          ? (data.seasons || []).filter((s) => this.isSeasonAired(s))
          : [];
      if (!this.cardItemCache) this.cardItemCache = {};
      const cleanCard = this.sanitizeCardItem(data);
      this.lruSet(this.cardItemCache, String(id), cleanCard);
      if (data.id) {
        this.lruSet(this.cardItemCache, String(data.id), cleanCard);
      }
      const tvdbId = data.external_ids?.tvdb_id;
      let videos = data.videos?.results || [];
      if (
        videos.length === 0 &&
        !data.is_anilist &&
        !String(id).startsWith("ani_")
      ) {
        const vRes = await this.api(`/${type}/${id}/videos`, {
          include_video_language: "en,null",
        });
        if (
          currentShowinfoReqId !== this.siReqId ||
          this.currentView !== "showinfo"
        )
          return;
        videos = vRes.results || [];
      }
      let aniTrailerKey = null;
      if (
        anilistMedia?.trailer?.id &&
        (anilistMedia.trailer.site || "").toLowerCase() === "youtube"
      ) {
        aniTrailerKey = anilistMedia.trailer.id;
      } else if (
        cachedAnimeInfo?.trailer?.id &&
        (cachedAnimeInfo.trailer.site || "").toLowerCase() === "youtube"
      ) {
        aniTrailerKey = cachedAnimeInfo.trailer.id;
      }
      const tmdbTrailer =
        videos.find(
          (v) => v.site === "YouTube" && v.type === "Trailer" && v.official,
        ) ||
        videos.find((v) => v.site === "YouTube" && v.type === "Trailer") ||
        videos.find((v) => v.site === "YouTube" && v.type === "Teaser") ||
        videos.find((v) => v.site === "YouTube" && v.type === "Clip") ||
        videos.find((v) => v.site === "YouTube");
      const finalTrailerKey = aniTrailerKey || (tmdbTrailer && tmdbTrailer.key);
      if (trailerBtn) {
        if (finalTrailerKey) {
          trailerBtn.onclick = () => app.playTrailer(finalTrailerKey);
          trailerBtn.dataset.hasTrailer = "1";
        } else {
          trailerBtn.dataset.hasTrailer = "0";
        }
      }
      if (
        currentShowinfoReqId !== this.siReqId ||
        this.currentView !== "showinfo"
      )
        return;
      const title = data.title || data.name;
      const pageTitle = `${title}`;
      const url = `?view=showinfo&type=${type}&id=${this.encodeUrlId(id)}`;
      this.syncHistoryUrl(
        { view: "showinfo", id, type },
        pageTitle,
        url,
        pushState,
        replaceState,
      );
      this.currentShow = data;
      this.currentShow.media_type = type;
      this.currentShow.country = this.getCountryCode(data);
      this.currentShow.language = this.getShowLanguageList(data);
      if (this.currentShow.country)
        this.countryCache[`${type}_${id}`] = this.currentShow.country;
      const showBd = !this.uiPrefs || this.uiPrefs.showBackdrop !== false;
      this.applyShowinfoBackdropPref(showBd);
      this.$display(["si-initial-loader"], "none");
      this.hidePageReloadOverlay();
      this.$display(["si-lower-loader"], "flex");
      let lowerRevealed = false;
      let lowerSeasonsReady =
        type === "movie" ||
        scrollToEpisodes ||
        !data.seasons ||
        data.seasons.length === 0;
      let lowerCastReady = false;
      let lowerSimReady = false;
      let showMediaPlanned = false;
      const checkLowerReady = () => {
        if (currentShowinfoReqId !== this.siReqId || lowerRevealed) return;
        if (lowerSeasonsReady && lowerCastReady && lowerSimReady) {
          lowerRevealed = true;
          this.$display(["si-lower-loader"], "none");
          const mSecEl = this.$g("si-media-section");
          if (mSecEl && showMediaPlanned) {
            mSecEl.style.display = "block";
          }
          if (type === "tv" && !scrollToEpisodes) {
            const sSec = this.$g("si-seasons-section");
            const epSecEl = this.$g("si-episodes-section");
            if (
              sSec &&
              (!epSecEl || epSecEl.style.display === "none") &&
              this.currentShowSeasonList &&
              this.currentShowSeasonList.length > 0
            ) {
              sSec.style.display = "block";
              const sHdr = this.$g("si-seasons-header");
              if (sHdr) sHdr.style.display = "";
            }
          }
          const castSecEl = this.$g("si-cast-section");
          if (castSecEl && showCastPlanned) {
            castSecEl.style.display = "block";
            this._resetScrollRow("si-cast-row");
          }
          const simSecEl = this.$g("si-similar-section");
          if (simSecEl && showSimPlanned) {
            simSecEl.style.display = "block";
            this._resetScrollRow("si-similar-row", true, true);
          }
          this.updateArrows();
        }
      };
      const isSimAlreadyCached = Boolean(
        this.similarCache && this.similarCache[`${type}_${id}_v4`],
      );
      const isChainAlreadyCached = Boolean(
        cachedAnimeInfo?._chainComplete &&
        Array.isArray(cachedAnimeInfo.sequelChain) &&
        cachedAnimeInfo.sequelChain.length > 0,
      );
      const isColdAniLower = Boolean(
        (isAnimeShowMeta || String(id).startsWith("ani_")) &&
        (!isChainAlreadyCached || !isSimAlreadyCached) &&
        !this.isAniRateLimited(),
      );
      const lowerFailMs = isColdAniLower ? 16000 : 6000;
      setTimeout(() => {
        if (
          currentShowinfoReqId === this.siReqId &&
          this.currentView === "showinfo" &&
          !lowerRevealed
        ) {
          lowerSeasonsReady = true;
          lowerCastReady = true;
          lowerSimReady = true;
          checkLowerReady();
        }
      }, lowerFailMs);
      let showCastPlanned = false;
      let showSimPlanned = false;
      let chosenPoster = data.poster_path;
      if (data.images?.posters?.length > 0) {
        const tlPoster = data.images.posters.find(
          (p) => (!p.iso_639_1 || p.iso_639_1 === "xx") && p.file_path,
        );
        const enPoster = data.images.posters.find(
          (p) => p.iso_639_1 === "en" && p.file_path,
        );
        const anyPoster = data.images.posters.find((p) => p.file_path);
        chosenPoster =
          tlPoster?.file_path ||
          enPoster?.file_path ||
          data.poster_path ||
          anyPoster?.file_path;
      }
      if (!chosenPoster) {
        const aniCover =
          anilistMedia?.coverImage?.extraLarge ||
          anilistMedia?.coverImage?.large ||
          "";
        const origCard =
          this.cardItemCache &&
          (this.cardItemCache[String(id)] ||
            this.cardItemCache[String(data.id)] ||
            (anilistMedia?.id
              ? this.cardItemCache["ani_" + anilistMedia.id]
              : null));
        chosenPoster = aniCover || origCard?.poster_path || "";
      }
      const applySiPoster = (pPath) => {
        if (!data.poster_path) data.poster_path = pPath;
        if (this.currentShow && !this.currentShow.poster_path)
          this.currentShow.poster_path = pPath;
        siPoster.classList.remove("loaded");
        if (siPosterWrap) siPosterWrap.classList.remove("loaded");
        siPoster.src = this.getImg(pPath, "poster");
      };
      const clearSiPosterLoading = () => {
        siPoster.src = this.getImg(null, "poster");
        siPoster.classList.add("loaded");
        if (siPosterWrap) siPosterWrap.classList.add("loaded");
      };
      if (chosenPoster) {
        applySiPoster(chosenPoster);
      } else if (
        data.id &&
        !String(data.id).startsWith("ani_") &&
        !data._noTmdb
      ) {
        this.api(`/${type}/${data.id}/images`, {}, this.getTmdbMediaKey())
          .then((imgRes) => {
            if (
              !this.currentShow ||
              String(this.currentShow.id) !== String(data.id)
            )
              return;
            const fbPoster =
              imgRes?.posters?.find((p) => p.file_path)?.file_path ||
              this.currentShow?.anilistMedia?.coverImage?.extraLarge ||
              this.currentShow?.anilistMedia?.coverImage?.large ||
              "";
            if (fbPoster) applySiPoster(fbPoster);
            else clearSiPosterLoading();
          })
          .catch(() => {
            if (
              !this.currentShow ||
              String(this.currentShow.id) !== String(data.id)
            )
              return;
            clearSiPosterLoading();
          });
      } else {
        clearSiPosterLoading();
      }
      const year = this.getItemYear(data);
      const bPoster =
        data.poster_path || this.currentShow?.poster_path || chosenPoster || "";
      this.saveBrowsingHistory(
        Object.assign(this.toCardSummary(data, type), {
          poster_path: bPoster,
          country: this.currentShow?.country || "",
        }),
      );
      const logos = data.images?.logos || [];
      const chosenLogo =
        logos.find((l) => l.iso_639_1 === "en") ||
        logos.find((l) => !l.iso_639_1) ||
        logos[0];
      const siTitle = this.$g("si-title");
      const allowLogo = !this.uiPrefs || this.uiPrefs.titleLogo !== false;
      if (allowLogo && chosenLogo && chosenLogo.file_path) {
        siTitle.innerHTML = this.buildLogoImgHtml(
          this.getImg(chosenLogo.file_path, "logo"),
          title,
          "showinfo-title-logo",
          "app.handleLogoError(this, '" +
            type +
            "', '" +
            id +
            "', '" +
            (tvdbId || "") +
            "', '" +
            title.replace(/'/g, "\\'") +
            "');",
        );
      } else if (
        allowLogo &&
        (String(id).startsWith("ani_") || data.is_anilist || data._noTmdb)
      ) {
        this.fetchAnimeParentLogo(anilistMedia || data, title).then((pLogo) => {
          if (
            currentShowinfoReqId !== this.siReqId ||
            this.currentView !== "showinfo"
          )
            return;
          if (
            pLogo?.file_path &&
            (!this.uiPrefs || this.uiPrefs.titleLogo !== false)
          ) {
            if (!data.images) data.images = {};
            data.images.logos = [pLogo];
            siTitle.innerHTML = this.buildLogoImgHtml(
              this.getImg(pLogo.file_path, "logo"),
              title,
              "showinfo-title-logo",
            );
          } else {
            siTitle.innerText = title;
          }
        });
      } else if (allowLogo) {
        this.getFanartLogo(type, id, tvdbId).then((fUrl) => {
          if (
            currentShowinfoReqId !== this.siReqId ||
            this.currentView !== "showinfo"
          )
            return;
          if (fUrl && (!this.uiPrefs || this.uiPrefs.titleLogo !== false))
            siTitle.innerHTML = this.buildLogoImgHtml(
              fUrl,
              title,
              "showinfo-title-logo",
            );
          else siTitle.innerText = title;
        });
      } else {
        siTitle.innerText = title;
      }
      const contentRating = this.cacheShowMeta(data, type, id);
      if (this.isUserBlocked(data, type)) {
        this.showToast("This title is blocked by your Blocklist.");
        this.goBack();
        return;
      }
      if (
        this.deadIds &&
        (this.deadIds.has(String(id)) || this.deadIds.has(String(data.id))) &&
        data.id &&
        (data.title || data.name) &&
        (data.poster_path || data.backdrop_path) &&
        !data.adult
      ) {
        this.deadIds.delete(String(id));
        this.deadIds.delete(String(data.id));
        this.deadIds.delete(Number(id));
        this.$storeSet("sh_dead_ids", Array.from(this.deadIds));
      }
      if (this.isBlocked(data, type)) {
        const deadIdStr = String(id || data.id);
        if (!this.deadIds) this.deadIds = new Set();
        this.deadIds.add(deadIdStr);
        this.$storeSet("sh_dead_ids", Array.from(this.deadIds));
        document
          .querySelectorAll(`.poster-card[data-show-id="${id}"]`)
          .forEach((el) => el.remove());
        this.showToast("Details unavailable for this title.");
        this.goBack();
        return;
      }
      const ratingBadge = contentRating
        ? `<span class="content-rating-badge">${contentRating}</span>`
        : "";
      const runtime = this.formatRuntime(
        data.runtime || data.episode_run_time?.[0],
      );
      const simPromise =
        !data.is_omdb && !String(id).startsWith("tt")
          ? this.fetchPrioritizedSimilar(id, type, data, 1)
          : Promise.resolve([]);
      const tmdbFallbackRate =
        typeof data.vote_average === "number" && data.vote_average > 0
          ? data.vote_average.toFixed(1)
          : data.vote_average
            ? String(data.vote_average)
            : null;
      const starPromise = this.resolveStarRating(data, type).catch(
        () => tmdbFallbackRate,
      );
      let timedOutStar = false;
      let displayRating = await Promise.race([
        starPromise,
        new Promise((res) =>
          setTimeout(() => {
            timedOutStar = true;
            res(tmdbFallbackRate);
          }, 1500),
        ),
      ]);
      if (currentShowinfoReqId !== this.siReqId) return;
      const updateCardRateBadges = (rate) =>
        document.querySelectorAll(`.badge-rate-${type}-${id}`).forEach((el) => {
          el.textContent = rate;
          el.parentElement.style.display = "inline-flex";
        });
      if (timedOutStar) {
        starPromise.then((lateRate) => {
          if (
            !lateRate ||
            currentShowinfoReqId !== this.siReqId ||
            this.currentView !== "showinfo"
          )
            return;
          const rEl = this.$g("si-star-rating-val");
          if (rEl && lateRate !== displayRating) rEl.textContent = lateRate;
          updateCardRateBadges(lateRate);
        });
      }
      if (displayRating) updateCardRateBadges(displayRating);
      let ratingVoteCount =
        typeof data.vote_count === "number" ? data.vote_count : null;
      const isLowVote10 =
        (displayRating === "10.0" || displayRating === "10") &&
        (ratingVoteCount === null || ratingVoteCount < 50);
      const hintBtnHtml = isLowVote10
        ? ` <button type="button" class="rating-hint-btn" onclick="event.stopPropagation();app.toggleVoteFluctuate(this,'si-vote-fluctuate')">?</button>`
        : "";
      const ratingDisplayHtml = displayRating
        ? `<span style="color:#f5c518;font-weight:bold;display:inline-flex;align-items:center;gap:4px;">${STAR_SVG(13, 13)}<span id="si-star-rating-val">${displayRating}</span>${hintBtnHtml}</span>`
        : "";
      let initialSeasonStr = "";
      const rawSeasonVal =
        [
          data.season,
          anilistMedia?.season,
          cachedAnimeInfo?.broadcastSeason,
          cachedAnimeInfo?.season,
        ].find(
          (v) =>
            typeof v === "string" &&
            /^(?:WINTER|SPRING|SUMMER|FALL)$/i.test(v.trim()),
        ) || "";
      if (isAnimeShowMeta && rawSeasonVal) {
        const sTrim = rawSeasonVal.trim();
        initialSeasonStr = `${sTrim.charAt(0).toUpperCase()}${sTrim.slice(1).toLowerCase()} `;
      }
      const aniFmt = anilistMedia?.format || cachedAnimeInfo?.animeFormat || "";
      const rawShowType =
        aniFmt === "ONA" || aniFmt === "OVA" || aniFmt === "SPECIAL"
          ? aniFmt === "SPECIAL"
            ? "Special"
            : aniFmt
          : this.getRawTvType(data, id);
      const typeDisplayLabel =
        type === "movie"
          ? this.formatMovieType(this.resolveMovieType(data), "showinfo")
          : this.formatSeriesType(rawShowType, "showinfo");
      const fluctuateMsgHtml = isLowVote10
        ? `<div id="si-vote-fluctuate" class="vote-fluctuate-msg">Based on very few user votes</div>`
        : "";
      const siParts = [];
      if (ratingDisplayHtml)
        siParts.push(
          `<span class="si-meta-item si-meta-rating content-rating-badge">${ratingDisplayHtml}</span>`,
        );
      if (year)
        siParts.push(
          '<span id="si-year-badge" class="si-meta-item si-meta-year content-rating-badge">' +
            year +
            "</span>",
        );
      if (ratingBadge)
        siParts.push(
          `<span class="si-meta-item si-meta-extra">${ratingBadge}</span>`,
        );
      this.$g("si-meta").innerHTML = siParts.join("");
      const existingFluctuate = this.$g("si-vote-fluctuate");
      if (existingFluctuate) existingFluctuate.remove();
      if (fluctuateMsgHtml)
        (this.$g("si-title") || this.$g("si-meta")).insertAdjacentHTML(
          "afterend",
          fluctuateMsgHtml,
        );
      const rawDesc = (data.overview || "").replace(/—/g, " ");
      const isAniDesc = Boolean(
        data.is_anilist ||
        String(id).startsWith("ani_") ||
        data._noTmdb ||
        this.isAnimeItem(data),
      );
      this.$g("si-desc").innerText = isAniDesc
        ? this._cleanAniDesc(rawDesc)
        : rawDesc;
      const isReleased = this.isTitleReleased(data, type);
      let status = data.status || "Unknown";
      if (
        type === "movie" &&
        String(status).toLowerCase() === "released" &&
        !isReleased
      ) {
        status = "Not Released";
      }
      const cachedAniGenres = isAnimeShowMeta
        ? anilistMedia?.genres || cachedAnimeInfo?.genres
        : null;
      const genres = (
        cachedAniGenres?.length
          ? cachedAniGenres
          : (data.genres || [])
              .map((g) => g.name || g)
              .filter((name) =>
                isAnimeShowMeta
                  ? String(name).toLowerCase() !== "animation"
                  : true,
              )
      ).join(", ");
      const isTheatrical =
        type === "movie" && this.isMovieInTheatricalWindow(data);
      let theatricalWarning = isTheatrical
        ? '<div class="theatrical-warning"><span>In Theaters</span></div>'
        : "";
      let immediateRomaji =
        anilistMedia?.title?.romaji || cachedAnimeInfo?.romaji || "";
      if (!immediateRomaji && isJapan && isAnim) {
        const rTitle = this.getTmdbRomaji(data);
        if (rTitle) immediateRomaji = rTitle.trim();
      }
      if (immediateRomaji && (data.is_anilist || (isJapan && isAnim))) {
        if (!this.animeCache) this.animeCache = {};
        this.lruSet(
          this.animeCache,
          String(data.id),
          {
            ...this.animeCache[String(data.id)],
            romaji: immediateRomaji,
          },
          "anime",
        );
      }
      let relDateVal = "";
      if (type === "movie" && data.release_date) {
        const p = data.release_date.split("-");
        if (p.length === 3 && p[0] && p[1] && p[2]) {
          const months = [
            "January",
            "February",
            "March",
            "April",
            "May",
            "June",
            "July",
            "August",
            "September",
            "October",
            "November",
            "December",
          ];
          const mIdx = parseInt(p[1], 10) - 1;
          if (mIdx >= 0 && mIdx < 12) {
            relDateVal = `${p[2].padStart(2, "0")} ${months[mIdx]} ${p[0]}`;
          }
        }
      }
      let extraMetaHtml = theatricalWarning || "";
      if (title)
        extraMetaHtml += `<div><span class="meta-label">Title</span> <span class="meta-val">${title}</span></div>`;
      if (isAnimeShowMeta || (isJapan && isAnim) || data.is_anilist) {
        const tmdbOrig = (
          data.original_name ||
          data.original_title ||
          ""
        ).trim();
        const aniNative = (
          anilistMedia?.title?.native ||
          cachedAnimeInfo?.native ||
          ""
        ).trim();
        const cjkRe = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/;
        const origJpTitle =
          tmdbOrig && cjkRe.test(tmdbOrig)
            ? tmdbOrig
            : aniNative && cjkRe.test(aniNative)
              ? aniNative
              : tmdbOrig && tmdbOrig !== title
                ? tmdbOrig
                : aniNative;
        const origTitleSpan = origJpTitle
          ? '<span class="meta-label">Original Title</span> <span class="meta-val">' +
            origJpTitle +
            "</span>"
          : "";
        extraMetaHtml += `<div id="si-orig-title-row">${origTitleSpan}</div>`;
        const initRomaji = immediateRomaji || cachedAnimeInfo?.romaji || "";
        const romajiSpan = initRomaji
          ? '<span class="meta-label">Romanization</span> <span class="meta-val">' +
            initRomaji +
            "</span>"
          : "";
        extraMetaHtml += `<div id="si-romaji-row">${romajiSpan}</div>`;
      }
      if (genres)
        extraMetaHtml += `<div><span class="meta-label">Genre</span> <span class="meta-val" id="si-genres-val">${genres}</span></div>`;
      if (!isReleased) lowerSeasonsReady = true;
      if (type === "tv" && typeDisplayLabel)
        extraMetaHtml += `<div><span class="meta-label">Type</span> <span class="meta-val" id="si-type-label">${typeDisplayLabel}</span></div>`;
      if (status)
        extraMetaHtml += `<div><span class="meta-label">Status</span> <span class="meta-val">${status}</span></div>`;
      if (type === "tv") {
        if (year || initialSeasonStr)
          extraMetaHtml += `<div><span class="meta-label">Released</span> <span class="meta-val"><span id="si-anime-season">${initialSeasonStr}</span>${year}</span></div>`;
        const defaultSCount =
          validSeasons.length > 0
            ? validSeasons.length
            : data.number_of_seasons || 0;
        const effectiveAnimeSeq = cachedAnimeInfo?.sequelChain || null;
        const cachedSCount =
          validSeasons.length <= 1 &&
          effectiveAnimeSeq &&
          effectiveAnimeSeq.length > 1
            ? Math.max(...effectiveAnimeSeq.map((s) => s.season || 1))
            : defaultSCount;
        extraMetaHtml += `<div><span class="meta-label">Seasons</span> <span class="meta-val" id="si-seasons-val">${cachedSCount}</span></div><div><span class="meta-label">Episodes</span> <span class="meta-val">${data.number_of_episodes || 0}</span></div>`;
      } else if (relDateVal) {
        extraMetaHtml += `<div><span class="meta-label">Release Date</span> <span class="meta-val">${relDateVal}</span></div>`;
      }
      if (type !== "tv" && runtime)
        extraMetaHtml += `<div><span class="meta-label">Runtime</span> <span class="meta-val">${runtime}</span></div>`;
      let countryList = "";
      if (data.production_countries && data.production_countries.length > 0) {
        countryList = data.production_countries.map((c) => c.name).join(", ");
      } else if (data.origin_country && data.origin_country.length > 0) {
        countryList = data.origin_country
          .map((c) => this.countryMap[c] || c)
          .join(", ");
      }
      const escMetaAttr = (s) =>
        String(s || "")
          .replace(/'/g, "\\'")
          .replace(/"/g, "&quot;");
      const makePersonLink = (id, name, dept) => {
        if (!name) return "";
        if (!id) return name;
        return (
          '<span class="si-meta-link clickable" onclick="app.openPerson(' +
          id +
          ",true,false,'" +
          escMetaAttr(dept) +
          "')\">" +
          name +
          "</span>"
        );
      };
      const makeSourceLink = (id, name, srcType) => {
        if (!name) return "";
        if (!id) return name;
        return (
          '<span class="si-meta-link clickable" onclick="app.openSource(' +
          id +
          ",'" +
          srcType +
          "','" +
          escMetaAttr(name) +
          "')\">" +
          name +
          "</span>"
        );
      };
      const dedupeList = (items, keyFn) => {
        const seen = new Set();
        const out = [];
        for (const it of items || []) {
          if (!it) continue;
          const k = keyFn ? keyFn(it) : it;
          if (k && !seen.has(k)) {
            seen.add(k);
            out.push(it);
          }
        }
        return out;
      };
      const row = (lbl, val) =>
        val
          ? '<div><span class="meta-label">' +
            lbl +
            '</span> <span class="meta-val">' +
            val +
            "</span></div>"
          : "";
      if (
        type === "tv" &&
        Array.isArray(data.created_by) &&
        data.created_by.length > 0
      ) {
        const creators = dedupeList(
          data.created_by,
          (c) => c.id || c.name,
        ).slice(0, 3);
        extraMetaHtml += row(
          "Creators",
          creators
            .map((c) => makePersonLink(c.id, c.name, "Creator"))
            .join(" &bull; "),
        );
      } else if (data.credits?.crew && Array.isArray(data.credits.crew)) {
        const directors = dedupeList(
          data.credits.crew.filter((c) => c.job === "Director"),
          (c) => c.id || c.name,
        ).slice(0, 3);
        if (directors.length > 0) {
          extraMetaHtml += row(
            "Directors",
            directors
              .map((c) => makePersonLink(c.id, c.name, "Directing"))
              .join(" &bull; "),
          );
        }
        if (type === "movie") {
          const screenplay = dedupeList(
            data.credits.crew.filter((c) => /^screenplay$/i.test(c.job || "")),
            (c) => c.id || c.name,
          ).slice(0, 3);
          if (screenplay.length > 0) {
            extraMetaHtml += row(
              "Screenplay",
              screenplay
                .map((c) => makePersonLink(c.id, c.name, "Writing"))
                .join(" &bull; "),
            );
          }
          const storyBy = dedupeList(
            data.credits.crew.filter((c) => /^story$/i.test(c.job || "")),
            (c) => c.id || c.name,
          ).slice(0, 3);
          if (storyBy.length > 0) {
            extraMetaHtml += row(
              "Story By",
              storyBy
                .map((c) => makePersonLink(c.id, c.name, "Writing"))
                .join(" &bull; "),
            );
          }
        }
        const writers = dedupeList(
          data.credits.crew.filter(
            (c) =>
              c.job === "Writer" ||
              c.department === "Writing" ||
              c.job === "Screenplay" ||
              c.job === "Story" ||
              c.job === "Characters",
          ),
          (c) => c.id || c.name,
        ).slice(0, 3);
        if (writers.length > 0) {
          extraMetaHtml += row(
            "Writers",
            writers
              .map((c) => makePersonLink(c.id, c.name, "Writing"))
              .join(" &bull; "),
          );
        }
      }
      if (data.production_companies?.length > 0) {
        const compLimit = isAnimeShowMeta ? 5 : 3;
        const comps = dedupeList(
          data.production_companies,
          (p) => p.id || p.name,
        ).slice(0, compLimit);
        extraMetaHtml += row(
          "Production Company",
          comps
            .map((p) => makeSourceLink(p.id, p.name, "company"))
            .join(" &bull; "),
        );
      }
      if (type === "tv" && !isAnimeShowMeta && data.networks?.length > 0) {
        const nets = dedupeList(data.networks, (n) => n.id || n.name).slice(
          0,
          3,
        );
        extraMetaHtml += row(
          "Network",
          nets
            .map((n) => makeSourceLink(n.id, n.name, "network"))
            .join(" &bull; "),
        );
      }
      if (countryList) extraMetaHtml += row("Country", countryList);
      const languageList = data.languageList || this.getShowLanguageList(data);
      if (languageList) extraMetaHtml += row("Language", languageList);
      this.$g("si-extra-meta").innerHTML = extraMetaHtml;
      let animeInfo = null;
      let hasValidChain = false;
      let fallbackSingleAnime = null;
      const filterSeqSeasons = (seqChain, epTotal) => {
        let cs = [...new Set(seqChain.map((s) => s.season || 1))].sort(
          (a, b) => a - b,
        );
        return cs.filter((sNum) => {
          if (sNum === 1 || !epTotal) return true;
          for (let ep = 1; ep <= epTotal; ep++) {
            if (this.resolveAnimeSequelEp(ep, seqChain).season === sNum)
              return true;
          }
          return false;
        });
      };
      const buildSeqSeasonItems = (cs, seqChain) =>
        cs.map((sNum) => {
          const entry = (seqChain || []).find((e) => (e.season || 1) === sNum);
          const tmdbS = (data?.seasons || []).find(
            (ts) => (ts.season_number || ts.season) == sNum,
          );
          const ep1Date =
            this.episodeCache?.[`${data?.id}_s${sNum}`]?.episodes?.[0]
              ?.air_date ||
            tmdbS?.episodes?.[0]?.air_date ||
            null;
          const validBSeasons = new Set(["WINTER", "SPRING", "SUMMER", "FALL"]);
          const entryDate = entry?.startDate?.year
            ? `${entry.startDate.year}-${String(entry.startDate.month || 1).padStart(2, "0")}-${String(entry.startDate.day || 1).padStart(2, "0")}`
            : null;
          return {
            season_number: sNum,
            name: `Season ${sNum}`,
            poster_path: entry?.poster_path || tmdbS?.poster_path || "",
            startDate: entry?.startDate || null,
            season:
              entry?.broadcastSeason ||
              (entry?.season &&
              validBSeasons.has(String(entry.season).toUpperCase())
                ? entry.season
                : null),
            seasonYear: entry?.seasonYear || entry?.startDate?.year || null,
            air_date:
              entry?.air_date ||
              entryDate ||
              (sNum === 1 ? ep1Date : tmdbS?.air_date) ||
              null,
          };
        });
      const isSiStale = (matchShow = true) =>
        currentShowinfoReqId !== this.siReqId ||
        this.currentView !== "showinfo" ||
        (matchShow &&
          (!this.currentShow ||
            String(this.currentShow.id) !== String(data.id)));
      const clearAniDots = (showHdr = true) => {
        if (this.animeDotsTimer) {
          clearTimeout(this.animeDotsTimer);
          this.animeDotsTimer = null;
        }
        if (showHdr) {
          const hdr = this.$g("si-seasons-header");
          if (hdr) hdr.style.display = "";
        }
      };
      const revealSeasonsSection = () => {
        const seasonsSec = this.$g("si-seasons-section");
        const loader = this.$g("si-lower-loader");
        if (seasonsSec && (!loader?.style || loader.style.display === "none"))
          seasonsSec.style.display = "block";
        const epSec = this.$g("si-episodes-section");
        if (epSec) epSec.style.display = "none";
        lowerSeasonsReady = true;
        checkLowerReady();
      };
      const commitSeasons = (items, selVal, opts = {}) => {
        this.currentShowSeasonList = items;
        let resolvedSelVal = selVal;
        let hiResolvedNow = false;
        const hiPend = this.pendingHighlightEpisode;
        if (
          hiPend &&
          String(hiPend.showId) === String(data.id) &&
          (hiPend.needsHybridResolve || hiPend.tmdbSeason !== undefined)
        ) {
          const srcTmdbS =
            hiPend.tmdbSeason !== undefined ? hiPend.tmdbSeason : hiPend.season;
          const hasHybridOrSeq = Boolean(
            items.some((it) => it && it._tmdbSeason !== undefined) ||
            (validSeasons.length <= 1 &&
              (animeInfo?.sequelChain || cachedAnimeInfo?.sequelChain || [])
                .length > 1),
          );
          const mappedV = this.resolveAnimeVirtualSeason(
            data.id,
            srcTmdbS,
            hiPend.episode,
            items,
            animeInfo?.sequelChain || cachedAnimeInfo?.sequelChain || null,
          );
          if (
            mappedV &&
            items.some((it) => Number(it.season_number) === Number(mappedV))
          ) {
            const prevS = Number(hiPend.season);
            hiResolvedNow = Boolean(
              hiPend.needsHybridResolve &&
              (prevS !== Number(mappedV) || hasHybridOrSeq),
            );
            hiPend.season = Number(mappedV);
            if (hasHybridOrSeq) hiPend.needsHybridResolve = false;
            resolvedSelVal = Number(mappedV);
            this.showSeasons[data.id] = Number(mappedV);
            this.showSeasons[id] = Number(mappedV);
            this.$storeSet("showSeasons", this.showSeasons);
            if (this.showEpPages)
              delete this.showEpPages[`${data.id}_${mappedV}`];
            if (hiResolvedNow) this.pendingScrollToEpisode = true;
          }
        }
        this.renderSeasonCards(items, resolvedSelVal, data);
        const epSec = this.$g("si-episodes-section");
        if (scrollToEpisodes && !opts.forceReveal) {
          this.selectSeasonCard(resolvedSelVal, scrollToEpisodes, showOverlay);
        } else if (opts.keepOpenEp && epSec && epSec.style.display !== "none") {
          if (hiResolvedNow) {
            this.selectSeasonCard(resolvedSelVal, true, showOverlay);
          } else if (this.currentEpisodes && this.currentEpisodes.length > 0) {
            const curRem =
              parseInt(this.showSeasons[id] || this.showSeasons[data.id], 10) ||
              1;
            this.renderEpisodePage(
              curRem,
              this.showEpPages[`${data.id}_${curRem}`] || 1,
            );
          } else {
            this.selectSeasonCard(resolvedSelVal, false);
          }
        } else {
          revealSeasonsSection();
        }
        if (opts.prefetchSeason)
          this.fetchSeasonEpisodes(data.id, opts.prefetchSeason).catch(
            () => {},
          );
      };
      if (isAnimeShowMeta && !data.is_anilist) {
        data.isAnime = true;
        const tmdbEpTotal =
          validSeasons.reduce((sum, s) => sum + (s.episode_count || 0), 0) ||
          data.number_of_episodes ||
          0;
        hasValidChain = Boolean(
          cachedAnimeInfo?._chainComplete &&
          Array.isArray(cachedAnimeInfo.sequelChain) &&
          (cachedAnimeInfo.sequelChain.length > 1 ||
            (cachedAnimeInfo.sequelChain.length === 1 &&
              tmdbEpTotal > 0 &&
              tmdbEpTotal <=
                (cachedAnimeInfo.sequelChain[0].episodes || tmdbEpTotal))),
        );
        const applyAnimeMeta = (info) => {
          if (!info || isSiStale()) return;
          clearAniDots();
          info._showId = String(data.id);
          this.currentAnimeInfo = info;
          animeInfo = info;
          hasValidChain = true;
          if (info.aniId) {
            data.ani_id = info.aniId;
            if ((this.castViewMode || "min") === "pic") {
              this.renderCastSection(data, true);
            }
          }
          if (
            type !== "movie" &&
            (info.animeFormat === "ONA" ||
              info.animeFormat === "OVA" ||
              info.animeFormat === "SPECIAL")
          ) {
            const fmtLbl =
              info.animeFormat === "SPECIAL" ? "Special" : info.animeFormat;
            const tEl = this.$g("si-type-label");
            if (tEl) tEl.textContent = fmtLbl;
          }
          if (info.genres?.length) {
            const gEl = this.$g("si-genres-val");
            if (gEl) gEl.textContent = info.genres.join(", ");
          }
          const infoSeasonStr =
            [info.broadcastSeason, info.season].find(
              (v) =>
                typeof v === "string" &&
                /^(?:WINTER|SPRING|SUMMER|FALL)$/i.test(v.trim()),
            ) || "";
          if (infoSeasonStr && isJapan && isAnim) {
            const sTrim = infoSeasonStr.trim();
            const sName = `${sTrim.charAt(0).toUpperCase()}${sTrim.slice(1).toLowerCase()} `;
            const sEl = this.$g("si-anime-season");
            if (sEl) sEl.textContent = sName;
          }
          if (info.native) {
            const oEl = this.$g("si-orig-title-row");
            if (oEl && (!oEl.innerHTML || !oEl.innerHTML.trim())) {
              oEl.innerHTML = `<span class="meta-label">Original Title</span> <span class="meta-val">${info.native}</span>`;
            }
          }
          if (info.romaji) {
            const rEl = this.$g("si-romaji-row");
            if (rEl)
              rEl.innerHTML = `<span class="meta-label">Romanization</span> <span class="meta-val">${info.romaji}</span>`;
          }
          if (
            info.trailer?.id &&
            (info.trailer.site || "").toLowerCase() === "youtube"
          ) {
            if (trailerBtn && trailerBtn.dataset.hasTrailer !== "1") {
              trailerBtn.onclick = () => app.playTrailer(info.trailer.id);
              trailerBtn.dataset.hasTrailer = "1";
              trailerBtn.style.display = "inline-flex";
            }
          }
          if (type === "tv" && validSeasons.length <= 1) {
            const seqChain = info.sequelChain || [];
            const cSeasons = filterSeqSeasons(seqChain, tmdbEpTotal);
            const animeSeasonItems = buildSeqSeasonItems(
              cSeasons.length > 0 ? cSeasons : [1],
              seqChain,
            );
            if (cSeasons.length > 1) {
              const sVal = this.$g("si-seasons-val");
              if (sVal) sVal.textContent = cSeasons.length;
              const lastPlayedS = this.getLastPlayedSeason(data);
              const curRemembered =
                lastPlayedS !== null && lastPlayedS !== undefined
                  ? lastPlayedS
                  : parseInt(
                      this.showSeasons[id] || this.showSeasons[data.id],
                      10,
                    ) || 1;
              const targetSeason = cSeasons.includes(curRemembered)
                ? curRemembered
                : cSeasons[0];
              commitSeasons(animeSeasonItems, targetSeason, {
                prefetchSeason: validSeasons[0]?.season_number || 1,
              });
              this.updateShowinfoPlayBtn();
            } else {
              const seasonCardsToUse =
                animeSeasonItems && animeSeasonItems.length > 0
                  ? animeSeasonItems
                  : validSeasons;
              const singleSeason =
                validSeasons[0]?.season_number ||
                data.seasons?.find((s) => s.season_number > 0)?.season_number ||
                1;
              commitSeasons(seasonCardsToUse, singleSeason, {
                prefetchSeason: singleSeason,
              });
            }
          } else if (type === "tv" && validSeasons.length > 1) {
            const hybridItems =
              info.sequelChain?.length > validSeasons.length
                ? info.hybridSeasonList ||
                  this.buildHybridSeasonList(
                    validSeasons,
                    info.sequelChain,
                    data,
                  )
                : null;
            if (hybridItems && hybridItems.length > validSeasons.length) {
              const sVal = this.$g("si-seasons-val");
              if (sVal) sVal.textContent = validSeasons.length;
              const curRemembered =
                parseInt(
                  this.showSeasons[id] || this.showSeasons[data.id],
                  10,
                ) || 1;
              const targetSeason = hybridItems.some(
                (h) => h.season_number === curRemembered,
              )
                ? curRemembered
                : hybridItems[0].season_number;
              clearAniDots(false);
              commitSeasons(hybridItems, targetSeason, { keepOpenEp: true });
            } else {
              const lastPlayedS = this.getLastPlayedSeason(data);
              const curRemembered =
                lastPlayedS !== null && lastPlayedS !== undefined
                  ? lastPlayedS
                  : parseInt(
                      this.showSeasons[id] || this.showSeasons[data.id],
                      10,
                    ) ||
                    validSeasons[0]?.season_number ||
                    1;
              commitSeasons(validSeasons, curRemembered);
            }
          }
        };
        fallbackSingleAnime = () => {
          if (isSiStale()) return;
          clearAniDots();
          if (type !== "tv" || validSeasons.length > 1) return;
          const singleSeason =
            validSeasons[0]?.season_number ||
            data.seasons?.find((s) => s.season_number > 0)?.season_number ||
            1;
          commitSeasons(validSeasons, singleSeason, {
            forceReveal: true,
            prefetchSeason: singleSeason,
          });
        };
        const fallbackMultiSeasons = () => {
          if (isSiStale()) return;
          clearAniDots();
          commitSeasons(validSeasons, validSeasons[0]?.season_number || 1);
        };
        const runAniMetaFetch = async (fallbackFn) => {
          if (this.isAniRateLimited()) {
            fallbackFn();
            return;
          }
          const cacheHitS1 = Boolean(
            this.animeCache?.[`${data.id}_s1`]?._chainComplete ||
            (data.ani_id &&
              this.animeCache?.[`ani_${data.ani_id}`]?._chainComplete),
          );
          if (!cacheHitS1) {
            const okBuf =
              await this.waitShowinfoAniBuffer(currentShowinfoReqId);
            if (!okBuf) return;
          }
          if (this.isAniRateLimited()) {
            fallbackFn();
            return;
          }
          const ai = await this.fetchAnimeInfo(data, 1, false).catch(
            () => null,
          );
          if (isSiStale()) return;
          if (ai) {
            animeInfo = ai;
            hasValidChain = true;
            applyAnimeMeta(ai);
          } else fallbackFn();
        };
        if (hasValidChain) {
          animeInfo = cachedAnimeInfo;
          applyAnimeMeta(cachedAnimeInfo);
        } else {
          runAniMetaFetch(
            validSeasons.length > 1
              ? fallbackMultiSeasons
              : fallbackSingleAnime,
          );
        }
      }
      if (trailerWrap) trailerWrap.style.display = "flex";
      if (trailerBtn && trailerBtn.dataset.hasTrailer === "1") {
        trailerBtn.style.display = "inline-flex";
      } else if (trailerBtn) {
        trailerBtn.style.display = "none";
      }
      const btn = this.$g("si-bookmark-btn");
      if (btn) {
        this.applySavedBtnState(
          btn,
          this.getSavedBtnInfo(id, true, data),
          true,
        );
        btn.style.display = "inline-flex";
      }
      const canPlay = isReleased && !isTheatrical;
      if (watchedBtn) {
        if (type === "movie" && !isReleased) {
          watchedBtn.style.display = "none";
        } else {
          watchedBtn.style.display = "inline-flex";
          this.updateWatchedBtnUI();
        }
      }
      const blockCurrentBtn = this.$g("si-block-btn");
      if (blockCurrentBtn) blockCurrentBtn.style.display = "inline-flex";
      const playBtn = this.$g("si-play-btn");
      const playWrap = this.$g("si-play-wrap");
      if (!canPlay) {
        if (playWrap) playWrap.style.display = "none";
        playBtn.style.display = "none";
      } else {
        if (playWrap) playWrap.style.display = "flex";
        playBtn.style.display = "inline-flex";
        if (type === "tv") {
          const seqChain =
            isAnimeShowMeta && !data.is_anilist
              ? cachedAnimeInfo?.sequelChain ||
                animeInfo?.sequelChain ||
                this.getShowAnimeInfo(data.id)?.sequelChain ||
                null
              : this.getShowAnimeInfo(data.id)?.sequelChain ||
                animeInfo?.sequelChain ||
                null;
          const tmdbEpTotal =
            validSeasons[0]?.episode_count || data.number_of_episodes || 0;
          const cSeasons =
            hasValidChain &&
            seqChain &&
            seqChain.length > 0 &&
            validSeasons.length <= 1
              ? filterSeqSeasons(seqChain, tmdbEpTotal)
              : null;
          this.updateShowinfoPlayBtn();
          if (data.seasons && data.seasons.length > 0) {
            const lastPlayedS = this.getLastPlayedSeason(data);
            const curRemembered =
              lastPlayedS !== null && lastPlayedS !== undefined
                ? lastPlayedS
                : parseInt(
                    this.showSeasons[id] || this.showSeasons[data.id],
                    10,
                  ) || 1;
            if (cSeasons && cSeasons.length > 0) {
              const animeSeasonItems = buildSeqSeasonItems(cSeasons, seqChain);
              const targetSeason = cSeasons.includes(curRemembered)
                ? curRemembered
                : cSeasons[0];
              commitSeasons(animeSeasonItems, targetSeason, {
                prefetchSeason: validSeasons[0]?.season_number || 1,
              });
            } else if (validSeasons.length > 1) {
              if (
                isAnimeShowMeta &&
                !data.is_anilist &&
                !hasValidChain &&
                !animeInfo &&
                !scrollToEpisodes
              ) {
                const epSec = this.$g("si-episodes-section");
                if (epSec) epSec.style.display = "none";
                const seasonsHeader = this.$g("si-seasons-header");
                if (seasonsHeader) seasonsHeader.style.display = "none";
                this.animeDotsTimer = setTimeout(
                  () => {
                    if (
                      currentShowinfoReqId === this.siReqId &&
                      this.currentView === "showinfo" &&
                      this.currentShow?.id === data.id &&
                      !lowerSeasonsReady
                    ) {
                      clearAniDots();
                      commitSeasons(
                        validSeasons,
                        validSeasons[0]?.season_number || 1,
                        { forceReveal: true },
                      );
                    }
                  },
                  this.isAniRateLimited() ? 2500 : 14000,
                );
              } else {
                const initHybrid =
                  hasValidChain &&
                  seqChain &&
                  seqChain.length > validSeasons.length
                    ? cachedAnimeInfo?.hybridSeasonList ||
                      this.buildHybridSeasonList(validSeasons, seqChain, data)
                    : null;
                const seasonItemsToUse =
                  initHybrid && initHybrid.length > validSeasons.length
                    ? initHybrid
                    : validSeasons;
                if (initHybrid && initHybrid.length > validSeasons.length) {
                  const sVal = this.$g("si-seasons-val");
                  if (sVal) sVal.textContent = validSeasons.length;
                }
                let targetSeason = seasonItemsToUse[0]?.season_number || 1;
                if (
                  seasonItemsToUse.find((s) => s.season_number == curRemembered)
                )
                  targetSeason = curRemembered;
                commitSeasons(seasonItemsToUse, targetSeason);
              }
            } else if (
              isAnimeShowMeta &&
              !data.is_anilist &&
              validSeasons.length <= 1 &&
              !animeInfo &&
              !hasValidChain
            ) {
              const epSec = this.$g("si-episodes-section");
              if (epSec) epSec.style.display = "none";
              const seasonsHeader = this.$g("si-seasons-header");
              if (seasonsHeader) seasonsHeader.style.display = "none";
              this.animeDotsTimer = setTimeout(() => {
                if (
                  currentShowinfoReqId === this.siReqId &&
                  this.currentView === "showinfo" &&
                  this.currentShow?.id === data.id &&
                  !lowerSeasonsReady
                ) {
                  fallbackSingleAnime();
                }
              }, 3500);
            } else {
              const singleSeason =
                validSeasons[0]?.season_number ||
                data.seasons.find((s) => s.season_number > 0)?.season_number ||
                1;
              commitSeasons(validSeasons, singleSeason, {
                prefetchSeason: singleSeason,
              });
            }
          } else {
            lowerSeasonsReady = true;
            checkLowerReady();
          }
        } else if (type === "movie") {
          this.updateShowinfoPlayBtn();
        }
      }
      const mSec = this.$g("si-media-section");
      const isAni =
        (typeof id === "string" && id.startsWith("ani_")) ||
        String(data.id).startsWith("ani_") ||
        !!data.is_anilist ||
        (typeof resolvedId === "string" && resolvedId.startsWith("ani_"));
      if (isAni) {
        showMediaPlanned = false;
        if (mSec) mSec.style.display = "none";
      } else {
        this.movieMediaState.active = false;
        const triggerWrap = this.$g("si-media-trigger-wrap");
        const triggerImg = this.$g("si-media-trigger-img");
        const mediaGrid = this.$g("si-media-grid");
        const navControls = this.$g("si-media-nav-controls");
        const closeBtn = this.$g("si-gallery-close-btn");
        const initGalleryTrigger = () => {
          showMediaPlanned = true;
          const loader = this.$g("si-lower-loader");
          const isLowerLoading = loader && loader.style.display !== "none";
          if (mSec && !isLowerLoading) mSec.style.display = "block";
          if (triggerWrap) triggerWrap.style.display = "grid";
          if (mediaGrid) mediaGrid.style.display = "none";
          if (navControls) navControls.style.display = "none";
          if (closeBtn) closeBtn.style.display = "none";
          if (triggerImg) {
            triggerImg.classList.remove("loaded");
            triggerImg.onload = () => triggerImg.classList.add("loaded");
            let chosenPath = null;
            const chosenType = "backdrop";
            const backdrops = data.images?.backdrops || [];
            const titleBackdrop = backdrops.find(
              (b) => b.file_path && b.iso_639_1 && b.iso_639_1 !== "xx",
            );
            if (titleBackdrop?.file_path) {
              chosenPath = titleBackdrop.file_path;
            } else if (data.backdrop_path) {
              chosenPath = data.backdrop_path;
            } else if (backdrops[0]?.file_path) {
              chosenPath = backdrops[0].file_path;
            }
            if (chosenPath) {
              triggerImg.src = this.getImg(chosenPath, chosenType);
              if (triggerImg.complete && triggerImg.naturalWidth > 0)
                triggerImg.classList.add("loaded");
              triggerImg.style.display = "block";
            } else {
              triggerImg.style.display = "none";
            }
          }
        };
        const hasTmdbMedia =
          (data.images && (data.images.backdrops?.length || 0) > 0) ||
          (data.backdrop_path &&
            typeof data.backdrop_path === "string" &&
            data.backdrop_path.startsWith("/"));
        if (hasTmdbMedia) {
          initGalleryTrigger();
        } else {
          if (mSec) mSec.style.display = "none";
          this.fetchMovieMedia(data)
            .then((items) => {
              if (
                currentShowinfoReqId !== this.siReqId ||
                this.currentView !== "showinfo"
              )
                return;
              if (items && items.length > 0) {
                initGalleryTrigger();
              } else if (mSec) {
                showMediaPlanned = false;
                mSec.style.display = "none";
              }
            })
            .catch(() => {
              if (currentShowinfoReqId === this.siReqId) {
                showMediaPlanned = false;
                if (mSec) mSec.style.display = "none";
              }
            });
        }
      }
      const showCast =
        Array.isArray(data.credits?.cast) && data.credits.cast.length > 0;
      const targetCastId =
        typeof resolvedId === "number" ||
        (typeof resolvedId === "string" && !resolvedId.startsWith("ani_"))
          ? resolvedId
          : data.id && !String(data.id).startsWith("ani_")
            ? data.id
            : null;
      const castSec = this.$g("si-cast-section");
      if (castSec) {
        if (showCast || targetCastId) {
          const isAnimeShow = Boolean(isAnimeShowMeta || data.is_anilist);
          const finishCast = (ok) => {
            if (
              this.currentShow?.id === data.id &&
              currentShowinfoReqId === this.siReqId
            ) {
              if (ok) {
                this.renderCastSection(data, isAnimeShow);
                showCastPlanned = true;
              } else {
                showCastPlanned = false;
                castSec.style.display = "none";
              }
            }
            lowerCastReady = true;
            checkLowerReady();
          };
          if (
            targetCastId &&
            (!data.credits?.cast || data.credits.cast.length < 25)
          ) {
            const fbCast = () =>
              finishCast(Boolean(data.credits?.cast?.length > 0));
            const applyCast = (list) => {
              if (!list?.length) return false;
              if (!isSiStale())
                data.credits.cast = this._mapTmdbCastList(list, false, false);
              finishCast(true);
              return true;
            };
            const creditsEp =
              type === "tv"
                ? `/${type}/${targetCastId}/aggregate_credits`
                : `/${type}/${targetCastId}/credits`;
            this.api(creditsEp, {}, this.getTmdbMediaKey())
              .then((cRes) => {
                if (applyCast(cRes?.cast)) return;
                if (type === "tv")
                  return this.api(
                    `/tv/${targetCastId}/credits`,
                    {},
                    this.getTmdbMediaKey(),
                  )
                    .then((c2) => {
                      if (!applyCast(c2?.cast)) fbCast();
                    })
                    .catch(fbCast);
                fbCast();
              })
              .catch(fbCast);
          } else {
            finishCast(Boolean(showCast));
          }
        } else {
          showCastPlanned = false;
          castSec.style.display = "none";
          lowerCastReady = true;
          checkLowerReady();
        }
      } else {
        lowerCastReady = true;
        checkLowerReady();
      }
      const renderSimItems = async (items) => {
        if (isSiStale(false)) return;
        const list = (items || []).slice(0, 15);
        if (
          list.length > 0 &&
          list.some((i) => i && String(i.id).startsWith("ani_"))
        ) {
          await this.enrichAnimeTmdbPosters(list);
          if (isSiStale(false)) return;
        }
        const finalList = list.filter((i) => i && !i._blockedByTmdb);
        if (finalList.length > 0) {
          const simTitleEl = this.$g("si-similar-title");
          if (simTitleEl) {
            const simLabel =
              this.isAnimeItem(data) || String(id).startsWith("ani_")
                ? "Similar Anime"
                : type === "movie"
                  ? "Similar Movies"
                  : "Similar Shows";
            simTitleEl.innerHTML = `<span>${simLabel}</span><span class="section-nav-icon">${EXPAND_RIGHT_SVG(18, 18)}</span>`;
            const currentTitle =
              data.title || data.name || (type === "movie" ? "Movie" : "Show");
            simTitleEl.onclick = () =>
              app.openMoreSimilar(id, type, currentTitle, data);
          }
          const simRow = this.$g("si-similar-row");
          if (simRow) {
            simRow.innerHTML = finalList
              .map((i) => this.buildCard(i, i.media_type || type))
              .join("");
            this._resetScrollRow(simRow, true, true);
            this.markImgsLoaded(simRow.querySelectorAll("img"));
          }
          if (simSec) {
            simSec.style.marginTop = "";
            showSimPlanned = true;
            const lLoader = this.$g("si-lower-loader");
            if (!lLoader || lLoader.style.display === "none")
              simSec.style.display = "block";
          }
        } else {
          showSimPlanned = false;
          if (simSec) {
            simSec.style.marginTop = "";
            simSec.style.display = "none";
          }
        }
      };
      const isAniSimRace = Boolean(
        isAnimeShowMeta || String(id).startsWith("ani_"),
      );
      const simRaceMs = isAniSimRace
        ? this.isAniRateLimited()
          ? 2500
          : 13000
        : 5500;
      const simRace = await Promise.race([
        simPromise
          .then((res) => ({ done: true, items: res || [] }))
          .catch(() => ({ done: true, items: [] })),
        new Promise((res) =>
          setTimeout(() => res({ done: false, items: [] }), simRaceMs),
        ),
      ]);
      const fetchPopSimFallback = async () => {
        const popRes = await this.api(`/discover/${type}`, {
          sort_by: "popularity.desc",
        }).catch(() => null);
        return (popRes?.results || [])
          .filter(
            (i) => !this.isBlocked(i, type) && String(i.id) !== String(id),
          )
          .slice(0, 10);
      };
      if (currentShowinfoReqId !== this.siReqId) return;
      if (simRace.done) {
        let simItems = (simRace.items || []).slice(0, 15);
        if (simItems.length === 0) {
          if (isAnimeShowMeta && !this.isAniRateLimited()) {
            const aniGql = `query { Page(page: 1, perPage: 15) { media(type: ANIME, isAdult: false, sort: [POPULARITY_DESC]) { id idMal format title { romaji english userPreferred } coverImage { extraLarge large } genres startDate { year } averageScore } } }`;
            this.aniApi(aniGql)
              .then(async (aniPop) => {
                const fbItems = (aniPop?.data?.Page?.media || [])
                  .map((m) => this.toAniCard(m, type === "movie"))
                  .filter(Boolean)
                  .slice(0, 12);
                if (fbItems.length > 0) {
                  await renderSimItems(fbItems);
                  this.updateArrows();
                }
              })
              .catch(() => {});
          }
          if (simItems.length === 0 && !data.is_anilist) {
            simItems = await fetchPopSimFallback();
            if (currentShowinfoReqId !== this.siReqId) return;
          }
        }
        await renderSimItems(simItems);
      } else {
        simPromise
          .then(async (lateRes) => {
            if (
              currentShowinfoReqId !== this.siReqId ||
              this.currentView !== "showinfo"
            )
              return;
            let lateItems = (lateRes || []).slice(0, 15);
            if (lateItems.length === 0 && !data.is_anilist)
              lateItems = await fetchPopSimFallback();
            if (lateItems.length > 0) {
              await renderSimItems(lateItems);
              this.updateArrows();
            }
          })
          .catch(() => {});
      }
      lowerSimReady = true;
      checkLowerReady();
      setTimeout(() => this.updateArrows(), 150);
    } catch (err) {
      console.error(err);
      if (currentShowinfoReqId === this.siReqId) {
        this.$display(["si-initial-loader", "si-lower-loader"], "none");
        this.hidePageReloadOverlay();
      }
    }
  },
  toggleCastViewMode: function () {
    const currentMode = this.castViewMode || "min";
    const newMode = currentMode === "min" ? "pic" : "min";
    this.castViewMode = newMode;
    if (this.uiPrefs) delete this.uiPrefs.castViewMode;
    this.updateCastTitleUI();
    const row = this.$g("si-cast-row");
    if (row) {
      row.classList.remove("slide-down", "slide-up");
      void row.offsetWidth;
      row.classList.add(newMode === "pic" ? "slide-down" : "slide-up");
      setTimeout(() => {
        if (row) row.classList.remove("slide-down", "slide-up");
      }, 320);
    }
    const castSec = this.$g("si-cast-section");
    this.animateHeight(castSec, () => {
      if (this.currentShow) {
        const isAnimeShow = Boolean(
          this.currentShow.isAnime ||
          this.isAnimeItem(this.currentShow) ||
          this.currentShow.is_anilist,
        );
        this.renderCastSection(this.currentShow, isAnimeShow);
      }
    });
  },
  fetchAniCharacters: async function (aniId) {
    if (!aniId) return null;
    if (!this.animeCache) this.animeCache = {};
    const cacheKey = `ani_${aniId}_chars_v2`;
    if (this.animeCache[cacheKey]) return this.animeCache[cacheKey];
    try {
      const charFrag = `edges { role node { id name { full userPreferred first last native alternative } image { large medium } } voiceActors(language: JAPANESE) { id name { full userPreferred native } } }`;
      const gql = `query ($id: Int) { Media(id: $id) { p1: characters(sort: [ROLE, RELEVANCE, ID], page: 1, perPage: 25) { ${charFrag} } p2: characters(sort: [ROLE, RELEVANCE, ID], page: 2, perPage: 25) { ${charFrag} } p3: characters(sort: [ROLE, RELEVANCE, ID], page: 3, perPage: 25) { ${charFrag} } p4: characters(sort: [ROLE, RELEVANCE, ID], page: 4, perPage: 25) { ${charFrag} } relations { edges { relationType node { id type p1: characters(sort: [ROLE, RELEVANCE, ID], page: 1, perPage: 25) { ${charFrag} } p2: characters(sort: [ROLE, RELEVANCE, ID], page: 2, perPage: 25) { ${charFrag} } } } } } }`;
      const res = await this.aniApi(gql, { id: parseInt(aniId, 10) });
      const media = res?.data?.Media;
      if (!media) return null;
      const allEdges = [
        ...(media.p1?.edges || []),
        ...(media.p2?.edges || []),
        ...(media.p3?.edges || []),
        ...(media.p4?.edges || []),
      ];
      const relEdges = media.relations?.edges || [];
      relEdges.forEach((re) => {
        const rt = re?.relationType;
        const rn = re?.node;
        if (
          rn &&
          rn.type === "ANIME" &&
          ["SEQUEL", "PREQUEL", "SIDE_STORY", "PARENT", "ALTERNATIVE"].includes(
            rt,
          )
        ) {
          if (Array.isArray(rn.p1?.edges)) allEdges.push(...rn.p1.edges);
          if (Array.isArray(rn.p2?.edges)) allEdges.push(...rn.p2.edges);
        }
      });
      const byId = new Map();
      allEdges.forEach((e) => {
        const n = e?.node;
        if (!n || !n.id) return;
        const img = n.image?.large || n.image?.medium || "";
        if (!img || img.includes("default.jpg")) return;
        const roleRank =
          e.role === "MAIN" ? 3 : e.role === "SUPPORTING" ? 2 : 1;
        const existing = byId.get(n.id);
        const vaList = Array.isArray(e.voiceActors) ? e.voiceActors : [];
        if (!existing) {
          byId.set(n.id, {
            id: n.id,
            img,
            roleRank,
            full: n.name?.full || "",
            preferred: n.name?.userPreferred || "",
            first: n.name?.first || "",
            last: n.name?.last || "",
            native: n.name?.native || "",
            alts: Array.isArray(n.name?.alternative)
              ? n.name.alternative.filter(Boolean)
              : [],
            vas: vaList.map((v) => ({
              full: v?.name?.full || "",
              preferred: v?.name?.userPreferred || "",
              native: v?.name?.native || "",
            })),
          });
        } else {
          if (roleRank > existing.roleRank) existing.roleRank = roleRank;
          vaList.forEach((v) => {
            const vf = v?.name?.full || "";
            if (vf && !existing.vas.some((ev) => ev.full === vf)) {
              existing.vas.push({
                full: vf,
                preferred: v?.name?.userPreferred || "",
                native: v?.name?.native || "",
              });
            }
          });
        }
      });
      const charList = Array.from(byId.values());
      this.animeCache[cacheKey] = charList;
      return charList;
    } catch (e) {
      return null;
    }
  },
  updateCastTitleUI: function () {
    const el = this.$g("si-cast-title");
    if (!el) return;
    const isExp = (this.castViewMode || "min") === "pic";
    const isTv = Boolean(
      this.currentShow &&
      (this.currentShow.media_type === "tv" ||
        this.currentShow.type === "tv" ||
        (!this.currentShow.title && this.currentShow.name)),
    );
    const label = isTv ? "Top Cast" : "Cast";
    let iconSpan = el.querySelector(".si-cast-toggle-icon");
    if (!iconSpan) {
      el.innerHTML =
        "<span>" +
        label +
        '</span><span class="si-cast-toggle-icon">' +
        EXPAND_DOWN_SVG(18, 18) +
        "</span>";
    } else if (
      el.firstElementChild &&
      el.firstElementChild.tagName === "SPAN"
    ) {
      el.firstElementChild.textContent = label;
    }
    el.classList.toggle("is-expanded", isExp);
  },
  matchAniCharImage: function (name, role, aniCharMap) {
    if (!Array.isArray(aniCharMap) || aniCharMap.length === 0) return "";
    const normRomaji = (str) =>
      String(str || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/uu/g, "u")
        .replace(/ou|oo|oh/g, "o")
        .replace(/ii/g, "i")
        .replace(/ee/g, "e")
        .replace(/aa/g, "a")
        .replace(/sy/g, "sh")
        .replace(/ty/g, "ch")
        .replace(/zy/g, "j")
        .replace(/tu/g, "tsu")
        .replace(/ti/g, "chi")
        .replace(/si/g, "shi")
        .replace(/hu/g, "fu")
        .replace(/l/g, "r")
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    const genericWords =
      this._aniCharGenericWords ||
      (this._aniCharGenericWords = new Set([
        "the",
        "and",
        "with",
        "for",
        "from",
        "voice",
        "voices",
        "additional",
        "young",
        "child",
        "children",
        "kid",
        "kids",
        "baby",
        "boy",
        "girl",
        "man",
        "woman",
        "men",
        "women",
        "old",
        "villager",
        "villagers",
        "citizen",
        "citizens",
        "townsperson",
        "student",
        "students",
        "teacher",
        "soldier",
        "soldiers",
        "guard",
        "guards",
        "knight",
        "knights",
        "maid",
        "maids",
        "servant",
        "servants",
        "narrator",
        "announcer",
        "reporter",
        "customer",
        "clerk",
        "shopkeeper",
        "owner",
        "stall",
        "street",
        "member",
        "subordinate",
        "thug",
        "bandit",
        "pirate",
        "ninja",
        "shinobi",
        "doctor",
        "nurse",
        "police",
        "officer",
        "driver",
        "pilot",
        "captain",
        "commander",
        "general",
        "lord",
        "king",
        "queen",
        "prince",
        "princess",
        "spirit",
        "artificial",
        "witch",
        "demon",
        "monster",
        "clone",
        "part",
        "ep",
        "episode",
      ]));
    const actorNorm = normRomaji(name);
    const actorTokens = actorNorm.split(" ").filter((t) => t.length >= 2);
    const actorKey1 = actorTokens.join(" ");
    const actorKey2 = [...actorTokens].reverse().join(" ");
    const isSameVa = (va) => {
      const vn = normRomaji(va?.full || va?.preferred);
      if (!vn) return false;
      if (vn === actorKey1 || vn === actorKey2) return true;
      if (actorTokens.length >= 2) {
        const vTokens = vn.split(" ").filter((t) => t.length >= 2);
        if (
          vTokens.length >= 2 &&
          actorTokens.filter((t) => vTokens.includes(t)).length >= 2
        )
          return true;
      }
      return false;
    };
    const rawSegments = [];
    String(role || "")
      .split(/\s*\/\s*/)
      .forEach((seg) => {
        const noParen = seg.replace(/\s*\([^)]*\)/g, "").trim();
        if (noParen) rawSegments.push(noParen);
        const parenMatches = seg.match(/\(([^)]+)\)/g);
        if (parenMatches) {
          parenMatches.forEach((pm) => {
            const inner = pm.slice(1, -1).trim();
            if (
              inner &&
              !/^(?:voice|uncredited|artificial spirit|young|child|ep\b)/i.test(
                inner,
              )
            )
              rawSegments.push(inner);
          });
        }
      });
    const roleSegments = rawSegments
      .map((s) => {
        const n = normRomaji(s);
        const allTokens = n.split(" ").filter(Boolean);
        const tokens = allTokens.filter(
          (t) => t.length >= 2 && !genericWords.has(t),
        );
        return {
          raw: n,
          rawRev: [...allTokens].reverse().join(" "),
          compact: n.replace(/\s+/g, ""),
          allTokens,
          joined: tokens.join(" "),
          revJoined: [...tokens].reverse().join(" "),
          tokens,
        };
      })
      .filter((s) => s.raw.length > 0);
    let bestChar = null;
    let bestScore = 0;
    const toNormObj = (p) => {
      const n = normRomaji(p),
        tokens = n.split(" ").filter(Boolean);
      return {
        joined: tokens.join(" "),
        revJoined: [...tokens].reverse().join(" "),
        compact: n.replace(/\s+/g, ""),
        tokens,
      };
    };
    for (const ch of aniCharMap) {
      let vaMatched = false;
      if (actorTokens.length >= 2 && Array.isArray(ch.vas)) {
        for (const va of ch.vas) {
          if (isSameVa(va)) {
            vaMatched = true;
            break;
          }
        }
      }
      const primaryRaw = [
        ch.full,
        ch.preferred,
        ch.first && ch.last ? ch.last + " " + ch.first : "",
      ].filter(Boolean);
      const primaryNorms = primaryRaw
        .map(toNormObj)
        .filter((p) => p.tokens.length > 0);
      const altNorms = (ch.alts || [])
        .map(toNormObj)
        .filter((a) => a.joined.length >= 2);
      const minTokLen = vaMatched ? 2 : 4;
      let nameScore = 0;
      for (const seg of roleSegments) {
        for (const pn of primaryNorms) {
          if (
            seg.raw === pn.joined ||
            seg.raw === pn.revJoined ||
            seg.rawRev === pn.joined ||
            (seg.compact.length >= 3 && seg.compact === pn.compact)
          ) {
            nameScore = Math.max(nameScore, 100);
          } else if (
            seg.joined &&
            (seg.joined === pn.joined ||
              seg.joined === pn.revJoined ||
              seg.revJoined === pn.joined)
          ) {
            nameScore = Math.max(nameScore, 98);
          } else if (
            pn.tokens.length === 1 &&
            pn.tokens[0].length >= minTokLen &&
            (seg.tokens.includes(pn.tokens[0]) ||
              (vaMatched && seg.allTokens.includes(pn.tokens[0])))
          ) {
            nameScore = Math.max(nameScore, vaMatched ? 94 : 90);
          } else if (
            seg.tokens.length === 1 &&
            seg.tokens[0].length >= minTokLen &&
            pn.tokens.includes(seg.tokens[0])
          ) {
            nameScore = Math.max(nameScore, vaMatched ? 92 : 82);
          } else if (
            vaMatched &&
            seg.allTokens.length === 1 &&
            seg.allTokens[0].length >= 2 &&
            pn.tokens.includes(seg.allTokens[0])
          ) {
            nameScore = Math.max(nameScore, 88);
          } else if (seg.tokens.length >= 2 && pn.tokens.length >= 2) {
            const shared = seg.tokens.filter(
              (t) => t.length >= 3 && pn.tokens.includes(t),
            );
            if (shared.length >= 2) {
              nameScore = Math.max(nameScore, 94);
            } else if (
              shared.length === 1 &&
              (vaMatched || shared[0].length >= 5)
            ) {
              nameScore = Math.max(nameScore, vaMatched ? 88 : 74);
            }
          }
        }
        if (nameScore < 85) {
          for (const an of altNorms) {
            if (
              seg.raw === an.joined ||
              seg.raw === an.revJoined ||
              seg.rawRev === an.joined ||
              (seg.compact.length >= 3 && seg.compact === an.compact) ||
              (seg.joined &&
                (seg.joined === an.joined || seg.joined === an.revJoined))
            ) {
              nameScore = Math.max(nameScore, 85);
            } else if (
              an.tokens.length === 1 &&
              an.tokens[0].length >= minTokLen &&
              (seg.tokens.includes(an.tokens[0]) ||
                (vaMatched && seg.allTokens.includes(an.tokens[0])))
            ) {
              nameScore = Math.max(nameScore, vaMatched ? 84 : 76);
            } else if (
              an.tokens.length >= 2 &&
              seg.tokens.filter((t) => t.length >= 3 && an.tokens.includes(t))
                .length >= 2
            ) {
              nameScore = Math.max(nameScore, 80);
            }
          }
        }
      }
      let totalScore = nameScore;
      if (vaMatched && nameScore >= 70) {
        totalScore += 50;
      } else if (vaMatched && nameScore === 0 && roleSegments.length > 0) {
        const vaChars = aniCharMap.filter(
          (other) => Array.isArray(other.vas) && other.vas.some(isSameVa),
        );
        const vaMajorChars = vaChars.filter(
          (other) => (other.roleRank || 1) >= 2,
        );
        if (
          (vaMajorChars.length === 1 && (ch.roleRank || 1) >= 2) ||
          vaChars.length === 1
        ) {
          totalScore = 74;
        }
      }
      if (totalScore > 0) totalScore += ch.roleRank || 1;
      if (totalScore > bestScore) {
        bestScore = totalScore;
        bestChar = ch;
      }
    }
    return bestChar && bestScore >= 72 ? bestChar.img || "" : "";
  },
  _resetScrollRow: function (rowId, withRaf = true, useScrollTo = false) {
    const row = typeof rowId === "string" ? this.$g(rowId) : rowId;
    if (!row) return null;
    const reset = () => {
      if (useScrollTo && row.scrollTo)
        row.scrollTo({ left: 0, behavior: "instant" });
      row.scrollLeft = 0;
      this.checkScrollArrow(row);
    };
    reset();
    if (withRaf) requestAnimationFrame(reset);
    return row;
  },
  resolveCastImgUrl: function (person, isAnime, aniCharMap, role) {
    let imgUrl = "";
    if (isAnime && Array.isArray(aniCharMap) && aniCharMap.length > 0) {
      imgUrl = this.matchAniCharImage(person.name || "", role, aniCharMap);
    }
    if (!imgUrl && !isAnime && person.profile_path) {
      const pPath = String(person.profile_path).startsWith("/")
        ? person.profile_path
        : "/" + person.profile_path;
      imgUrl = IMG_BASE + "w185" + pPath;
    }
    return imgUrl;
  },
  renderCastSection: function (showData, isAnime = false) {
    this.updateCastTitleUI();
    const row = this.$g("si-cast-row");
    if (!row || !showData || !Array.isArray(showData.credits?.cast)) return;
    const castList = showData.credits.cast;
    if (castList.length === 0) return;
    const mode = this.castViewMode || "min";
    row.className = "scroll-row si-cast-row mode-" + mode;
    const isAnimation = Boolean(isAnime || this.isAnimData(showData));
    const renderCards = (aniCharMap = null) => {
      const aggCast = showData.aggregate_credits?.cast;
      const isTvShow = Boolean(
        showData.media_type === "tv" ||
        showData.type === "tv" ||
        (!showData.title && showData.name),
      );
      const showTmdbId = String(showData.id || "").startsWith("ani_")
        ? this.animeCache?.[String(showData.id)]?.tmdbId || ""
        : showData.id || "";
      const useEpModal = Boolean(isTvShow && showTmdbId);
      this._siCastAniCharMap = aniCharMap || null;
      const cardsHtml = castList
        .map((c) => {
          const name = c.name || "";
          const rolesArr =
            Array.isArray(c.roles) && c.roles.length > 0
              ? c.roles
              : Array.isArray(aggCast)
                ? aggCast.find((ac) => ac.id === c.id)?.roles
                : null;
          const role = this.formatCastCharacter(c, isAnimation, rolesArr);
          const imgUrl =
            mode === "pic"
              ? this.resolveCastImgUrl(c, isAnime, aniCharMap, role)
              : "";
          const noPicSvg = CAST_PLACEHOLDER_SVG;
          const imgHtml =
            mode === "pic"
              ? '<div class="si-cast-img-wrap">' +
                noPicSvg +
                (imgUrl
                  ? '<img class="si-cast-img" src="' +
                    imgUrl +
                    '" onload="this.classList.add(\'loaded\')" onerror="this.style.display=\'none\'" />'
                  : "") +
                "</div>"
              : "";
          const clickAttr = c.id
            ? useEpModal
              ? ' onclick="app.openShowCastEpisodesModal(' + c.id + ')"'
              : ' onclick="app.openPerson(' + c.id + ')"'
            : "";
          return (
            '<div class="si-cast-card"' +
            clickAttr +
            ">" +
            imgHtml +
            '<div class="si-cast-meta"><div class="si-cast-name" title="' +
            name +
            '">' +
            name +
            '</div><div class="si-cast-role" title="' +
            role +
            '">' +
            role +
            "</div></div></div>"
          );
        })
        .join("");
      row.innerHTML = cardsHtml;
      this._resetScrollRow(row);
      this.markImgsLoaded(row.querySelectorAll("img"));
    };
    renderCards(null);
    if (mode === "pic" && isAnime) {
      const aniId = this._getShowAniId(showData);
      if (aniId) {
        this.fetchAniCharacters(aniId).then((map) => {
          if (
            map &&
            (this.castViewMode || "min") === "pic" &&
            this.currentShow?.id === showData.id
          ) {
            renderCards(map);
          }
        });
      }
    }
  },
  selectSeasonCard: function (
    seasonNum,
    autoScroll = true,
    showOverlay = false,
  ) {
    if (!this.currentShow) return;
    this.updateShowinfoPlayBtn();
    const hasSeasons = Boolean(
      this.currentShowSeasonList && this.currentShowSeasonList.length > 0,
    );
    if (!hasSeasons) {
      this.pendingSeasonAnchorScroll = false;
      this._needsSeasonAnchorAlign = false;
      if (autoScroll && showOverlay) {
        this.pendingScrollToEpisode = true;
        this.showSiScrollOverlay(true);
      }
      this.loadEpisodes(seasonNum);
      return;
    }
    const preClickY = this.getScrollY();
    this._needsSeasonAnchorAlign = Boolean(autoScroll);
    this.clearSiScrollTimers();
    const sNum = parseInt(seasonNum, 10) || 1;
    this.showSeasons[this.currentShow.id] = sNum;
    this.$storeSet("showSeasons", this.showSeasons);
    const seasonsSec = this.$g("si-seasons-section");
    const isViewingSeasons = Boolean(
      seasonsSec && seasonsSec.style.display !== "none",
    );
    if (
      isViewingSeasons &&
      !showOverlay &&
      !this.scrollDownOnReturnToShowinfo
    ) {
      this.siSeasonScrollY = preClickY;
      if (!this.showSeasonScrollY) this.showSeasonScrollY = {};
      if (this.currentShow && this.currentShow.id) {
        this.showSeasonScrollY[this.currentShow.id] = preClickY;
      }
    } else if (
      (this.siSeasonScrollY === undefined || this.siSeasonScrollY === null) &&
      this.currentShow &&
      this.showSeasonScrollY &&
      this.showSeasonScrollY[this.currentShow.id] !== undefined
    ) {
      this.siSeasonScrollY = this.showSeasonScrollY[this.currentShow.id];
    }
    this.updateSeasonCardsHighlight();
    const prevSeasonH = seasonsSec ? seasonsSec.offsetHeight : 0;
    if (seasonsSec) seasonsSec.style.display = "none";
    const epSec = this.$g("si-episodes-section");
    if (epSec) {
      epSec.style.display = "block";
      if (prevSeasonH > 0) epSec.style.minHeight = prevSeasonH + "px";
    }
    this._resetEpGrid();
    const backBtn = this.$g("si-back-to-seasons");
    if (backBtn)
      backBtn.style.display =
        this.currentShowSeasonList && this.currentShowSeasonList.length > 0
          ? "inline-flex"
          : "none";
    if (this.currentShowSeasonList && this.currentShowSeasonList.length > 1) {
      const sObj = this.currentShowSeasonList.find(
        (s) => (s.season_number || s.season || s) == sNum,
      );
      this.setEpHeading(
        sObj ? sObj.name || `Season ${sNum}` : `Season ${sNum}`,
      );
    } else {
      this.setEpHeading("Episodes");
    }
    if (this.currentShowSeasonList && this.currentShowSeasonList.length > 0) {
      const epState = {
        view: "showinfo",
        id: this.currentShow.id,
        type: this.currentShow.media_type || "tv",
        sub: "episodes",
        season: sNum,
      };
      if (
        this._skipEpHistoryPush ||
        (window.history.state && window.history.state.sub === "episodes")
      ) {
        this._skipEpHistoryPush = false;
        window.history.replaceState(
          epState,
          document.title,
          window.location.href,
        );
      } else {
        window.history.pushState(epState, document.title, window.location.href);
      }
    }
    if (autoScroll && showOverlay) {
      this.pendingScrollToEpisode = true;
      this.pendingSeasonAnchorScroll = false;
      this._needsSeasonAnchorAlign = false;
      this.showSiScrollOverlay(true);
    } else {
      this.pendingScrollToEpisode = false;
      this.pendingSeasonAnchorScroll = Boolean(autoScroll);
      this._needsSeasonAnchorAlign = Boolean(autoScroll);
      if (this.pendingSeasonAnchorScroll) this.alignToSeasonAnchor(true);
    }
    this.pendingScrollToEpTop = false;
    this.loadEpisodes(sNum);
  },
  getSeasonAnchorY: function () {
    const tr = this.$g("si-media-section");
    const desc = this.$g("si-gap-section");
    const target =
      desc && desc.offsetParent !== null && desc.offsetHeight > 0 ? desc : tr;
    if (!target) return 260;
    let y = 0;
    let el = target;
    while (el) {
      y += el.offsetTop || 0;
      el = el.offsetParent;
    }
    return Math.max(0, y - 12);
  },
  clearSiScrollTimers: function () {
    [
      "siSeasonScrollTimer",
      "siAnchorScrollTimer",
      "siAnchorScrollTimer2",
    ].forEach((k) => {
      if (this[k]) {
        clearTimeout(this[k]);
        this[k] = null;
      }
    });
  },
  alignToSeasonAnchor: function (force = false) {
    const hasSeasons = Boolean(
      this.currentShowSeasonList && this.currentShowSeasonList.length > 0,
    );
    if (!hasSeasons) return;
    this.clearSiScrollTimers();
    if (!force && !this._needsSeasonAnchorAlign) return;
    const applyScroll = () => {
      if (this.currentView !== "showinfo") return;
      const epSec = this.$g("si-episodes-section");
      if (!epSec || epSec.style.display === "none") return;
      const y = this.getSeasonAnchorY();
      this._scrollToY(y);
    };
    applyScroll();
    requestAnimationFrame(() => {
      applyScroll();
      requestAnimationFrame(applyScroll);
    });
    this.siAnchorScrollTimer = setTimeout(applyScroll, 45);
    this.siAnchorScrollTimer2 = setTimeout(() => {
      applyScroll();
    }, 130);
  },
  showSeasonSelector: function (fromHistory = false) {
    this.showSiScrollOverlay(false);
    this.scrollDownOnReturnToShowinfo = false;
    this.scrollOverlayOnReturnToShowinfo = false;
    this.updateShowinfoPlayBtn();
    this.updateSeasonCardsHighlight();
    this.pendingSeasonAnchorScroll = false;
    this._needsSeasonAnchorAlign = false;
    this.pendingScrollToEpisode = false;
    this.pendingScrollToEpTop = false;
    this.clearSiScrollTimers();
    const epSec = this.$g("si-episodes-section");
    const seasonsSec = this.$g("si-seasons-section");
    if (epSec && seasonsSec) {
      this.animateHeight(seasonsSec, () => {
        epSec.style.display = "none";
        seasonsSec.style.display = "block";
      });
    } else {
      if (epSec) epSec.style.display = "none";
      if (seasonsSec) seasonsSec.style.display = "block";
    }
    this._resetEpGrid();
    const seasonsHdr = this.$g("si-seasons-header");
    if (seasonsHdr) seasonsHdr.style.display = "";
    const lLoader = this.$g("si-lower-loader");
    if (lLoader) lLoader.style.display = "none";
    ["si-cast", "si-similar"].forEach((pfx) => {
      const sec = this.$g(pfx + "-section");
      const row = this.$g(pfx + "-row");
      if (sec && row && row.children.length > 0) {
        sec.style.display = "block";
        this._resetScrollRow(row, false);
      }
    });
    this.applySeasonViewMode();
    const defaultAnchorY =
      this.currentShow &&
      (this.currentShow.media_type === "tv" ||
        this.currentShow.type === "tv") &&
      this.currentShowSeasonList?.length > 0
        ? this.getSeasonAnchorY()
        : 0;
    const targetY =
      this.siSeasonScrollY !== undefined &&
      this.siSeasonScrollY !== null &&
      this.siSeasonScrollY > 0
        ? this.siSeasonScrollY
        : (this.showSeasonScrollY &&
            this.currentShow &&
            this.showSeasonScrollY[this.currentShow.id]) ||
          defaultAnchorY;
    if (targetY > 0) {
      this.restoreScroll(targetY);
      this.siSeasonScrollTimer = setTimeout(() => {
        this.restoreScroll(targetY);
        this.siSeasonScrollTimer = null;
      }, 60);
    } else {
      window.scrollTo(0, 0);
    }
    if (
      !fromHistory &&
      window.history.state &&
      window.history.state.sub === "episodes"
    ) {
      window.history.replaceState(
        {
          view: "showinfo",
          id: this.currentShow
            ? this.currentShow.id
            : window.history.state.id || null,
          type: this.currentShow
            ? this.currentShow.media_type || "tv"
            : window.history.state.type || "tv",
        },
        document.title,
        window.location.href,
      );
    }
  },
  toggleSeasonViewMode: function () {
    this.seasonViewMode = this.seasonViewMode === "list" ? "grid" : "list";
    this.$storeSet("seasonViewMode", this.seasonViewMode);
    this.antiSpoiler = this.seasonViewMode === "list";
    this.$storeSet("antiSpoiler", this.antiSpoiler);
    this.applySeasonViewMode(true);
    if (this.currentView === "watch" && this._watchDrawerMode === "ep")
      this.renderWatchEpDrawer();
  },
  applySeasonViewMode: function (animate = false) {
    if (!this.seasonViewMode) {
      this.seasonViewMode = this.$storeGet("seasonViewMode", null);
      if (!this.seasonViewMode) {
        this.seasonViewMode = this.$storeGet("antiSpoiler", false)
          ? "list"
          : "grid";
      }
    }
    const isList = this.seasonViewMode === "list";
    this.antiSpoiler = isList;
    const epSec = this.$g("si-episodes-section");
    const sSec = this.$g("si-seasons-section");
    const isShowinfo = this.currentView === "showinfo";
    [this.$g("si-seasons-view-toggle"), this.$g("anti-spoiler-btn")].forEach(
      (b) => {
        if (b) {
          b.innerHTML = isList ? GRID_VIEW_SVG : LIST_VIEW_SVG;
          b.title = isList ? "Switch to Grid View" : "Switch to List View";
        }
      },
    );
    const grid = this.$g("si-seasons-grid");
    const epGrid = this.$g("si-ep-grid");
    var sSecVisible = isShowinfo && sSec && sSec.style.display !== "none";
    var epSecVisible = isShowinfo && epSec && epSec.style.display !== "none";
    const toggleState = (v) => {
      document.body.classList.toggle("anti-spoiler-active", v);
      if (grid) grid.classList.toggle("list-view", v);
    };
    const animSec =
      animate && sSecVisible && grid
        ? [sSec, grid]
        : animate && epSecVisible && epGrid
          ? [epSec, epGrid]
          : null;
    if (animSec) {
      const [secEl, gEl] = animSec;
      gEl.classList.add("view-switching");
      setTimeout(() => {
        this.animateHeight(
          secEl,
          () => toggleState(isList),
          () => toggleState(!isList),
        );
        gEl.classList.remove("view-switching");
      }, 110);
    } else {
      toggleState(isList);
    }
  },
  _resetEpGrid: function () {
    const g = this.$g("si-ep-grid"),
      p = this.$g("si-ep-pagination");
    if (g) g.innerHTML = DOTS_HTML;
    if (p) p.innerHTML = "";
  },
  setEpHeading: function (text) {
    const heading = this.$g("si-ep-heading");
    if (!heading) return;
    const t = text || "Episodes";
    heading.textContent = t;
    const len = t.length;
    heading.classList.toggle("is-long", len > 22 && len <= 42);
    heading.classList.toggle("is-extra-long", len > 42);
  },
  _clearRetryTimers: function (tKey, iKey) {
    if (this[tKey]) {
      clearTimeout(this[tKey]);
      this[tKey] = null;
    }
    if (this[iKey]) {
      clearInterval(this[iKey]);
      this[iKey] = null;
    }
  },
  _scheduleAutoRetry: function (
    tKey,
    iKey,
    waitMs,
    baseMsg,
    isActiveFn,
    onTickFn,
    onRetryFn,
  ) {
    this._clearRetryTimers(tKey, iKey);
    const retryAt = Date.now() + waitMs;
    onTickFn(baseMsg + Math.ceil(waitMs / 1000) + "s...");
    this[iKey] = setInterval(() => {
      if (!isActiveFn()) {
        this._clearRetryTimers(tKey, iKey);
        return;
      }
      const remSec = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      onTickFn(remSec > 0 ? baseMsg + remSec + "s..." : "Retrying now...");
    }, 1000);
    this[tKey] = setTimeout(() => {
      this._clearRetryTimers(tKey, iKey);
      if (!isActiveFn()) return;
      onRetryFn();
    }, waitMs);
  },
  async fetchSeasonEpisodes(id, season, fallbackCount = 1) {
    const parsedS = parseInt(season, 10);
    const sNum = isNaN(parsedS) ? 1 : parsedS;
    const epKey = `${id}_s${sNum}`;
    const c = this.lruGet(this.episodeCache, epKey);
    if (c) return c;
    if (
      String(id).startsWith("ani_") ||
      (this.currentShow &&
        this.currentShow.is_anilist &&
        String(this.currentShow.id) === String(id))
    ) {
      const epCount =
        (this.currentShow &&
          String(this.currentShow.id) === String(id) &&
          ((this.currentShow.seasons &&
            this.currentShow.seasons[0]?.episode_count) ||
            this.currentShow.number_of_episodes)) ||
        this.animeCache?.[id]?.episodes ||
        this.animeCache?.[String(id).replace("ani_", "")]?.episodes ||
        fallbackCount;
      const eps = [];
      for (let e = 1; e <= epCount; e++) {
        eps.push({
          episode_number: e,
          name: `Episode ${e}`,
          overview: "",
          still_path:
            this.currentShow?.backdrop_path ||
            this.currentShow?.poster_path ||
            null,
          air_date: "",
        });
      }
      const res = { season_number: sNum, episodes: eps };
      this.lruSet(this.episodeCache, epKey, res, "episode");
      return res;
    }
    return this._runInFlight("episodeInFlight", epKey, async () => {
      const data = await this.api(`/tv/${id}/season/${sNum}`);
      if (data && data._apiError)
        return {
          episodes: [],
          _apiError: true,
          _aborted: Boolean(data._aborted),
          _status: data._status || 0,
        };
      if (data && data.episodes && data.episodes.length > 0) {
        const cleanSeason = this.sanitizeEpisodeSeason(data);
        this.lruSet(this.episodeCache, epKey, cleanSeason, "episode");
        return cleanSeason;
      }
      return data || { episodes: [] };
    });
  },
  async loadEpisodes(seasonNum, page = null) {
    if (!this.currentShow) return;
    this._clearRetryTimers("_epRetryTimer", "_epCountdownInterval");
    this.updateShowinfoPlayBtn();
    const sNum = parseInt(seasonNum, 10) || 1;
    this.showSeasons[this.currentShow.id] = sNum;
    this.$storeSet("showSeasons", this.showSeasons);
    if (!this._episodesReqId) this._episodesReqId = 0;
    const reqId = ++this._episodesReqId;
    const pageKey = `${this.currentShow.id}_${sNum}`;
    const finishEpScroll = (hideOvl = false) => {
      if (this.pendingScrollToEpTop) {
        this.pendingScrollToEpTop = false;
        requestAnimationFrame(() => {
          const epSec = this.$g("si-episodes-section");
          if (epSec)
            epSec.scrollIntoView({ behavior: "smooth", block: "start" });
          if (hideOvl) this.showSiScrollOverlay(false);
        });
      } else {
        const doAnchor =
          this.pendingSeasonAnchorScroll &&
          this.currentShowSeasonList &&
          this.currentShowSeasonList.length > 0;
        this.pendingSeasonAnchorScroll = false;
        this._needsSeasonAnchorAlign = false;
        if (doAnchor) this.alignToSeasonAnchor(true);
        if (hideOvl) this.showSiScrollOverlay(false);
      }
    };
    if (this.currentShow.is_anilist) {
      const sData = await this.fetchSeasonEpisodes(
        this.currentShow.id,
        sNum,
        12,
      );
      if (reqId !== this._episodesReqId) return;
      this.currentEpisodes = sData?.episodes || [];
      this.currentOmdbEpisodes = {};
      this.renderEpisodePage(sNum, page || this.showEpPages[pageKey] || 1);
      void document.documentElement.offsetHeight;
      finishEpScroll(false);
      return;
    }
    const grid = this.$g("si-ep-grid");
    const pag = this.$g("si-ep-pagination");
    this._resetEpGrid();
    const imdbId = this.currentShow?.external_ids?.imdb_id;
    const isAnimeShow = Boolean(
      this.currentShow.isAnime || this.isAnimeItem(this.currentShow),
    );
    const validSList = (this.currentShow.seasons || []).filter((s) =>
      this.isSeasonAired(s),
    );
    const sCfg = (this.currentShowSeasonList || []).find(
      (s) => (s.season_number || s.season || s) == sNum,
    );
    const apiSNum =
      sCfg && sCfg._tmdbSeason !== undefined
        ? sCfg._tmdbSeason
        : isAnimeShow && validSList.length <= 1
          ? validSList[0]?.season_number || 1
          : sNum;
    const data = await this.fetchSeasonEpisodes(this.currentShow.id, apiSNum);
    if (reqId !== this._episodesReqId) return;
    if (
      data &&
      data._apiError &&
      data._status !== 404 &&
      !sCfg?._isSpecialGroup
    ) {
      this._epFailCount = (this._epFailCount || 0) + 1;
      const waitMs = Math.min(8000, this._epFailCount * 2000);
      if (grid)
        grid.innerHTML =
          '<div style="grid-column:1/-1;display:flex;flex-direction:column;align-items:center;gap:10px;padding:18px 0;">' +
          DOTS_HTML +
          '<div class="si-ani-retry-msg" style="color:#aaaaaa;font-size:0.9rem;text-align:center;"></div></div>';
      if (pag) pag.innerHTML = "";
      const isEpRetryActive = () =>
        reqId === this._episodesReqId &&
        this.currentView === "showinfo" &&
        this.currentShow;
      this._scheduleAutoRetry(
        "_epRetryTimer",
        "_epCountdownInterval",
        waitMs,
        "Connection timed out. Retrying in ",
        isEpRetryActive,
        (msg) => {
          const msgEl = grid ? grid.querySelector(".si-ani-retry-msg") : null;
          if (msgEl) msgEl.textContent = msg;
        },
        () => {
          this.loadEpisodes(seasonNum, page);
        },
      );
      return;
    }
    if (
      (!data || !data.episodes || data.episodes.length === 0) &&
      !sCfg?._isSpecialGroup
    ) {
      this._epFailCount = 0;
      grid.innerHTML = "No episodes found.";
      if (pag) pag.innerHTML = "";
      return;
    }
    this._epFailCount = 0;
    const cachedOmdb =
      imdbId && apiSNum > 0 && this.omdbRatingsCache
        ? this.lruGet(this.omdbRatingsCache, `${imdbId}_s${apiSNum}`)
        : null;
    this.currentEpisodes = data && data.episodes ? data.episodes : [];
    this.currentOmdbEpisodes = cachedOmdb || {};
    const specMatched = sCfg?._isSpecialGroup
      ? this.resolveSpecialGroupEps(
          this.currentEpisodes,
          sCfg._specialEntries,
          sCfg.season_number,
        )
      : null;
    const firstEp =
      specMatched && specMatched.length > 0
        ? specMatched[0]
        : sCfg?._epStart
          ? this.currentEpisodes.find((e) => e.episode_number === sCfg._epStart)
          : validSList.length <= 1 &&
              sNum > 1 &&
              this.currentAnimeInfo?.sequelChain?.length > 1
            ? this.currentEpisodes.find(
                (e) =>
                  this.resolveAnimeSequelEp(
                    e.episode_number,
                    this.currentAnimeInfo.sequelChain,
                  ).season === sNum,
              )
            : this.currentEpisodes[0];
    if (isAnimeShow && firstEp?.air_date)
      this.applyAnimeSeasonDate(
        this.currentShow.id,
        sNum,
        firstEp.air_date,
        true,
      );
    const targetPage =
      page ||
      (this.pendingScrollToEpisode ? null : this.showEpPages[pageKey] || 1);
    this.renderEpisodePage(sNum, targetPage);
    if (imdbId && apiSNum > 0 && !cachedOmdb) {
      this.getOmdbSeasonRatings(imdbId, apiSNum)
        .then((omdbMap) => {
          if (
            reqId !== this._episodesReqId ||
            this.currentView !== "showinfo" ||
            !omdbMap ||
            !Object.keys(omdbMap).length
          )
            return;
          this.currentOmdbEpisodes = omdbMap;
          this.renderEpisodePage(
            sNum,
            this.showEpPages[pageKey] || targetPage || 1,
          );
        })
        .catch(() => {});
    }
    void document.documentElement.offsetHeight;
    if (this.pendingScrollToEpisode) {
      const hiRef = this.pendingHighlightEpisode;
      const hiTargetNum =
        hiRef &&
        String(hiRef.showId) === String(this.currentShow.id) &&
        Number(hiRef.season) === Number(sNum) &&
        hiRef.episode
          ? Number(hiRef.episode)
          : null;
      this.pendingScrollToEpisode = false;
      this.pendingSeasonAnchorScroll = false;
      requestAnimationFrame(() => {
        const getHiEl = () =>
          (hiTargetNum !== null
            ? document.querySelector(
                '#si-ep-grid .ep-card[data-ep-num="' + hiTargetNum + '"]',
              )
            : null) ||
          document.querySelector("#si-ep-grid .ep-card.resume-ep") ||
          this.$g("si-episodes-section");
        const preTarget = getHiEl();
        if (preTarget)
          preTarget.scrollIntoView({ behavior: "instant", block: "center" });
        this.showSiScrollOverlay(false);
        setTimeout(() => {
          if (reqId !== this._episodesReqId || this.currentView !== "showinfo")
            return;
          const targetEl = getHiEl();
          if (targetEl) {
            targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
            if (hiTargetNum !== null && targetEl.matches(".ep-card")) {
              targetEl.classList.add("highlighted-ep");
              if (this._epHiTimer) clearTimeout(this._epHiTimer);
              this._epHiTimer = setTimeout(() => {
                const elNow = document.querySelector(
                  '#si-ep-grid .ep-card[data-ep-num="' + hiTargetNum + '"]',
                );
                if (elNow) elNow.classList.remove("highlighted-ep");
                targetEl.classList.remove("highlighted-ep");
                this._epHiTimer = null;
              }, 2000);
            }
          }
          this.pendingHighlightEpisode = null;
        }, 180);
      });
    } else {
      finishEpScroll(true);
    }
    if (isAnimeShow && !this.currentShow.is_anilist) {
      if (sCfg?._aniEntry) {
        if (!this.animeCache) this.animeCache = {};
        const existingS =
          this.animeCache[`${this.currentShow.id}_s${sNum}`] || {};
        const validSeasonStr =
          [
            sCfg._aniEntry.broadcastSeason,
            sCfg._aniEntry.season,
            existingS.season,
          ].find(
            (v) =>
              typeof v === "string" &&
              /^(?:WINTER|SPRING|SUMMER|FALL)$/i.test(v.trim()),
          ) || null;
        this.animeCache[`${this.currentShow.id}_s${sNum}`] = {
          ...existingS,
          ...sCfg._aniEntry,
          season: validSeasonStr,
          aniId: sCfg._aniEntry.id,
          malId: sCfg._aniEntry.idMal || sCfg._aniEntry.id,
          _showId: String(this.currentShow.id),
        };
      }
      const cachedInfo =
        this.animeCache &&
        (this.animeCache[`${this.currentShow.id}_s1`] ||
          this.animeCache[`${this.currentShow.id}_s${sNum}`]);
      if (
        !cachedInfo ||
        !this.currentAnimeInfo ||
        (this.currentAnimeInfo._showId &&
          String(this.currentAnimeInfo._showId) !== String(this.currentShow.id))
      ) {
        const animeFetchSeason =
          sCfg && sCfg._tmdbSeason !== undefined && sCfg._tmdbSeason > 0
            ? sCfg._tmdbSeason
            : sCfg && sCfg._tmdbSeason === 0
              ? 1
              : sNum;
        this.fetchAnimeInfo(this.currentShow, animeFetchSeason).then((info) => {
          if (info) {
            info._showId = String(this.currentShow?.id);
            if (
              this.currentShow &&
              String(this.currentShow.id) === String(info._showId)
            ) {
              this.currentAnimeInfo = info;
              const curValidSeasons = (this.currentShow.seasons || []).filter(
                (s) => this.isSeasonAired(s),
              );
              if (
                curValidSeasons.length <= 1 &&
                info.sequelChain &&
                info.sequelChain.length > 1
              ) {
                const totalS = Math.max(
                  ...info.sequelChain.map((s) => s.season || 1),
                );
                const sValEl = this.$g("si-seasons-val");
                if (sValEl) sValEl.innerText = totalS;
                this.renderEpisodePage(sNum, this.showEpPages[pageKey] || 1);
              }
            }
          }
        });
      }
    }
  },
  renderEpisodePage: function (seasonNum, page, scrollUp = false) {
    if (!this.currentEpisodes) return;
    this.updateShowinfoPlayBtn();
    const sNum = parseInt(seasonNum, 10) || 1;
    const sKey = `${this.currentShow?.id}_${sNum}`;
    const curRememberedPage = (this.showEpPages && this.showEpPages[sKey]) || 1;
    if (scrollUp && page && parseInt(page, 10) === curRememberedPage) {
      return;
    }
    const curShowId = String(this.currentShow?.id || "");
    const animeInfo = this.getShowAnimeInfo(curShowId, sNum);
    const validSeasons = (this.currentShow.seasons || []).filter((s) =>
      this.isSeasonAired(s),
    );
    const isAnimeShow = Boolean(
      this.currentShow?.isAnime || this.isAnimeItem(this.currentShow),
    );
    const isCombinedAnime =
      isAnimeShow &&
      validSeasons.length <= 1 &&
      this.currentShowSeasonList &&
      this.currentShowSeasonList.length > 1 &&
      animeInfo?.sequelChain &&
      animeInfo.sequelChain.length > 1;
    const isMultiSeason = validSeasons.length > 1 || isCombinedAnime;
    const hasSeasons = Boolean(
      this.currentShowSeasonList && this.currentShowSeasonList.length > 0,
    );
    const backBtn = this.$g("si-back-to-seasons");
    if (backBtn) backBtn.style.display = hasSeasons ? "inline-flex" : "none";
    const sCfg = (this.currentShowSeasonList || []).find(
      (s) => (s.season_number || s.season || s) == sNum,
    );
    if (isMultiSeason) {
      this.setEpHeading(
        sCfg ? sCfg.name || `Season ${sNum}` : `Season ${sNum}`,
      );
    } else {
      this.setEpHeading("Episodes");
    }
    this.updateSeasonCardsHighlight();
    const isSpecialGroup = Boolean(sCfg && sCfg._isSpecialGroup);
    const isHybridSplit = Boolean(
      sCfg &&
      sCfg._tmdbSeason !== undefined &&
      (sCfg._epStart > 1 || sCfg._isHybridSplit),
    );
    const eps = isSpecialGroup
      ? this.resolveSpecialGroupEps(
          this.currentEpisodes,
          sCfg._specialEntries,
          sCfg.season_number,
        )
      : isHybridSplit
        ? this.currentEpisodes.filter(
            (ep) =>
              ep.episode_number >= (sCfg._epStart || 1) &&
              ep.episode_number <= (sCfg._epEnd || 99999),
          )
        : isCombinedAnime
          ? this.currentEpisodes.filter(
              (ep) =>
                this.resolveAnimeSequelEp(
                  ep.episode_number,
                  animeInfo.sequelChain,
                ).season === sNum,
            )
          : this.currentEpisodes;
    const totalPages = Math.ceil(eps.length / 50);
    const showInHist = this.getHistory().find(
      (x) => String(x.id) === curShowId,
    );
    const hi = this.pendingHighlightEpisode;
    const hiEp =
      hi &&
      String(hi.showId) === curShowId &&
      Number(hi.season) === sNum &&
      hi.episode
        ? Number(hi.episode)
        : null;
    let curPage = parseInt(page, 10);
    if (!curPage) {
      if (hiEp !== null) {
        const hiIdx = eps.findIndex((e) => Number(e.episode_number) === hiEp);
        if (hiIdx !== -1) curPage = Math.floor(hiIdx / 50) + 1;
      }
      if (!curPage) {
        if (
          showInHist &&
          (showInHist.last_season === sNum ||
            showInHist.last_hybrid_season === sNum ||
            (sCfg &&
              sCfg._tmdbSeason !== undefined &&
              showInHist.last_season === sCfg._tmdbSeason)) &&
          showInHist.last_episode
        ) {
          const epIdx = eps.findIndex(
            (e) => e.episode_number === showInHist.last_episode,
          );
          if (epIdx !== -1) curPage = Math.floor(epIdx / 50) + 1;
        }
      }
      if (!curPage) curPage = 1;
    }
    if (curPage < 1) curPage = 1;
    if (curPage > totalPages && totalPages > 0) curPage = totalPages;
    this.showEpPages[sKey] = curPage;
    this.$storeSet("showEpPages", this.showEpPages);
    const start = (curPage - 1) * 50;
    const pageEps = eps.slice(start, start + 50);
    const fallbackImg = this.currentShow.poster_path
      ? this.getImg(this.currentShow.poster_path, "poster")
      : "";
    const grid = this.$g("si-ep-grid");
    grid.innerHTML = pageEps
      .map((ep) => {
        const img = ep.still_path
          ? this.getImg(ep.still_path, "still")
          : fallbackImg;
        let date = "";
        if (ep.air_date) {
          const dObj = new Date(ep.air_date);
          if (!isNaN(dObj.getTime())) {
            const day = dObj.getUTCDate();
            const month = dObj.toLocaleString("en-US", {
              month: "short",
              timeZone: "UTC",
            });
            const year = dObj.getUTCFullYear();
            date = `${day} ${month} ${year}`;
          }
        }
        const epOmdbRating =
          this.currentOmdbEpisodes &&
          this.currentOmdbEpisodes[String(ep.episode_number)];
        const epRatingVal =
          epOmdbRating ||
          (ep.vote_average > 0 ? ep.vote_average.toFixed(1) : null);
        const isEpLowVote10 =
          (epRatingVal === "10.0" || epRatingVal === "10") &&
          (ep.vote_count === undefined ||
            ep.vote_count === null ||
            ep.vote_count < 50);
        const epHintBtnHtml = isEpLowVote10
          ? ` <button type="button" class="rating-hint-btn" onclick="event.stopPropagation();app.toggleVoteFluctuate(this,'ep-hint-${sNum}-${ep.episode_number}')">?</button>`
          : "";
        const baseMeta = [ep.runtime ? `${ep.runtime}m` : "", date].filter(
          Boolean,
        );
        const epSep = baseMeta.length > 0 ? " &bull; " : "";
        const ratingHtml = epRatingVal
          ? '<span class="ep-rating-sep">' +
            epSep +
            '</span><span class="ep-rating" style="display:inline-flex;align-items:center;gap:3px;color:#f5c518;">' +
            STAR_SVG(11, 11) +
            epRatingVal +
            epHintBtnHtml +
            "</span>"
          : "";
        const epFluctuateHtml = isEpLowVote10
          ? `<div id="ep-hint-${sNum}-${ep.episode_number}" class="ep-vote-fluctuate-msg">Based on very few user votes</div>`
          : "";
        const metaHtml =
          baseMeta.length > 0 || epRatingVal
            ? `<div class="ep-meta">${baseMeta.join(" &bull; ")}${ratingHtml}</div>${epFluctuateHtml}`
            : "";
        let epSeason =
          sCfg && sCfg._tmdbSeason !== undefined ? sCfg._tmdbSeason : sNum;
        let epNumber = isSpecialGroup ? ep._relEp || 1 : ep.episode_number;
        if (isCombinedAnime) {
          const res = this.resolveAnimeSequelEp(
            ep.episode_number,
            animeInfo.sequelChain,
          );
          epSeason = res.season;
          epNumber = res.ep;
        }
        const watchSeason =
          sCfg && sCfg._tmdbSeason !== undefined
            ? sCfg._tmdbSeason
            : isCombinedAnime
              ? validSeasons[0]?.season_number || 1
              : sNum;
        const epPrefix =
          isSpecialGroup || epSeason === 0
            ? `E${epNumber}`
            : `S${epSeason} E${epNumber}`;
        const isSpecialOrOva = Boolean(
          isSpecialGroup ||
          epSeason === 0 ||
          (sCfg &&
            (sCfg._isSpecialGroup ||
              sCfg._isSpecial ||
              sCfg.format === "SPECIAL" ||
              sCfg.format === "OVA")) ||
          (isAnimeShow &&
            (this.currentShow?.format === "OVA" ||
              this.currentShow?.format === "SPECIAL" ||
              this.currentShow?.type === "OVA" ||
              this.currentShow?.type === "Special" ||
              animeInfo?.animeFormat === "OVA" ||
              animeInfo?.animeFormat === "SPECIAL")),
        );
        const titleText = isSpecialOrOva
          ? ep.name || `Episode ${epNumber}`
          : `${epPrefix} - ${ep.name}`;
        const isLastPlayed = Boolean(
          showInHist &&
          Number(showInHist.last_season) === Number(watchSeason) &&
          Number(showInHist.last_episode) === Number(ep.episode_number) &&
          (showInHist.last_hybrid_season === undefined ||
            showInHist.last_hybrid_season === null ||
            Number(showInHist.last_hybrid_season) === Number(sNum)),
        );
        const epCls = "ep-card" + (isLastPlayed ? " resume-ep" : "");
        const castBtnHtml =
          '<button type="button" class="ep-cast-btn" title="Episode Cast" aria-label="Episode Cast" onclick="event.stopPropagation();app.openEpisodeCastModal(\'' +
          this.currentShow.id +
          "'," +
          watchSeason +
          "," +
          ep.episode_number +
          ',this)">' +
          PICTURE_SVG +
          "</button>";
        return (
          '<div class="' +
          epCls +
          '" data-ep-num="' +
          ep.episode_number +
          '" onclick="app.openWatch(\'' +
          this.currentShow.id +
          "','tv'," +
          watchSeason +
          "," +
          ep.episode_number +
          ",true,false," +
          sNum +
          ')"><img src="' +
          img +
          '" class="ep-img" loading="lazy"><div class="ep-info"><div class="ep-title-row"><div class="ep-title">' +
          titleText +
          "</div>" +
          castBtnHtml +
          "</div>" +
          metaHtml +
          '<div class="ep-desc">' +
          (ep.overview || "") +
          "</div></div></div>"
        );
      })
      .join("");
    const pag = this.$g("si-ep-pagination");
    const epSec = this.$g("si-episodes-section");
    if (epSec && epSec.style.minHeight) {
      this.animateHeight(epSec, () => {
        epSec.style.minHeight = "";
      });
    }
    if (!pag || totalPages <= 1) {
      if (pag) {
        pag.innerHTML = "";
        pag.style.display = "none";
      }
      this.applySeasonViewMode();
      return;
    }
    pag.style.display = "flex";
    const mkPgBtn = (lbl, tp, dis, act) =>
      '<button class="ep-page-btn' +
      (act ? " active" : "") +
      '"' +
      (dis ? " disabled" : "") +
      (dis || act
        ? ""
        : ' onclick="app.renderEpisodePage(' + sNum + "," + tp + ',true)"') +
      ">" +
      lbl +
      "</button>";
    const btns = [mkPgBtn("&lt;", curPage - 1, curPage <= 1, false)];
    for (let p = 1; p <= totalPages; p++)
      btns.push(mkPgBtn(p, p, false, p === curPage));
    btns.push(mkPgBtn("&gt;", curPage + 1, curPage >= totalPages, false));
    pag.innerHTML = btns.join("");
    if (scrollUp) {
      const sec = this.$g("si-episodes-section");
      if (sec)
        sec.scrollIntoView({
          behavior: "smooth",
        });
    }
    this.applySeasonViewMode();
  },
  clearWatchRetry: function () {
    this._clearRetryTimers("_watchRetryTimer", "_watchRetryCountdownInterval");
  },
  setPlayerLoader: function (show, msg = "", autoHideMs = 0) {
    if (this._playerLoaderSafetyTimer) {
      clearTimeout(this._playerLoaderSafetyTimer);
      this._playerLoaderSafetyTimer = null;
    }
    const loader = this.$g("w-player-loader");
    const msgEl = this.$g("w-player-loader-msg");
    const container = document.querySelector(".iframe-container");
    if (container) container.classList.toggle("is-loading", Boolean(show));
    if (loader) loader.style.display = show ? "flex" : "none";
    if (msgEl) {
      if (show && msg) {
        msgEl.textContent = msg;
        msgEl.style.display = "block";
      } else {
        msgEl.textContent = "";
        msgEl.style.display = "none";
      }
    }
    if (show && autoHideMs > 0) {
      const tok = this._iframeLoadTok;
      this._playerLoaderSafetyTimer = setTimeout(() => {
        if (tok === this._iframeLoadTok) this.setPlayerLoader(false);
      }, autoHideMs);
    }
  },
  _scheduleWatchRetry: function (
    reqId,
    id,
    type,
    season,
    episode,
    targetHybridSeason,
  ) {
    this._watchFailCount = (this._watchFailCount || 0) + 1;
    const waitMs = Math.min(8, this._watchFailCount * 2) * 1000;
    this.hidePageReloadOverlay();
    this._scheduleAutoRetry(
      "_watchRetryTimer",
      "_watchRetryCountdownInterval",
      waitMs,
      "Slow connection, retrying in ",
      () => reqId === this.watchReqId && this.currentView === "watch",
      (msg) => {
        this.setPlayerLoader(true, msg);
      },
      () => {
        this.setPlayerLoader(true, "");
        this.openWatch(
          id,
          type,
          season,
          episode,
          false,
          true,
          targetHybridSeason,
        );
      },
    );
  },
  async openWatch(
    id,
    type,
    season,
    episode,
    pushState = true,
    replaceState = false,
    targetHybridSeason = null,
  ) {
    this.clearWatchRetry();
    const _pS = parseInt(season, 10);
    const _pE = parseInt(episode, 10);
    const sInit = isNaN(_pS) ? 1 : _pS;
    const eInit = isNaN(_pE) ? 1 : _pE;
    const reqKey =
      String(type || "") +
      "_" +
      String(id || "") +
      "_" +
      String(sInit) +
      "_" +
      String(eInit);
    if (this._watchRetryTargetKey !== reqKey) {
      this._watchRetryTargetKey = reqKey;
      this._watchFailCount = 0;
    }
    const currentWatchReqId = (this.watchReqId = (this.watchReqId || 0) + 1);
    const isWatchStale = () =>
      currentWatchReqId !== this.watchReqId || this.currentView !== "watch";
    this._lastWatchOpenTime = Date.now();
    this.blockWatchOnBack = false;
    this.setActiveView("watch", null);
    window.scrollTo(0, 0);
    this.currentView = "watch";
    this.updateBackBtn("watch");
    if (this.closeWatchDrawer) this.closeWatchDrawer();
    const srvInit = this.$g("w-server-panel");
    if (srvInit) srvInit.classList.remove("active");
    const gBtnInit = this.$g("w-gear-btn");
    if (gBtnInit) gBtnInit.classList.remove("drawer-active");
    this._watchBrowseSeason = null;
    const initUrl =
      type === "tv"
        ? `?view=watch&type=${type}&id=${this.encodeUrlId(id)}&s=${sInit}&e=${eInit}`
        : `?view=watch&type=${type}&id=${this.encodeUrlId(id)}`;
    this.syncHistoryUrl(
      { view: "watch", id, type, season: sInit, episode: eInit },
      document.title,
      initUrl,
      pushState,
      replaceState,
    );
    this.setPlayerLoader(true, "");
    const curIframe = this.$g("main-iframe");
    const isSameShowEp = Boolean(
      this.watchState &&
      String(this.watchState.id) === String(id) &&
      this.watchState.type === type &&
      Number(this.watchState.season) === sInit &&
      Number(this.watchState.episode) === eInit,
    );
    const isNewShow =
      !this.watchState ||
      String(this.watchState.id) !== String(id) ||
      this.watchState.type !== type;
    if (
      curIframe &&
      !isSameShowEp &&
      curIframe.src &&
      curIframe.src !== "about:blank"
    ) {
      this._iframeLoadTok = (this._iframeLoadTok || 0) + 1;
      try {
        curIframe.contentWindow.location.replace("about:blank");
      } catch (e) {
        curIframe.src = "about:blank";
      }
    }
    const wtEl = this.$g("w-title");
    const infoBarEl = this.$g("w-info-bar");
    if (!isSameShowEp && infoBarEl) {
      infoBarEl.innerHTML = "";
      infoBarEl.className = "watch-info-bar";
    }
    if (isNewShow) {
      if (wtEl) {
        wtEl.innerHTML = "";
        wtEl.classList.remove("is-long", "is-extra-long");
      }
      const sSelClr = this.$g("w-season-sel");
      const epSelClr = this.$g("w-ep-sel");
      if (sSelClr) sSelClr.innerHTML = "";
      if (epSelClr) epSelClr.innerHTML = "";
      this._watchEpList = [];
      this._watchCurrentEp = null;
    }
    const histMatch =
      this.getHistory().find((x) => x && String(x.id) === String(id)) || null;
    const quickShow =
      this.currentShow && String(this.currentShow.id) === String(id)
        ? this.currentShow
        : (this.cardItemCache && this.cardItemCache[String(id)]) ||
          histMatch ||
          null;
    const quickTitle = quickShow ? quickShow.title || quickShow.name || "" : "";
    if (Date.now() - (this.lastAutoNextTime || 0) > 4000) {
      this.autoNextTriggered = false;
    }
    this.watchState.id = id;
    this.watchState.type = type;
    this.watchState.season = sInit;
    this.watchState.episode = eInit;
    season = sInit;
    episode = eInit;
    this.watchState.targetSeason = null;
    this.watchState.dispSeason = null;
    this.watchState.dispEp = null;
    if (targetHybridSeason !== null && targetHybridSeason !== undefined) {
      this.showSeasons[id] = parseInt(targetHybridSeason, 10);
      this.$storeSet("showSeasons", this.showSeasons);
    } else if (type === "tv" && !isNaN(sInit)) {
      this.showSeasons[id] = sInit;
      this.$storeSet("showSeasons", this.showSeasons);
    }
    if (typeof id === "string" && id.startsWith("tt")) {
      this.watchState.imdbId = id;
    } else if (
      this.currentShow &&
      String(this.currentShow.id) === String(id) &&
      (this.currentShow.imdb_id || this.currentShow.external_ids?.imdb_id)
    ) {
      this.watchState.imdbId =
        this.currentShow.imdb_id || this.currentShow.external_ids?.imdb_id;
    } else {
      this.watchState.imdbId = null;
    }
    let prefetchedSeasonData = null;
    let prefetchedAnimeInfo = null;
    let needAnimePromise = null;
    const isAniIdStr = typeof id === "string" && id.startsWith("ani_");
    const isImdbIdStr = typeof id === "string" && id.startsWith("tt");
    if (!this.currentShow || String(this.currentShow.id) !== String(id)) {
      if (isAniIdStr) {
        const cachedAniShow = this.getShowDetailsCache
          ? this.getShowDetailsCache(`${type}_${id}`) ||
            this.getShowDetailsCache(id)
          : null;
        const fallbackAniData =
          cachedAniShow?.data ||
          (quickShow && quickShow.id ? Object.assign({}, quickShow) : null);
        if (fallbackAniData) {
          this.currentShow = fallbackAniData;
          this.currentShow.media_type = type;
        } else {
          this.currentShow = {
            id,
            media_type: type,
            title: quickTitle || "",
            name: quickTitle || "",
            is_anilist: true,
            isAnime: true,
          };
        }
        this.watchState.aniId =
          this.currentShow.ani_id || parseInt(id.replace("ani_", ""), 10);
        this.watchState.malId =
          this.currentShow.mal_id || this.watchState.aniId;
        this.watchState.isAnime = true;
      } else if (isImdbIdStr) {
        const cachedTt = this.getShowDetailsCache
          ? this.getShowDetailsCache(`${type}_${id}`) ||
            this.getShowDetailsCache(id)
          : null;
        let ttData =
          cachedTt?.data && !cachedTt.data._apiError ? cachedTt.data : null;
        if (!ttData) {
          const fItem = await this._findTmdbByImdb(id);
          if (isWatchStale()) return;
          if (fItem && fItem.id && !fItem._apiError) {
            const fType = fItem.title ? "movie" : "tv";
            const det = await this.api(`/${fType}/${fItem.id}`, {
              append_to_response:
                "external_ids,alternative_titles,images,credits,release_dates,content_ratings",
              include_image_language: "en,null",
            });
            if (isWatchStale()) return;
            if (det && det.id && !det._apiError) ttData = det;
          } else if (fItem && fItem._apiError) {
            this._scheduleWatchRetry(
              currentWatchReqId,
              id,
              type,
              season,
              episode,
              targetHybridSeason,
            );
            return;
          } else {
            const fbs = await this.fetchExternalFallbacks(id, true, true);
            if (isWatchStale()) return;
            if (fbs && fbs.length > 0) ttData = fbs[0];
          }
        }
        if (!ttData || !ttData.id || ttData._apiError) {
          this._scheduleWatchRetry(
            currentWatchReqId,
            id,
            type,
            season,
            episode,
            targetHybridSeason,
          );
          return;
        }
        this.currentShow = ttData;
        this.currentShow.media_type = type;
        this.currentShow.country = this.getCountryCode(ttData);
        if (ttData.external_ids && ttData.external_ids.imdb_id)
          this.watchState.imdbId = ttData.external_ids.imdb_id;
      } else {
        const cachedShow = this.getShowDetailsCache
          ? this.getShowDetailsCache(`${type}_${id}`) ||
            this.getShowDetailsCache(id)
          : null;
        let data =
          cachedShow?.data && cachedShow.data.id && !cachedShow.data._apiError
            ? cachedShow.data
            : null;
        if (!data) {
          const showPromise = this.api(`/${type}/${id}`, {
            append_to_response:
              "external_ids,alternative_titles,images,credits,release_dates,content_ratings",
            include_image_language: "en,null",
          });
          const epPromise =
            type === "tv" ? this.fetchSeasonEpisodes(id, season) : null;
          const results = epPromise
            ? await Promise.all([showPromise, epPromise])
            : [await showPromise, null];
          if (isWatchStale()) return;
          data = results[0];
          prefetchedSeasonData = results[1];
        } else if (type === "tv") {
          const epPromise = this.fetchSeasonEpisodes(id, season);
          const isLikelyAni = Boolean(
            this.isAnimeItem(data) && !data.is_anilist,
          );
          if (isLikelyAni) {
            needAnimePromise = this.fetchAnimeInfo(data, season);
            const pair = await Promise.all([epPromise, needAnimePromise]);
            if (isWatchStale()) return;
            prefetchedSeasonData = pair[0];
            prefetchedAnimeInfo = pair[1];
          } else {
            prefetchedSeasonData = await epPromise;
            if (isWatchStale()) return;
          }
        }
        if (!data || !data.id || data._apiError) {
          this._scheduleWatchRetry(
            currentWatchReqId,
            id,
            type,
            season,
            episode,
            targetHybridSeason,
          );
          return;
        }
        this.currentShow = data;
        this.currentShow.media_type = type;
        this.currentShow.country = this.getCountryCode(data);
        if (data.external_ids && data.external_ids.imdb_id)
          this.watchState.imdbId = data.external_ids.imdb_id;
      }
    }
    if (
      !this.currentShow ||
      (!this.currentShow.id && !isAniIdStr) ||
      this.currentShow._apiError
    ) {
      this._scheduleWatchRetry(
        currentWatchReqId,
        id,
        type,
        season,
        episode,
        targetHybridSeason,
      );
      return;
    }
    const isAnime = Boolean(isAniIdStr || this.isAnimeItem(this.currentShow));
    this.currentShow.isAnime = isAnime;
    this.watchState.isAnime = isAnime;
    if (isAnime) {
      const curVariant =
        this.$storeGet("preferredAnimeVariant", "sub") || "sub";
      const curPrefPlayer =
        this.$storeGet(
          curVariant === "dub"
            ? "preferredAnimeDubPlayer"
            : "preferredAnimePlayer",
          "1",
        ) || "1";
      if (this.currentShow?.is_anilist || isAniIdStr) {
        this.watchState.aniId =
          this.currentShow?.ani_id ||
          parseInt(String(id).replace("ani_", ""), 10);
        this.watchState.malId =
          this.currentShow?.mal_id || this.watchState.aniId;
        this.watchState.animeFormat = type === "movie" ? "MOVIE" : "TV";
        this.watchState.animeEp = type === "tv" ? parseInt(episode) : 1;
        this.updatePlayerDropdown(curVariant, curPrefPlayer);
      } else {
        const parsedS = parseInt(season, 10);
        const sNum = type === "tv" ? (isNaN(parsedS) ? 1 : parsedS) : 1;
        let info = prefetchedAnimeInfo;
        if (!info && !needAnimePromise) {
          if (type === "tv" && !prefetchedSeasonData) {
            const pair = await Promise.all([
              this.fetchAnimeInfo(this.currentShow, sNum),
              this.fetchSeasonEpisodes(id, season),
            ]);
            if (isWatchStale()) return;
            info = pair[0];
            prefetchedSeasonData = pair[1];
          } else {
            info = await this.fetchAnimeInfo(this.currentShow, sNum);
            if (isWatchStale()) return;
          }
        }
        if (info) {
          let targetAniId = info.aniId;
          let targetMalId = info.malId;
          let targetFormat = info.animeFormat;
          const parsedEp = parseInt(episode, 10);
          let targetEp = isNaN(parsedEp) ? 1 : parsedEp;
          let targetSeason = sNum;
          const validWatchSeasons = (this.currentShow?.seasons || []).filter(
            (s) => this.isSeasonAired(s),
          );
          const isCombinedWatch = Boolean(
            validWatchSeasons.length <= 1 &&
            info.sequelChain &&
            info.sequelChain.length > 1,
          );
          if (type === "tv" && isCombinedWatch) {
            const res = this.resolveAnimeSequelEp(episode, info.sequelChain);
            if (res.entry) {
              targetAniId = res.entry.id;
              targetMalId = res.entry.idMal || res.entry.id;
              targetFormat = res.entry.format || targetFormat;
              targetEp = res.rem;
              targetSeason = res.season;
              this.watchState.dispSeason = res.season;
              this.watchState.dispEp = res.ep;
            }
          }
          this.watchState.targetSeason = targetSeason;
          this.watchState.aniId = targetAniId;
          this.watchState.malId = targetMalId;
          this.watchState.animeFormat = targetFormat;
          this.watchState.animeEp = targetEp;
        } else {
          const fallbackAni =
            (this.animeCache &&
              (this.animeCache[`${this.currentShow.id}_s${sNum}`] ||
                this.animeCache[String(this.currentShow.id)])) ||
            null;
          const srcAni =
            fallbackAni && (fallbackAni.aniId || fallbackAni.malId)
              ? fallbackAni
              : this.currentShow.ani_id || this.currentShow.mal_id
                ? {
                    aniId: this.currentShow.ani_id,
                    malId: this.currentShow.mal_id,
                    animeFormat: null,
                  }
                : null;
          if (srcAni) {
            Object.assign(this.watchState, {
              aniId: srcAni.aniId || srcAni.malId,
              malId: srcAni.malId || srcAni.aniId,
              animeFormat: srcAni.animeFormat || null,
              animeEp: parseInt(episode, 10) || 1,
            });
          } else {
            this._scheduleWatchRetry(
              currentWatchReqId,
              id,
              type,
              season,
              episode,
              targetHybridSeason,
            );
            return;
          }
        }
        if (type === "movie") this.watchState.animeFormat = "MOVIE";
        this.updatePlayerDropdown(curVariant, curPrefPlayer);
      }
    } else {
      Object.assign(this.watchState, {
        aniId: null,
        malId: null,
        animeFormat: null,
        animeEp: null,
      });
      const pNum = this.$storeGet("preferredPlayer", "1") || "1";
      this.updatePlayerDropdown("embed", pNum);
    }
    const title =
      this.currentShow.title || this.currentShow.name || quickTitle || "";
    if (!title) {
      this._scheduleWatchRetry(
        currentWatchReqId,
        id,
        type,
        season,
        episode,
        targetHybridSeason,
      );
      return;
    }
    let headerText = title;
    if (type === "tv") {
      const sData =
        prefetchedSeasonData || (await this.fetchSeasonEpisodes(id, season));
      if (isWatchStale()) return;
      if (!sData || sData._apiError) {
        this._scheduleWatchRetry(
          currentWatchReqId,
          id,
          type,
          season,
          episode,
          targetHybridSeason,
        );
        return;
      }
      this._watchFailCount = 0;
      this.saveHistory(
        this.toCardSummary(this.currentShow, type),
        parseInt(season),
        parseInt(episode),
        null,
        false,
        targetHybridSeason ? parseInt(targetHybridSeason, 10) : null,
      );
      const epNums = (sData.episodes || []).map((e) => e.episode_number);
      this.watchState.seasonEpList = epNums;
      this.watchState.epCount =
        epNums.length > 0 ? epNums[epNums.length - 1] : 0;
      const isSynthesizedEp = this.watchState.episode >= 9000;
      if (
        epNums.length > 0 &&
        !epNums.includes(this.watchState.episode) &&
        !isSynthesizedEp
      ) {
        this.watchState.episode = epNums[0];
        episode = epNums[0];
      }
      const validWatchSeasons = (this.currentShow?.seasons || []).filter((s) =>
        this.isSeasonAired(s),
      );
      if (
        this.watchState.isAnime &&
        !this.currentShow?.is_anilist &&
        !String(id).startsWith("ani_")
      ) {
        const sInfo =
          this.animeCache &&
          (this.animeCache[`${this.currentShow.id}_s${season}`] ||
            this.animeCache[String(this.currentShow.id)]);
        const isCombinedWatch = Boolean(
          validWatchSeasons.length <= 1 &&
          sInfo?.sequelChain &&
          sInfo.sequelChain.length > 1,
        );
        if (!isCombinedWatch) {
          const hasPrologue =
            sData.episodes &&
            sData.episodes.length > 0 &&
            (sData.episodes[0].episode_number === 0 ||
              /^(?:episode\s*0|ep\.?\s*0|prologue)\b/i.test(
                sData.episodes[0].name || "",
              ));
          const isFirstEpPrologue =
            hasPrologue &&
            this.watchState.episode === sData.episodes[0].episode_number;
          if (isFirstEpPrologue) {
            const specNode = (sInfo?.relations?.edges || []).find(
              (e) =>
                (e.relationType === "PREQUEL" ||
                  e.relationType === "SIDE_STORY" ||
                  e.relationType === "SPECIAL") &&
                (e.node?.format === "SPECIAL" || e.node?.format === "OVA") &&
                e.node?.episodes === 1,
            )?.node;
            if (specNode) {
              this.watchState.aniId = specNode.id;
              this.watchState.malId = specNode.idMal || specNode.id;
              this.watchState.animeFormat = specNode.format || "SPECIAL";
              this.watchState.animeEp = 1;
            } else {
              this.watchState.animeEp = 1;
            }
          } else {
            let baseRel =
              epNums.length > 0 && epNums[0] > 1
                ? this.watchState.episode - epNums[0] + 1
                : this.watchState.episode;
            if (
              hasPrologue &&
              epNums.length > 1 &&
              this.watchState.episode > sData.episodes[0].episode_number
            ) {
              baseRel = Math.max(1, baseRel - 1);
            }
            let finalEp = baseRel + (sInfo?.epOffset || 0);
            if (
              sInfo?.sequelChain &&
              sInfo.sequelChain.length > 1 &&
              (sInfo.epOffset || 0) === 0
            ) {
              let accum = 0;
              for (const cour of sInfo.sequelChain) {
                const cLimit = cour.episodes || 0;
                if (cLimit && baseRel - accum > cLimit) {
                  accum += cLimit;
                } else {
                  this.watchState.aniId = cour.id;
                  this.watchState.malId = cour.idMal || cour.id;
                  this.watchState.animeFormat =
                    cour.format || this.watchState.animeFormat;
                  finalEp = baseRel - accum;
                  break;
                }
              }
            }
            this.watchState.animeEp = finalEp;
          }
        }
      }
      const epObj = sData.episodes
        ? sData.episodes.find(
            (e) => e.episode_number === this.watchState.episode,
          )
        : null;
      const rawEpName = this._cleanEpName(epObj?.name);
      const isCombinedWatch = Boolean(
        this.watchState.isAnime &&
        validWatchSeasons.length <= 1 &&
        this.watchState.targetSeason,
      );
      const curShowId = String(
        this.currentShow?.id || this.watchState?.id || "",
      );
      const animeInfo = this.getShowAnimeInfo(
        curShowId,
        season > 0 ? season : 1,
      );
      const hybridList = this._getWatchHybridList(validWatchSeasons, animeInfo);
      let activeSpecialEp = null;
      const activeHybrid = hybridList
        ? hybridList.find((h) => {
            if (h._tmdbSeason !== this.watchState.season) return false;
            if (h._isSpecialGroup) {
              const rememberedS = targetHybridSeason
                ? parseInt(targetHybridSeason, 10)
                : parseInt(this.showSeasons[id], 10);
              if (
                rememberedS &&
                h.season_number !== rememberedS &&
                hybridList.some(
                  (o) => o._isSpecialGroup && o.season_number === rememberedS,
                )
              ) {
                return false;
              }
              const specEps = this.resolveSpecialGroupEps(
                sData.episodes,
                h._specialEntries,
                h.season_number,
              );
              const exactHit = specEps.find(
                (se) =>
                  se.episode_number === this.watchState.episode ||
                  se._relEp === this.watchState.episode ||
                  se._aniEp === this.watchState.episode,
              );
              const targetIdx =
                this.watchState.episode > 0 &&
                this.watchState.episode <= specEps.length
                  ? this.watchState.episode - 1
                  : 0;
              const hit =
                exactHit ||
                (rememberedS === h.season_number ||
                !hybridList.some((o) => o._isSpecialGroup && o !== h)
                  ? specEps[targetIdx] || specEps[0]
                  : null);
              if (hit) {
                activeSpecialEp = hit;
                this.watchState.episode = hit.episode_number;
                episode = hit.episode_number;
                return true;
              }
              return false;
            }
            return (
              this.watchState.episode >= (h._epStart || 1) &&
              this.watchState.episode <= (h._epEnd || 99999)
            );
          })
        : null;
      if (activeSpecialEp && activeSpecialEp._aniEntry) {
        let chosenEntry = activeSpecialEp._aniEntry;
        let chosenEp = activeSpecialEp._aniEp || activeSpecialEp._relEp || 1;
        const parentEntry =
          activeHybrid &&
          Array.isArray(activeHybrid._specialEntries) &&
          activeHybrid._specialEntries[0]
            ? activeHybrid._specialEntries[0]
            : activeHybrid?._aniEntry || chosenEntry;
        const parentMalId =
          parentEntry &&
          parentEntry.idMal &&
          parentEntry.idMal !== parentEntry.id
            ? parentEntry.idMal
            : parentEntry?.idMal || null;
        const hasExplicit = Boolean(
          chosenEntry.hasExplicitMal ||
          (chosenEntry.idMal && chosenEntry.idMal !== chosenEntry.id),
        );
        let finalMalId = hasExplicit
          ? chosenEntry.idMal
          : parentMalId || chosenEntry.idMal || chosenEntry.id;
        let finalAnimeEp = chosenEp;
        if (!hasExplicit && parentMalId && (activeSpecialEp._relEp || 1) > 1) {
          finalAnimeEp = activeSpecialEp._relEp || chosenEp;
        }
        this.watchState.aniId = chosenEntry.id;
        this.watchState.malId = finalMalId;
        this.watchState.animeFormat = chosenEntry.format || "SPECIAL";
        this.watchState.animeEp = finalAnimeEp;
      } else if (activeHybrid && activeHybrid._aniEntry) {
        this.watchState.aniId = activeHybrid._aniEntry.id;
        this.watchState.malId =
          activeHybrid._aniEntry.idMal || activeHybrid._aniEntry.id;
        this.watchState.animeFormat =
          activeHybrid._aniEntry.format || this.watchState.animeFormat;
        this.watchState.animeEp = activeHybrid._isSpecialGroup
          ? Math.max(
              1,
              this.watchState.episode > 9000
                ? this.watchState.episode % 10
                : this.watchState.episode,
            )
          : this.watchState.episode -
            (activeHybrid._epStart || 1) +
            1 +
            (activeHybrid._aniEpOffset || 0);
      }
      const cardSNum = activeHybrid
        ? activeHybrid.season_number
        : isCombinedWatch
          ? this.watchState.dispSeason || this.watchState.targetSeason
          : season;
      const dispSeason =
        activeHybrid && activeHybrid._tmdbSeason !== undefined
          ? activeHybrid._tmdbSeason
          : isCombinedWatch
            ? this.watchState.dispSeason || this.watchState.targetSeason
            : season;
      const dispEp = activeSpecialEp
        ? activeSpecialEp._relEp || 1
        : isCombinedWatch
          ? this.watchState.dispEp !== undefined &&
            this.watchState.dispEp !== null
            ? this.watchState.dispEp
            : episode
          : episode;
      if (activeHybrid || isCombinedWatch) {
        this.showSeasons[id] = cardSNum;
        this.$storeSet("showSeasons", this.showSeasons);
      }
      const sPad = String(dispSeason).padStart(2, "0");
      const ePad = String(dispEp).padStart(2, "0");
      var watchEpPrefix = "";
      const isSpecialWatch = Boolean(
        activeSpecialEp ||
        (activeHybrid && activeHybrid._isSpecialGroup) ||
        dispSeason === 0 ||
        (this.watchState.isAnime &&
          (this.currentShow?.format === "OVA" ||
            this.currentShow?.format === "SPECIAL" ||
            this.currentShow?.type === "OVA" ||
            this.currentShow?.type === "Special" ||
            this.watchState.animeFormat === "OVA" ||
            this.watchState.animeFormat === "SPECIAL" ||
            animeInfo?.animeFormat === "OVA" ||
            animeInfo?.animeFormat === "SPECIAL")),
      );
      const isStandaloneAniWatch = Boolean(
        String(id || "").startsWith("ani_") ||
        this.currentShow?.is_anilist ||
        this.currentShow?._noTmdb,
      );
      this.watchState.isParentSpecial = Boolean(
        !isStandaloneAniWatch &&
        (activeSpecialEp ||
          (activeHybrid && activeHybrid._isSpecialGroup) ||
          Number(dispSeason) === 0),
      );
      this.watchState.specialSeasonName =
        activeHybrid && activeHybrid.name
          ? activeHybrid.name
          : (this.currentShow?.seasons || []).find(
              (s) => Number(s.season_number) === Number(dispSeason),
            )?.name || "Specials";
      this.watchState.seasonCardName =
        activeHybrid && activeHybrid.name && activeHybrid.name.trim()
          ? activeHybrid.name.trim()
          : (
              (this.currentShow?.seasons || []).find(
                (s) => Number(s.season_number) === Number(dispSeason),
              )?.name || ""
            ).trim() || "Season " + dispSeason;
      let cleanEpName = null;
      if (isSpecialWatch) {
        const specEpName = this._cleanEpName(activeSpecialEp?.name);
        cleanEpName = specEpName || rawEpName || `Episode ${dispEp}`;
        const normTitle = (title || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const normClean = cleanEpName.toLowerCase().replace(/[^a-z0-9]/g, "");
        const alreadyHasTitle = normTitle && normClean.startsWith(normTitle);
        headerText = alreadyHasTitle
          ? cleanEpName
          : `${title} - ${cleanEpName}`;
      } else {
        watchEpPrefix = `S${sPad}E${ePad}`;
        headerText = rawEpName
          ? `${title} ${watchEpPrefix} ${rawEpName}`
          : `${title} ${watchEpPrefix}`;
      }
      const hybridS =
        cardSNum !== undefined && cardSNum !== null
          ? cardSNum
          : targetHybridSeason
            ? parseInt(targetHybridSeason, 10)
            : null;
      this._updateWatchHist(
        id,
        this.watchState.season,
        this.watchState.episode,
        dispSeason,
        dispEp,
        isSpecialWatch,
        isSpecialWatch ? cleanEpName : rawEpName,
        hybridS,
      );
      const sSel = this.$g("w-season-sel");
      const seasons = validWatchSeasons;
      const cSeasons =
        isCombinedWatch && animeInfo?.sequelChain
          ? [...new Set(animeInfo.sequelChain.map((s) => s.season || 1))]
          : [];
      if (activeHybrid && hybridList) {
        sSel.innerHTML = hybridList
          .map((h) => {
            const sel = h.season_number === cardSNum ? " selected" : "";
            const lbl = h.name || "Season " + h.season_number;
            return (
              '<option value="hyb_' +
              h.season_number +
              '"' +
              sel +
              ">" +
              lbl +
              "</option>"
            );
          })
          .join("");
      } else if (isCombinedWatch && cSeasons.length > 1) {
        sSel.innerHTML = cSeasons
          .map((cs) => {
            const sel = cs === dispSeason ? " selected" : "";
            return (
              '<option value="virt_' +
              cs +
              '"' +
              sel +
              ">Season " +
              cs +
              "</option>"
            );
          })
          .join("");
      } else {
        const allSeasons =
          this.watchState.season === 0 &&
          this.currentShow?.seasons?.some((s) => s.season_number === 0) &&
          !seasons.some((s) => s.season_number === 0)
            ? [
                this.currentShow.seasons.find((s) => s.season_number === 0),
                ...seasons,
              ]
            : seasons;
        sSel.innerHTML = allSeasons
          .map((s) => {
            const sel =
              s.season_number === this.watchState.season ? " selected" : "";
            const lbl =
              (s.name && s.name.trim()) || "Season " + s.season_number;
            return (
              '<option value="' +
              s.season_number +
              '"' +
              sel +
              ">" +
              lbl +
              "</option>"
            );
          })
          .join("");
      }
      const epSel = this.$g("w-ep-sel");
      if (sData.episodes) {
        const epsList =
          activeHybrid && activeHybrid._isSpecialGroup
            ? this.resolveSpecialGroupEps(
                sData.episodes,
                activeHybrid._specialEntries,
                activeHybrid.season_number,
              )
            : activeHybrid
              ? sData.episodes.filter(
                  (e) =>
                    e.episode_number >= (activeHybrid._epStart || 1) &&
                    e.episode_number <= (activeHybrid._epEnd || 99999),
                )
              : isCombinedWatch && cSeasons.length > 1
                ? sData.episodes.filter(
                    (e) =>
                      this.resolveAnimeSequelEp(
                        e.episode_number,
                        animeInfo.sequelChain,
                      ).season === dispSeason,
                  )
                : sData.episodes;
        if (epsList && epsList.length > 0) {
          this.watchState.seasonEpList = epsList.map((e) => e.episode_number);
          this.watchState.epCount =
            this.watchState.seasonEpList[
              this.watchState.seasonEpList.length - 1
            ];
          this._watchEpList = epsList;
          this._watchCurrentEp =
            epsList.find((e) => e.episode_number === this.watchState.episode) ||
            epsList[0] ||
            null;
        } else {
          this._watchEpList = [];
          this._watchCurrentEp = null;
        }
        epSel.innerHTML = epsList
          .map((e) => {
            const epN =
              activeHybrid && activeHybrid._isSpecialGroup
                ? e._relEp || 1
                : isCombinedWatch && cSeasons.length > 1
                  ? this.resolveAnimeSequelEp(
                      e.episode_number,
                      animeInfo.sequelChain,
                    ).ep
                  : e.episode_number;
            const cleanE = this._cleanEpName(e.name);
            const optLabel =
              isSpecialWatch && cleanE
                ? cleanE
                : "Episode " + epN + (cleanE ? " - " + cleanE : "");
            const sel =
              e.episode_number === this.watchState.episode ? " selected" : "";
            return (
              '<option value="' +
              e.episode_number +
              '"' +
              sel +
              ">" +
              optLabel +
              "</option>"
            );
          })
          .join("");
      }
      this.$g("w-menu-btn").style.display = "inline-flex";
      this.$g("w-prev-btn").style.display = "inline-flex";
      this.$g("w-next-btn").style.display = "inline-flex";
      const maxSeason = this._syncWatchEpNav(
        this.watchState.season,
        this.watchState.episode,
        seasons,
      );
      if (
        this.watchState.episode >= this.watchState.epCount &&
        this.watchState.season < maxSeason
      ) {
        const nextS = this.watchState.season + 1;
        const prefetchNextSeason = () => {
          if (this.currentView === "watch" && this.watchState.id === id) {
            this.fetchSeasonEpisodes(id, nextS).catch(() => {});
          }
        };
        if (typeof window.requestIdleCallback === "function") {
          window.requestIdleCallback(prefetchNextSeason, { timeout: 3000 });
        } else {
          setTimeout(prefetchNextSeason, 1500);
        }
      }
    } else {
      this._watchFailCount = 0;
      this.saveHistory(
        this.toCardSummary(this.currentShow, type),
        null,
        null,
        null,
        false,
        null,
      );
      const mYear = this.getItemYear(this.currentShow);
      headerText = mYear ? `${title} (${mYear})` : title;
      ["w-menu-btn", "w-prev-btn", "w-next-btn"].forEach((k) => {
        const el = this.$g(k);
        if (el) el.style.display = "none";
      });
      const cBtn = this.$g("w-cast-btn");
      if (cBtn) cBtn.style.display = "";
      this._watchEpList = [];
      this._watchCurrentEp = null;
    }
    if (type === "tv" || type === "series" || type === "show") {
      const cBtn = this.$g("w-cast-btn");
      if (cBtn) cBtn.style.display = "none";
      const mBtn = this.$g("w-menu-btn");
      if (mBtn) mBtn.style.display = "";
    }
    const autoNextRow = this.$g("w-auto-next-row");
    if (autoNextRow)
      autoNextRow.style.display =
        type === "tv" || type === "series" || type === "show" ? "flex" : "none";
    const autoNextChk = this.$g("w-auto-next-toggle");
    if (autoNextChk) autoNextChk.checked = this.autoNextEnabled !== false;
    this.renderWatchLogoOrTitle(this.currentShow, type, id, title);
    this.renderWatchInfoBar(
      this.currentShow,
      type,
      this.watchState.season,
      this.watchState.episode,
      this._watchCurrentEp,
    );
    if (isWatchStale()) return;
    document.title = headerText;
    const url =
      type === "tv"
        ? `?view=watch&type=${type}&id=${this.encodeUrlId(id)}&s=${season}&e=${episode}`
        : `?view=watch&type=${type}&id=${this.encodeUrlId(id)}`;
    this.syncHistoryUrl(
      { view: "watch", id, type, season, episode },
      headerText,
      url,
      false,
      true,
    );
    setTimeout(() => {
      if (isWatchStale()) return;
      this.updateIframeSrc();
    }, 50);
    this.hidePageReloadOverlay();
  },
  _cleanEpName: function (n) {
    const s = (n || "").trim();
    return s && s.toLowerCase() !== "unknown episode" ? s : "";
  },
  _syncWatchEpNav: function (sNum, eNum, seasons) {
    const maxS =
      seasons.length > 0
        ? Math.max(...seasons.map((s) => s.season_number))
        : sNum;
    const pBtn = this.$g("w-prev-btn");
    const nBtn = this.$g("w-next-btn");
    if (pBtn) pBtn.disabled = sNum <= 1 && eNum <= 1;
    if (nBtn) nBtn.disabled = sNum >= maxS && eNum >= this.watchState.epCount;
    return maxS;
  },
  _updateWatchHist: function (
    id,
    sNum,
    eNum,
    dS,
    dE,
    isSpec,
    epName,
    cardSNum = null,
  ) {
    const hist = this.getHistory();
    const histEntry = hist.find((x) => String(x.id) === String(id));
    if (!histEntry) return;
    histEntry.last_season = sNum;
    histEntry.last_episode = eNum;
    histEntry.last_disp_season = dS;
    histEntry.last_disp_ep = dE;
    histEntry.is_special = Boolean(isSpec);
    if (epName) histEntry.last_ep_name = epName;
    if (cardSNum !== null && cardSNum !== undefined)
      histEntry.last_hybrid_season = cardSNum;
    histEntry.watchedAt = Date.now();
    this.setHistory(hist);
  },
  _watchDrawerMode: null,
  _watchCastViewMode: "min",
  isWatchDescOpen: function (kind) {
    return this.$storeGet("watch_" + kind + "_open", true) !== false;
  },
  isWatchRightOpen: function () {
    return this.$storeGet("watch_right_open", true) !== false;
  },
  toggleWatchRight: function () {
    const next = !this.isWatchRightOpen();
    this.$storeSet("watch_right_open", next);
    const bodyEl = this.$g("w-info-right-body");
    const trigEl = this.$g("w-ep-se") || this.$g("w-movie-details-toggle");
    if (bodyEl) bodyEl.classList.toggle("is-collapsed", !next);
    if (trigEl) trigEl.classList.toggle("is-open", next);
    if (next) requestAnimationFrame(() => this.fitWatchDescToViewport());
  },
  toggleWatchDesc: function (kind) {
    const next = !this.isWatchDescOpen(kind);
    this.$storeSet("watch_" + kind + "_open", next);
    const txtEl = this.$g(kind === "ep" ? "w-ep-desc" : "w-movie-ov-text");
    const trigEl = this.$g(kind === "ep" ? "w-ep-title" : "w-movie-ov-toggle");
    if (txtEl) txtEl.classList.toggle("is-collapsed", !next);
    if (trigEl) trigEl.classList.toggle("is-open", next);
    if (next) requestAnimationFrame(() => this.fitWatchDescToViewport());
  },
  fitWatchDescToViewport: function () {
    const el = this.$g("w-ep-desc") || this.$g("w-movie-ov-text");
    if (!el || el.classList.contains("is-collapsed")) return;
    if (!this._watchDescResizeBound) {
      this._watchDescResizeBound = true;
      const onRefit = () => {
        if (this.currentView === "watch")
          requestAnimationFrame(() => this.fitWatchDescToViewport());
      };
      window.addEventListener("resize", onRefit, { passive: true });
      window.addEventListener("orientationchange", onRefit, { passive: true });
    }
    const isLand = window.innerWidth > window.innerHeight;
    const rBody = this.$g("w-info-right-body");
    if (!isLand) {
      el.style.webkitLineClamp = "";
      el.style.lineClamp = "";
      el.style.maxHeight = "";
      if (rBody) rBody.style.maxHeight = "";
      return;
    }
    el.style.maxHeight = "";
    const rect = el.getBoundingClientRect();
    const lh = parseFloat(window.getComputedStyle(el).lineHeight) || 14;
    const avail = Math.max(0, window.innerHeight - rect.top - 8);
    const lines = Math.max(1, Math.min(4, Math.floor(avail / lh)));
    el.style.webkitLineClamp = String(lines);
    el.style.lineClamp = String(lines);
    if (rBody && !rBody.classList.contains("is-collapsed")) {
      const rRect = rBody.getBoundingClientRect();
      rBody.style.maxHeight =
        Math.max(0, window.innerHeight - rRect.top - 8) + "px";
    }
  },
  renderWatchLogoOrTitle: function (show, type, id, title) {
    const wt = this.$g("w-title");
    if (!wt) return;
    const allowLogo = !this.uiPrefs || this.uiPrefs.titleLogo !== false;
    const logos = show?.images?.logos || [];
    const chosenLogo =
      logos.find((l) => l.iso_639_1 === "en") ||
      logos.find((l) => !l.iso_639_1) ||
      logos[0];
    const tvdbId = show?.external_ids?.tvdb_id || "";
    const safeT = String(title || "")
      .replace(/\\/g, "\\\\")
      .replace(/'/g, "\\'")
      .replace(/"/g, "&quot;");
    const applyLogo = (url, errJs = null) => {
      wt.innerHTML = this.buildLogoImgHtml(
        url,
        title,
        "watch-title-logo",
        errJs,
      );
      this.markImgsLoaded(wt.querySelectorAll("img"));
    };
    wt.classList.remove("is-long", "is-extra-long");
    if (allowLogo && chosenLogo && chosenLogo.file_path) {
      applyLogo(
        this.getImg(chosenLogo.file_path, "logo"),
        "app.handleLogoError(this,'" +
          type +
          "','" +
          id +
          "','" +
          tvdbId +
          "','" +
          safeT +
          "');",
      );
    } else if (
      allowLogo &&
      (String(id).startsWith("ani_") || show?.is_anilist || show?._noTmdb)
    ) {
      wt.textContent = title || "";
      this.fetchAnimeParentLogo(show, title)
        .then((pLogo) => {
          if (
            this.currentView !== "watch" ||
            String(this.watchState?.id) !== String(id)
          )
            return;
          if (
            pLogo?.file_path &&
            (!this.uiPrefs || this.uiPrefs.titleLogo !== false)
          ) {
            applyLogo(this.getImg(pLogo.file_path, "logo"));
          } else {
            wt.textContent = title || "";
          }
        })
        .catch(() => {
          wt.textContent = title || "";
        });
    } else if (allowLogo && id && !String(id).startsWith("ani_")) {
      wt.textContent = title || "";
      this.getFanartLogo(type, id, tvdbId)
        .then((fUrl) => {
          if (
            this.currentView !== "watch" ||
            String(this.watchState?.id) !== String(id)
          )
            return;
          if (fUrl && (!this.uiPrefs || this.uiPrefs.titleLogo !== false))
            applyLogo(fUrl);
          else wt.textContent = title || "";
        })
        .catch(() => {
          wt.textContent = title || "";
        });
    } else {
      wt.textContent = title || "";
    }
  },
  _formatWatchAirDate: function (d) {
    if (!d) return "";
    const dt = new Date(String(d) + "T00:00:00");
    if (isNaN(dt.getTime())) return String(d);
    return dt.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  },
  _resolveWatchTvSources: function (show) {
    const uniq = (arr) =>
      [
        ...new Set(
          (arr || [])
            .map((x) => (typeof x === "string" ? x : x && x.name) || "")
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      ].slice(0, 3);
    const isAni = Boolean(
      this.watchState?.isAnime ||
      show?.isAnime ||
      show?.is_anilist ||
      this.isAnimeItem(show),
    );
    if (isAni) {
      const aniId = this.watchState?.aniId;
      const showId = String(show?.id || this.watchState?.id || "");
      const sNum = this.watchState?.season || 1;
      const aniInfo = this.getShowAnimeInfo
        ? this.getShowAnimeInfo(showId, sNum) ||
          this.getShowAnimeInfo(showId, 1)
        : null;
      const chain = aniInfo?.sequelChain || [];
      if (aniId && Array.isArray(chain) && chain.length > 0) {
        const match = chain.find((e) => e && Number(e.id) === Number(aniId));
        if (match && Array.isArray(match.studios) && match.studios.length > 0)
          return uniq(match.studios);
      }
      if (aniId && this.animeCache?.["ani_" + aniId]?.studios?.length) {
        return uniq(this.animeCache["ani_" + aniId].studios);
      }
      const prod = uniq(show?.production_companies);
      if (prod.length > 0) return prod;
      if (Array.isArray(show?.studios) && show.studios.length > 0)
        return uniq(show.studios);
      if (Array.isArray(aniInfo?.studios) && aniInfo.studios.length > 0)
        return uniq(aniInfo.studios);
      return [];
    }
    const nets = uniq(show?.networks);
    if (nets.length > 0) return nets;
    return uniq(show?.production_companies);
  },
  renderWatchInfoBar: function (show, type, season, episode, epObj) {
    const bar = this.$g("w-info-bar");
    if (!bar) return;
    const esc = (s) =>
      String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    const isTv = type === "tv" || type === "series" || type === "show";
    if (isTv) {
      const epName =
        this._cleanEpName(epObj?.name) ||
        "Episode " + (this.watchState?.dispEp || episode);
      const descOpen = this.isWatchDescOpen("ep");
      const epOverview = (epObj?.overview || "").trim();
      const tierCls =
        epName.length > 68
          ? " is-extra-long"
          : epName.length > 36
            ? " is-long"
            : "";
      const openCls = descOpen ? " is-open" : "";
      const colCls = descOpen ? "" : " is-collapsed";
      const dS =
        this.watchState?.dispSeason !== null &&
        this.watchState?.dispSeason !== undefined
          ? this.watchState.dispSeason
          : season;
      const dE = this.watchState?.dispEp || episode;
      const isStandaloneAni = Boolean(
        String(show?.id || this.watchState?.id || "").startsWith("ani_") ||
        show?.is_anilist ||
        show?._noTmdb,
      );
      const isParentSpec = Boolean(
        !isStandaloneAni &&
        (this.watchState?.isParentSpecial || Number(dS) === 0),
      );
      const isStandaloneOva = Boolean(
        !isStandaloneAni &&
        !isParentSpec &&
        ["OVA", "SPECIAL", "Special"].includes(
          show?.format || show?.type || this.watchState?.animeFormat,
        ),
      );
      const hideWatchSe = isStandaloneAni || isStandaloneOva;
      const isGenericEpName = /^episode\s+\d+$/i.test(epName);
      const rawSeasonName =
        (this.watchState?.seasonCardName || "").trim() || "Season " + dS;
      const hideEpNum = isParentSpec || isGenericEpName;
      const sCardName = hideEpNum
        ? rawSeasonName
        : /^season\s+\d+$/i.test(rawSeasonName)
          ? "S" + dS
          : rawSeasonName;
      const seRawLen = hideEpNum
        ? sCardName.length
        : sCardName.length + 3 + String("E" + dE).length;
      const seTierCls =
        seRawLen > 42 ? " is-extra-long" : seRawLen > 24 ? " is-long" : "";
      const seDisplayName = isParentSpec
        ? this.watchState?.specialSeasonName || rawSeasonName
        : sCardName;
      const seInnerHtml = hideEpNum
        ? '<span class="w-ep-se-name">' + esc(seDisplayName) + "</span>"
        : '<span class="w-ep-se-name">' +
          esc(seDisplayName) +
          '</span><span class="w-meta-dot">&bull;</span><span class="w-ep-se-num">E' +
          dE +
          "</span>";
      const rightOpen = this.isWatchRightOpen();
      const rightOpenCls = rightOpen ? " is-open" : "";
      const rightColCls = rightOpen ? "" : " is-collapsed";
      const seHtml = hideWatchSe
        ? ""
        : '<div class="w-ep-se w-right-toggle' +
          seTierCls +
          rightOpenCls +
          '" id="w-ep-se" onclick="app.toggleWatchRight()">' +
          seInnerHtml +
          "</div>";
      const metaParts = [];
      if (epObj?.air_date)
        metaParts.push(
          "<span>" + this._formatWatchAirDate(epObj.air_date) + "</span>",
        );
      if (epObj?.vote_average && Number(epObj.vote_average) > 0)
        metaParts.push(
          '<span class="w-meta-rating">' +
            STAR_SVG(10, 10, "#f5c518") +
            "<span>" +
            Number(epObj.vote_average).toFixed(1) +
            "</span></span>",
        );
      const tvSources = this._resolveWatchTvSources(show);
      const srcHtml =
        tvSources.length > 0
          ? '<div class="w-ep-source" id="w-ep-source">' +
            tvSources
              .map((s) => "<span>" + esc(s) + "</span>")
              .join('<span class="w-meta-dot">&bull;</span>') +
            "</div>"
          : "";
      const descHtml = epOverview
        ? '<div class="w-ep-desc' +
          colCls +
          '" id="w-ep-desc">' +
          esc(epOverview) +
          "</div>"
        : "";
      bar.className = "watch-info-bar is-tv";
      bar.innerHTML =
        '<div class="w-info-left"><div class="w-ep-title' +
        tierCls +
        openCls +
        '" id="w-ep-title" onclick="app.toggleWatchDesc(\'ep\')">' +
        esc(epName) +
        "</div>" +
        descHtml +
        '</div><div class="w-info-right">' +
        seHtml +
        '<div class="w-info-right-body' +
        rightColCls +
        '" id="w-info-right-body"><div class="w-ep-meta" id="w-ep-meta">' +
        metaParts.join('<span class="w-meta-dot">&bull;</span>') +
        "</div>" +
        srcHtml +
        "</div></div>";
    } else {
      const ovOpen = this.isWatchDescOpen("movie");
      const ovText = (show?.overview || "").trim();
      const openCls = ovOpen ? " is-open" : "";
      const colCls = ovOpen ? "" : " is-collapsed";
      const mYear = this.getItemYear(show);
      const mCountry = this.getCountryCode(show) || "";
      const mScore =
        show?.vote_average && Number(show.vote_average) > 0
          ? '<span class="w-meta-rating">' +
            STAR_SVG(10, 10, "#f5c518") +
            "<span>" +
            Number(show.vote_average).toFixed(1) +
            "</span></span>"
          : "";
      const metaParts = [
        mYear ? "<span>" + mYear + "</span>" : "",
        mCountry ? "<span>" + mCountry + "</span>" : "",
        mScore,
      ].filter(Boolean);
      let cert = "";
      if (show?.release_dates?.results) {
        const us = show.release_dates.results.find(
          (r) => r.iso_3166_1 === "US",
        );
        if (us && us.release_dates) {
          const cr = us.release_dates.find((d) => d.certification);
          if (cr) cert = cr.certification;
        }
      }
      if (cert)
        metaParts.push(
          '<span class="si-rating-badge w-rating-badge">' +
            esc(cert) +
            "</span>",
        );
      const crewList = Array.isArray(show?.credits?.crew)
        ? show.credits.crew
        : [];
      let dirNames = [
        ...new Set(
          crewList
            .filter((c) => c && c.job === "Director" && c.name)
            .map((c) => String(c.name).trim())
            .filter(Boolean),
        ),
      ].slice(0, 2);
      if (dirNames.length === 0) {
        const wPri = crewList.filter(
          (c) =>
            c && /^(?:writer|screenplay|story)\b/i.test(c.job || "") && c.name,
        );
        const wAll =
          wPri.length > 0
            ? wPri
            : crewList.filter((c) => c && c.department === "Writing" && c.name);
        dirNames = [
          ...new Set(wAll.map((c) => String(c.name).trim()).filter(Boolean)),
        ].slice(0, 2);
      }
      const compNames = [
        ...new Set(
          (show?.production_companies || [])
            .map((c) => String(c?.name || "").trim())
            .filter(Boolean),
        ),
      ].slice(0, 3);
      const dirHtml =
        dirNames.length > 0
          ? '<div class="w-movie-dir" id="w-movie-dir">' +
            dirNames
              .map((d) => "<span>" + esc(d) + "</span>")
              .join('<span class="w-meta-dot">&bull;</span>') +
            "</div>"
          : "";
      const compHtml =
        compNames.length > 0
          ? '<div class="w-movie-company" id="w-movie-company">' +
            compNames
              .map((c) => "<span>" + esc(c) + "</span>")
              .join('<span class="w-meta-dot">&bull;</span>') +
            "</div>"
          : "";
      const rightOpen = this.isWatchRightOpen();
      const rightOpenCls = rightOpen ? " is-open" : "";
      const rightColCls = rightOpen ? "" : " is-collapsed";
      const ovHtml = ovText
        ? '<div class="w-movie-ov-text' +
          colCls +
          '" id="w-movie-ov-text">' +
          esc(ovText) +
          "</div>"
        : "";
      bar.className = "watch-info-bar is-movie";
      bar.innerHTML =
        '<div class="w-info-left"><div class="w-movie-ov-toggle' +
        openCls +
        '" id="w-movie-ov-toggle" onclick="app.toggleWatchDesc(\'movie\')">Overview</div>' +
        ovHtml +
        '</div><div class="w-info-right"><div class="w-movie-details-toggle w-right-toggle' +
        rightOpenCls +
        '" id="w-movie-details-toggle" onclick="app.toggleWatchRight()">Details</div><div class="w-info-right-body' +
        rightColCls +
        '" id="w-info-right-body"><div class="w-movie-meta" id="w-movie-meta">' +
        metaParts.join('<span class="w-meta-dot">&bull;</span>') +
        "</div>" +
        dirHtml +
        compHtml +
        "</div></div>";
    }
    requestAnimationFrame(() => this.fitWatchDescToViewport());
  },
  closeWatchDrawer: function () {
    this._watchDrawerMode = null;
    const layout = this.$g("w-layout");
    const drawer = this.$g("w-side-drawer");
    if (layout) layout.classList.remove("drawer-open");
    if (drawer) {
      drawer.classList.remove("active");
      clearTimeout(this._watchDrawerCloseTimer);
      this._watchDrawerCloseTimer = setTimeout(() => {
        if (
          !this._watchDrawerMode &&
          drawer &&
          !drawer.classList.contains("active")
        ) {
          drawer.classList.remove("is-cast-drawer");
          drawer.innerHTML = "";
        }
      }, 240);
    }
    const mBtn = this.$g("w-menu-btn");
    const cBtn = this.$g("w-cast-btn");
    if (mBtn) mBtn.classList.remove("drawer-active");
    if (cBtn) cBtn.classList.remove("drawer-active");
    requestAnimationFrame(() => this.fitWatchDescToViewport());
  },
  toggleWatchDrawer: function (mode) {
    if (document.fullscreenElement || document.webkitFullscreenElement) return;
    if (this._watchDrawerMode === mode) {
      this.closeWatchDrawer();
      return;
    }
    clearTimeout(this._watchDrawerCloseTimer);
    const isPortDrawer = Boolean(
      window.matchMedia && window.matchMedia("(orientation: portrait)").matches,
    );
    if (isPortDrawer) {
      const srvPanel = this.$g("w-server-panel");
      if (srvPanel) srvPanel.classList.remove("active");
      const gBtn = this.$g("w-gear-btn");
      if (gBtn) gBtn.classList.remove("drawer-active");
    }
    this._watchDrawerMode = mode;
    if (mode === "cast") this._watchCastViewMode = "min";
    if (mode === "ep") this.renderWatchEpDrawer();
    else if (mode === "cast") this.renderWatchCastDrawer();
    const layout = this.$g("w-layout");
    const drawer = this.$g("w-side-drawer");
    if (layout) layout.classList.add("drawer-open");
    if (drawer) {
      void drawer.offsetWidth;
      drawer.classList.add("active");
    }
    const mBtn = this.$g("w-menu-btn");
    const cBtn = this.$g("w-cast-btn");
    if (mBtn) mBtn.classList.toggle("drawer-active", mode === "ep");
    if (cBtn) cBtn.classList.toggle("drawer-active", mode === "cast");
    requestAnimationFrame(() => this.fitWatchDescToViewport());
  },
  syncWatchDrawerArrows: function () {
    const list = this.$g("w-drawer-list");
    const prev = document.querySelector("#w-side-drawer .w-drawer-arrow-prev");
    const next = document.querySelector("#w-side-drawer .w-drawer-arrow-next");
    if (!list || !prev || !next) return;
    const isPort =
      window.matchMedia && window.matchMedia("(orientation: portrait)").matches;
    const pos = isPort ? list.scrollLeft : list.scrollTop;
    const max = isPort
      ? list.scrollWidth - list.clientWidth
      : list.scrollHeight - list.clientHeight;
    const atStart = pos <= 2;
    const atEnd = max <= 2 || pos >= max - 2;
    prev.classList.toggle("is-edge-hidden", atStart);
    next.classList.toggle("is-edge-hidden", atEnd);
    const wrap = list.parentElement;
    if (wrap && wrap.classList.contains("w-drawer-scroll-wrap")) {
      wrap.classList.toggle("at-start", atStart);
      wrap.classList.toggle("at-end", atEnd);
    }
  },
  scrollWatchDrawer: function (dir) {
    const list = this.$g("w-drawer-list");
    if (!list) return;
    const isPort =
      window.matchMedia && window.matchMedia("(orientation: portrait)").matches;
    if (isPort) list.scrollBy({ left: dir * 220, behavior: "smooth" });
    else list.scrollBy({ top: dir * 220, behavior: "smooth" });
  },
  renderWatchEpDrawer: function () {
    const drawer = this.$g("w-side-drawer");
    if (!drawer) return;
    drawer.classList.remove("is-cast-drawer");
    const sSelSrc = this.$g("w-season-sel");
    const selOpts = sSelSrc ? sSelSrc.innerHTML : "";
    const isList = this.seasonViewMode === "list";
    const viewIcon = isList ? GRID_VIEW_SVG : LIST_VIEW_SVG;
    const browse = this._watchBrowseSeason;
    const eps = Array.isArray(browse ? browse.eps : this._watchEpList)
      ? browse
        ? browse.eps
        : this._watchEpList
      : [];
    const curEp = this.watchState?.episode;
    const id = this.watchState?.id;
    const playingS = this.watchState?.season;
    const targetS = browse ? browse.tmdbSeason : playingS;
    const dS = browse
      ? browse.dispSeason
      : this.watchState?.dispSeason !== null &&
          this.watchState?.dispSeason !== undefined
        ? this.watchState.dispSeason
        : playingS;
    const targetHyb = browse
      ? browse.hybridSeason
      : this.showSeasons
        ? this.showSeasons[id]
        : null;
    const isSameSeason =
      !browse ||
      (Number(browse.tmdbSeason) === Number(playingS) &&
        (!browse.hybridSeason ||
          Number(browse.hybridSeason) ===
            Number(this.showSeasons?.[id] || playingS)));
    const isStandaloneAni = Boolean(
      String(id || "").startsWith("ani_") ||
      this.currentShow?.is_anilist ||
      this.currentShow?._noTmdb,
    );
    const isSpecialList = Boolean(
      isStandaloneAni ||
      (browse ? browse.isSpecial : this.watchState?.isParentSpecial) ||
      Number(dS) === 0 ||
      ["OVA", "SPECIAL", "Special"].includes(
        this.currentShow?.format ||
          this.currentShow?.type ||
          this.watchState?.animeFormat,
      ),
    );
    const esc = (s) =>
      String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    const hybArg =
      targetHyb !== null && targetHyb !== undefined ? "," + targetHyb : "";
    const cards = eps
      .map((e) => {
        const isCur = isSameSeason && e.episode_number === curEp;
        const cls = "ep-card w-ep-drawer-card" + (isCur ? " is-current" : "");
        const epDispNum =
          browse && browse.isSpecial && e._relEp ? e._relEp : e.episode_number;
        const epName = this._cleanEpName(e.name) || "Episode " + epDispNum;
        const cardTitle = isSpecialList
          ? esc(epName)
          : "S" + dS + " E" + epDispNum + " - " + esc(epName);
        const still = e.still_path ? this.getImg(e.still_path, "still") : "";
        const imgHtml = still
          ? '<img class="ep-img loaded" src="' +
            still +
            '" loading="lazy" alt="">'
          : "";
        const metaParts = [];
        if (e.runtime) metaParts.push("<span>" + e.runtime + "m</span>");
        if (e.air_date)
          metaParts.push(
            "<span>" + this._formatWatchAirDate(e.air_date) + "</span>",
          );
        const ratingHtml =
          e.vote_average && Number(e.vote_average) > 0
            ? (metaParts.length
                ? '<span class="ep-rating-sep w-meta-dot">&bull;</span>'
                : "") +
              '<span class="ep-rating w-meta-rating">' +
              STAR_SVG(10, 10, "#f5c518") +
              "<span>" +
              Number(e.vote_average).toFixed(1) +
              "</span></span>"
            : "";
        const desc = e.overview
          ? '<div class="ep-desc">' + esc(e.overview) + "</div>"
          : "";
        return (
          '<div class="' +
          cls +
          '" onclick="app.openWatch(\'' +
          id +
          "','tv'," +
          targetS +
          "," +
          e.episode_number +
          ",false,true" +
          hybArg +
          ')">' +
          imgHtml +
          '<div class="ep-info"><div class="ep-title-row"><div class="ep-title">' +
          cardTitle +
          '</div></div><div class="ep-meta">' +
          metaParts.join('<span class="w-meta-dot">&bull;</span>') +
          ratingHtml +
          "</div>" +
          desc +
          "</div></div>"
        );
      })
      .join("");
    const prevBtn =
      '<button type="button" class="w-drawer-arrow w-drawer-arrow-prev is-edge-hidden" onclick="app.scrollWatchDrawer(-1)" aria-label="Scroll Back"><span class="w-arr-v">' +
      EXPAND_UP_SVG(16) +
      '</span><span class="w-arr-h">' +
      SCROLL_ARROW_LEFT_SVG +
      "</span></button>";
    const nextBtn =
      '<button type="button" class="w-drawer-arrow w-drawer-arrow-next" onclick="app.scrollWatchDrawer(1)" aria-label="Scroll Forward"><span class="w-arr-v">' +
      EXPAND_DOWN_SVG(16) +
      '</span><span class="w-arr-h">' +
      SCROLL_ARROW_RIGHT_SVG +
      "</span></button>";
    drawer.innerHTML =
      '<div class="w-drawer-header"><select class="w-drawer-season-sel" id="w-drawer-season-sel" onchange="app.watchChangeSeason(this.value)">' +
      selOpts +
      '</select><button type="button" class="w-drawer-view-btn" onclick="app.toggleSeasonViewMode()" title="Toggle Grid/List">' +
      viewIcon +
      '</button></div><div class="w-drawer-scroll-wrap">' +
      prevBtn +
      '<div class="w-drawer-list w-ep-drawer-list" id="w-drawer-list" onscroll="app.syncWatchDrawerArrows()">' +
      cards +
      "</div>" +
      nextBtn +
      "</div>";
    const dSel = this.$g("w-drawer-season-sel");
    if (dSel)
      dSel.value = browse ? browse.selVal : sSelSrc ? sSelSrc.value : "";
    requestAnimationFrame(() => {
      const listEl = this.$g("w-drawer-list");
      const curCard = drawer.querySelector(".w-ep-drawer-card.is-current");
      if (listEl && curCard) {
        const isPort =
          window.matchMedia &&
          window.matchMedia("(orientation: portrait)").matches;
        if (isPort)
          listEl.scrollLeft = Math.max(
            0,
            curCard.offsetLeft - (listEl.clientWidth - curCard.offsetWidth) / 2,
          );
        else
          listEl.scrollTop = Math.max(
            0,
            curCard.offsetTop -
              (listEl.clientHeight - curCard.offsetHeight) / 2,
          );
      }
      this.syncWatchDrawerArrows();
    });
  },
  toggleWatchCastViewMode: function () {
    this._watchCastViewMode = this._watchCastViewMode === "pic" ? "min" : "pic";
    this.renderWatchCastDrawer();
  },
  renderWatchCastDrawer: function () {
    const drawer = this.$g("w-side-drawer");
    if (!drawer) return;
    drawer.classList.add("is-cast-drawer");
    const isPic = this._watchCastViewMode === "pic";
    const cast = (this.currentShow?.credits?.cast || []).slice(0, 20);
    const esc = (s) =>
      String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    const chevCls = isPic ? " is-open" : "";
    const cards = cast
      .map((c) => {
        const nm = esc(c.name || "");
        const role = esc(c.character || "");
        const imgHtml = isPic
          ? '<div class="si-cast-img-wrap">' +
            (c.profile_path
              ? '<img class="si-cast-img loaded" src="' +
                this.getImg(c.profile_path, "profile") +
                '" loading="lazy" alt="">'
              : CAST_PLACEHOLDER_SVG) +
            "</div>"
          : "";
        return (
          '<div class="si-cast-card w-cast-card" onclick="app.openPerson(\'' +
          c.id +
          "')\">" +
          imgHtml +
          '<div class="si-cast-meta"><div class="si-cast-name">' +
          nm +
          '</div><div class="si-cast-role">' +
          role +
          "</div></div></div>"
        );
      })
      .join("");
    const listCls =
      "si-cast-row w-drawer-list w-cast-drawer-list " +
      (isPic ? "mode-pic" : "mode-min");
    const prevBtn =
      '<button type="button" class="w-drawer-arrow w-drawer-arrow-prev is-edge-hidden" onclick="app.scrollWatchDrawer(-1)" aria-label="Scroll Back"><span class="w-arr-v">' +
      EXPAND_UP_SVG(16) +
      '</span><span class="w-arr-h">' +
      SCROLL_ARROW_LEFT_SVG +
      "</span></button>";
    const nextBtn =
      '<button type="button" class="w-drawer-arrow w-drawer-arrow-next" onclick="app.scrollWatchDrawer(1)" aria-label="Scroll Forward"><span class="w-arr-v">' +
      EXPAND_DOWN_SVG(16) +
      '</span><span class="w-arr-h">' +
      SCROLL_ARROW_RIGHT_SVG +
      "</span></button>";
    drawer.innerHTML =
      '<div class="w-drawer-header"><div class="si-cast-toggle-title w-cast-toggle-title' +
      chevCls +
      '" onclick="app.toggleWatchCastViewMode()"><span>Cast</span><span class="si-cast-toggle-icon">' +
      EXPAND_DOWN_SVG(16) +
      '</span></div></div><div class="w-drawer-scroll-wrap">' +
      prevBtn +
      '<div class="' +
      listCls +
      '" id="w-drawer-list" onscroll="app.syncWatchDrawerArrows()">' +
      cards +
      "</div>" +
      nextBtn +
      "</div>";
    requestAnimationFrame(() => this.syncWatchDrawerArrows());
  },
  renderWatchTitle: function (headerText, epPrefix = "") {
    const wt = this.$g("w-title");
    if (!wt) return;
    const esc = (s) =>
      String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    if (epPrefix) {
      const token = " " + epPrefix;
      const idx = headerText.indexOf(token);
      if (idx !== -1) {
        const before = esc(headerText.slice(0, idx));
        const after = esc(headerText.slice(idx + token.length));
        wt.innerHTML =
          before +
          ' <span class="watch-title-ep">' +
          esc(epPrefix) +
          "</span>" +
          after;
      } else {
        wt.textContent = headerText;
      }
    } else {
      wt.textContent = headerText;
    }
    wt.classList.toggle(
      "is-long",
      headerText.length > 55 && headerText.length <= 90,
    );
    wt.classList.toggle("is-extra-long", headerText.length > 90);
  },
  async syncWatchEpisodeFromIframe(newSeason, newEpisode, newAnimeEp = null) {
    if (this.currentView !== "watch" || !this.watchState || !this.watchState.id)
      return;
    const type = this.watchState.type;
    const isTv = type === "tv" || type === "series" || type === "show";
    if (!isTv) return;
    const sNum = parseInt(newSeason, 10);
    const eNum = parseInt(newEpisode, 10);
    if (isNaN(sNum) || sNum < 1 || isNaN(eNum) || eNum < 1) return;
    if (
      sNum === parseInt(this.watchState.season, 10) &&
      eNum === parseInt(this.watchState.episode, 10)
    )
      return;
    const id = this.watchState.id;
    const syncKey = String(id) + "_" + sNum + "_" + eNum;
    if (
      this._lastIframeSyncKey === syncKey &&
      Date.now() - (this._lastIframeSyncTime || 0) < 1500
    )
      return;
    this._lastIframeSyncKey = syncKey;
    this._lastIframeSyncTime = Date.now();
    this.watchState.season = sNum;
    this.watchState.episode = eNum;
    if (this.watchState.isAnime) {
      const parsedAniE =
        newAnimeEp !== null && newAnimeEp !== undefined
          ? parseInt(newAnimeEp, 10)
          : NaN;
      this.watchState.animeEp =
        !isNaN(parsedAniE) && parsedAniE >= 1 ? parsedAniE : eNum;
    }
    this.showSeasons[id] = sNum;
    this.$storeSet("showSeasons", this.showSeasons);
    const sData = await this.fetchSeasonEpisodes(id, sNum).catch(() => null);
    if (
      this.currentView !== "watch" ||
      !this.watchState ||
      String(this.watchState.id) !== String(id) ||
      parseInt(this.watchState.season, 10) !== sNum ||
      parseInt(this.watchState.episode, 10) !== eNum
    )
      return;
    const eps = sData && Array.isArray(sData.episodes) ? sData.episodes : [];
    if (eps.length > 0) {
      this.watchState.seasonEpList = eps.map((ep) => ep.episode_number);
      this.watchState.epCount =
        this.watchState.seasonEpList[this.watchState.seasonEpList.length - 1];
    }
    const epObj = eps.find((ep) => Number(ep.episode_number) === eNum) || null;
    const rawEpName = this._cleanEpName(epObj?.name);
    const title =
      (this.currentShow && (this.currentShow.title || this.currentShow.name)) ||
      "";
    const sPad = String(sNum).padStart(2, "0");
    const ePad = String(eNum).padStart(2, "0");
    const epPrefix = "S" + sPad + "E" + ePad;
    const headerText = rawEpName
      ? title + " " + epPrefix + " " + rawEpName
      : title + " " + epPrefix;
    this.renderWatchTitle(headerText, epPrefix);
    const sSel = this.$g("w-season-sel");
    if (
      sSel &&
      Array.from(sSel.options).some((o) => o.value === String(sNum))
    ) {
      sSel.value = String(sNum);
    }
    const epSel = this.$g("w-ep-sel");
    if (epSel && eps.length > 0) {
      const h = [];
      for (let i = 0; i < eps.length; i++) {
        const ep = eps[i];
        const n = ep.episode_number;
        const cN = this._cleanEpName(ep.name);
        const cleanN = cN ? " - " + cN : "";
        const selAttr = n === eNum ? " selected" : "";
        h.push(
          '<option value="' +
            n +
            '"' +
            selAttr +
            ">Episode " +
            n +
            cleanN +
            "</option>",
        );
      }
      epSel.innerHTML = h.join("");
    }
    const seasons = (
      (this.currentShow && this.currentShow.seasons) ||
      []
    ).filter((s) => this.isSeasonAired(s));
    this._syncWatchEpNav(sNum, eNum, seasons);
    this._updateWatchHist(id, sNum, eNum, sNum, eNum, false, rawEpName);
    document.title = headerText;
    const url =
      "?view=watch&type=" +
      type +
      "&id=" +
      this.encodeUrlId(id) +
      "&s=" +
      sNum +
      "&e=" +
      eNum;
    this.syncHistoryUrl(
      { view: "watch", id: id, type: type, season: sNum, episode: eNum },
      headerText,
      url,
      false,
      true,
    );
  },
  refreshPlayer: function () {
    window.location.reload();
  },
  updateIframeSrc: function () {
    if (this.currentView !== "watch") return;
    const iframe = this.$g("main-iframe");
    if (!iframe) return;
    let src = "";
    const sId = this.$g("w-server-num-sel")
      ? this.$g("w-server-num-sel").value
      : "1";
    const customObj = (this.customServers || []).find((s) => s.id === sId);
    if (customObj) {
      const playId = this.watchState.id || this.watchState.imdbId || "";
      const params = {
        tmdb_id: this.watchState.id || "",
        imdb_id: this.watchState.imdbId || "",
        imdb: this.watchState.imdbId || "",
        id: playId,
        season: this.watchState.season || 1,
        s: this.watchState.season || 1,
        episode: this.watchState.episode || 1,
        e: this.watchState.episode || 1,
        type: this.watchState.type || "movie",
        mal_id: this.watchState.malId || "",
        ani_id: this.watchState.aniId || "",
      };
      src = customObj.urlTemplate.replace(/\{(\w+)\}/g, (m, k) =>
        params[k] !== undefined ? params[k] : "",
      );
    } else if (this.watchState && this.watchState.isAnime) {
      const malId = this.watchState.malId;
      const aniId = this.watchState.aniId;
      const ep =
        this.watchState.type === "tv"
          ? this.watchState.animeEp || this.watchState.episode || 1
          : 1;
      const typeSel = this.$g("w-player-type-sel");
      const curVariant =
        (typeSel ? typeSel.value : null) ||
        this.$storeGet("preferredAnimeVariant", "sub") ||
        "sub";
      const group =
        (animeServers && animeServers[curVariant]) ||
        (animeServers && animeServers.sub) ||
        {};
      const srvObj = group[sId] || group["1"];
      if (srvObj && typeof srvObj.url === "function") {
        src = srvObj.url(malId, aniId, ep);
      }
    } else {
      const player = embedServers[sId] || embedServers["1"];
      if (player) {
        const playId = this.watchState.id || this.watchState.imdbId;
        if (this.watchState.type === "tv")
          src = player.tv(
            playId,
            this.watchState.season,
            this.watchState.episode,
          );
        else src = player.movie(playId);
        if (
          src &&
          this.watchState &&
          this.watchState.id &&
          !player.skipStartAt
        ) {
          const pKey =
            this.watchState.type === "tv"
              ? `progress_${this.watchState.id}_s${this.watchState.season}_e${this.watchState.episode}`
              : `progress_${this.watchState.id}`;
          const savedProg = parseFloat(this.getWatchProgress(pKey) || 0);
          if (savedProg > 10) {
            const sep = src.includes("?") ? "&" : "?";
            src += `${sep}startAt=${Math.floor(savedProg)}`;
          }
        }
      }
    }
    const loadTok = (this._iframeLoadTok = (this._iframeLoadTok || 0) + 1);
    if (!src) {
      this.setPlayerLoader(false);
      return;
    }
    this.setPlayerLoader(true, "", 12000);
    let navStarted = false;
    const finishLoad = () => {
      if (!navStarted || loadTok !== this._iframeLoadTok) return;
      this.setPlayerLoader(false);
    };
    iframe.onload = finishLoad;
    iframe.onerror = finishLoad;
    navStarted = true;
    try {
      if (iframe.contentWindow) iframe.contentWindow.location.replace(src);
      else iframe.src = src;
    } catch (e) {
      iframe.src = src;
    }
    if (this._autoNextResetTimer) clearTimeout(this._autoNextResetTimer);
    this._autoNextResetTimer = setTimeout(() => {
      this.autoNextTriggered = false;
    }, 3000);
  },
  async watchNextPrev(dir) {
    if (!this.currentShow) return;
    const seasons = (this.currentShow.seasons || []).filter((s) =>
      this.isSeasonAired(s),
    );
    const maxSeason =
      seasons.length > 0
        ? Math.max(...seasons.map((s) => s.season_number))
        : this.watchState.season;
    const epList = this.watchState.seasonEpList || [];
    const curEpNum = Number(this.watchState.episode);
    const curIdx = epList.findIndex((e) => Number(e) === curEpNum);
    if (curIdx !== -1) {
      const targetIdx = curIdx + dir;
      if (targetIdx >= 0 && targetIdx < epList.length) {
        this.openWatch(
          this.watchState.id,
          this.watchState.type,
          this.watchState.season,
          epList[targetIdx],
          true,
          false,
          this.showSeasons[this.watchState.id],
        );
        return;
      }
    } else if (curEpNum > 0 && this.watchState.epCount > 0) {
      const candidateEp = curEpNum + dir;
      if (candidateEp >= 1 && candidateEp <= this.watchState.epCount) {
        this.openWatch(
          this.watchState.id,
          this.watchState.type,
          this.watchState.season,
          candidateEp,
          true,
          false,
          this.showSeasons[this.watchState.id],
        );
        return;
      }
    }
    const curShowId = String(this.currentShow?.id || this.watchState?.id || "");
    const animeInfo = this.getShowAnimeInfo(curShowId, 1);
    const isAnimeShow = Boolean(
      this.watchState.isAnime || this.isAnimeItem(this.currentShow),
    );
    const hybridList = isAnimeShow
      ? this._getWatchHybridList(seasons, animeInfo)
      : null;
    if (hybridList && hybridList.length > 1) {
      const curHybS = parseInt(
        this.showSeasons[this.watchState.id] || this.watchState.season,
        10,
      );
      const curHybIdx = hybridList.findIndex(
        (h) => h.season_number === curHybS,
      );
      if (curHybIdx !== -1) {
        const nextHybIdx = curHybIdx + dir;
        if (nextHybIdx >= 0 && nextHybIdx < hybridList.length) {
          const targetH = hybridList[nextHybIdx];
          const targetEp = targetH._isSpecialGroup
            ? 1
            : dir === 1
              ? targetH._epStart || 1
              : targetH._epEnd || targetH._epStart || 1;
          this.openWatch(
            this.watchState.id,
            this.watchState.type,
            targetH._tmdbSeason,
            targetEp,
            true,
            false,
            targetH.season_number,
          );
          return;
        }
      }
    }
    const isCombinedWatch = Boolean(
      isAnimeShow &&
      seasons.length <= 1 &&
      animeInfo?.sequelChain &&
      animeInfo.sequelChain.length > 1,
    );
    if (isCombinedWatch) {
      const cSeasons = [
        ...new Set(animeInfo.sequelChain.map((s) => s.season || 1)),
      ];
      const curVirtS = parseInt(
        this.watchState.dispSeason || this.showSeasons[this.watchState.id] || 1,
        10,
      );
      const vIdx = cSeasons.indexOf(curVirtS);
      if (vIdx !== -1) {
        const nextVIdx = vIdx + dir;
        if (nextVIdx >= 0 && nextVIdx < cSeasons.length) {
          const nextVirtS = cSeasons[nextVIdx];
          let rawEp = 1;
          let off = 0;
          for (const entry of animeInfo.sequelChain) {
            if ((entry.season || 1) === nextVirtS) {
              rawEp = dir === 1 ? off + 1 : off + (entry.episodes || 1);
              break;
            }
            off += entry.episodes || 0;
          }
          this.showSeasons[this.watchState.id] = nextVirtS;
          this.$storeSet("showSeasons", this.showSeasons);
          this.openWatch(
            this.watchState.id,
            this.watchState.type,
            this.watchState.season || 1,
            rawEp,
          );
          return;
        }
      }
    }
    let nextS = this.watchState.season + dir;
    if ((dir === 1 && nextS <= maxSeason) || (dir === -1 && nextS >= 1)) {
      const sData = await this.fetchSeasonEpisodes(this.watchState.id, nextS);
      const eps = (sData && sData.episodes) || [];
      const targetEp =
        dir === 1
          ? eps[0]?.episode_number || 1
          : eps[eps.length - 1]?.episode_number || 1;
      this.openWatch(this.watchState.id, this.watchState.type, nextS, targetEp);
    }
  },
  playTrailer: function (ytKey) {
    const iframe = this.$g("trailer-iframe");
    const loader = this.$g("trailer-loader");
    if (loader) loader.style.display = "flex";
    if (iframe) {
      if (this.trailerTimer) clearTimeout(this.trailerTimer);
      iframe.onload = () => {
        if (!iframe.src || iframe.src === "about:blank") return;
        this.trailerTimer = setTimeout(() => {
          const l = this.$g("trailer-loader");
          if (l) l.style.display = "none";
        }, 1023);
      };
      iframe.src = `https://www.youtube-nocookie.com/embed/${ytKey}?autoplay=1&rel=0&enablejsapi=1`;
    }
    this.toggleAppModal("trailer", true);
  },
  openMediaLightbox: function (url) {
    if (!url) return;
    const loader = this.$g("media-lightbox-loader");
    if (loader) loader.style.display = "flex";
    const modal = this.$g("media-lightbox-modal");
    const img = this.$g("media-lightbox-img");
    if (img) {
      img.style.visibility = "visible";
      img.style.opacity = "";
      img.classList.remove("loaded");
      const onLoaded = () => {
        if (loader) loader.style.display = "none";
        img.classList.add("loaded");
        img.style.visibility = "visible";
      };
      img.onload = onLoaded;
      img.src = url;
      img.onerror = () => {
        if (loader) loader.style.display = "none";
      };
      if (img.complete && img.naturalWidth > 0) onLoaded();
    }
    if (modal) this._openOverlayModal(modal, "media_lightbox");
  },
  closeMediaLightbox(e, fromPop = false) {
    const loader = this.$g("media-lightbox-loader");
    if (loader) loader.style.display = "none";
    this._closeHistoryModal(
      "media-lightbox-modal",
      "media_lightbox",
      e,
      fromPop,
      ".media-lightbox-content",
      () => {
        const img = this.$g("media-lightbox-img");
        if (img) {
          img.classList.remove("loaded");
          img.src = "";
        }
      },
    );
  },
  async fetchMovieMedia(movieData) {
    if (!movieData) return [];
    const mId = String(movieData.id || "");
    if (mId.startsWith("ani_") || movieData.is_anilist) return [];
    const isTv =
      movieData.media_type === "tv" ||
      (!movieData.title && !!movieData.name) ||
      Array.isArray(movieData.seasons) ||
      !!movieData.first_air_date;
    const typePrefix = isTv ? "tv" : "movie";
    const cacheKey = `${typePrefix}_${mId}`;
    if (!this.movieMediaCache)
      this.movieMediaCache = this.$sessGet("str_c_moviemedia_v3", {}) || {};
    const hit =
      this.lruGet(this.movieMediaCache, cacheKey) ||
      this.lruGet(this.movieMediaCache, mId);
    if (hit) return hit;
    const MAX_MEDIA_ITEMS = 300;
    const results = [];
    const seenUrls = new Set();
    const addArt = (path) => {
      if (
        results.length >= MAX_MEDIA_ITEMS ||
        !path ||
        typeof path !== "string"
      )
        return;
      const isHttp = path.startsWith("http");
      const cleanPath = isHttp
        ? path
        : path.startsWith("/")
          ? path
          : "/" + path;
      const fullUrl = isHttp ? path : `${IMG_BASE}original${cleanPath}`;
      const thumbUrl = isHttp ? path : `${IMG_BASE}w780${cleanPath}`;
      if (seenUrls.has(fullUrl)) return;
      seenUrls.add(fullUrl);
      results.push({ url: fullUrl, thumb: thumbUrl });
    };
    const detailsEntry =
      this.getShowDetailsCache(`${typePrefix}_${mId}`) ||
      this.getShowDetailsCache(`${isTv ? "movie" : "tv"}_${mId}`) ||
      this.getShowDetailsCache(mId);
    const details = detailsEntry?.data || null;
    const langRank = (l) =>
      !l || l === "xx"
        ? 0
        : l === "en"
          ? 1
          : ["ja", "ko", "zh"].includes(l)
            ? 2
            : 3;
    const addImgs = (src) => {
      const list = Array.isArray(src?.backdrops)
        ? [...src.backdrops].sort(
            (a, b) => langRank(a?.iso_639_1) - langRank(b?.iso_639_1),
          )
        : [];
      for (
        let i = 0;
        i < list.length && results.length < MAX_MEDIA_ITEMS;
        i++
      ) {
        if (list[i]?.file_path) addArt(list[i].file_path);
      }
    };
    const existingImgs =
      movieData.images && movieData.images.backdrops
        ? movieData.images
        : details?.images || null;
    if (existingImgs) addImgs(existingImgs);
    if (results.length < MAX_MEDIA_ITEMS) {
      let tmdbId = movieData.id;
      if (typeof tmdbId === "string" && tmdbId.startsWith("tt")) {
        try {
          const found = await this._findTmdbByImdb(
            tmdbId,
            isTv,
            this.getTmdbMediaKey(),
          );
          if (found && !found._apiError) tmdbId = found.id;
        } catch (e) {}
      }
      if (tmdbId && !String(tmdbId).startsWith("ani_")) {
        try {
          const imgEndpoint = isTv
            ? `/tv/${tmdbId}/images`
            : `/movie/${tmdbId}/images`;
          const imgData = await this.api(
            imgEndpoint,
            {},
            this.getTmdbMediaKey(),
          );
          if (imgData) addImgs(imgData);
        } catch (e) {}
      }
    }
    if (
      results.length === 0 &&
      movieData.backdrop_path &&
      typeof movieData.backdrop_path === "string" &&
      movieData.backdrop_path.startsWith("/")
    ) {
      addArt(movieData.backdrop_path);
    }
    this.lruSet(this.movieMediaCache, cacheKey, results, null, 40);
    this.$sessSet("str_c_moviemedia_v3", this.movieMediaCache);
    return results;
  },
  renderMovieMediaSet(pageIdx, skipAnimate = false) {
    const grid = this.$g("si-media-grid");
    const counter = this.$g("si-media-counter");
    const prevBtn = this.$g("si-media-prev");
    const nextBtn = this.$g("si-media-next");
    if (!grid) return;
    const total = this.movieMediaState.items.length;
    if (total === 0) {
      grid.innerHTML = '<div class="si-media-empty">No media available</div>';
      if (counter) counter.innerText = "";
      if (prevBtn) prevBtn.disabled = true;
      if (nextBtn) nextBtn.disabled = true;
      return;
    }
    const capacity = this.getMediaPageCapacity();
    grid.setAttribute("data-count", String(capacity));
    const totalPages = Math.ceil(total / capacity);
    let page = pageIdx;
    if (page < 0) page = 0;
    if (page >= totalPages) page = totalPages - 1;
    this.movieMediaState.page = page;
    const start = page * capacity;
    const currentSet = this.movieMediaState.items.slice(
      start,
      start + capacity,
    );
    const fillGrid = () => {
      grid.innerHTML = currentSet
        .map(
          (item) =>
            '<div class="si-media-card pop-in" onclick="app.openMediaLightbox(\'' +
            item.url +
            '\')"><img src="' +
            (item.thumb || item.url) +
            '" alt="Art" loading="lazy" onload="this.classList.add(\'loaded\')" onerror="this.parentElement.remove()"></div>',
        )
        .join("");
    };
    if (skipAnimate) fillGrid();
    else this.animateHeight(this.$g("si-media-section"), fillGrid);
    if (counter)
      counter.innerText =
        totalPages > 1 ? `${page + 1} / ${totalPages}` : `${total} items`;
    if (prevBtn) prevBtn.disabled = page === 0;
    if (nextBtn) nextBtn.disabled = page >= totalPages - 1;
  },
  async openMovieMedia() {
    if (
      !this.currentShow ||
      String(this.currentShow.id).startsWith("ani_") ||
      this.currentShow.is_anilist
    )
      return;
    const triggerWrap = this.$g("si-media-trigger-wrap");
    const mediaGrid = this.$g("si-media-grid");
    const navControls = this.$g("si-media-nav-controls");
    const closeBtn = this.$g("si-gallery-close-btn");
    const prevBtn = this.$g("si-media-prev");
    const nextBtn = this.$g("si-media-next");
    const counter = this.$g("si-media-counter");
    const showId = this.currentShow.id;
    this.movieMediaState.active = true;
    const sec = this.$g("si-media-section");
    const openGridContainer = () => {
      if (triggerWrap) triggerWrap.style.display = "none";
      if (mediaGrid) mediaGrid.style.display = "grid";
      if (navControls) navControls.style.display = "inline-flex";
      if (closeBtn) {
        if (
          !closeBtn.querySelector("svg") &&
          typeof STATIC_ICONS !== "undefined" &&
          STATIC_ICONS["back-seasons"]
        ) {
          closeBtn.insertAdjacentHTML(
            "afterbegin",
            STATIC_ICONS["back-seasons"],
          );
        }
        closeBtn.style.display = "inline-flex";
      }
    };
    const showGrid = (mediaItems) => {
      this.movieMediaState.items = mediaItems;
      this.movieMediaState.id = showId;
      this.animateHeight(sec, () => {
        openGridContainer();
        this.renderMovieMediaSet(0, true);
      });
    };
    if (
      this.movieMediaState.id === showId &&
      this.movieMediaState.items.length > 0
    ) {
      showGrid(this.movieMediaState.items);
      return;
    }
    const capacity = this.getMediaPageCapacity();
    this.animateHeight(sec, () => {
      openGridContainer();
      if (mediaGrid) {
        mediaGrid.setAttribute("data-count", String(capacity));
        mediaGrid.innerHTML = Array(capacity)
          .fill('<div class="si-media-card"></div>')
          .join("");
      }
      if (counter) counter.innerText = "";
      if (prevBtn) prevBtn.disabled = true;
      if (nextBtn) nextBtn.disabled = true;
    });
    const items = await this.fetchMovieMedia(this.currentShow);
    if (
      !this.movieMediaState.active ||
      !this.currentShow ||
      String(this.currentShow.id) !== String(showId)
    )
      return;
    if (!items || items.length === 0) {
      this.closeMovieMedia();
      if (sec) sec.style.display = "none";
      return;
    }
    this.movieMediaState.items = items;
    this.movieMediaState.id = showId;
    if (items.length < capacity) {
      this.animateHeight(sec, () => this.renderMovieMediaSet(0, true));
    } else {
      this.renderMovieMediaSet(0, true);
    }
  },
  closeMovieMedia() {
    this.movieMediaState.active = false;
    const sec = this.$g("si-media-section");
    const triggerWrap = this.$g("si-media-trigger-wrap");
    const mediaGrid = this.$g("si-media-grid");
    const navControls = this.$g("si-media-nav-controls");
    const closeBtn = this.$g("si-gallery-close-btn");
    this.animateHeight(sec, () => {
      if (closeBtn) closeBtn.style.display = "none";
      if (navControls) navControls.style.display = "none";
      if (mediaGrid) mediaGrid.style.display = "none";
      if (triggerWrap) triggerWrap.style.display = "grid";
    });
  },
  openPerson: async function (
    personId,
    pushState = true,
    replaceState = false,
    department = "Acting",
  ) {
    if (!personId) return;
    const grid = this.$g("person-filmography-grid");
    const contentWrap = this.$g("person-content-wrap");
    const unifiedLoader = this.$g("person-unified-loader");
    if (
      !pushState &&
      this._restoreCachedCatalogView(
        "person",
        String(this.currentPersonId) === String(personId),
        grid,
        unifiedLoader,
        contentWrap,
        "personScrollPos",
        "",
      )
    )
      return;
    this.currentPersonId = personId;
    let normDept = (department || "Acting").trim();
    if (normDept)
      normDept =
        normDept.charAt(0).toUpperCase() + normDept.slice(1).toLowerCase();
    if (!normDept || normDept.toLowerCase() === "acting") normDept = "Acting";
    this.currentPersonDept = normDept;
    this._beginCatalogView("person", "person", "", unifiedLoader, contentWrap);
    const bioName = this.$g("person-bio-name");
    const bioText = this.$g("person-bio-text");
    const bioPic = this.$g("person-bio-pic");
    const bioPlaceholder = this.$g("person-bio-placeholder");
    const filmHeading = this.$g("person-filmography-title");
    const deptTitle =
      this.currentPersonDept === "Acting" || !this.currentPersonDept
        ? "Filmography"
        : this.currentPersonDept;
    if (filmHeading) filmHeading.textContent = deptTitle;
    if (bioName) bioName.textContent = "";
    if (bioText) {
      bioText.textContent = "";
      bioText.scrollTop = 0;
    }
    if (bioPic) {
      bioPic.style.display = "none";
      bioPic.removeAttribute("src");
    }
    if (bioPlaceholder) bioPlaceholder.style.display = "flex";
    if (grid) grid.innerHTML = "";
    ["person-titles-heading", "person-role-subheading"].forEach((id) => {
      const el = this.$g(id);
      if (el) {
        el.textContent = "";
        el.style.display = "none";
      }
    });
    const roleWrapEl = this.$g("person-role-select-wrap");
    if (roleWrapEl) roleWrapEl.style.display = "none";
    const cacheKey = `person_${personId}`;
    if (!this.personCache) this.personCache = {};
    let cached = this.personCache[cacheKey];
    if (!cached) {
      const key = this.getTmdbAnimeKey();
      try {
        const [details, credits] = await Promise.all([
          this.api(`/person/${personId}`, {}, key),
          this.api(`/person/${personId}/combined_credits`, {}, key),
        ]);
        if (details) {
          cached = { details, credits };
          this.personCache[cacheKey] = cached;
        }
      } catch (e) {
        console.error(e);
      }
    }
    if (
      this.currentView !== "person" ||
      String(this.currentPersonId) !== String(personId)
    )
      return;
    if (!cached || !cached.details) {
      this._finishCatalogView(
        grid,
        unifiedLoader,
        contentWrap,
        pushState,
        "personScrollPos",
        "Failed to load person details.",
      );
      return;
    }
    const p = cached.details;
    const name = p.name || "Person";
    document.title = name;
    const deptParam =
      this.currentPersonDept && this.currentPersonDept !== "Acting"
        ? "&dept=" + encodeURIComponent(this.currentPersonDept.toLowerCase())
        : "";
    this.syncHistoryUrl(
      { view: "person", id: personId, dept: this.currentPersonDept },
      name,
      `?view=person&id=${this.encodeUrlId(personId)}${deptParam}`,
      pushState,
      replaceState,
    );
    if (bioName) bioName.textContent = name;
    if (bioText)
      bioText.textContent = p.biography
        ? p.biography.trim()
        : "No biography available.";
    const profileImgPromise = p.profile_path
      ? this.preloadImgUrl(this.getImg(p.profile_path, "poster"), 850)
      : Promise.resolve(false);
    this.resolvePersonRoles(cached.credits);
    const roles = this.personAvailableRoles || [];
    let activeRole = this.currentPersonDept || "Acting";
    const matchedRole = roles.find(
      (r) => r.toLowerCase() === activeRole.toLowerCase(),
    );
    if (matchedRole) activeRole = matchedRole;
    else if (roles.length > 0) activeRole = roles[0];
    this.currentPersonDept = activeRole;
    if (filmHeading)
      filmHeading.textContent =
        roles.length > 1
          ? "Filmography"
          : activeRole === "Acting" || !activeRole
            ? "Filmography"
            : activeRole;
    this.syncPersonRoleUI(roles, activeRole);
    const targetCredits =
      this.personCreditsByRole && this.personCreditsByRole[activeRole]
        ? this.personCreditsByRole[activeRole]
        : [];
    await this.resolvePersonTvCreditYears(targetCredits);
    if (
      this.currentView !== "person" ||
      String(this.currentPersonId) !== String(personId)
    )
      return;
    this.personCredits = targetCredits;
    this.renderPersonFilmography(targetCredits);
    const cardImgPromises = this._preloadGridTopImgs(grid, 4);
    await Promise.all([profileImgPromise, cardImgPromises]);
    if (
      this.currentView !== "person" ||
      String(this.currentPersonId) !== String(personId)
    )
      return;
    if (bioPic && p.profile_path) {
      bioPic.src = this.getImg(p.profile_path, "poster");
      bioPic.style.display = "block";
      if (bioPlaceholder) bioPlaceholder.style.display = "none";
      bioPic.onerror = function () {
        this.style.display = "none";
        const ph = document.getElementById("person-bio-placeholder");
        if (ph) ph.style.display = "flex";
      };
    } else {
      if (bioPic) bioPic.style.display = "none";
      if (bioPlaceholder) bioPlaceholder.style.display = "flex";
    }
    this._finishCatalogView(
      grid,
      unifiedLoader,
      contentWrap,
      pushState,
      "personScrollPos",
    );
    if (bioText) bioText.scrollTop = 0;
  },
  resolvePersonRoles: function (credits) {
    const byRole = {};
    const seenByRole = {};
    const addCredit = (roleName, c) => {
      if (!c || !c.id || !c.poster_path) return;
      const type = c.media_type || (c.title ? "movie" : "tv");
      if (type !== "movie" && type !== "tv") return;
      if (this.isBlocked(c, type)) return;
      if (!byRole[roleName]) {
        byRole[roleName] = [];
        seenByRole[roleName] = new Set();
      }
      const key = `${type}_${c.id}`;
      if (seenByRole[roleName].has(key)) return;
      seenByRole[roleName].add(key);
      byRole[roleName].push(c);
    };
    if (credits && Array.isArray(credits.cast)) {
      credits.cast.forEach((c) => addCredit("Acting", c));
    }
    if (credits && Array.isArray(credits.crew)) {
      credits.crew.forEach((c) => {
        if (!c) return;
        const rawDept = String(c.department || "").trim();
        const rawJob = String(c.job || "").trim();
        let roleName = rawDept;
        if (rawDept.toLowerCase() === "creator" || /creator/i.test(rawJob)) {
          roleName = "Creator";
        } else if (
          rawDept.toLowerCase() === "writing" ||
          /^(?:writer|screenplay|story|characters?|teleplay)\b/i.test(rawJob)
        ) {
          roleName = "Writing";
        } else if (
          rawDept.toLowerCase() === "directing" ||
          /^(?:director|co-director)\b/i.test(rawJob)
        ) {
          roleName = "Directing";
        } else if (!roleName) {
          roleName = rawJob || "Crew";
        }
        addCredit(roleName, c);
      });
    }
    const roles = Object.keys(byRole).sort((a, b) => {
      const diff = byRole[b].length - byRole[a].length;
      if (diff !== 0) return diff;
      if (a === "Acting") return -1;
      if (b === "Acting") return 1;
      return a.localeCompare(b);
    });
    this.personCreditsByRole = byRole;
    this.personAvailableRoles = roles;
    return roles;
  },
  syncPersonRoleUI: function (roles, activeRole) {
    const wrap = this.$g("person-role-select-wrap");
    const sel = this.$g("person-role-select");
    const sub = this.$g("person-role-subheading");
    const hasMulti = Array.isArray(roles) && roles.length > 1;
    if (wrap && sel) {
      if (hasMulti) {
        sel.innerHTML = roles
          .map(
            (r) =>
              '<option value="' +
              r.replace(/"/g, "&quot;") +
              '"' +
              (r === activeRole ? " selected" : "") +
              ">" +
              r +
              "</option>",
          )
          .join("");
        wrap.style.display = "inline-flex";
      } else {
        sel.innerHTML = "";
        wrap.style.display = "none";
      }
    }
    if (sub) {
      if (hasMulti && activeRole) {
        sub.textContent = activeRole;
        sub.style.display = "block";
      } else {
        sub.textContent = "";
        sub.style.display = "none";
      }
    }
  },
  resolvePersonTvCreditYears: async function (targetCredits) {
    const tvCreditsToResolve = (targetCredits || []).filter((c) => {
      const type = c.media_type || (c.title ? "movie" : "tv");
      return (
        type === "tv" &&
        c.credit_id &&
        !c.earliest_air_date &&
        !c.credit_no_year
      );
    });
    if (tvCreditsToResolve.length === 0) return;
    const key = this.getTmdbAnimeKey();
    try {
      const batch = tvCreditsToResolve.slice(0, 12);
      const fetchPromises = batch.map((c) =>
        this.api("/credit/" + c.credit_id, {}, key).catch(() => null),
      );
      const creditDetails = await Promise.race([
        Promise.all(fetchPromises),
        new Promise((resolve) => setTimeout(() => resolve([]), 650)),
      ]);
      if (Array.isArray(creditDetails)) {
        creditDetails.forEach((res, i) => {
          if (res && res.media && batch[i]) {
            let regularEpAirDate = "",
              specialEpAirDate = "",
              regularSeaAirDate = "",
              specialSeaAirDate = "";
            let hasSeason1 = false,
              hasOnlyLaterSeasons = false;
            const minDate = (cur, d) => (!cur || d < cur ? d : cur);
            if (Array.isArray(res.media.episodes)) {
              for (const ep of res.media.episodes) {
                if (
                  ep?.air_date &&
                  typeof ep.air_date === "string" &&
                  ep.air_date.length >= 4
                ) {
                  if (ep.season_number !== 0)
                    regularEpAirDate = minDate(regularEpAirDate, ep.air_date);
                  else
                    specialEpAirDate = minDate(specialEpAirDate, ep.air_date);
                }
              }
            }
            if (Array.isArray(res.media.seasons)) {
              let nonZeroCount = 0,
                laterSeasonCount = 0;
              for (const sea of res.media.seasons) {
                if (!sea) continue;
                if (sea.season_number === 1) hasSeason1 = true;
                if (sea.season_number > 1) laterSeasonCount++;
                if (sea.season_number !== 0) nonZeroCount++;
                if (
                  sea.air_date &&
                  typeof sea.air_date === "string" &&
                  sea.air_date.length >= 4
                ) {
                  if (sea.season_number !== 0)
                    regularSeaAirDate = minDate(
                      regularSeaAirDate,
                      sea.air_date,
                    );
                  else
                    specialSeaAirDate = minDate(
                      specialSeaAirDate,
                      sea.air_date,
                    );
                }
              }
              if (
                nonZeroCount > 0 &&
                laterSeasonCount === nonZeroCount &&
                !hasSeason1
              )
                hasOnlyLaterSeasons = true;
            }
            let airDate =
              regularEpAirDate ||
              regularSeaAirDate ||
              specialEpAirDate ||
              specialSeaAirDate ||
              "";
            if (!airDate && !hasOnlyLaterSeasons) {
              airDate = res.media.first_air_date || res.media.air_date || "";
            }
            if (airDate) {
              batch[i].earliest_air_date = airDate;
            } else if (hasOnlyLaterSeasons) {
              batch[i].credit_no_year = true;
            }
          }
        });
      }
    } catch (err) {}
  },
  setPersonCreditRole: async function (role) {
    if (!role || !this.personCreditsByRole || !this.personCreditsByRole[role])
      return;
    this.currentPersonDept = role;
    this._setCatalogTypeFilter("person", "all", false);
    const filmHeading = this.$g("person-filmography-title");
    if (filmHeading)
      filmHeading.textContent =
        this.personAvailableRoles && this.personAvailableRoles.length > 1
          ? "Filmography"
          : role === "Acting" || !role
            ? "Filmography"
            : role;
    this.syncPersonRoleUI(this.personAvailableRoles, role);
    const targetCredits = this.personCreditsByRole[role] || [];
    await this.resolvePersonTvCreditYears(targetCredits);
    this.personCredits = targetCredits;
    this.renderPersonFilmography(targetCredits);
  },
  _syncCatalogFilterBar: function (scope, list, showBar) {
    const isSrc = scope === "source";
    const pfx = isSrc ? "sf" : "pf";
    const hasMovies = list.some(
      (c) => (c.media_type || (c.title ? "movie" : "tv")) === "movie",
    );
    const hasShows = list.some(
      (c) => (c.media_type || (c.title ? "movie" : "tv")) === "tv",
    );
    const mtWrap = this.$g(pfx + "-mtype-wrap");
    if (mtWrap)
      mtWrap.style.display = hasMovies && hasShows ? "inline-flex" : "none";
    const bar = this.$g(scope + "-catalog-filter-bar");
    if (bar) bar.style.display = showBar ? "flex" : "none";
    const cWrap = this.$g(pfx + "-country-wrap");
    if (cWrap)
      cWrap.style.display =
        this.getCountryOptions(scope).length > 1 ? "inline-flex" : "none";
    this.renderAllFilterTags(scope);
    if (isSrc) this.applySourceFilters();
    else this.applyPersonFilters();
  },
  renderPersonFilmography: function (creditsList) {
    const grid = this.$g("person-filmography-grid");
    if (!grid) return;
    if (!creditsList || creditsList.length === 0) {
      grid.innerHTML = '<div class="msg-box">No filmography available.</div>';
      return;
    }
    const filtered = creditsList.filter((c) => {
      if (!c || !c.id || !c.poster_path) return false;
      const type = c.media_type || (c.title ? "movie" : "tv");
      if (type !== "movie" && type !== "tv") return false;
      if (this.isBlocked && this.isBlocked(c, type)) return false;
      return true;
    });
    if (filtered.length === 0) {
      grid.innerHTML = '<div class="msg-box">No filmography available.</div>';
      return;
    }
    let birthYear = 0;
    const cached =
      this.personCache && this.personCache["person_" + this.currentPersonId];
    if (cached && cached.details && cached.details.birthday) {
      const bMatch = String(cached.details.birthday).match(/^(\d{4})/);
      if (bMatch) birthYear = parseInt(bMatch[1], 10);
    }
    const checkBirthYear = (val) => {
      if (!val || String(val).length < 4) return "";
      const yStr = String(val).substring(0, 4);
      return birthYear && parseInt(yStr, 10) < birthYear ? "" : yStr;
    };
    const getCreditYear = (c) => {
      if (c.credit_no_year) return "";
      if (c.earliest_air_date && typeof c.earliest_air_date === "string") {
        const y = checkBirthYear(c.earliest_air_date);
        if (y) return y;
      }
      if (
        c.release_date &&
        typeof c.release_date === "string" &&
        c.release_date.length >= 4
      )
        return c.release_date.substring(0, 4);
      if (
        c.air_date &&
        typeof c.air_date === "string" &&
        c.air_date.length >= 4
      )
        return c.air_date.substring(0, 4);
      const text =
        (c.character || "") + " " + (c.title || "") + " " + (c.name || "");
      const ym = text.match(/\b(19\d{2}|20\d{2})\b/);
      if (ym) {
        const yNum = parseInt(ym[1], 10);
        if (!birthYear || yNum >= birthYear) return String(yNum);
      }
      if (
        c.first_air_date &&
        typeof c.first_air_date === "string" &&
        c.first_air_date.length >= 4
      )
        return checkBirthYear(c.first_air_date);
      if (c.year) return checkBirthYear(c.year);
      return "";
    };
    const isActing =
      !this.currentPersonDept ||
      this.currentPersonDept.toLowerCase() === "acting";
    const enriched = filtered.map((c) => {
      const type = c.media_type || (c.title ? "movie" : "tv");
      let charName = (c.character || "").trim();
      if (charName && charName.includes("/")) {
        const seenChar = new Set();
        charName = charName
          .split(/\s*\/\s*/)
          .map((cp) => cp.trim())
          .filter((cp) => {
            const cpNorm = cp.toLowerCase();
            if (!cp || seenChar.has(cpNorm)) return false;
            seenChar.add(cpNorm);
            return true;
          })
          .join(" / ");
      }
      const yr = getCreditYear(c);
      const epCount =
        type === "tv" &&
        typeof c.episode_count === "number" &&
        c.episode_count > 0
          ? c.episode_count
          : 0;
      const epLabel = epCount
        ? epCount === 1
          ? "1 episode"
          : epCount + " episodes"
        : "";
      let rolePart;
      if (isActing) {
        rolePart = [epLabel, charName ? "as " + charName : ""]
          .filter(Boolean)
          .join(" ");
      } else {
        const jobTitle = (c.job || this.currentPersonDept || "").trim();
        rolePart = epLabel
          ? epLabel + (jobTitle ? " as " + jobTitle : "")
          : jobTitle;
      }
      const roleStr = rolePart ? (yr || "—") + " - " + rolePart : yr || "—";
      return Object.assign({}, c, { actingYear: yr, personRole: roleStr });
    });
    const datedShowIds = new Set(
      enriched.filter((c) => c.actingYear && c.id).map((c) => String(c.id)),
    );
    const cleanEnriched = enriched.filter((c) => {
      if (!c.actingYear && c.id && datedShowIds.has(String(c.id))) return false;
      return true;
    });
    const sortOrder = this.personYearSort || "desc";
    const sorted = [...cleanEnriched].sort((a, b) => {
      const yA = a.actingYear || "";
      const yB = b.actingYear || "";
      if (!yA && !yB) return 0;
      if (!yA) return 1;
      if (!yB) return -1;
      return sortOrder === "asc" ? yA.localeCompare(yB) : yB.localeCompare(yA);
    });
    this.personAllCredits = sorted;
    this._syncCatalogFilterBar("person", filtered, sorted.length > 0);
  },
  filterPersonKnownFor: function (list, sOrder = "desc") {
    const isActing =
      !this.currentPersonDept ||
      this.currentPersonDept.toLowerCase() === "acting";
    const checkCredit = (c, strict) => {
      const mType = c.media_type || (c.title ? "movie" : "tv");
      const gIds = c.genre_ids || (c.genres || []).map((g) => g.id || g);
      if (gIds.includes(10767) || gIds.includes(10763)) return false;
      if (!isActing) return (c.vote_count || 0) >= (strict ? 20 : 1);
      const charStr = String(c.character || "");
      if (
        /\b(?:self|himself|herself|archive|uncredited)\b/i.test(charStr) ||
        gIds.includes(99)
      )
        return false;
      if (mType === "tv") {
        const eps = Number(c.episode_count) || 0;
        return strict ? eps >= 5 : eps >= 2;
      }
      const ord = typeof c.order === "number" ? c.order : 99;
      const votes = Number(c.vote_count) || 0;
      return strict ? ord <= 8 && (votes >= 15 || ord <= 3) : ord <= 15;
    };
    let filtered = list.filter((c) => checkCredit(c, true));
    if (filtered.length === 0)
      filtered = list.filter((c) => checkCredit(c, false));
    if (filtered.length === 0) filtered = [...list];
    const getScore = (c) => {
      const mType = c.media_type || (c.title ? "movie" : "tv");
      const pop =
        Math.log10((c.vote_count || 0) + 10) * 10 +
        Math.log10((c.popularity || 0) + 1) * 5;
      if (mType === "tv") {
        const eps = Math.min(Number(c.episode_count) || 1, 120);
        return pop * (1 + Math.log2(eps + 1) * 0.45);
      }
      const ord = typeof c.order === "number" ? c.order : 10;
      return pop * (1 + 6 / (ord + 2));
    };
    return filtered.sort((a, b) => {
      const yA = a.actingYear || "";
      const yB = b.actingYear || "";
      if (!yA && !yB) return getScore(b) - getScore(a);
      if (!yA) return 1;
      if (!yB) return -1;
      const yCmp =
        sOrder === "asc" ? yA.localeCompare(yB) : yB.localeCompare(yA);
      if (yCmp !== 0) return yCmp;
      return getScore(b) - getScore(a);
    });
  },
  toggleCatalogMediaTypeDropdown: function (scope) {
    const pfx = scope === "source" ? "sf" : "pf";
    const drop = this.$g(pfx + "-mtype-drop");
    if (!drop) return;
    if (drop.style.display === "block") {
      drop.style.display = "none";
      drop.innerHTML = "";
      drop.style.minWidth = "";
      drop.style.width = "";
      return;
    }
    const opts = [
      { val: "movie", name: "Movies" },
      { val: "tv", name: "Shows" },
    ];
    const cur =
      (scope === "source" ? this.sourceTypeFilter : this.personTypeFilter) ||
      "all";
    const items = opts.map((o) => {
      const selCls = o.val === cur ? " is-selected" : "";
      return (
        '<div class="comp-net-item' +
        selCls +
        '" data-opt-id="' +
        o.val +
        '" onclick="app.selectCatalogMediaType(\'' +
        o.val +
        "','" +
        o.name +
        "','" +
        scope +
        "')\"><span>" +
        o.name +
        "</span></div>"
      );
    });
    this.setDropHtml(drop, items.join(""));
  },
  selectCatalogMediaType: function (val, name, scope) {
    const isSrc = scope === "source";
    const cur = isSrc
      ? this.sourceTypeFilter || "all"
      : this.personTypeFilter || "all";
    const next = val || "all";
    if (cur === next) return;
    this._setCatalogTypeFilter(scope, next, false);
    const pfx = isSrc ? "sf" : "pf";
    const drop = this.$g(pfx + "-mtype-drop");
    if (drop) {
      drop.querySelectorAll(".comp-net-item").forEach((el) => {
        el.classList.toggle(
          "is-selected",
          el.getAttribute("data-opt-id") === next,
        );
      });
    }
    this._updateCatalogFilterToggleUI(scope);
  },
  clearCatalogMediaType: function (scope) {
    this._setCatalogTypeFilter(scope, "all", false);
    const pfx = scope === "source" ? "sf" : "pf";
    const drop = this.$g(pfx + "-mtype-drop");
    if (drop) {
      drop.querySelectorAll(".comp-net-item").forEach((el) => {
        el.classList.remove("is-selected");
      });
    }
    this._updateCatalogFilterToggleUI(scope);
    const inp = this.$g(pfx + "-mtype-input");
    if (inp) inp.focus();
  },
  _setCatalogTypeFilter: function (scope, type, apply = true) {
    const isSrc = scope === "source";
    const pfx = isSrc ? "sf" : "pf";
    const val = type || "all";
    this[isSrc ? "sourceTypeFilter" : "personTypeFilter"] = val;
    const hEl = this.$g(pfx + "-mtype");
    const inpEl = this.$g(pfx + "-mtype-input");
    const clrEl = this.$g(pfx + "-mtype-clear");
    const isCustom = val !== "all";
    if (hEl) hEl.value = val;
    if (inpEl) {
      inpEl.value = "";
      inpEl.classList.toggle("has-selection", isCustom);
      inpEl.style.paddingLeft = "12px";
      inpEl.style.paddingRight = "12px";
      inpEl.style.textAlign = "left";
      inpEl.style.width = "72px";
    }
    if (clrEl) clrEl.style.display = "none";
    if (apply) {
      if (isSrc) this.applySourceFilters();
      else this.applyPersonFilters();
    }
  },
  _appendCardBatch: function (grid, items) {
    grid.insertAdjacentHTML(
      "beforeend",
      items
        .map((item) =>
          this.buildCard(
            item,
            item.media_type || (item.title ? "movie" : "tv"),
          ),
        )
        .join(""),
    );
    this.markImgsLoaded(grid.querySelectorAll("img"));
    return items.length;
  },
  loadMorePersonFilmography: function () {
    const list = this.personFilteredCredits || this.personAllCredits;
    if (!list || this.personRenderedCount >= list.length) return;
    const grid = this.$g("person-filmography-grid");
    if (!grid) return;
    const nextBatch = list.slice(
      this.personRenderedCount,
      this.personRenderedCount + 30,
    );
    if (nextBatch.length === 0) return;
    this.personRenderedCount += this._appendCardBatch(grid, nextBatch);
    this.bindPersonTvCardClicks();
  },
  bindPersonTvCardClicks: function () {
    const grid = this.$g("person-filmography-grid");
    if (!grid) return;
    const credits = this.personFilteredCredits || this.personAllCredits || [];
    const allCards = Array.from(grid.querySelectorAll(".poster-card"));
    allCards.forEach((card, idx) => {
      if (card.dataset.showType !== "tv" || card.dataset.peBound === "1")
        return;
      card.dataset.peBound = "1";
      const sid = card.dataset.showId;
      const idxCredit =
        credits[idx] && String(credits[idx].id) === String(sid)
          ? credits[idx]
          : null;
      const exactCredit =
        idxCredit || credits.find((c) => String(c.id) === String(sid)) || null;
      card.onclick = (e) => {
        if (e.target && e.target.closest(".bookmark-btn")) return;
        if (e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        this.openPersonEpisodesModal(sid, exactCredit);
      };
    });
  },
  openShowCastEpisodesModal: async function (personId) {
    const showData = this.currentShow;
    if (!showData || !personId) return;
    const showTmdbId = String(showData.id || "").startsWith("ani_")
      ? this.animeCache?.[String(showData.id)]?.tmdbId || ""
      : showData.id || "";
    if (!showTmdbId) {
      this.openPerson(personId);
      return;
    }
    const castList = Array.isArray(showData.credits?.cast)
      ? showData.credits.cast
      : [];
    const aggCast = Array.isArray(showData.aggregate_credits?.cast)
      ? showData.aggregate_credits.cast
      : [];
    const person =
      castList.find((c) => String(c.id) === String(personId)) ||
      aggCast.find((c) => String(c.id) === String(personId)) ||
      null;
    if (!person) {
      this.openPerson(personId);
      return;
    }
    const isAnime = Boolean(
      showData.isAnime || this.isAnimeItem(showData) || showData.is_anilist,
    );
    const isAnimation = Boolean(isAnime || this.isAnimData(showData));
    const aggHit =
      aggCast.find((ac) => String(ac.id) === String(personId)) || null;
    const rolesArr =
      Array.isArray(person.roles) && person.roles.length > 0
        ? person.roles
        : aggHit?.roles || null;
    const role = this.formatCastCharacter(person, isAnimation, rolesArr);
    const aniCharMap = isAnime ? this._siCastAniCharMap || null : null;
    const imgUrl = this.resolveCastImgUrl(person, isAnime, aniCharMap, role);
    const aniId = isAnime ? this._getShowAniId(showData) : null;
    const epCount =
      typeof aggHit?.total_episode_count === "number" &&
      aggHit.total_episode_count > 0
        ? aggHit.total_episode_count
        : typeof person.total_episode_count === "number" &&
            person.total_episode_count > 0
          ? person.total_episode_count
          : null;
    const synthCredit = {
      id: showTmdbId,
      name: showData.name || showData.title || "",
      title: showData.title || showData.name || "",
      character: role || person.character || "",
      episode_count: epCount,
      credit_id: person.credit_id || aggHit?.roles?.[0]?.credit_id || null,
      poster_path: showData.poster_path || "",
    };
    this.openPersonEpisodesModal(showTmdbId, synthCredit, {
      fromShowinfo: true,
      personId: String(person.id),
      personName: person.name || "Actor",
      personImg: imgUrl || "",
      isAnime,
      role,
      aniId,
      person,
    });
  },
  _schedulePeRetry: function (reqId, modal, loaderEl, epListEl, retryFn) {
    this._peFailCount = (this._peFailCount || 0) + 1;
    const waitMs = Math.min(8000, this._peFailCount * 2000);
    if (loaderEl) loaderEl.style.display = "flex";
    if (epListEl)
      epListEl.innerHTML =
        '<div class="pe-empty pe-retry-msg" style="color:#aaaaaa;"></div>';
    const isPeActive = () =>
      reqId === this._peReqId && modal && modal.classList.contains("active");
    this._scheduleAutoRetry(
      "_peRetryTimer",
      "_peCountdownInterval",
      waitMs,
      "Connection timed out. Retrying in ",
      isPeActive,
      (msg) => {
        const msgEl = epListEl ? epListEl.querySelector(".pe-retry-msg") : null;
        if (msgEl) msgEl.textContent = msg;
      },
      retryFn,
    );
  },
  openPersonEpisodesModal: async function (tvId, credit = null, opts = null) {
    const modal = this.$g("person-ep-modal");
    if (!modal || !tvId) return;
    this._clearRetryTimers("_peRetryTimer", "_peCountdownInterval");
    const peKey =
      String(tvId) +
      "_" +
      String((opts && opts.personId) || this.currentPersonId || "");
    if (this._peRetryKey !== peKey) {
      this._peRetryKey = peKey;
      this._peFailCount = 0;
    }
    const reqId = (this._peReqId = (this._peReqId || 0) + 1);
    const fromShowinfo = Boolean(opts && opts.fromShowinfo);
    const pid = String(
      (fromShowinfo ? opts.personId : this.currentPersonId) || "",
    );
    const posterEl = this.$g("pe-poster");
    const titleEl = this.$g("pe-title");
    const subEl = this.$g("pe-sub");
    const seasonsRow = this.$g("pe-seasons-row");
    const seasonLabelEl = modal.querySelector(".pe-season-label");
    const seasonContainerEl = modal.querySelector(".pe-seasons-container");
    const epListEl = this.$g("pe-list");
    const loaderEl = this.$g("pe-loader");
    if (seasonLabelEl) seasonLabelEl.style.display = "";
    if (seasonContainerEl) seasonContainerEl.style.display = "";
    const showName = (credit && (credit.name || credit.title)) || "Show";
    const hdrTitle = fromShowinfo ? opts.personName || "Actor" : showName;
    const setPePoster = (path, isDirectUrl = false) => {
      if (!posterEl) return;
      if (path) {
        posterEl.src = isDirectUrl ? path : this.getImg(path, "poster");
        posterEl.style.opacity = "1";
        posterEl.style.visibility = "visible";
        posterEl.style.display = "block";
        this.markImgsLoaded([posterEl]);
      } else {
        posterEl.removeAttribute("src");
        posterEl.style.display = "none";
      }
    };
    setPePoster(
      fromShowinfo
        ? opts.personImg || ""
        : (credit && credit.poster_path) || "",
      fromShowinfo,
    );
    if (titleEl)
      titleEl.innerHTML =
        "<span>" +
        hdrTitle +
        '</span><span class="pe-title-arrow">&#8250;</span>';
    const epCnt =
      credit &&
      typeof credit.episode_count === "number" &&
      credit.episode_count > 0
        ? credit.episode_count === 1
          ? "1 episode"
          : credit.episode_count + " episodes"
        : "";
    const yrInit = credit && credit.actingYear ? credit.actingYear : "";
    if (subEl) subEl.textContent = [epCnt, yrInit].filter(Boolean).join(" • ");
    if (seasonsRow) seasonsRow.innerHTML = "";
    if (epListEl) epListEl.innerHTML = "";
    if (loaderEl) loaderEl.style.display = "flex";
    this._peState = {
      tvId: String(tvId),
      roleText: (credit && (credit.character || credit.job)) || "",
      isMainCast: false,
      epMap: null,
      activeSeason: 1,
      mode: fromShowinfo ? "showinfo_cast" : "person",
      personId: pid,
    };
    this._openOverlayModal(modal, "person_ep");
    if (fromShowinfo && opts.isAnime && !opts.personImg && opts.aniId) {
      this.fetchAniCharacters(opts.aniId)
        .then((map) => {
          if (
            reqId !== this._peReqId ||
            !modal.classList.contains("active") ||
            !map
          )
            return;
          this._siCastAniCharMap = map;
          const charUrl = this.resolveCastImgUrl(
            opts.person,
            true,
            map,
            opts.role || "",
          );
          if (charUrl) setPePoster(charUrl, true);
        })
        .catch(() => {});
    }
    const schedulePeRetry = (retryFn) =>
      this._schedulePeRetry(reqId, modal, loaderEl, epListEl, retryFn);
    try {
      const key = this.getTmdbMediaKey();
      const cachedShow =
        this.currentShow &&
        String(this.currentShow.id) === String(tvId) &&
        Array.isArray(this.currentShow.seasons) &&
        this.currentShow.seasons.length > 0
          ? this.currentShow
          : null;
      const creditReq =
        credit && credit.credit_id
          ? this.api("/credit/" + credit.credit_id, {}, key).catch(() => ({
              _apiError: true,
            }))
          : Promise.resolve(null);
      const [showData, credData, creditDetail] = await Promise.all([
        cachedShow
          ? Promise.resolve(cachedShow)
          : this.api("/tv/" + tvId, {}, key).catch(() => ({ _apiError: true })),
        this.api("/tv/" + tvId + "/credits", {}, key).catch(() => ({
          _apiError: true,
        })),
        creditReq,
      ]);
      if (reqId !== this._peReqId || !modal.classList.contains("active"))
        return;
      if (!showData || !showData.id) {
        if (!showData || (showData._apiError && showData._status !== 404)) {
          schedulePeRetry(() =>
            this.openPersonEpisodesModal(tvId, credit, opts),
          );
          return;
        }
        if (loaderEl) loaderEl.style.display = "none";
        if (epListEl)
          epListEl.innerHTML =
            '<div class="pe-empty">Unable to load show details.</div>';
        return;
      }
      const hasCreditErr = Boolean(
        creditDetail && creditDetail._apiError && creditDetail._status !== 404,
      );
      if (!fromShowinfo) {
        if (showData.poster_path) setPePoster(showData.poster_path);
        if (titleEl)
          titleEl.innerHTML =
            "<span>" +
            (showData.name || showData.title || showName) +
            '</span><span class="pe-title-arrow">&#8250;</span>';
      }
      const firstYr = (showData.first_air_date || "").substring(0, 4);
      const lastYr = (showData.last_air_date || "").substring(0, 4);
      const yrRange = firstYr
        ? lastYr && lastYr !== firstYr
          ? firstYr + "–" + lastYr
          : firstYr
        : yrInit;
      const totalEpTxt =
        epCnt ||
        (showData.number_of_episodes
          ? showData.number_of_episodes + " episodes"
          : "");
      if (subEl)
        subEl.textContent = [totalEpTxt, yrRange].filter(Boolean).join(" • ");
      const inMainCast = Boolean(
        (credData?.cast || []).some((m) => String(m.id) === pid),
      );
      const highEpCount = Boolean(
        credit &&
        typeof credit.episode_count === "number" &&
        showData.number_of_episodes &&
        credit.episode_count >=
          Math.min(
            12,
            Math.max(4, Math.round(showData.number_of_episodes * 0.35)),
          ),
      );
      const isMainCast = inMainCast || highEpCount;
      let allAiredSeasons = (showData.seasons || []).filter(
        (s) => s && s.season_number > 0 && this.isSeasonAired(s),
      );
      if (allAiredSeasons.length === 0)
        allAiredSeasons = (showData.seasons || []).filter(
          (s) => s && s.season_number > 0,
        );
      if (
        allAiredSeasons.length === 0 &&
        showData.seasons &&
        showData.seasons.length > 0
      )
        allAiredSeasons = showData.seasons;
      const epMap = {};
      const creditMediaEps =
        creditDetail &&
        creditDetail.media &&
        Array.isArray(creditDetail.media.episodes)
          ? creditDetail.media.episodes
          : [];
      if (creditMediaEps.length > 0) {
        const filteredEps = creditMediaEps.filter(
          (ep) => ep && Number(ep.season_number) > 0,
        );
        filteredEps.forEach((ep) => {
          const sNum = Number(ep.season_number);
          if (!epMap[sNum]) epMap[sNum] = [];
          if (
            !epMap[sNum].some(
              (x) => Number(x.episode_number) === Number(ep.episode_number),
            )
          )
            epMap[sNum].push(ep);
        });
        Object.keys(epMap).forEach((k) => {
          epMap[k].sort(
            (a, b) => Number(a.episode_number) - Number(b.episode_number),
          );
        });
      }
      const creditMediaSeasons =
        creditDetail &&
        creditDetail.media &&
        Array.isArray(creditDetail.media.seasons)
          ? creditDetail.media.seasons
          : [];
      const creditSeasonNums = Array.from(
        new Set(
          creditMediaSeasons
            .filter((s) => s && Number(s.season_number) > 0)
            .map((s) => Number(s.season_number)),
        ),
      ).sort((a, b) => a - b);
      let tier2Seasons = null;
      const fetchSeasonMatchBatch = async (nums, fallbackToRaw) => {
        let anyErr = false;
        for (let i = 0; i < nums.length; i += 5) {
          const batch = nums.slice(i, i + 5);
          const batchRes = await Promise.all(
            batch.map((n) =>
              this.api("/tv/" + tvId + "/season/" + n, {}, key).catch(() => ({
                _apiError: true,
              })),
            ),
          );
          if (reqId !== this._peReqId || !modal.classList.contains("active"))
            return false;
          batch.forEach((n, bi) => {
            const sRes = batchRes[bi];
            if (sRes && sRes._apiError && sRes._status !== 404) {
              anyErr = true;
              return;
            }
            const rawEps =
              sRes && Array.isArray(sRes.episodes) ? sRes.episodes : [];
            const matched = this._filterEpsByPerson(rawEps, pid);
            if (matched.length > 0) epMap[n] = matched;
            else if (fallbackToRaw && rawEps.length > 0) epMap[n] = rawEps;
          });
        }
        if (anyErr && Object.keys(epMap).length === 0) return "retry";
        return true;
      };
      const missingCreditSeasons = creditSeasonNums.filter((n) => !epMap[n]);
      if (missingCreditSeasons.length > 0) {
        if (isMainCast && Object.keys(epMap).length === 0) {
          tier2Seasons = creditSeasonNums.map(
            (n) =>
              allAiredSeasons.find((s) => Number(s.season_number) === n) || {
                season_number: n,
              },
          );
        } else {
          const batchOut = await fetchSeasonMatchBatch(
            missingCreditSeasons,
            true,
          );
          if (batchOut === "retry") {
            schedulePeRetry(() =>
              this.openPersonEpisodesModal(tvId, credit, opts),
            );
            return;
          }
          if (!batchOut) return;
        }
      }
      if (
        Object.keys(epMap).length === 0 &&
        !tier2Seasons &&
        !isMainCast &&
        pid &&
        allAiredSeasons.length > 0
      ) {
        const batchOut = await fetchSeasonMatchBatch(
          allAiredSeasons.map((s) => s.season_number),
          false,
        );
        if (batchOut === "retry") {
          schedulePeRetry(() =>
            this.openPersonEpisodesModal(tvId, credit, opts),
          );
          return;
        }
        if (!batchOut) return;
      }
      if (hasCreditErr && Object.keys(epMap).length === 0 && !isMainCast) {
        schedulePeRetry(() => this.openPersonEpisodesModal(tvId, credit, opts));
        return;
      }
      let resolvedSeasons = [];
      const epMapKeys = Object.keys(epMap)
        .map(Number)
        .sort((a, b) => a - b);
      if (epMapKeys.length > 0) {
        resolvedSeasons = epMapKeys.map(
          (n) =>
            allAiredSeasons.find((s) => Number(s.season_number) === n) || {
              season_number: n,
            },
        );
        this._peState.epMap = epMap;
      } else if (tier2Seasons && tier2Seasons.length > 0) {
        resolvedSeasons = tier2Seasons;
      } else if (isMainCast) {
        resolvedSeasons = allAiredSeasons;
      }
      resolvedSeasons = resolvedSeasons.filter(
        (s) => s && Number(s.season_number) > 0,
      );
      this._peState.isMainCast = isMainCast;
      if (resolvedSeasons.length === 0) {
        if (seasonLabelEl) seasonLabelEl.style.display = "none";
        if (seasonContainerEl) seasonContainerEl.style.display = "none";
        if (loaderEl) loaderEl.style.display = "none";
        if (epListEl)
          epListEl.innerHTML =
            '<div class="pe-empty">No credited episodes found for this title.</div>';
        return;
      }
      const initSeason = (
        resolvedSeasons.find((s) => Number(s.season_number) > 0) ||
        resolvedSeasons[0]
      ).season_number;
      this._peState.activeSeason = initSeason;
      if (seasonsRow) {
        seasonsRow.innerHTML = resolvedSeasons
          .map(
            (s) =>
              '<button type="button" class="pe-season-btn' +
              (s.season_number === initSeason ? " active" : "") +
              '" data-s="' +
              s.season_number +
              '" onclick="app.loadPersonModalSeason(' +
              s.season_number +
              ')">' +
              s.season_number +
              "</button>",
          )
          .join("");
        seasonsRow.scrollLeft = 0;
        this.setupScrollRowArrows();
        this.checkScrollArrow(seasonsRow);
      }
      this._peFailCount = 0;
      await this.loadPersonModalSeason(initSeason, reqId);
    } catch (e) {
      if (reqId === this._peReqId && modal.classList.contains("active")) {
        schedulePeRetry(() => this.openPersonEpisodesModal(tvId, credit, opts));
      }
    }
  },
  _filterEpsByPerson: function (eps, pid) {
    if (!pid || !Array.isArray(eps)) return eps || [];
    return eps.filter(
      (ep) =>
        (ep.guest_stars || []).some((g) => String(g.id) === pid) ||
        (ep.crew || []).some((cr) => String(cr.id) === pid),
    );
  },
  loadPersonModalSeason: async function (seasonNum, parentReqId = null) {
    const st = this._peState;
    if (!st || !st.tvId) return;
    this._clearRetryTimers("_peRetryTimer", "_peCountdownInterval");
    const reqId = parentReqId || (this._peReqId = (this._peReqId || 0) + 1);
    st.activeSeason = seasonNum;
    const seasonsRow = this.$g("pe-seasons-row");
    if (seasonsRow) {
      seasonsRow
        .querySelectorAll(".pe-season-btn")
        .forEach((b) =>
          b.classList.toggle(
            "active",
            Number(b.dataset.s) === Number(seasonNum),
          ),
        );
    }
    const loaderEl = this.$g("pe-loader");
    const epListEl = this.$g("pe-list");
    const pid = String(st.personId || this.currentPersonId || "");
    let eps = null;
    if (st.epMap && Array.isArray(st.epMap[seasonNum])) {
      eps = st.epMap[seasonNum];
    } else {
      if (loaderEl) loaderEl.style.display = "flex";
      const modal = this.$g("person-ep-modal");
      const scheduleSeasonRetry = () =>
        this._schedulePeRetry(reqId, modal, loaderEl, epListEl, () =>
          this.loadPersonModalSeason(seasonNum, reqId),
        );
      try {
        const sData = st.isMainCast
          ? await this.fetchSeasonEpisodes(st.tvId, seasonNum)
          : await this.api(
              "/tv/" + st.tvId + "/season/" + seasonNum,
              {},
              this.getTmdbMediaKey(),
            );
        if (reqId !== this._peReqId) return;
        if (sData && sData._apiError && sData._status !== 404) {
          scheduleSeasonRetry();
          return;
        }
        const rawEps =
          sData && Array.isArray(sData.episodes) ? sData.episodes : [];
        eps =
          !st.isMainCast && pid ? this._filterEpsByPerson(rawEps, pid) : rawEps;
        this._peFailCount = 0;
      } catch (e) {
        if (
          reqId === this._peReqId &&
          modal &&
          modal.classList.contains("active")
        ) {
          scheduleSeasonRetry();
        }
        return;
      }
    }
    if (loaderEl) loaderEl.style.display = "none";
    if (!epListEl) return;
    if (!eps || eps.length === 0) {
      epListEl.innerHTML =
        '<div class="pe-empty">No credited appearances in Season ' +
        seasonNum +
        ".</div>";
      return;
    }
    const defaultRole = st.roleText || "";
    epListEl.innerHTML = eps
      .map((ep) => {
        const epYr = (ep.air_date || "").substring(0, 4);
        const yrStr = epYr ? " (" + epYr + ")" : "";
        let roleStr = defaultRole;
        if (!st.isMainCast && pid) {
          const gHit = (ep.guest_stars || []).find((g) => String(g.id) === pid);
          const cHit = (ep.crew || []).find((cr) => String(cr.id) === pid);
          if (gHit && gHit.character) roleStr = gHit.character;
          else if (cHit && cHit.job) roleStr = cHit.job;
        }
        const epName = ep.name || "Episode " + ep.episode_number;
        const isSpec = Number(seasonNum) === 0;
        const rowCls = isSpec ? "pe-ep-row" : "pe-ep-row clickable";
        const rowAct = isSpec
          ? ' style="cursor:default;"'
          : " onclick=\"app.goToEpisodeFromPersonModal('" +
            st.tvId +
            "'," +
            seasonNum +
            "," +
            ep.episode_number +
            ')"';
        return (
          '<div class="' +
          rowCls +
          '"' +
          rowAct +
          '><div class="pe-ep-title">S' +
          seasonNum +
          ".E" +
          ep.episode_number +
          " &bull; " +
          epName +
          yrStr +
          "</div>" +
          (roleStr ? '<div class="pe-ep-role">' + roleStr + "</div>" : "") +
          "</div>"
        );
      })
      .join("");
    epListEl.parentElement.scrollTop = 0;
  },
  _openOverlayModal: function (modal, stateName) {
    modal.classList.add("active");
    document.body.classList.add("modal-open");
    if (!window.history.state || window.history.state.modal !== stateName) {
      window.history.pushState(
        {
          ...(window.history.state || {}),
          modal: stateName,
          view: this.currentView,
        },
        "",
        window.location.href,
      );
    }
  },
  _dismissOverlayModal: function (id, stateName) {
    const modal = this.$g(id);
    const hadModalState = Boolean(
      window.history.state && window.history.state.modal === stateName,
    );
    if (modal) modal.classList.remove("active");
    this.syncModalOpen();
    return hadModalState;
  },
  _closeOverlayModal: function (id, stateName, e = null, fromPopState = false) {
    if (
      e &&
      e.target &&
      e.target.id !== id &&
      !e.target.closest(".pe-close-btn")
    )
      return;
    const modal = this.$g(id);
    if (!modal || !modal.classList.contains("active")) return;
    if (
      !fromPopState &&
      window.history.state &&
      window.history.state.modal === stateName
    ) {
      window.history.back();
      return;
    }
    modal.classList.remove("active");
    this.syncModalOpen();
  },
  closePersonEpisodesModal: function (e = null, fromPopState = false) {
    this._clearRetryTimers("_peRetryTimer", "_peCountdownInterval");
    this._closeOverlayModal("person-ep-modal", "person_ep", e, fromPopState);
  },
  openShowFromPersonModal: function () {
    const st = this._peState;
    const hadModalState = this._dismissOverlayModal(
      "person-ep-modal",
      "person_ep",
    );
    if (!st) return;
    if (st.mode === "showinfo_cast" && st.personId) {
      this.openPerson(st.personId, true, hadModalState);
    } else if (st.tvId) {
      this.openShowinfo(st.tvId, "tv", true, hadModalState);
    }
  },
  resolveAnimeVirtualSeason: function (
    tvId,
    tmdbSeason,
    epNum,
    seasonList = null,
    seqChain = null,
  ) {
    const tS = Number(tmdbSeason),
      eN = Number(epNum);
    if (isNaN(tS) || isNaN(eN)) return null;
    const list =
      seasonList ||
      (this.currentShow && String(this.currentShow.id) === String(tvId)
        ? this.currentShowSeasonList
        : null);
    if (
      Array.isArray(list) &&
      list.some((s) => s && s._tmdbSeason !== undefined)
    ) {
      const exact = list.find(
        (s) =>
          s &&
          !s._isSpecialGroup &&
          Number(s._tmdbSeason) === tS &&
          eN >= (s._epStart || 1) &&
          eN <= (s._epEnd || 99999),
      );
      if (exact) return Number(exact.season_number);
      const sameTmdb = list.filter(
        (s) => s && !s._isSpecialGroup && Number(s._tmdbSeason) === tS,
      );
      if (sameTmdb.length > 0)
        return Number(sameTmdb[sameTmdb.length - 1].season_number);
    }
    const cachedInfo = this.getShowAnimeInfo(tvId);
    const chain =
      seqChain ||
      cachedInfo?.sequelChain ||
      this.animeCache?.[String(tvId)]?.sequelChain ||
      this.animeCache?.[`${tvId}_s1`]?.sequelChain ||
      null;
    const isSingleTmdb = Boolean(
      this.currentShow &&
      String(this.currentShow.id) === String(tvId) &&
      (this.currentShow.seasons || []).filter((s) => this.isSeasonAired(s))
        .length <= 1,
    );
    if (
      Array.isArray(chain) &&
      chain.length > 1 &&
      (isSingleTmdb ||
        (Array.isArray(list) &&
          list.length > 1 &&
          !list.some((s) => s && s._tmdbSeason !== undefined)))
    ) {
      const res = this.resolveAnimeSequelEp(eN, chain);
      if (res && res.season) return Number(res.season);
    }
    return null;
  },
  goToEpisodeFromPersonModal: function (tvId, seasonNum, epNum) {
    const hadModalState = this._dismissOverlayModal(
      "person-ep-modal",
      "person_ep",
    );
    this._skipEpHistoryPush = true;
    const tmdbS = Number(seasonNum),
      epN = Number(epNum);
    const mappedS = this.resolveAnimeVirtualSeason(tvId, tmdbS, epN);
    const targetS = mappedS || tmdbS;
    this.pendingHighlightEpisode = {
      showId: String(tvId),
      season: targetS,
      tmdbSeason: tmdbS,
      episode: epN,
      needsHybridResolve: !mappedS,
    };
    this.showSeasons[tvId] = targetS;
    this.$storeSet("showSeasons", this.showSeasons);
    if (this.showEpPages) delete this.showEpPages[`${tvId}_${targetS}`];
    this.openShowinfo(tvId, "tv", true, hadModalState, true, true);
  },
  openEpisodeCastModal: async function (
    tvId,
    seasonNum,
    epNum,
    triggerEl = null,
  ) {
    const modal = this.$g("ep-cast-modal");
    if (!modal || !tvId) return;
    const reqId = (this._epcReqId = (this._epcReqId || 0) + 1);
    const titleEl = this.$g("epc-title");
    const toggleEl = this.$g("epc-cast-toggle");
    const listEl = this.$g("epc-list");
    const loaderEl = this.$g("epc-loader");
    this.epCastViewMode = "min";
    this._epCastState = null;
    const cardTitle =
      triggerEl && triggerEl.closest
        ? triggerEl.closest(".ep-card")?.querySelector(".ep-title")
            ?.textContent || ""
        : "";
    if (titleEl)
      titleEl.textContent = cardTitle || "S" + seasonNum + " E" + epNum;
    if (toggleEl) {
      toggleEl.style.display = "none";
      toggleEl.classList.remove("is-expanded");
    }
    if (listEl) {
      listEl.classList.remove("mode-pic");
      listEl.innerHTML = "";
    }
    if (loaderEl) loaderEl.style.display = "flex";
    this._openOverlayModal(modal, "ep_cast");
    try {
      const key = this.getTmdbMediaKey();
      const tmdbId =
        this.currentShow &&
        String(this.currentShow.id) === String(tvId) &&
        this.currentShow.tmdb_id
          ? this.currentShow.tmdb_id
          : tvId;
      if (String(tmdbId).startsWith("ani_")) {
        if (loaderEl) loaderEl.style.display = "none";
        if (listEl)
          listEl.innerHTML =
            '<div class="pe-empty">No episode cast credits available.</div>';
        return;
      }
      const data = await this.api(
        "/tv/" +
          tmdbId +
          "/season/" +
          seasonNum +
          "/episode/" +
          epNum +
          "/credits",
        {},
        key,
      ).catch(() => null);
      if (reqId !== this._epcReqId || !modal.classList.contains("active"))
        return;
      const cast = data && Array.isArray(data.cast) ? data.cast : [];
      const guests =
        data && Array.isArray(data.guest_stars) ? data.guest_stars : [];
      const seen = new Set();
      const merged = [];
      cast.concat(guests).forEach((p) => {
        if (!p || !p.id || !p.name) return;
        const pid = String(p.id);
        if (seen.has(pid)) return;
        seen.add(pid);
        merged.push(p);
      });
      if (loaderEl) loaderEl.style.display = "none";
      if (!listEl) return;
      if (merged.length === 0) {
        listEl.innerHTML =
          '<div class="pe-empty">No cast credits available for this episode.</div>';
        return;
      }
      const showData =
        this.currentShow && String(this.currentShow.id) === String(tvId)
          ? this.currentShow
          : null;
      const isAnime = Boolean(
        showData &&
        (showData.isAnime || this.isAnimeItem(showData) || showData.is_anilist),
      );
      const isAnimation = Boolean(
        isAnime || (showData && this.isAnimData(showData)),
      );
      this._epCastState = {
        list: merged,
        isAnime: isAnime,
        isAnimation: isAnimation,
        showData: showData,
        seasonNum: seasonNum,
        aniCharMap: null,
        fetchingAni: false,
      };
      if (toggleEl) toggleEl.style.display = "inline-flex";
      this.renderEpisodeCastList();
      if (listEl.parentElement) listEl.parentElement.scrollTop = 0;
    } catch (e) {
      if (reqId === this._epcReqId) {
        if (loaderEl) loaderEl.style.display = "none";
        if (listEl)
          listEl.innerHTML =
            '<div class="pe-empty">Error loading episode cast.</div>';
      }
    }
  },
  renderEpisodeCastList: function () {
    const listEl = this.$g("epc-list");
    const toggleEl = this.$g("epc-cast-toggle");
    const st = this._epCastState;
    const isPic = (this.epCastViewMode || "min") === "pic";
    if (toggleEl) toggleEl.classList.toggle("is-expanded", isPic);
    if (!listEl || !st || !Array.isArray(st.list) || st.list.length === 0)
      return;
    listEl.classList.toggle("mode-pic", isPic);
    const h = [];
    for (let i = 0; i < st.list.length; i++) {
      const p = st.list[i];
      let thumbHtml = "";
      if (isPic) {
        const cleanRole = this.formatCastCharacter(p, st.isAnimation, null);
        const imgUrl = this.resolveCastImgUrl(
          p,
          st.isAnime,
          st.aniCharMap,
          cleanRole,
        );
        const picTag = imgUrl
          ? '<img class="epc-thumb" src="' +
            imgUrl +
            '" loading="lazy" alt="" onload="this.classList.add(\'loaded\')" onerror="this.style.display=\'none\'">'
          : "";
        thumbHtml =
          '<div class="epc-thumb-wrap">' +
          CAST_PLACEHOLDER_SVG +
          picTag +
          "</div>";
      }
      const roleHtml = p.character
        ? '<div class="pe-ep-role">' + p.character + "</div>"
        : "";
      h.push(
        '<div class="pe-ep-row clickable" onclick="app.goToPersonFromEpCastModal(' +
          p.id +
          ')">' +
          thumbHtml +
          '<div class="epc-row-info"><div class="pe-ep-title">' +
          p.name +
          "</div>" +
          roleHtml +
          "</div></div>",
      );
    }
    listEl.innerHTML = h.join("");
    if (isPic) this.markImgsLoaded(listEl.querySelectorAll("img"));
  },
  toggleEpCastViewMode: function () {
    const st = this._epCastState;
    if (!st || !Array.isArray(st.list) || st.list.length === 0) return;
    const nextMode = (this.epCastViewMode || "min") === "min" ? "pic" : "min";
    this.epCastViewMode = nextMode;
    this.renderEpisodeCastList();
    if (
      nextMode === "pic" &&
      st.isAnime &&
      st.aniCharMap === null &&
      !st.fetchingAni
    ) {
      const aniId = this._getShowAniId(st.showData, st.seasonNum);
      if (aniId) {
        st.fetchingAni = true;
        this.fetchAniCharacters(aniId)
          .then((map) => {
            st.fetchingAni = false;
            st.aniCharMap = map || [];
            const modal = this.$g("ep-cast-modal");
            if (
              modal &&
              modal.classList.contains("active") &&
              this._epCastState === st &&
              (this.epCastViewMode || "min") === "pic"
            ) {
              this.renderEpisodeCastList();
            }
          })
          .catch(() => {
            st.fetchingAni = false;
          });
      } else {
        st.aniCharMap = [];
      }
    }
  },
  closeEpisodeCastModal: function (e = null, fromPopState = false) {
    this._closeOverlayModal("ep-cast-modal", "ep_cast", e, fromPopState);
  },
  goToPersonFromEpCastModal: function (personId) {
    const hadModalState = this._dismissOverlayModal("ep-cast-modal", "ep_cast");
    if (personId) this.openPerson(personId, true, hadModalState);
  },
  _setCatalogYearSort: function (scope, order) {
    const isSrc = scope === "source";
    const prop = isSrc ? "sourceYearSort" : "personYearSort";
    if (this[prop] === order) return;
    this[prop] = order;
    this.syncYearSortBtns(
      isSrc ? "source-year-sort" : "person-year-sort",
      order,
    );
    if (isSrc) {
      if (this.sourceAllTitles) this.applySourceFilters();
      else if (this.sourceTitles) this.renderSourceCatalog(this.sourceTitles);
    } else {
      if (this.personAllCredits) this.applyPersonFilters();
      else if (this.personCredits)
        this.renderPersonFilmography(this.personCredits);
    }
  },
  setPersonYearSort: function (order) {
    this._setCatalogYearSort("person", order);
  },
  resolveCompanyCategory: function (name, isAnime = false) {
    if (!name) return "Company";
    if (isAnime || /\b(studios?|animation|anime)\b/i.test(name))
      return "Studio";
    return "Company";
  },
  resolveNetworkCategory: function (name) {
    if (!name) return "Network";
    return this._PLAT_NET_RE.test(name) ||
      /\b(?:amc|espn|bet)\+(?!\w)/i.test(name)
      ? "Platform"
      : "Network";
  },
  getKnownNetworkProviderId: function (sourceId) {
    const netToProvMap = {
      213: "8",
      1024: "9",
      2739: "337",
      2552: "350",
      453: "15",
      3186: "1899",
      6703: "1899",
      4330: "531",
      3353: "386",
      1112: "283",
      318: "43",
      67: "37",
      4353: "520",
      6219: "583",
      1436: "188",
    };
    return netToProvMap[String(sourceId)] || null;
  },
  resolveNetworkWatchProviderId: async function (sourceId, networkName, key) {
    const known = this.getKnownNetworkProviderId(sourceId);
    if (known) return known;
    if (!networkName || this.resolveNetworkCategory(networkName) !== "Platform")
      return null;
    try {
      if (!this._movieWatchProvidersCache) {
        const wpRes = await this.api(
          "/watch/providers/movie",
          { watch_region: "US" },
          key,
        ).catch(() => null);
        if (wpRes && Array.isArray(wpRes.results))
          this._movieWatchProvidersCache = wpRes.results;
      }
      const list = this._movieWatchProvidersCache || [];
      const norm = (s) =>
        String(s || "")
          .toLowerCase()
          .replace(/\+/g, " plus ")
          .replace(/[^a-z0-9]+/g, " ")
          .trim();
      const target = norm(networkName);
      if (!target) return null;
      const exact = list.find((p) => norm(p.provider_name) === target);
      if (exact) return String(exact.provider_id);
      const aliasMap = {
        amazon: "amazon prime video",
        max: "max",
        "hbo max": "max",
        paramount: "paramount plus",
        peacock: "peacock premium",
      };
      const aliased = aliasMap[target];
      if (aliased) {
        const hit = list.find((p) => norm(p.provider_name) === aliased);
        if (hit) return String(hit.provider_id);
      }
    } catch (e) {}
    return null;
  },
  _restoreCachedCatalogView: function (
    view,
    sameEntity,
    grid,
    loader,
    content,
    scrollProp,
    fallbackTitle,
  ) {
    if (!sameEntity || !grid || !grid.children || grid.children.length === 0)
      return false;
    this.currentView = view;
    this.setActiveView(view, null);
    this.updateBackBtn(view);
    const titleEl = this.$g(
      view === "source" ? "source-name" : "person-bio-name",
    );
    const title = titleEl?.textContent?.trim() || fallbackTitle || "";
    if (title) document.title = title;
    if (loader) loader.style.display = "none";
    if (content) content.style.display = "block";
    if (this[scrollProp] > 0) {
      this.restoreScroll(this[scrollProp]);
      this[scrollProp] = 0;
    }
    return true;
  },
  _beginCatalogView: function (
    view,
    fallbackExploreType,
    fallbackTitle,
    unifiedLoader,
    contentWrap,
  ) {
    if (
      this.currentView === "people" ||
      this.currentView === "companies" ||
      (this.currentView === "explore" &&
        this.$g("explore-catalog")?.style.display !== "none")
    ) {
      if (!this.exploreScrollPos) this.exploreScrollPos = {};
      this.exploreScrollPos[this.exploreType || fallbackExploreType] =
        this.getScrollY();
      this.returnFromShowinfoToExplore = true;
    } else if (
      this.currentView === "showinfo" ||
      this.currentView === "movies" ||
      this.currentView === "shows" ||
      this.currentView === "series"
    ) {
      this.resetExploreRandom();
    }
    this.currentView = view;
    this.setActiveView(view, null);
    this.updateBackBtn(view);
    const titleEl = this.$g(
      view === "source" ? "source-name" : "person-bio-name",
    );
    const title = titleEl?.textContent?.trim() || fallbackTitle || "";
    if (title) document.title = title;
    this._scrollToY(0);
    if (unifiedLoader) unifiedLoader.style.display = "flex";
    if (contentWrap) contentWrap.style.display = "none";
    this._resetCatalogViewHeader(view);
  },
  _finishCatalogView: function (
    grid,
    unifiedLoader,
    contentWrap,
    pushState,
    scrollProp,
    failMsg = "",
  ) {
    if (failMsg) {
      if (unifiedLoader) unifiedLoader.style.display = "none";
      if (contentWrap) contentWrap.style.display = "block";
      if (grid) grid.innerHTML = '<div class="msg-box">' + failMsg + "</div>";
      return false;
    }
    if (grid) this.markImgsLoaded(grid.querySelectorAll("img"));
    if (
      scrollProp === "sourceScrollPos" &&
      typeof this.renderStaticIcons === "function"
    )
      this.renderStaticIcons();
    if (unifiedLoader) unifiedLoader.style.display = "none";
    if (contentWrap) contentWrap.style.display = "block";
    if (!pushState && this[scrollProp] > 0) {
      this.restoreScroll(this[scrollProp]);
      this[scrollProp] = 0;
    }
    return true;
  },
  _tagMediaResults: function (res, type) {
    return res && Array.isArray(res.results)
      ? res.results.map((i) => Object.assign({}, i, { media_type: type }))
      : [];
  },
  _getSourceDiscoverParams: function (
    sourceType,
    sourceId,
    movieProvId,
    mediaType,
    page = 1,
  ) {
    const isNet = sourceType === "network";
    if (mediaType === "movie")
      return isNet && movieProvId
        ? {
            with_watch_providers: movieProvId,
            watch_region: "US",
            sort_by: "popularity.desc",
            page,
          }
        : { with_companies: sourceId, sort_by: "popularity.desc", page };
    return isNet
      ? { with_networks: sourceId, sort_by: "popularity.desc", page }
      : { with_companies: sourceId, sort_by: "popularity.desc", page };
  },
  _filterUniqueTitles: function (items, seen = new Set()) {
    const out = [];
    for (const item of items) {
      if (!item || !item.id) continue;
      const type = item.media_type || (item.title ? "movie" : "tv");
      const uKey = type + "_" + item.id;
      if (seen.has(uKey)) continue;
      seen.add(uKey);
      if (this.isBlocked(item, type)) continue;
      out.push(item);
    }
    return out;
  },
  openSource: async function (
    sourceId,
    sourceType = "company",
    sourceName = "",
    pushState = true,
    replaceState = false,
  ) {
    if (!sourceId) return;
    const grid = this.$g("source-titles-grid");
    const contentWrap = this.$g("source-content-wrap");
    const unifiedLoader = this.$g("source-unified-loader");
    if (
      !pushState &&
      this._restoreCachedCatalogView(
        "source",
        String(this.currentSourceId) === String(sourceId) &&
          this.currentSourceType === sourceType,
        grid,
        unifiedLoader,
        contentWrap,
        "sourceScrollPos",
        sourceName,
      )
    )
      return;
    this.currentSourceId = sourceId;
    this.currentSourceType = sourceType || "company";
    this._beginCatalogView(
      "source",
      "company",
      sourceName,
      unifiedLoader,
      contentWrap,
    );
    const catHeading = this.$g("source-cat-heading");
    const nameEl = this.$g("source-name");
    const locRow = this.$g("source-location-row");
    const locText = this.$g("source-location-text");
    const countHeading = this.$g("source-titles-heading");
    if (catHeading)
      catHeading.textContent = sourceType === "network" ? "Network" : "Company";
    if (nameEl) nameEl.textContent = sourceName || "";
    if (locRow) locRow.style.display = "none";
    if (locText) locText.textContent = "";
    if (countHeading) countHeading.textContent = "Titles";
    if (grid) grid.innerHTML = "";
    const cacheKey = `source_${sourceType}_${sourceId}`;
    if (!this.sourceCache) this.sourceCache = {};
    let cached = this.sourceCache[cacheKey];
    if (!cached) {
      const key = this.getTmdbAnimeKey();
      try {
        const isNet = sourceType === "network";
        let movieProvId = isNet
          ? this.getKnownNetworkProviderId(sourceId)
          : null;
        const makeMovParams = (p) =>
          this._getSourceDiscoverParams(
            sourceType,
            sourceId,
            movieProvId,
            "movie",
            p,
          );
        const makeTvParams = (p) =>
          this._getSourceDiscoverParams(
            sourceType,
            sourceId,
            movieProvId,
            "tv",
            p,
          );
        const initReqs = [
          this.api(
            `/${isNet ? "network" : "company"}/${sourceId}`,
            {},
            key,
          ).catch(() => null),
          this.api("/discover/tv", makeTvParams(1), key).catch(() => null),
        ];
        if (!isNet || movieProvId)
          initReqs.push(
            this.api("/discover/movie", makeMovParams(1), key).catch(
              () => null,
            ),
          );
        let [details, tvRes, movRes] = await Promise.all(initReqs);
        if (isNet && !movieProvId && details && details.name) {
          movieProvId = await this.resolveNetworkWatchProviderId(
            sourceId,
            details.name,
            key,
          );
          if (movieProvId)
            movRes = await this.api(
              "/discover/movie",
              makeMovParams(1),
              key,
            ).catch(() => null);
        }
        this.currentSourceMovieProviderId = movieProvId || null;
        const movTotalResults = movRes?.total_results || 0;
        const tvTotalResults = tvRes?.total_results || 0;
        const movTotalPages =
          movTotalResults > 0 ? movRes?.total_pages || 1 : 0;
        const tvTotalPages = tvTotalResults > 0 ? tvRes?.total_pages || 1 : 0;
        const totalResults = movTotalResults + tvTotalResults;
        this.sourceMoviePage = movTotalResults > 0 ? 1 : 0;
        this.sourceTvPage = tvTotalResults > 0 ? 1 : 0;
        this.sourceMovieTotalPages = movTotalPages;
        this.sourceTvTotalPages = tvTotalPages;
        this.sourceTotalResults = totalResults;
        const rawMov = this._tagMediaResults(movRes, "movie");
        const rawTv = this._tagMediaResults(tvRes, "tv");
        const maxPages = Math.max(movTotalPages, tvTotalPages);
        if (maxPages > 1) {
          const endMov =
            maxPages <= 5 ? movTotalPages : Math.min(2, movTotalPages);
          const endTv =
            maxPages <= 5 ? tvTotalPages : Math.min(2, tvTotalPages);
          const extraReqs = [];
          for (let p = 2; p <= endMov; p++) {
            extraReqs.push(
              this.api("/discover/movie", makeMovParams(p), key)
                .then((r) => ({ type: "movie", res: r }))
                .catch(() => null),
            );
          }
          for (let p = 2; p <= endTv; p++) {
            extraReqs.push(
              this.api("/discover/tv", makeTvParams(p), key)
                .then((r) => ({ type: "tv", res: r }))
                .catch(() => null),
            );
          }
          if (endMov > 1) this.sourceMoviePage = endMov;
          if (endTv > 1) this.sourceTvPage = endTv;
          const moreRes = await Promise.all(extraReqs);
          moreRes.forEach((item) => {
            if (item && item.res)
              (item.type === "movie" ? rawMov : rawTv).push(
                ...this._tagMediaResults(item.res, item.type),
              );
          });
        }
        const validTitles = this._filterUniqueTitles(
          this.zipInterleave([rawMov, rawTv], null),
        );
        cached = {
          details,
          titles: validTitles,
          totalResults,
          movieTotalResults: movTotalResults,
          tvTotalResults: tvTotalResults,
          moviePage: this.sourceMoviePage,
          tvPage: this.sourceTvPage,
          movieTotalPages: movTotalPages,
          tvTotalPages: tvTotalPages,
          movieProviderId: movieProvId || null,
        };
        if (cached.details) this.sourceCache[cacheKey] = cached;
      } catch (e) {
        console.error(e);
      }
    }
    if (
      this.currentView !== "source" ||
      String(this.currentSourceId) !== String(sourceId)
    )
      return;
    if (!cached || !cached.details) {
      this._finishCatalogView(
        grid,
        unifiedLoader,
        contentWrap,
        pushState,
        "sourceScrollPos",
        "Failed to load source details.",
      );
      return;
    }
    this.sourceTotalResults =
      cached.totalResults || (cached.titles ? cached.titles.length : 0);
    this.sourceMovieTotalResults = cached.movieTotalResults || 0;
    this.sourceTvTotalResults = cached.tvTotalResults || 0;
    this.sourceMoviePage = cached.moviePage || 0;
    this.sourceTvPage = cached.tvPage || 0;
    this.sourceMovieTotalPages = cached.movieTotalPages || 0;
    this.sourceTvTotalPages = cached.tvTotalPages || 0;
    this.currentSourceMovieProviderId = cached.movieProviderId || null;
    const sDetails = cached.details;
    const sTitles = cached.titles || [];
    const finalName = sDetails?.name || sourceName || "Source";
    document.title = finalName;
    this.syncHistoryUrl(
      { view: "source", id: sourceId, type: sourceType },
      finalName,
      `?view=source&type=${sourceType}&id=${this.encodeUrlId(sourceId)}`,
      pushState,
      replaceState,
    );
    let resolvedCat = "Company";
    if (sourceType === "network") {
      resolvedCat = this.resolveNetworkCategory(finalName);
    } else {
      const isAnimeSource = sTitles.some((t) => this.isAnimeItem(t));
      resolvedCat = this.resolveCompanyCategory(finalName, isAnimeSource);
    }
    this.sourceTitles = sTitles;
    this.renderSourceCatalog(this.sourceTitles);
    await this._preloadGridTopImgs(grid, 4);
    if (
      this.currentView !== "source" ||
      String(this.currentSourceId) !== String(sourceId)
    )
      return;
    if (catHeading) catHeading.textContent = resolvedCat;
    if (nameEl) nameEl.textContent = finalName;
    const logoWrap = this.$g("source-logo-wrap");
    const logoImg = this.$g("source-logo-img");
    if (logoWrap && logoImg) {
      logoWrap.style.background = "";
      logoImg.classList.remove("loaded");
      if (sDetails?.logo_path) {
        logoImg.src = this.getImg(sDetails.logo_path, "poster");
        logoWrap.style.display = "flex";
        if (logoImg.complete && logoImg.naturalWidth > 0)
          this.applyCompanyLogoBg(logoImg);
      } else {
        logoWrap.style.display = "none";
        logoImg.removeAttribute("src");
      }
    }
    const locParts = [];
    if (sDetails?.headquarters) locParts.push(sDetails.headquarters.trim());
    if (sDetails?.origin_country) {
      const cCode = sDetails.origin_country.trim();
      const cName = this.countryMap[cCode] || cCode;
      if (
        !sDetails.headquarters ||
        !sDetails.headquarters.toLowerCase().includes(cName.toLowerCase())
      ) {
        locParts.push(cName);
      }
    }
    if (locParts.length > 0 && locRow && locText) {
      locText.textContent = locParts.join(", ");
      locRow.style.display = "inline-flex";
    } else if (locRow) {
      locRow.style.display = "none";
    }
    this._finishCatalogView(
      grid,
      unifiedLoader,
      contentWrap,
      pushState,
      "sourceScrollPos",
    );
  },
  renderSourceCatalog: function (titles) {
    const grid = this.$g("source-titles-grid");
    const countHeading = this.$g("source-titles-heading");
    const sfMtypeWrap = this.$g("sf-mtype-wrap");
    const total = this.sourceTotalResults || (titles ? titles.length : 0);
    if (!titles || titles.length === 0) {
      if (sfMtypeWrap) sfMtypeWrap.style.display = "none";
      if (countHeading) countHeading.textContent = "0 Titles";
      if (grid) grid.innerHTML = '<div class="msg-box">No titles found.</div>';
      return;
    }
    const sortOrder = this.sourceYearSort || "desc";
    const curType = this.$g("sf-type")?.value;
    const sorted =
      curType && curType !== "popular" && curType !== ""
        ? [...titles]
        : this.sortMediaByYear([...titles], sortOrder);
    this.sourceAllTitles = sorted;
    this._syncCatalogFilterBar("source", titles, total > 0);
  },
  _resetCatalogViewHeader: function (scope) {
    const isSrc = scope === "source";
    const pfx = isSrc ? "sf" : "pf";
    this.syncYearSortBtns(scope + "-year-sort", "desc");
    this[scope + "YearSort"] = "desc";
    this._setCatalogTypeFilter(scope, "all", false);
    this[scope + "FilterExpanded"] = false;
    const multi = this[scope + "Multi"];
    if (multi)
      this[scope + "FilterKeys"].forEach((k) => {
        multi[k] = [];
      });
    const wrap = this.$g(scope + "-catalog-filter-bar");
    if (wrap) {
      wrap.style.display = "none";
      wrap.classList.add("minimized");
    }
    const tEl = this.$g(pfx + "-type");
    const tInp = this.$g(pfx + "-type-input");
    const tClr = this.$g(pfx + "-type-clear");
    if (tEl) tEl.value = "";
    if (tInp) {
      tInp.value = "";
      tInp.dataset.selLabel = "";
    }
    if (tClr) tClr.style.display = "none";
    this.updateTypeInputWidth(scope);
    this.renderAllFilterTags(scope);
    if (isSrc) this.updateSourceFilterToggleUI();
    else this.updatePersonFilterToggleUI();
    this[scope + "SearchOpen"] = false;
    this[scope + "SearchQuery"] = "";
    const sInp = this.$g(scope + "-search-input");
    if (sInp) sInp.value = "";
    this.updateCatalogSearchUI(scope);
  },
  loadMoreSourceCatalog: async function () {
    if (this.sourceLoadingMore) return;
    const grid = this.$g("source-titles-grid");
    if (!grid) return;
    const displayList = this.sourceFilteredTitles || this.sourceAllTitles;
    if (displayList && this.sourceRenderedCount < displayList.length) {
      const nextBatch = displayList.slice(
        this.sourceRenderedCount,
        this.sourceRenderedCount + 30,
      );
      if (nextBatch.length > 0) {
        this.sourceRenderedCount += this._appendCardBatch(grid, nextBatch);
        return;
      }
    }
    const hasFilterActive =
      this.sourceFilterKeys &&
      (this.sourceFilterKeys.some(
        (k) => this.getMultiList(k, null, "source").length > 0,
      ) ||
        (this.$g("sf-type")?.value &&
          this.$g("sf-type")?.value !== "popular") ||
        Boolean((this.sourceSearchQuery || "").trim()));
    if (hasFilterActive) return;
    const currentFilter = this.sourceTypeFilter || "all";
    const isNetWithProv =
      this.currentSourceType === "network" &&
      Boolean(this.currentSourceMovieProviderId);
    const canFetchMovie =
      currentFilter !== "tv" &&
      (this.currentSourceType === "company" || isNetWithProv) &&
      this.sourceMoviePage < this.sourceMovieTotalPages &&
      this.sourceMoviePage < 100;
    const canFetchTv =
      currentFilter !== "movie" &&
      this.sourceTvPage < this.sourceTvTotalPages &&
      this.sourceTvPage < 100;
    if (!canFetchMovie && !canFetchTv) return;
    this.sourceLoadingMore = true;
    const key = this.getTmdbAnimeKey();
    try {
      const fetchDisc = (mType, page) =>
        this.api(
          "/discover/" + mType,
          this._getSourceDiscoverParams(
            this.currentSourceType,
            this.currentSourceId,
            this.currentSourceMovieProviderId,
            mType,
            page,
          ),
          key,
        ).then((res) => this._tagMediaResults(res, mType));
      const reqs = [];
      if (canFetchMovie) reqs.push(fetchDisc("movie", ++this.sourceMoviePage));
      if (canFetchTv) reqs.push(fetchDisc("tv", ++this.sourceTvPage));
      const resultsLists = await Promise.all(reqs);
      if (this.currentView !== "source") return;
      const seen = new Set(
        (this.sourceAllTitles || []).map(
          (i) => (i.media_type || (i.title ? "movie" : "tv")) + "_" + i.id,
        ),
      );
      const newItems = this._filterUniqueTitles(
        [].concat(...resultsLists),
        seen,
      );
      if (newItems.length > 0) {
        this.sourceAllTitles.push(...newItems);
        let nextDisplayItems = newItems;
        if (currentFilter !== "all") {
          nextDisplayItems = newItems.filter(
            (item) =>
              (item.media_type || (item.title ? "movie" : "tv")) ===
              currentFilter,
          );
          this.sourceFilteredTitles = (this.sourceFilteredTitles || []).concat(
            nextDisplayItems,
          );
        } else {
          this.sourceFilteredTitles = this.sourceAllTitles;
        }
        const nextBatch = nextDisplayItems.slice(0, 30);
        if (nextBatch.length > 0)
          this.sourceRenderedCount += this._appendCardBatch(grid, nextBatch);
      }
    } catch (e) {
      console.error(e);
    } finally {
      this.sourceLoadingMore = false;
    }
  },
  setSourceYearSort: function (order) {
    this._setCatalogYearSort("source", order);
  },
});
