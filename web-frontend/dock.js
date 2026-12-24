var app = window.app || {};
Object.assign(app, {
  currentView: "",
  myList: {},
  customLists: [],
  myListSub: "hub",
  activeCustomListId: null,
  activePopoverShowId: null,
  watchedList: {},
  movieMediaCache: {},
  exploreSets: null,
  showEpPages: {},
  uiPrefs: {
    showBackdrop: true,
    titleLogo: true,
    randomHome: true,
    showcaseLimit: 24,
    turnOffAutoSlide: false,
    turnOffAnim: false,
    backdropQuality: "high",
    posterQuality: "high",
    logoQuality: "high",
  },
  sanitizeSimilarList(arr) {
    return Array.isArray(arr)
      ? arr.slice(0, 30).map((i) => this.sanitizeCardItem(i))
      : arr;
  },
  parseCompNetRule(cn) {
    if (!cn) return null;
    if (cn.startsWith("comp_"))
      return { type: "comp", id: cn.replace("comp_", "") };
    if (cn.startsWith("net_"))
      return { type: "net", id: cn.replace("net_", "") };
    if (cn.startsWith("prov_")) {
      const rawProv = cn.replace("prov_", "");
      return { type: "prov", ids: rawProv.split(",").filter(Boolean) };
    }
    if (cn.startsWith("plat_")) {
      const legacyMap = {
        netflix: "8",
        max: "1899",
        hulu: "15",
        disney: "337",
        prime: "9",
        apple: "350",
        paramount: "2303",
        peacock: "386",
        crunchyroll: "283",
      };
      const pId = legacyMap[cn.replace("plat_", "")];
      return pId ? { type: "prov", ids: [pId] } : null;
    }
    return { type: "raw", id: String(cn) };
  },
  preloadBg(path, onLoadCb, onErrCb) {
    if (!path || typeof onLoadCb !== "function") return;
    const pre = new Image();
    let done = false;
    const finish = (fn, val) => {
      if (done) return;
      done = true;
      if (typeof fn === "function") fn(val);
    };
    pre.onload = () => finish(onLoadCb, pre.src);
    pre.onerror = () => finish(onErrCb, null);
    pre.src = this.getImg(path, "backdrop");
    if (pre.complete && pre.naturalWidth > 0) finish(onLoadCb, pre.src);
  },
  _scrollToY(y) {
    window.scrollTo({ top: y, left: 0, behavior: "instant" });
    document.documentElement.scrollTop = y;
    document.body.scrollTop = y;
    if (document.scrollingElement) document.scrollingElement.scrollTop = y;
  },
  forceScrollTop(aggressive = false) {
    this._scrollToY(0);
    if (aggressive) {
      requestAnimationFrame(() => {
        this._scrollToY(0);
        requestAnimationFrame(() => this._scrollToY(0));
      });
      setTimeout(() => this._scrollToY(0), 50);
      setTimeout(() => this._scrollToY(0), 150);
    }
  },
  getScrollY() {
    return (
      window.scrollY ||
      window.pageYOffset ||
      document.documentElement.scrollTop ||
      (document.scrollingElement && document.scrollingElement.scrollTop) ||
      (document.body && document.body.scrollTop) ||
      0
    );
  },
  restoreScroll(targetY) {
    if (!targetY || targetY <= 0) return;
    const apply = () => this._scrollToY(targetY);
    apply();
    requestAnimationFrame(apply);
    setTimeout(apply, 30);
    setTimeout(apply, 100);
    setTimeout(apply, 250);
  },
  cacheMap: {
    ani: "aniCache",
    anime: "animeCache",
    tmdb: "tmdbCache",
    show: "showDetailsCache",
    episode: "episodeCache",
    omdb: "omdbRatingsCache",
    card: "cardItemCache",
    similar: "similarCache",
  },
  dirtyCaches: new Set(),
  flushPersistentCache(type) {
    const prop = this.cacheMap[type];
    if (!prop || !this[prop]) return;
    const source = this[prop];
    const keys = Object.keys(source);
    const cfg = (this.cacheCaps && this.cacheCaps[type]) || {
      session: 50,
      local: 30,
    };
    if (keys.length > cfg.session * 2) {
      const drop = keys.slice(0, keys.length - cfg.session * 2);
      for (let i = 0; i < drop.length; i++) delete source[drop[i]];
    }
    const sanMap = {
      episode: "sanitizeEpisodeSeason",
      show: "sanitizeShowDetails",
      similar: "sanitizeSimilarList",
      card: "sanitizeCardItem",
    };
    const fn = sanMap[type];
    const sanitizeItem = fn ? (item) => this[fn](item) : (item) => item;
    const buildSlice = (n) =>
      Object.fromEntries(
        keys.slice(-n).map((k) => [k, sanitizeItem(source[k])]),
      );
    const rawSess = this.packCacheRaw(buildSlice(cfg.session));
    try {
      sessionStorage.setItem(`str_c_${type}`, rawSess);
    } catch (e) {}
    const rawLocal = this.packCacheRaw(buildSlice(cfg.local));
    this.$storeSetRaw(`str_c_${type}`, rawLocal);
  },
  loadUiPrefs() {
    const data = this.$storeGet("ui_preferences");
    if (data) {
      this.uiPrefs = {
        ...this.uiPrefs,
        ...data,
      };
      this.uiPrefs.randomHome = true;
      this.uiPrefs.showcaseLimit = 24;
    }
    this.applyUiPrefs();
  },
  applyUiPrefs() {
    document.body.classList.toggle(
      "disable-animations",
      !!this.uiPrefs.turnOffAnim,
    );
    this.applyShowinfoBackdropPref(
      !this.uiPrefs || this.uiPrefs.showBackdrop !== false,
    );
    [
      ["pref-show-backdrop", "showBackdrop"],
      ["pref-title-logo", "titleLogo"],
      ["pref-turn-off-auto-slide", "turnOffAutoSlide"],
      ["pref-turn-off-anim", "turnOffAnim"],
    ].forEach(([id, prop]) => {
      const el = this.$g(id);
      if (el) el.checked = !!this.uiPrefs[prop];
    });
    [
      ["pref-backdrop-quality", "backdropQuality", "high"],
      ["pref-poster-quality", "posterQuality", "high"],
      ["pref-logo-quality", "logoQuality", "high"],
    ].forEach(([id, prop, def]) => {
      const el = this.$g(id);
      if (el) el.value = this.uiPrefs[prop] || def;
    });
  },
  _getShowinfoBackdrops() {
    const allBds = (this.currentShow?.images?.backdrops || []).filter(
      (b) => b.file_path,
    );
    const tlBds = allBds.filter((b) => !b.iso_639_1 || b.iso_639_1 === "xx");
    const eff = tlBds.length > 0 ? tlBds : allBds;
    return eff.length > 0
      ? eff.map((b) => b.file_path)
      : this.currentShow?.backdrop_path
        ? [this.currentShow.backdrop_path]
        : [];
  },
  applyShowinfoBackdropPref(showBd) {
    const v = this.$g("view-showinfo");
    const siHero = this.$g("si-hero");
    const siBg = this.$g("si-bg");
    const siBlur = this.$g("si-blur-bg");
    if (this.siHeroTimer) {
      clearInterval(this.siHeroTimer);
      this.siHeroTimer = null;
    }
    const siBds = this._getShowinfoBackdrops();
    const active = Boolean(showBd && siBds.length > 0);
    if (v) v.classList.toggle("no-backdrop", !active);
    document.body.classList.toggle("showinfo-no-backdrop", !active);
    const setBg = (u, op) => {
      [siBg, siBlur].forEach((el) => {
        if (el) {
          if (u !== null) el.style.backgroundImage = u;
          el.style.opacity = op;
        }
      });
    };
    if (!active) {
      if (siHero) siHero.style.opacity = "0";
      setBg("none", "0");
    } else {
      if (siHero) siHero.style.opacity = "1";
      if (this.currentShow && this.currentView === "showinfo") {
        const reqId = this.siReqId;
        this.preloadBg(siBds[0], (src) => {
          if (reqId !== this.siReqId || this.currentView !== "showinfo") return;
          setBg("url('" + src + "')", "1");
        });
        if (siBds.length > 1) {
          let sIdx = 0;
          this.siHeroTimer = setInterval(() => {
            if (reqId !== this.siReqId || this.currentView !== "showinfo") {
              clearInterval(this.siHeroTimer);
              this.siHeroTimer = null;
              return;
            }
            sIdx = (sIdx + 1) % siBds.length;
            this.preloadBg(siBds[sIdx], (src) => {
              if (reqId !== this.siReqId || this.currentView !== "showinfo")
                return;
              setBg(null, "0.2");
              setTimeout(() => {
                if (reqId !== this.siReqId || this.currentView !== "showinfo")
                  return;
                setBg("url('" + src + "')", "1");
              }, 200);
            });
          }, 7000);
        }
      }
    }
  },
  updatePref(key, val) {
    this.uiPrefs[key] = val;
    this.$storeSet("ui_preferences", this.uiPrefs);
    this.applyUiPrefs();
    if (key === "turnOffAutoSlide") {
      if (val) this.stopRowAutoSlide();
      else if (this.currentView === "home") this.startRowAutoSlide();
    } else if (
      key === "backdropQuality" ||
      key === "logoQuality" ||
      key === "posterQuality"
    ) {
      this.updateActiveImageQualities(key);
    } else if (key === "titleLogo") {
      if (this.currentView === "showinfo" && this.currentShow) {
        this.openShowinfo(
          this.currentShow.id,
          this.currentShow.media_type || "movie",
          false,
          false,
        );
      } else if (this.currentView === "home") {
        if (this.heroItems && this.heroItems.length > 0)
          this.setHero(this.heroIdx);
      }
    }
  },
  swapImageTargets(elements, tmdbSize, aniSize = null) {
    const swapUrl = (u) => {
      if (tmdbSize && u.includes("image.tmdb.org/t/p/"))
        return u.replace(/\/t\/p\/(w\d+|original)\//, `/t/p/${tmdbSize}/`);
      if (
        aniSize &&
        u.includes("anilist.co/file/anilistcdn/media/anime/cover/")
      )
        return u.replace(
          /\/cover\/(medium|large|extraLarge)\//,
          `/cover/${aniSize}/`,
        );
      return u;
    };
    (elements || []).forEach((el) => {
      if (!el) return;
      if (el.tagName === "IMG") {
        const src = el.getAttribute("src") || el.src || "";
        const next = src ? swapUrl(src) : "";
        if (next && next !== src) el.src = next;
      } else if (el.style && el.style.backgroundImage) {
        const bg = el.style.backgroundImage;
        const next = swapUrl(bg);
        if (next !== bg) el.style.backgroundImage = next;
      }
    });
  },
  updateActiveImageQualities(key) {
    if (key === "posterQuality") {
      const pq = this.uiPrefs?.posterQuality || "high";
      const posterTmdb = this.getImageSize("poster", pq);
      const stillTmdb = this.getImageSize("still", pq);
      const aniCover = this.getImageSize("ani", pq);
      const posterImgs = Array.from(document.querySelectorAll("img")).filter(
        (img) =>
          !img.classList.contains("title-logo") &&
          !img.classList.contains("hero-title-logo") &&
          !img.classList.contains("showinfo-title-logo") &&
          !img.closest("#hero-title, #si-title, #si-media-grid, #si-ep-grid"),
      );
      this.swapImageTargets(posterImgs, posterTmdb, aniCover);
      this.swapImageTargets(
        document.querySelectorAll("#si-ep-grid img"),
        stillTmdb,
      );
      const bgTargets = Array.from(
        document.querySelectorAll(
          '.mylist-collage-item, .explore-collage-item, .si-season-card, [style*="image.tmdb.org/t/p/"], [style*="anilistcdn/media/anime/cover/"]',
        ),
      ).filter(
        (el) =>
          el.tagName !== "IMG" &&
          ![
            "hero-bg",
            "hero-blur-bg",
            "si-hero",
            "si-bg",
            "si-blur-bg",
          ].includes(el.id) &&
          !el.classList.contains("showinfo-hero"),
      );
      this.swapImageTargets(bgTargets, posterTmdb, aniCover);
      if (this.currentView === "showinfo" && this.currentShow) {
        const p = this.$g("si-poster");
        const tlPoster = this.currentShow.images?.posters?.find(
          (x) => (!x.iso_639_1 || x.iso_639_1 === "xx") && x.file_path,
        );
        const chosenPoster =
          tlPoster?.file_path ||
          this.currentShow.images?.posters?.find(
            (x) => x.iso_639_1 === "en" && x.file_path,
          )?.file_path ||
          this.currentShow.poster_path;
        if (p && chosenPoster) p.src = this.getImg(chosenPoster, "poster");
        if (this.currentEpisodes && this.currentEpisodes.length > 0) {
          const curSeason =
            parseInt(this.showSeasons[this.currentShow.id], 10) || 1;
          const curPage =
            (this.showEpPages &&
              this.showEpPages[`${this.currentShow.id}_${curSeason}`]) ||
            1;
          this.renderEpisodePage(curSeason, curPage);
        }
      }
    } else if (key === "backdropQuality") {
      const backdropTmdb = this.getImageSize(
        "backdrop",
        this.uiPrefs?.backdropQuality || "high",
      );
      this.swapImageTargets(
        [
          ...["hero-bg", "hero-blur-bg", "si-hero", "si-bg", "si-blur-bg"]
            .map((id) => this.$g(id))
            .filter(Boolean),
          ...document.querySelectorAll(".showinfo-hero, #si-media-grid img"),
        ],
        backdropTmdb,
      );
      const refreshBg = (view, path, idA, idB) => {
        const elA = this.$g(idA),
          elB = this.$g(idB);
        if (this.currentView === view && path && (elA || elB)) {
          this.preloadBg(path, (src) => {
            if (this.currentView === view) {
              if (elA) elA.style.backgroundImage = `url('${src}')`;
              if (elB) elB.style.backgroundImage = `url('${src}')`;
            }
          });
        }
      };
      refreshBg(
        "home",
        this.heroItems?.[this.heroIdx]?.backdrop_path,
        "hero-bg",
        "hero-blur-bg",
      );
      if (this.currentShow)
        refreshBg(
          "showinfo",
          this._getShowinfoBackdrops()[0],
          "si-bg",
          "si-blur-bg",
        );
    } else if (key === "logoQuality") {
      const logoTmdb = this.getImageSize(
        "logo",
        this.uiPrefs?.logoQuality || "high",
      );
      if (
        this.currentView === "home" &&
        this.heroItems &&
        this.heroItems[this.heroIdx]?.logo_path
      ) {
        const lImg = document.querySelector(
          "#hero-title .title-logo, #hero-title img",
        );
        if (lImg)
          lImg.src = this.getImg(
            this.heroItems[this.heroIdx].logo_path,
            "logo",
          );
      }
      this.swapImageTargets(
        document.querySelectorAll(
          ".title-logo, .hero-title-logo, .showinfo-title-logo, #hero-title img, #si-title img",
        ),
        logoTmdb,
      );
      if (this.currentView === "showinfo" && this.currentShow) {
        const lImg = document.querySelector(
          "#si-title .title-logo, #si-title img",
        );
        const logos = this.currentShow.images?.logos || [];
        const l =
          logos.find((x) => x.iso_639_1 === "en") ||
          logos.find((x) => !x.iso_639_1) ||
          logos[0];
        if (lImg && l?.file_path) lImg.src = this.getImg(l.file_path, "logo");
      }
    }
  },
  _openHistoryModal(modalId, stateKey, replaceFrom = null) {
    const el = this.$g(modalId);
    if (el) el.classList.add("active");
    document.body.classList.add("modal-open");
    const curSt = window.history.state || {};
    const nextSt = {
      ...curSt,
      modal: stateKey,
      view: curSt.view || this.currentView,
    };
    if (replaceFrom && curSt.modal === replaceFrom) {
      window.history.replaceState(nextSt, document.title, window.location.href);
    } else if (curSt.modal !== stateKey) {
      window.history.pushState(nextSt, "", window.location.href);
    }
  },
  toggleOptionsSheet() {
    this.collapseSideNav();
    const el = this.$g("options-sheet-overlay");
    if (!el) return;
    if (el.classList.contains("active")) {
      this.closeOptionsSheet();
      return;
    }
    this.renderOptionsSheet("options");
    this._openHistoryModal("options-sheet-overlay", "options_sheet");
  },
  syncModalOpen() {
    if (
      !document.querySelector(
        ".sheet-overlay.active, .custom-prompt-overlay.active, #trailer-modal.active, #media-lightbox-modal.active",
      )
    ) {
      document.body.classList.remove("modal-open");
    }
  },
  _closeHistoryModal(
    modalId,
    stateKey,
    e = null,
    fromPop = false,
    closeSel = null,
    onClosed = null,
  ) {
    if (
      e &&
      e.target &&
      e.target.id !== modalId &&
      (!closeSel || !e.target.closest(closeSel))
    )
      return false;
    const el = this.$g(modalId);
    if (!el || !el.classList.contains("active")) return false;
    if (
      !fromPop &&
      window.history.state &&
      window.history.state.modal === stateKey
    ) {
      window.history.back();
      return false;
    }
    el.classList.remove("active");
    this.syncModalOpen();
    if (onClosed) onClosed(el);
    return true;
  },
  closeOptionsSheet(e, fromPopState = false) {
    this._closeHistoryModal(
      "options-sheet-overlay",
      "options_sheet",
      e,
      fromPopState,
      ".sheet-close-btn",
    );
  },
  openOption(target) {
    if (target === "account") {
      this.renderOptionsSheet(this.accountSession?.token ? "account" : "login");
      return;
    }
    const el = this.$g("options-sheet-overlay");
    if (el) el.classList.remove("active");
    if (["customize", "storage", "about"].includes(target)) {
      this.toggleAppModal(target, true);
      return;
    }
    this.syncModalOpen();
    if (
      target === "history" ||
      target === "browsing" ||
      target === "blocklist"
    ) {
      if (
        window.history.state &&
        window.history.state.modal === "options_sheet"
      ) {
        const { modal, ...cleanSt } = window.history.state;
        window.history.replaceState(
          { ...cleanSt, view: cleanSt.view || this.currentView },
          document.title,
          window.location.href,
        );
      }
      this.navigate(target);
    }
  },
  toggleAppModal(name, open, e = null, fromPopState = false) {
    const modalId = `${name}-modal`;
    if (!open) {
      if (
        name === "trailer" &&
        e &&
        e.target &&
        !e.target.closest(".trailer-close-btn")
      )
        return;
      this._closeHistoryModal(
        modalId,
        name,
        e,
        fromPopState,
        ".trailer-close-btn, .sheet-close-btn",
        (el) => {
          if (name === "trailer") {
            const wrap = el.querySelector(".trailer-iframe-wrapper");
            if (this.trailerTimer) {
              clearTimeout(this.trailerTimer);
              this.trailerTimer = null;
            }
            if (wrap)
              wrap.innerHTML =
                '<div class="dots-loader" id="trailer-loader" style="display:none;">' +
                DOTS_HTML +
                '</div><iframe id="trailer-iframe" src="about:blank" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>';
          }
        },
      );
      return;
    }
    if (name === "customize") this.applyUiPrefs();
    if (name === "storage") this.updateStorageStats();
    this._openHistoryModal(modalId, name, "options_sheet");
  },
  setActiveView(viewId, navKey = null) {
    if (viewId !== "showinfo" && this.currentView === "showinfo") {
      this.siReqId = (this.siReqId || 0) + 1;
      if (this.animeDotsTimer) {
        clearTimeout(this.animeDotsTimer);
        this.animeDotsTimer = null;
      }
      if (typeof this._clearRetryTimers === "function")
        this._clearRetryTimers("_siAniRetryTimer", "_siAniCountdownInterval");
    }
    if (viewId !== "watch") {
      const watchEl = this.$g("view-watch");
      const iframe = this.$g("main-iframe");
      const hasActiveWatch = Boolean(
        (watchEl && watchEl.classList.contains("active")) ||
        this.currentView === "watch" ||
        (iframe && iframe.src && iframe.src !== "about:blank"),
      );
      if (hasActiveWatch) {
        if (typeof this.resetPlayerIframe === "function")
          this.resetPlayerIframe();
        if (typeof this.closeWatchDrawer === "function")
          this.closeWatchDrawer();
        const wtClr = this.$g("w-title");
        const ibClr = this.$g("w-info-bar");
        if (wtClr) {
          wtClr.innerHTML = "";
          wtClr.classList.remove("is-long", "is-extra-long");
        }
        if (ibClr) {
          ibClr.innerHTML = "";
          ibClr.className = "watch-info-bar";
        }
      }
    }
    document
      .querySelectorAll(".view")
      .forEach((v) => v.classList.remove("active"));
    const targetEl = this.$g(`view-${viewId}`);
    if (targetEl) targetEl.classList.add("active");
    const btns = document.querySelectorAll(".nav-btn");
    btns.forEach((btn) => btn.classList.remove("active"));
    if (navKey !== null) {
      const btnMap = { home: 0, explore: 1, mylist: 2, search: 3 };
      const idx = btnMap[navKey];
      const isHomeReady =
        navKey !== "home" ||
        Boolean(this.$g("view-home")?.classList.contains("loaded"));
      if (idx !== undefined && btns[idx] && isHomeReady)
        btns[idx].classList.add("active");
    }
    document.body.classList.toggle("watch-active", viewId === "watch");
  },
  switchHeaderAnimation: function (activeEl, onSwitch, targetActiveEl = null) {
    if (!activeEl || this._isHeaderSwitching) {
      if (typeof onSwitch === "function") onSwitch();
      return;
    }
    this._isHeaderSwitching = true;
    activeEl.classList.add("title-switch-fade-out");
    setTimeout(() => {
      if (typeof onSwitch === "function") onSwitch();
      const destActiveEl = targetActiveEl || activeEl;
      activeEl.classList.remove("title-switch-fade-out");
      destActiveEl.classList.add("title-switch-fade-in");
      setTimeout(() => {
        destActiveEl.classList.remove("title-switch-fade-in");
        this._isHeaderSwitching = false;
      }, 160);
    }, 160);
  },
  switchExploreType(nextType = null, el = null) {
    const prevType = this.exploreType || "movie";
    const targetType = nextType || (prevType === "movie" ? "tv" : "movie");
    if (targetType === prevType) return;
    const sEl = el || this.$g("explore-switch-" + targetType);
    if (sEl) sEl.blur();
    const tEl = this.$g("explore-title");
    this.switchHeaderAnimation(tEl, () => {
      this.selectExploreCategory(targetType, false, false, true);
    });
  },
  homeScrollPos: 0,
  searchScrollPos: 0,
  personScrollPos: 0,
  sourceScrollPos: 0,
  heroReqId: 0,
  autoNextTriggered: false,
  fsTimer: null,
  tmdbLangMap: null,
  getLanguageName: function (code) {
    if (!code) return "";
    const c = String(code).toLowerCase().trim();
    if (this.tmdbLangMap && this.tmdbLangMap[c]) return this.tmdbLangMap[c];
    try {
      if (typeof Intl !== "undefined" && Intl.DisplayNames) {
        const dn = new Intl.DisplayNames(["en"], { type: "language" });
        const res = dn.of(c);
        if (res && res.toLowerCase() !== c) return res;
      }
    } catch (e) {}
    return c.toUpperCase();
  },
  flushMetaCache() {
    if (!this.saveMetaTimer) return;
    clearTimeout(this.saveMetaTimer);
    this.saveMetaTimer = null;
    const pruneSub = (map, limit) => {
      if (!map) return {};
      const keys = Object.keys(map);
      if (keys.length <= limit) return map;
      const out = {};
      for (let i = keys.length - limit; i < keys.length; i++)
        out[keys[i]] = map[keys[i]];
      return out;
    };
    [
      "ratingCache",
      "starRatingCache",
      "countryCache",
      "tvTypeCache",
      "logoCache",
      "compNetCache",
    ].forEach((k) => {
      this[k] = pruneSub(this[k], 900);
    });
    const compactCompNet = {};
    for (const k in this.compNetCache) {
      const v = this.compNetCache[k];
      if (v) {
        compactCompNet[k] = {
          c: (v.comps || []).join(","),
          n: (v.nets || []).join(","),
          p: (v.provs || []).join(","),
        };
      }
    }
    this.$storeSet("meta_details_cache", {
      rating: this.ratingCache || {},
      starRating: this.starRatingCache || {},
      compNet: compactCompNet,
      country: this.countryCache || {},
      tvType: this.tvTypeCache || {},
      logo: this.logoCache || {},
    });
  },
  async fetchMetaItem(id, type, key) {
    try {
      let data =
        this.getShowDetailsCache(`${type}_${id}`)?.data ||
        this.getShowDetailsCache(id)?.data ||
        null;
      if (!data) {
        data = await this.api(`/${type}/${id}`, {
          append_to_response:
            "release_dates,content_ratings,watch/providers,external_ids",
        });
      }
      if (!data || data._apiError || !data.id) return;
      if (type === "tv" && data.type) {
        this.tvTypeCache[key] = data.type;
        const formattedType = this.formatSeriesType(data.type, "card");
        document.querySelectorAll(`.badge-type-${type}-${id}`).forEach((el) => {
          el.textContent = formattedType;
        });
      }
      let c =
        (data.origin_country &&
          data.origin_country.length > 0 &&
          data.origin_country[0]) ||
        (data.production_countries &&
          data.production_countries.length > 0 &&
          data.production_countries[0].iso_3166_1) ||
        "";
      if (c === "GB") c = "UK";
      if (c) {
        this.countryCache[key] = c;
        document.querySelectorAll(`.badge-ctry-${type}-${id}`).forEach((el) => {
          el.innerHTML = `<span class="card-meta-dot">&bull;</span><span>${c}</span>`;
          el.style.display = "inline";
        });
      }
      this.cacheShowMeta(data, type, id);
      const unifiedRating = await this.resolveStarRating(data, type);
      if (unifiedRating) {
        document.querySelectorAll(`.badge-rate-${type}-${id}`).forEach((el) => {
          el.textContent = unifiedRating;
          el.parentElement.style.display = "inline-flex";
        });
      }
      if (this.isBlocked(data, type)) {
        document
          .querySelectorAll(`.poster-card[data-show-id="${id}"]`)
          .forEach((el) => el.remove());
        if (this.currentView === "search" && !this.similarSearch) {
          const remainingCards = document.querySelectorAll(
            "#search-grid .poster-card",
          ).length;
          if (remainingCards === 0) {
            const grid = this.$g("search-grid");
            if (grid)
              grid.innerHTML =
                this.lastSearchQuery && this.lastSearchQuery.trim().length >= 2
                  ? '<div class="msg-box">No results found.</div>'
                  : "";
            if (this.lastSearchQuery && this.lastSearchQuery.trim().length >= 2)
              this.checkSearchSuggestion(this.lastSearchQuery);
          }
        }
      }
    } catch (e) {
    } finally {
      if (this.metaPending) this.metaPending.delete(key);
    }
  },
  async init() {
    if ("scrollRestoration" in history) {
      try {
        history.scrollRestoration = "manual";
      } catch (e) {}
    }
    document
      .querySelectorAll(".btn-clear-action")
      .forEach((b) => (b.innerHTML = TRASH_SVG));
    let parsed = this.$storeGet("mySavedList", {});
    this.myList = Array.isArray(parsed) ? {} : parsed;
    let clParsed = this.$storeGet("sh_custom_lists", []);
    this.customLists = Array.isArray(clParsed) ? clParsed : [];
    [
      ["watchedList", "sh_watched_list", {}],
      ["blocklist", "sh_blocklist", []],
      ["catBlocklist", "sh_cat_blocklist", []],
      ["showSeasons", "showSeasons", {}],
      ["showEpPages", "showEpPages", {}],
      ["explorePrefs", "explorePrefs", { movie: {}, tv: {} }],
    ].forEach(([prop, key, def]) => {
      this[prop] = this.$storeGet(key, def);
    });
    this.deadIds = new Set(this.$storeGet("sh_dead_ids", []));
    this.seasonViewMode =
      this.$storeGet("seasonViewMode", null) ||
      (this.$storeGet("antiSpoiler", false) ? "list" : "grid");
    this.antiSpoiler = this.seasonViewMode === "list";
    this.applySeasonViewMode();
    this.loadUiPrefs();
    let prefType = this.$storeGet("preferredType", "embed") || "embed";
    let prefPlayer = this.$storeGet("preferredPlayer", "1") || "1";
    const selType = this.$g("w-player-type-sel");
    if (selType) selType.value = prefType;
    this.updatePlayerDropdown(prefType, prefPlayer);
    this.setupScrollEvents();
    this.setupSearch();
    this.setupPlayerListeners();
    this.setupFsTimer();
    this.setupCardPeekTouch();
    this.setupUniversalTouchHover();
    this.renderRecentSearches();
    this.resetSearchInput();
    this.setupImageFade();
    this.setupScrollRowArrows();
    this.applyNavPosition();
    const gNav = document.querySelector(".glass-nav");
    if (gNav) gNav.classList.add("nav-ready");
    this.setupNavDrag();
    this.setupMinNavIdle();
    window.addEventListener(
      "resize",
      () => {
        this.updateArrows();
        const isPort = window.matchMedia("(orientation: portrait)").matches;
        if (this.lastPort !== isPort) {
          this.applyNavPosition(false);
        }
        document.querySelectorAll(".comp-net-dropdown").forEach((d) => {
          if (d.style.display === "block") this.adjustDropPosition(d);
        });
      },
      { passive: true },
    );
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        if (this.accountSession?.token && this._syncDirty)
          this.pushCloudSync(true);
        return;
      }
      if (this.currentView === "home") {
        this.startRowAutoSlide();
        this.startHeroTimer();
      }
      if (
        this.accountSession?.token &&
        !this._syncDirty &&
        !this._syncInFlight &&
        Date.now() - (this._lastCloudPullTs || 0) > 2500
      ) {
        this.pullCloudSync(false);
      }
    });
    window.addEventListener("pagehide", () => {
      if (this.accountSession?.token && this._syncDirty)
        this.pushCloudSync(true);
    });
    window.addEventListener("focus", () => {
      if (
        this.accountSession?.token &&
        !this._syncDirty &&
        !this._syncInFlight &&
        Date.now() - (this._lastCloudPullTs || 0) > 2500
      ) {
        this.pullCloudSync(false);
      }
    });
    window.addEventListener("orientationchange", () => {
      setTimeout(() => this.applyNavPosition(false), 120);
    });
    document.addEventListener(
      "click",
      (e) => {
        const nav = document.querySelector(".glass-nav");
        if (
          !nav ||
          nav.classList.contains("is-minimized") ||
          nav.classList.contains("nav-collapsing")
        )
          return;
        if (
          !nav.classList.contains("pos-mid-left") &&
          !nav.classList.contains("pos-mid-right")
        )
          return;
        if (!e.target.closest(".glass-nav")) {
          this.collapseSideNav();
        }
      },
      true,
    );
    window.addEventListener("blur", () => this.collapseSideNav());
    document.addEventListener("fullscreenchange", () => {
      this.collapseSideNav();
      if (
        document.fullscreenElement &&
        typeof this.closeWatchDrawer === "function"
      )
        this.closeWatchDrawer();
    });
    window.addEventListener("popstate", (e) => {
      if (this._closeActiveModal(true)) return;
      if (this.currentView === "watch") {
        this.resetPlayerIframe();
        const showId =
          this.watchState.id || (this.currentShow && this.currentShow.id);
        const showType =
          this.watchState.type ||
          (this.currentShow &&
            (this.currentShow.media_type || this.currentShow.type)) ||
          "tv";
        const isTv = Boolean(
          showType === "tv" ||
          (this.currentShow &&
            (this.currentShow.media_type === "tv" ||
              this.currentShow.type === "tv")),
        );
        if (
          showId &&
          e.state &&
          e.state.view === "showinfo" &&
          String(e.state.id) === String(showId)
        ) {
          this.scrollDownOnReturnToShowinfo = isTv;
          this.scrollOverlayOnReturnToShowinfo = isTv;
          if (isTv) this.showSiScrollOverlay(true);
        }
      }
      if (this.blockWatchOnBack && e.state && e.state.view === "watch") {
        window.history.back();
        return;
      }
      this.blockWatchOnBack = false;
      if (e.state) {
        if (e.state.view === "showinfo") {
          const isReturningToEpisodes = Boolean(e.state.sub === "episodes");
          const shouldScroll =
            isReturningToEpisodes && Boolean(this.scrollDownOnReturnToShowinfo);
          const shouldOverlay =
            isReturningToEpisodes &&
            Boolean(this.scrollOverlayOnReturnToShowinfo);
          this.scrollDownOnReturnToShowinfo = false;
          this.scrollOverlayOnReturnToShowinfo = false;
          if (!isReturningToEpisodes) {
            this.showSiScrollOverlay(false);
          }
          const isSameShow =
            this.currentShow &&
            String(this.currentShow.id) === String(e.state.id);
          if (
            isSameShow &&
            this.currentShowSeasonList &&
            this.currentShowSeasonList.length > 0
          ) {
            this.currentView = "showinfo";
            this.setActiveView("showinfo", null);
            this.updateBackBtn("showinfo");
            this.updateShowinfoPlayBtn();
            this.updateSeasonCardsHighlight();
            if (!e.state.sub) {
              this.showSiScrollOverlay(false);
              this.showSeasonSelector(true);
              return;
            }
            if (e.state.sub === "episodes" && e.state.season) {
              this.selectSeasonCard(
                e.state.season,
                shouldScroll,
                shouldOverlay,
              );
              return;
            }
          }
          this.openShowinfo(
            e.state.id,
            e.state.type,
            false,
            false,
            shouldScroll,
            shouldOverlay,
          );
        } else if (e.state.view === "watch")
          this.openWatch(
            e.state.id,
            e.state.type,
            e.state.season,
            e.state.episode,
            false,
          );
        else if (this.exploreViewMap[e.state.view])
          this.selectExploreCategory(
            this.exploreViewMap[e.state.view],
            false,
            true,
          );
        else if (e.state.view === "explore" && e.state.sub)
          this.selectExploreCategory(e.state.sub, false, true);
        else if (e.state.view === "explore") {
          this.navigate("explore", false);
          this.showExploreHub(false);
        } else if (e.state.view === "mylist") {
          this.closeAddToListPopover();
          this.navigate("mylist", false);
          this.openMyListSub(
            e.state.sub || "hub",
            e.state.listId || null,
            false,
          );
        } else if (e.state.view === "history") {
          this.navigate("history", false);
        } else if (e.state.view === "person") {
          this.openPerson(e.state.id, false, false, e.state.dept || "Acting");
        } else if (e.state.view === "source") {
          this.openSource(
            e.state.id,
            e.state.type || "company",
            "",
            false,
            false,
          );
        } else this.navigate(e.state.view, false);
      } else {
        this.navigate("home", false);
      }
    });
    document.addEventListener("click", (e) => {
      const epPanel = this.$g("w-ep-panel");
      const srvPanel = this.$g("w-server-panel");
      const container = this.$g("global-player-container");
      let changed = false;
      const isFsClick = Boolean(
        document.fullscreenElement || document.webkitFullscreenElement,
      );
      [
        ["#w-ep-panel", "#w-menu-btn", epPanel],
        ["#w-server-panel", "#w-gear-btn", srvPanel],
      ].forEach(([panelSel, btnSel, panelEl]) => {
        if (panelSel === "#w-server-panel" && !isFsClick) return;
        if (
          !e.target.closest(panelSel) &&
          !e.target.closest(btnSel) &&
          panelEl &&
          panelEl.classList.contains("active")
        ) {
          panelEl.classList.remove("active");
          changed = true;
        }
      });
      if (
        changed &&
        !epPanel.classList.contains("active") &&
        !srvPanel.classList.contains("active")
      ) {
        container.classList.remove("ui-locked");
      }
      document.querySelectorAll(".comp-net-wrap").forEach((w) => {
        if (!w.contains(e.target)) {
          const d = w.querySelector(".comp-net-dropdown");
          if (d) {
            d.style.display = "none";
            d.style.minWidth = "";
            d.style.width = "";
          }
          const inp = w.querySelector(
            "input.filter-multi-input:not([readonly])",
          );
          if (inp && inp.value) {
            inp.value = "";
            if (this.syncMultiInputUI) this.syncMultiInputUI(inp, false);
          }
        }
      });
      if (
        !e.target.closest(".rating-hint-btn") &&
        !e.target.closest(".vote-fluctuate-msg") &&
        !e.target.closest(".ep-vote-fluctuate-msg")
      ) {
        document
          .querySelectorAll(
            ".vote-fluctuate-msg.active, .ep-vote-fluctuate-msg.active, .rating-hint-btn.active",
          )
          .forEach((el) => el.classList.remove("active"));
      }
      const popover = this.$g("add-to-list-popover");
      if (
        popover &&
        popover.style.display !== "none" &&
        !popover.contains(e.target) &&
        !e.target.closest(".bookmark-btn") &&
        !e.target.closest("#si-bookmark-btn") &&
        !e.target.closest("#hero-bookmark-btn")
      ) {
        this.closeAddToListPopover();
      }
    });
    window.addEventListener(
      "scroll",
      (e) => {
        if (
          this.activePopoverOpenTime &&
          Date.now() - this.activePopoverOpenTime < 100
        )
          return;
        const t = e && e.target;
        if (
          t &&
          t.closest &&
          (t.closest("#add-to-list-popover") || t.closest(".scroll-row"))
        )
          return;
        if (this.$g("add-to-list-popover")?.style.display !== "none")
          this.closeAddToListPopover();
      },
      { passive: true, capture: true },
    );
    window.addEventListener("keydown", (e) => {
      if (
        e.key === "Escape" &&
        this.$g("add-to-list-popover")?.style.display !== "none"
      )
        this.closeAddToListPopover();
      if (
        (e.key === "f" || e.key === "F") &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        const tag =
          e.target && e.target.tagName ? e.target.tagName.toLowerCase() : "";
        if (
          tag !== "input" &&
          tag !== "textarea" &&
          tag !== "select" &&
          !e.target?.isContentEditable
        ) {
          const watchView = this.$g("view-watch");
          if (watchView && watchView.classList.contains("active")) {
            e.preventDefault();
            this.toggleFullscreen();
          }
        }
      }
    });
    ["input", "focusout"].forEach((evt) => {
      document.addEventListener(evt, (e) => {
        if (e.target && e.target.classList.contains("filter-multi-input")) {
          this.syncMultiInputUI(e.target);
        }
      });
    });
    this.initPersistentCaches();
    this.initMetaCache();
    this.fetchGenres();
    this.fetchCountries();
    this.fetchLanguages();
    this.parseUrlOnLoad();
    this.accountSession = this.$storeGet("sh_account_session", null);
    if (this.accountSession?.token) this.pullCloudSync(false);
    setTimeout(() => this.hidePageReloadOverlay(), 3500);
  },
  initAndroidPromoBanner: async function () {},
  parseUrlOnLoad: function () {
    const params = new URLSearchParams(window.location.search);
    let view = params.get("view") || "home";
    if (view === "home" || view === "search") {
      this.hidePageReloadOverlay();
    }
    if (view === "series") {
      view = "shows";
      window.history.replaceState(
        {
          view: "shows",
        },
        "Shows",
        "?view=shows",
      );
    }
    if (view === "showinfo") {
      const id = this.decodeUrlId(params.get("id"));
      const type = params.get("type");
      if (id && type) {
        this.openShowinfo(id, type, true, true);
        return;
      }
    } else if (view === "watch") {
      const id = this.decodeUrlId(params.get("id"));
      const type = params.get("type");
      const s = params.get("s") || params.get("season") || 1;
      const e = params.get("e") || params.get("episode") || 1;
      if (id && type) {
        this.openWatch(id, type, s, e, true, true);
        return;
      }
    } else if (view === "person") {
      const id = this.decodeUrlId(params.get("id"));
      const dept = params.get("dept") || "Acting";
      if (id) {
        this.openPerson(id, true, true, dept);
        return;
      }
    } else if (view === "source") {
      const id = this.decodeUrlId(params.get("id"));
      const type = params.get("type") || "company";
      if (id) {
        this.openSource(id, type, "", true, true);
        return;
      }
    }
    if (view === "mylist") {
      const sub = params.get("sub") || "hub";
      const listId = params.get("listId") || null;
      this.navigate("mylist", true, true);
      this.openMyListSub(sub, listId, false);
      return;
    }
    if (view === "history") {
      this.navigate("history", true, true);
      return;
    }
    this.navigate(view, true, true);
  },
  hidePageReloadOverlay: function () {
    if (document.documentElement.classList.contains("page-reloading")) {
      document.documentElement.classList.remove("page-reloading");
    }
    const el = this.$g("page-reload-overlay");
    if (el) el.style.display = "none";
  },
  captureLeavingViewState(nextViewId) {
    if (
      this.currentView === "explore" &&
      nextViewId !== "explore" &&
      typeof this.advanceExploreCollageSets === "function"
    ) {
      this.advanceExploreCollageSets();
    }
    if (
      this.currentView === "mylist" &&
      nextViewId !== "mylist" &&
      typeof this.advanceMyListCollageSets === "function"
    ) {
      this.advanceMyListCollageSets();
    }
    if (this.currentView === "home" && nextViewId !== "home") {
      this.homeScrollPos = this.getScrollY();
    }
    if (this.currentView === "search" && nextViewId !== "search") {
      const sY = this.getScrollY();
      if (this.similarSearch) {
        this.similarScrollPos = sY;
      } else {
        this.searchScrollPos = sY;
      }
      this.saveRecentSearch();
      if (nextViewId !== "showinfo") this.clearSearch("main");
    }
    if (this.currentView === "person" && nextViewId === "showinfo") {
      this.personScrollPos = this.getScrollY();
    }
    if (this.currentView === "source" && nextViewId === "showinfo") {
      this.sourceScrollPos = this.getScrollY();
    }
  },
  exploreViewMap: {
    movies: "movie",
    shows: "tv",
    series: "tv",
    people: "person",
    companies: "company",
  },
  navigate: function (viewId, pushState = true, replaceState = false) {
    if (pushState) this.blockWatchOnBack = false;
    if (viewId !== "watch") this._hasInAppPrev = true;
    this.$display(["cat-block-menu"], "none");
    const cbt = this.$g("btn-toggle-cat-block");
    if (cbt) cbt.classList.remove("active");
    if (viewId !== "home") this.stopRowAutoSlide();
    if (viewId !== "showinfo") {
      const cRow = this.$g("si-cast-row");
      if (cRow) cRow.scrollLeft = 0;
    }
    if (viewId !== "search" && viewId !== "showinfo" && viewId !== "watch") {
      if (this.similarSearch) {
        this.similarSearch = null;
        this.similarScrollPos = 0;
        this.$display(
          ["similar-search-badge-wrap", "search-year-sort-wrap"],
          "none",
        );
        this.$display(["search-input"], "");
        const goBtn = document.querySelector("#view-search .btn-search-go");
        if (goBtn) goBtn.style.display = "";
      }
    }
    this.captureLeavingViewState(viewId);
    if (viewId === "home" && pushState) {
      this.homeScrollPos = 0;
    }
    if (viewId === "search" && pushState && !this.openingSimilarSearch) {
      this.searchScrollPos = 0;
      this.clearSearch("main");
    }
    clearInterval(this.siHeroTimer);
    if (this.currentView === "watch" && viewId !== "watch") {
      this.resetPlayerIframe();
    }
    if (!this.exploreViewMap[viewId] && viewId !== "showinfo") {
      this.returnFromShowinfoToExplore = false;
    }
    if (!["movies", "shows", "series", "showinfo", "watch"].includes(viewId)) {
      if (typeof this.resetExploreRandom === "function")
        this.resetExploreRandom();
    }
    const targetView = this.exploreViewMap[viewId] ? "explore" : viewId;
    this.setActiveView(targetView, viewId);
    const isReturning =
      (viewId === "search" &&
        !pushState &&
        (this.similarSearch ? this.similarScrollPos : this.searchScrollPos) >
          0) ||
      (viewId === "home" && !pushState && this.homeScrollPos > 0);
    if (!isReturning) this._scrollToY(0);
    this.currentView = viewId;
    this.updateBackBtn(viewId);
    const pageTitle =
      {
        explore: "Explore",
        movies: "Movies",
        shows: "Shows",
        series: "Shows",
        people: "People",
        companies: "Companies",
        search: "Search",
        mylist: "My List",
        markedaswatched: "Watched",
        blocklist: "Block List",
        history: "Watch History",
        browsing: "Browsing History",
      }[viewId] || "Site Name";
    this.syncHistoryUrl(
      { view: viewId },
      pageTitle,
      `?view=${viewId}`,
      pushState,
      replaceState,
    );
    if (viewId === "home") {
      if (!this.homeLoaded) {
        this.loadHome();
      } else {
        this.updateContinueWatching();
        if (typeof this.syncHeroActions === "function") this.syncHeroActions();
        this.startRowAutoSlide();
        this.startHeroTimer();
        if (!pushState && this.homeScrollPos > 0) {
          this.restoreScroll(this.homeScrollPos);
        }
      }
    } else if (viewId === "explore") {
      this.showExploreHub();
      this.hidePageReloadOverlay();
    } else if (this.exploreViewMap[viewId]) {
      this.selectExploreCategory(
        this.exploreViewMap[viewId],
        false,
        !pushState,
      );
    } else if (viewId === "mylist") {
      if (pushState) {
        this.myListSub = "hub";
        this.activeCustomListId = null;
      }
      this.openMyListSub(
        this.myListSub || "hub",
        this.activeCustomListId || null,
        false,
      );
    } else if (viewId === "markedaswatched") {
      this.loadMarkedAsWatch();
      this.hidePageReloadOverlay();
    } else if (viewId === "blocklist") {
      this.closeBlockTitleSearch();
      this.loadBlockList();
    } else if (viewId === "search") {
      if (this.similarSearch) {
        this.syncSimilarSearchHeader();
        this.$clear(["search-recents"]);
        this.$display(["search-recents"], "none");
        const inp = this.$g("search-input");
        if (inp) inp.value = "";
        this.renderSimilarSearchResults();
        this.toggleClearBtn("search-input", "main-clear-btn");
        this.updateSearchFilterBar();
        this.resetSearchYearSort();
        if (!pushState && this.similarScrollPos > 0) {
          this.restoreScroll(this.similarScrollPos);
        }
      } else {
        this.restorePreviousSearchState(!pushState);
      }
      if (pushState && !this.similarSearch) this.$g("search-input")?.focus();
    } else if (viewId === "history" || viewId === "browsing") {
      this.loadHistoryView(viewId === "browsing" ? "browsing" : "watch");
    }
  },
  toggleClearBtn: function (inpId, btnId) {
    const btn = this.$g(btnId);
    const inp = this.$g(inpId);
    if (btn)
      btn.style.display =
        inp && inp.value && inp.value.length > 0 ? "inline-flex" : "none";
  },
  updateSearchFilterBar: function () {
    const inp = this.$g("search-input");
    const fb = this.$g("search-filter-bar");
    if (fb)
      fb.style.display = inp && inp.value.trim().length > 0 ? "flex" : "none";
  },
  clearSearch: function (target) {
    if (target === "main") {
      const inp = this.$g("search-input");
      this.resetSearchInput(false);
      this.renderRecentSearches();
      if (inp) inp.focus();
    }
  },
  _closeActiveModal: function (fromPop = false) {
    const entries = [
      ["custom-prompt", () => this.closeCustomPrompt(null, fromPop)],
      ["media-lightbox-modal", () => this.closeMediaLightbox(null, fromPop)],
      ["trailer-modal", () => this.closeTrailer(null, fromPop)],
      ["person-ep-modal", () => this.closePersonEpisodesModal(null, fromPop)],
      ["ep-cast-modal", () => this.closeEpisodeCastModal(null, fromPop)],
      ["list-io-modal", () => this.closeListIoModal(null, fromPop)],
      [
        "filter-modal-overlay",
        () => this.closeActiveFilterModal(null, fromPop),
      ],
    ];
    if (fromPop) {
      entries.splice(
        3,
        0,
        [
          "storage-modal",
          () => this.toggleAppModal("storage", false, null, true),
        ],
        [
          "customize-modal",
          () => this.toggleAppModal("customize", false, null, true),
        ],
        ["about-modal", () => this.toggleAppModal("about", false, null, true)],
      );
      entries.push([
        "options-sheet-overlay",
        () => this.closeOptionsSheet(null, true),
      ]);
    }
    for (const [id, fn] of entries) {
      const m = this.$g(id);
      if (m && m.classList.contains("active")) {
        fn();
        return true;
      }
    }
    return false;
  },
  goBack: function () {
    const bBtn = this.$g("global-back-btn");
    if (bBtn) bBtn.blur();
    if (this._closeActiveModal(false)) return;
    if (this.currentView === "search") {
      this.saveRecentSearch();
      this.resetSearchInput();
    }
    if (this.currentView === "watch") {
      this.resetPlayerIframe();
      if (window.history.length > 1) window.history.back();
      else this.navigate("home", false, true);
      return;
    }
    if (this.currentView === "showinfo") {
      const epSec = this.$g("si-episodes-section");
      const seasonsSec = this.$g("si-seasons-section");
      const hasSeasons = Boolean(
        this.currentShowSeasonList && this.currentShowSeasonList.length > 0,
      );
      if (
        hasSeasons &&
        epSec &&
        epSec.style.display !== "none" &&
        seasonsSec &&
        seasonsSec.style.display === "none"
      ) {
        if (window.history.state && window.history.state.sub === "episodes") {
          window.history.back();
        } else {
          this.showSeasonSelector(false);
        }
        return;
      }
    }
    if (this.exploreViewMap[this.currentView]) {
      this.navigate("explore", false, true);
      return;
    }
    window.history.back();
  },
  showCustomPrompt: function (type, payload = null) {
    const msg = this.$g("custom-prompt-msg");
    const btn = this.$g("custom-prompt-confirm-btn");
    const targetListName = payload
      ? app.customLists.find((l) => String(l.id) === String(payload))?.name ||
        "this list"
      : "";
    const currentTitle =
      this.currentShow?.title || this.currentShow?.name || "";
    const blockPromptMsg = currentTitle
      ? `Add "${currentTitle}" to Blocklist? Unblock anytime from Options → Blocklist.`
      : "Add to Blocklist? Unblock anytime from Options → Blocklist";
    const cfg = {
      clear_bookmark: {
        m: "Clear all bookmarks?",
        fn: () => {
          app.myList = {};
          app.$storeSet("mySavedList", app.myList);
          app.openMyListSub("bookmark", null, false);
          app.syncAllCardStars();
        },
      },
      clear_custom_list: {
        m: `Clear all items in "${targetListName}"?`,
        fn: () => app.clearActiveCustomList(payload),
      },
      delete_custom_list: {
        m: `Delete "${targetListName}"?`,
        fn: () => app.deleteCustomList(payload),
      },
      history: {
        m: "Clear entire Watch History?",
        fn: () => {
          app.setHistory([]);
          app.loadHistoryView("watch");
        },
      },
      browsing: {
        m: "Clear Browsing History?",
        fn: () => {
          app.setBrowsingHistory([]);
          app.loadHistoryView("browsing");
        },
      },
      block_current: {
        m: blockPromptMsg,
        fn: (skipGoBack) => app.executeBlockCurrentShow(skipGoBack),
      },
      blocklist: {
        m: "Clear all blocked titles and category rules?",
        fn: () => {
          app.blocklist = [];
          app.catBlocklist = [];
          app.$storeSet("sh_blocklist", app.blocklist);
          app.$storeSet("sh_cat_blocklist", app.catBlocklist);
          app.loadBlockList();
          app.triggerGlobalRefresh();
          app.showToast("Blocklist cleared.");
        },
      },
      markedaswatched: {
        m: "Clear all marked watched items?",
        fn: () => {
          app.watchedList = {};
          app.$storeSet("sh_watched_list", app.watchedList);
          app.loadMarkedAsWatch();
          document
            .querySelectorAll(".watched-badge")
            .forEach((b) => b.remove());
        },
      },
      clear_cache: {
        m: "Clear all cached data? bookmarks, custom lists, watch history, and preferences will remain safe.",
        fn: () => {
          app.clearBrowserAndAppCaches(false);
          app.updateStorageStats();
          app.showToast("Data cache cleared.");
        },
      },
      reset_default: {
        m: "Reset everything? This will permanently erase all saved preferences, custom lists, watch history, and caches, returning the app to its default state.",
        fn: () => app.clearBrowserAndAppCaches(true),
      },
      delete_account_data: {
        m: "Delete all synced account data? This will erase your Watch History, My List, Custom Lists, and Blocklist across all logged-in devices.",
        fn: () => app.executeDeleteAccountData(),
      },
      delete_account: {
        m: "Permanently delete your account? This cannot be undone.",
        fn: () => app.executeDeleteAccount(),
      },
    }[type];
    if (!cfg) return;
    msg.innerText = cfg.m;
    btn.onclick = () => {
      const isBlock = type === "block_current";
      app.closeCustomPrompt(null, true);
      if (
        window.history.state &&
        window.history.state.modal === "custom_prompt"
      ) {
        window.history.go(isBlock ? -2 : -1);
      }
      cfg.fn(isBlock);
    };
    this._openHistoryModal("custom-prompt", "custom_prompt");
  },
  closeCustomPrompt: function (e = null, fromPop = false) {
    this._closeHistoryModal("custom-prompt", "custom_prompt", e, fromPop);
  },
  getHistoryStore: function (type = "watch") {
    return this.$storeGet(
      type === "browsing" ? "sh_browsing_history" : "sh_history",
      [],
    );
  },
  setHistoryStore: function (type, h) {
    this.$storeSet(
      type === "browsing" ? "sh_browsing_history" : "sh_history",
      h,
    );
  },
  getHistory: function () {
    return this.getHistoryStore("watch");
  },
  setHistory: function (h) {
    this.setHistoryStore("watch", h);
  },
  getBrowsingHistory: function () {
    return this.getHistoryStore("browsing");
  },
  setBrowsingHistory: function (h) {
    this.setHistoryStore("browsing", h);
  },
  _formatHistoryDate: function (ts) {
    const n = Number(ts);
    if (!n || isNaN(n) || n <= 0) return "Earlier";
    const d = new Date(n);
    if (isNaN(d.getTime())) return "Earlier";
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
    return (
      String(d.getDate()).padStart(2, "0") +
      " " +
      months[d.getMonth()] +
      " " +
      d.getFullYear()
    );
  },
  _buildDateGroupedHtml: function (items, tsKey, cardFn) {
    const h = [];
    let lastLbl = null;
    for (let i = 0; i < (items || []).length; i++) {
      const it = items[i];
      const cardHtml = cardFn(it);
      if (!cardHtml) continue;
      const lbl = this._formatHistoryDate(it && it[tsKey]);
      if (lbl !== lastLbl) {
        h.push('<div class="history-date-header">' + lbl + "</div>");
        lastLbl = lbl;
      }
      h.push(cardHtml);
    }
    return h.join("");
  },
  loadHistoryView: function (type) {
    const isBrowsing = type === "browsing";
    const tBtn = this.$g("history-switch-titles");
    const bBtn = this.$g("history-switch-browsing");
    if (tBtn) tBtn.classList.toggle("active", !isBrowsing);
    if (bBtn) bBtn.classList.toggle("active", isBrowsing);
    const hist = this.getHistoryStore(type);
    this._setMyListSubCount(
      isBrowsing ? "browsing-count-subtitle" : "history-count-subtitle",
      hist,
    );
    const gridId = isBrowsing ? "browsing-grid" : "history-grid";
    const btnId = isBrowsing ? "clear-browsing-btn" : "clear-history-btn";
    const grid = this.$g(gridId);
    const btn = this.$g(btnId);
    if (!isBrowsing) {
      if (hist.length > 0 && grid) {
        grid.classList.add("cw-wide-grid");
        if (btn) btn.style.display = "inline-flex";
        grid.innerHTML = this._buildDateGroupedHtml(hist, "watchedAt", (i) =>
          this.buildContinueWideCard(i),
        );
        this.markImgsLoaded(grid.querySelectorAll("img"));
        this.hydrateContinueWideCards(grid);
        this.hidePageReloadOverlay();
        return;
      }
      if (grid) grid.classList.remove("cw-wide-grid");
    } else if (hist.length > 0 && grid) {
      if (btn) btn.style.display = "inline-flex";
      grid.innerHTML = this._buildDateGroupedHtml(hist, "browsedAt", (i) =>
        this.buildCard(i, i.media_type, "browsing"),
      );
      this.hidePageReloadOverlay();
      return;
    }
    this.renderGridList(
      gridId,
      btnId,
      hist,
      `${isBrowsing ? "Browsing" : "Watch"} history is empty.`,
      isBrowsing ? "browsing" : true,
    );
    this.hidePageReloadOverlay();
  },
  removeFromHistoryStore: function (type, id) {
    const isBrowsing = type === "browsing";
    const oldList = this.getHistoryStore(type);
    const removedItem = oldList.find((x) => String(x.id) === String(id));
    let list = oldList.filter((x) => String(x.id) !== String(id));
    this.setHistoryStore(type, list);
    if (this.currentView === (isBrowsing ? "browsing" : "history")) {
      this.loadHistoryView(type);
    } else if (!isBrowsing && this.currentView === "home")
      this.updateContinueWatching();
    const title = removedItem ? removedItem.title || removedItem.name : "";
    const targetLabel = isBrowsing ? "Browsing History" : "Watch History";
    if (title)
      this.showToast(
        `<span class="toast-title">${title}</span> removed from ${targetLabel}`,
      );
  },
  removeFromHistory: function (id) {
    this.removeFromHistoryStore("watch", id);
  },
  removeFromBrowsingHistory: function (id) {
    this.removeFromHistoryStore("browsing", id);
  },
  switchHistorySub: function (nextSub = null) {
    const curTab = this.currentView === "browsing" ? "browsing" : "titles";
    const targetSub =
      nextSub || (curTab === "browsing" ? "titles" : "browsing");
    if (targetSub === curTab) return;
    const sEl = this.$g("history-switch-" + targetSub);
    if (sEl) sEl.blur();
    const tEl =
      this.currentView === "browsing"
        ? document.querySelector("#view-browsing .view-title")
        : this.$g("history-view-title");
    this.switchHeaderAnimation(tEl, () => {
      this.navigate(
        targetSub === "browsing" ? "browsing" : "history",
        false,
        true,
      );
    });
  },
  saveBrowsingHistory: function (item) {
    if (!item || !item.id) return;
    let h = this.getBrowsingHistory().filter(
      (x) => String(x.id) !== String(item.id),
    );
    item.browsedAt = Date.now();
    h.unshift(item);
    this.setBrowsingHistory(h.slice(0, 100));
  },
  triggerGlobalRefresh: function () {
    this.stopRowAutoSlide();
    this.homeLoaded = false;
    this.$storeRemove("cached_home_showcase");
    this.similarCache = {};
    this.$storeRemove("str_c_similar");
    this.$sessRemove("str_c_similar");
    this.$g("view-home")?.classList.remove("loaded");
    this.infiniteRows.forEach((id) => {
      const el = this.$g(id);
      if (el) el.innerHTML = "";
    });
    this.$g("explore-grid").innerHTML = "";
    const mCol = this.$g("explore-movies-collage");
    const sCol = this.$g("explore-series-collage");
    if (mCol) mCol.innerHTML = "";
    if (sCol) sCol.innerHTML = "";
    this.heroItems = [];
    this.lastExploreType = "";
    if (this.currentView === "home") this.loadHome(true);
    else if (this.currentView === "explore") this.populateExploreHubPosters();
    else if (this.exploreViewMap[this.currentView]) this.resetExplore(true);
    else if (this.currentView === "markedaswatched") this.loadMarkedAsWatch();
  },
  toggleBlockTitleSearch: function () {
    const btn = this.$g("btn-block-title-search");
    const wrap = this.$g("block-title-search-wrap");
    const inp = this.$g("block-search-input");
    if (btn) btn.style.display = "none";
    if (wrap) wrap.style.display = "inline-flex";
    if (inp) setTimeout(() => inp.focus(), 40);
  },
  closeBlockTitleSearch: function () {
    clearTimeout(this._blockSearchTimer);
    const btn = this.$g("btn-block-title-search");
    const wrap = this.$g("block-title-search-wrap");
    const inp = this.$g("block-search-input");
    const sec = this.$g("block-search-section");
    if (inp) inp.value = "";
    if (sec) sec.style.display = "none";
    if (wrap) wrap.style.display = "none";
    if (btn) btn.style.display = "inline-flex";
  },
  onBlockSearchInput: function (val) {
    clearTimeout(this._blockSearchTimer);
    const q = String(val || "").trim();
    if (!q) {
      const sec = this.$g("block-search-section");
      if (sec) sec.style.display = "none";
      return;
    }
    this._blockSearchTimer = setTimeout(() => {
      this.triggerBlockSearch();
    }, 450);
  },
  toggleCatBlockMenu: function (forceState = null) {
    const menu = this.$g("cat-block-menu");
    const btn = this.$g("btn-toggle-cat-block");
    if (!menu) return;
    const isOpen = menu.classList.contains("filter-modal-open");
    const nextOpen = forceState !== null ? Boolean(forceState) : !isOpen;
    if (nextOpen) {
      this._openFilterModal("block");
      if (btn) btn.classList.add("active");
      this.renderAllFilterTags("block");
      this.updateTypeInputWidth("block");
    } else {
      this.closeActiveFilterModal();
      if (btn) btn.classList.remove("active");
    }
  },
  getBlockMultiList: function (key) {
    return this.getMultiList(key, "block");
  },
  removeBlockFilter: function (key, id) {
    this.removeMultiFilter(key, id, "block");
  },
  clearAllBlockCategoryInputs: function () {
    this.clearType("block");
    this.blockMulti = Object.fromEntries(this.blockKeys.map((k) => [k, []]));
    this.renderAllFilterTags("block");
    this.blockKeys.forEach((k) => {
      const fk = this.getFieldKey(k);
      const inp = this.$g(`bc-${fk}-input`);
      if (inp) inp.value = "";
      const drop = this.$g(`bc-${fk}-drop`);
      if (drop) {
        drop.style.display = "none";
        drop.innerHTML = "";
      }
    });
  },
  isSameCatBlockRule: function (r1, r2) {
    const bPairs = (this.blockRulePairs || []).map(([pl, s]) => [s, pl]);
    return (
      String(r1.type || "") === String(r2.type || "") &&
      bPairs.every(
        ([k, pl]) =>
          this.toRuleArr(r1[pl], r1[k]).sort().join(",") ===
          this.toRuleArr(r2[pl], r2[k]).sort().join(","),
      )
    );
  },
  async addCatBlock() {
    const t = this.$g("bc-type")?.value || "",
      tName = this.$g("bc-type-input")?.value || "";
    const bKeys = this.blockRulePairs.map(([pl, s]) => [s, pl]);
    const lists = {},
      rule = { type: t, personMediaIds: [] };
    const labels = t && t !== "all" ? [tName || t] : [];
    let hasOtherCat = false;
    bKeys.forEach(([k, pl]) => {
      const list = this.getBlockMultiList(k);
      lists[k] = list;
      rule[pl] = list.map((x) => x.id);
      if (list.length > 0) {
        hasOtherCat = true;
        labels.push(list.map((x) => x.name).join("/"));
      }
    });
    if (!hasOtherCat) return;
    rule.label = labels.join(", ");
    if (lists.person.length > 0) {
      try {
        for (let p of lists.person) {
          const cData = await this.api(`/person/${p.id}/combined_credits`);
          if (cData)
            [...(cData.cast || []), ...(cData.crew || [])].forEach((w) => {
              if (w && w.id) rule.personMediaIds.push(w.id);
            });
        }
        rule.personMediaIds = [...new Set(rule.personMediaIds)];
      } catch (e) {}
    }
    const exists = this.catBlocklist.some((r) =>
      this.isSameCatBlockRule(r, rule),
    );
    if (!exists) {
      this.catBlocklist.push(rule);
      this.$storeSet("sh_cat_blocklist", this.catBlocklist);
    }
    this.clearAllBlockCategoryInputs();
    this.closeActiveFilterModal();
    this.loadBlockList();
    this.triggerGlobalRefresh();
  },
  toggleBookmarkFromInfo: function (btnEl, e) {
    if (e && e.stopPropagation) e.stopPropagation();
    if (!this.currentShow) return;
    const btn = btnEl || this.$g("si-bookmark-btn");
    this.handleBookmarkBtnClick(this.toCardSummary(this.currentShow), btn);
  },
  toggleWatchedFromInfo: function () {
    if (!this.currentShow) return;
    const isW = this.toggleWatched(this.currentShow);
    this.showToast(isW ? "Mark as Watched" : "Mark as Unwatched");
    this.updateWatchedBtnUI();
  },
  updateWatchedBtnUI: function () {
    const btn = this.$g("si-watched-btn");
    if (!btn || !this.currentShow) return;
    const eqIds = this.getEquivalentIds(this.currentShow.id, this.currentShow);
    const isW = Array.from(eqIds).some((eid) =>
      Boolean(this.watchedList && this.watchedList[eid]),
    );
    btn.innerHTML = isW ? EYE_SVG(20, 20, false) : EYE_SVG(20, 20, true);
    btn.style.color = isW ? "#4ade80" : "#ffffff";
    btn.style.borderColor = isW ? "#4ade80" : "#ffffff4d";
    btn.classList.toggle("watched", isW);
  },
  saveHistory: function (
    item,
    season = null,
    episode = null,
    epName = null,
    isSpecial = false,
    hybridSeason = null,
  ) {
    let h = this.getHistory().filter((x) => String(x.id) !== String(item.id));
    if (season !== null && season !== undefined) item.last_season = season;
    if (episode !== null && episode !== undefined) item.last_episode = episode;
    if (epName) item.last_ep_name = epName;
    if (isSpecial) item.is_special = true;
    if (hybridSeason !== null && hybridSeason !== undefined)
      item.last_hybrid_season = hybridSeason;
    item.watchedAt = Date.now();
    h.unshift(item);
    this.setHistory(h.slice(0, 750));
  },
  searchYearSortOrder: null,
  resetSearchYearSort: function () {
    this.searchYearSortOrder = null;
    this.syncYearSortBtns("search-year-sort", null);
    const syWrap = this.$g("search-year-sort-wrap");
    if (syWrap) syWrap.style.display = "none";
  },
  cycleSearchYearSort: function () {
    const next = !this.searchYearSortOrder
      ? "desc"
      : this.searchYearSortOrder === "desc"
        ? "asc"
        : null;
    this.setSearchYearSort(next);
  },
  _rerunCurrentSearch: function () {
    const query = this.$g("search-input")?.value.trim();
    if (this.lastSearchQuery === query && this.lastSearchFullResults)
      this.renderCurrentSearchResults(query);
    else if (query && query.length >= 2) this.executeSearch(query);
  },
  setSearchYearSort: function (order) {
    if (this.similarSearch) return;
    this.searchYearSortOrder =
      !order || this.searchYearSortOrder === order ? null : order;
    this.syncYearSortBtns("search-year-sort", this.searchYearSortOrder);
    this._rerunCurrentSearch();
  },
  getCustomListEmptyHtml: function (listName) {
    const plusMock =
      '<span class="msg-box-btn-mock">' + PLUS_SVG(11, 11, 4) + "</span>";
    const starMock = `<span class="msg-box-btn-mock saved">${STAR_SVG(12, 12)}</span>`;
    return `<div class="msg-box-title">${this.escListHtml(listName || "List")} is empty</div><div class="msg-box-sub">Add shows or movies using the ${plusMock} or ${starMock}</div>`;
  },
  renderGridList: function (gridId, btnId, items, emptyMsg, cardHistoryType) {
    const grid = this.$g(gridId);
    const btn = this.$g(btnId);
    if (!grid) return;
    if (items.length === 0) {
      grid.innerHTML = `<div class="msg-box">${emptyMsg}</div>`;
      if (btn) btn.style.display = "none";
    } else {
      grid.innerHTML = items
        .map((i) => this.buildCard(i, i.media_type, cardHistoryType))
        .join("");
      if (btn) btn.style.display = "inline-flex";
    }
  },
  dedupSavedItems: function (rawList, requirePoster = false) {
    const seen = new Set();
    return this.sortByAddedAt(rawList || []).filter((it) => {
      if (!it || (requirePoster && !it.poster_path)) return false;
      const cKey = it.ani_id
        ? "ani_" + it.ani_id
        : String(it.id).startsWith("ani_")
          ? String(it.id)
          : this.animeCache?.[it.id]?.aniId
            ? "ani_" + this.animeCache[it.id].aniId
            : String(it.id);
      if (seen.has(cKey)) return false;
      seen.add(cKey);
      return true;
    });
  },
  _formatSmartCount: function (items) {
    const arr = items || [];
    if (arr.length === 0) return "";
    let mCount = 0,
      sCount = 0;
    arr.forEach((it) => {
      const t = this.getMediaType(it);
      if (t === "movie") mCount++;
      else sCount++;
    });
    const total = arr.length;
    if (mCount > 0 && sCount === 0)
      return total === 1 ? "1 Movie" : total + " Movies";
    if (sCount > 0 && mCount === 0)
      return total === 1 ? "1 Show" : total + " Shows";
    return total === 1 ? "1 Title" : total + " Titles";
  },
  _setMyListSubCount: function (elId, items) {
    const el = this.$g(elId);
    if (!el) return;
    const txt = this._formatSmartCount(items);
    el.textContent = txt;
    el.style.display = txt ? "block" : "none";
  },
  _listCountBadgeHtml: function (iconSvg, count) {
    if (!count || count <= 0) return "";
    return (
      '<span class="content-rating-badge mylist-count-badge">' +
      iconSvg +
      "<span>" +
      count +
      "</span></span>"
    );
  },
  listSortModes: null,
  _getListSortKey: function () {
    if (this.currentView === "markedaswatched") return "watched";
    if (this.myListSub === "custom_detail" && this.activeCustomListId)
      return "custom_" + this.activeCustomListId;
    return "bookmark";
  },
  _getListSortMode: function (key = null) {
    if (!this.listSortModes) {
      const saved = this.$storeGet("sh_list_sort_modes", null);
      this.listSortModes =
        saved && typeof saved === "object" && !Array.isArray(saved)
          ? saved
          : {};
    }
    const k = key || this._getListSortKey();
    const v = this.listSortModes[k];
    return ["added_desc", "added_asc", "az", "za"].includes(v)
      ? v
      : "added_desc";
  },
  _applyListSort: function (items, key = null) {
    const arr = (items || []).slice();
    const mode = this._getListSortMode(key);
    if (mode === "added_asc") return arr.reverse();
    if (mode === "az" || mode === "za") {
      return arr.sort((a, b) => {
        const ta = String(a?.title || a?.name || "").toLowerCase();
        const tb = String(b?.title || b?.name || "").toLowerCase();
        return mode === "az" ? ta.localeCompare(tb) : tb.localeCompare(ta);
      });
    }
    return arr;
  },
  _renderListSortBar: function (barId, show, key = null) {
    const bar = this.$g(barId);
    if (!bar) return;
    if (!show) {
      bar.style.display = "none";
      return;
    }
    const mode = this._getListSortMode(key);
    const isAlpha = mode === "az" || mode === "za";
    const isDesc = mode === "added_desc";
    const isAsc = mode === "added_asc";
    const alphaLbl = mode === "za" ? "Z-A" : "A-Z";
    const addedLbl = isAsc ? "Oldest Added" : "Recently Added";
    const alphaCls = "year-sort-btn" + (isAlpha ? " has-active-sort" : "");
    const addedCls =
      "year-sort-btn" + (isDesc || isAsc ? " has-active-sort" : "");
    const descCls = "year-sort-half year-sort-desc" + (isDesc ? " active" : "");
    const ascCls = "year-sort-half year-sort-asc" + (isAsc ? " active" : "");
    bar.innerHTML =
      '<button type="button" class="' +
      alphaCls +
      '" onclick="app.setListSort(\'alpha\')"><span class="year-sort-label">' +
      alphaLbl +
      "</span></button>" +
      '<button type="button" class="' +
      addedCls +
      '" onclick="app.setListSort(\'added\')"><span class="year-sort-label">' +
      addedLbl +
      '</span><span class="year-sort-arrows"><span class="' +
      descCls +
      '">' +
      SORT_DESC_SVG(9, 9) +
      '</span><span class="' +
      ascCls +
      '">' +
      SORT_ASC_SVG(9, 9) +
      "</span></span></button>";
    bar.style.display = "flex";
  },
  setListSort: function (kind) {
    const k = this._getListSortKey();
    const cur = this._getListSortMode(k);
    const next =
      kind === "alpha"
        ? cur === "az"
          ? "za"
          : "az"
        : cur === "added_desc"
          ? "added_asc"
          : "added_desc";
    this.listSortModes[k] = next;
    this.$storeSet("sh_list_sort_modes", this.listSortModes);
    if (this.currentView === "markedaswatched") {
      this.loadMarkedAsWatch();
    } else if (
      this.currentView === "mylist" &&
      (this.myListSub === "bookmark" || this.myListSub === "custom_detail")
    ) {
      this.openMyListSub(
        this.myListSub,
        this.activeCustomListId || null,
        false,
      );
    }
  },
  openMyListSub: function (sub = "hub", listId = null, pushState = true) {
    this.activeCustomListId = listId;
    const hubEl = this.$g("mylist-hub");
    const customHubEl = this.$g("mylist-custom-hub");
    const catalogGridEl = this.$g("mylist-grid");
    const titleEl = this.$g("mylist-view-title");
    const clearBtn = this.$g("clear-mylist-btn");
    const renameBtn = this.$g("mylist-rename-btn");
    const bookmarkIoEl = this.$g("bookmark-io-actions");
    this.toggleRenameListInput(false);
    const targetList =
      (listId &&
        (this.customLists || []).find(
          (l) => String(l.id) === String(listId),
        )) ||
      null;
    const listName = targetList ? targetList.name : "Custom List";
    const listItems =
      targetList && targetList.items
        ? this.sortByAddedAt(Object.values(targetList.items))
        : [];
    const bDetailSorted =
      sub === "bookmark"
        ? this.dedupSavedItems(Object.values(this.myList || {}))
        : [];
    let mode = "hub";
    if (sub === "bookmark") mode = "bookmark";
    else if (sub === "custom_hub" || (sub === "custom" && !listId))
      mode = "custom_hub";
    else if (
      (sub === "custom_detail" && listId) ||
      (sub === "custom" && listId)
    )
      mode = "custom_detail";
    const configs = {
      bookmark: {
        hub: "none",
        custom: "none",
        catalog: "grid",
        title: "Bookmark",
        rename: "none",
        clear: bDetailSorted.length > 0,
        page: "Bookmark - My List",
        url: "?view=mylist&sub=bookmark",
      },
      custom_hub: {
        hub: "none",
        custom: "block",
        catalog: "none",
        title: "Custom List",
        rename: "none",
        clear: false,
        page: "Custom List - My List",
        url: "?view=mylist&sub=custom",
      },
      custom_detail: {
        hub: "none",
        custom: "none",
        catalog: "grid",
        title: listName,
        rename: "inline-flex",
        clear: listItems.length > 0,
        page: `${listName} - My List`,
        url: `?view=mylist&sub=custom&listId=${listId}`,
      },
      hub: {
        hub: "grid",
        custom: "none",
        catalog: "none",
        title: "My List",
        rename: "none",
        clear: false,
        page: "My List",
        url: "?view=mylist",
      },
    };
    const cfg = configs[mode];
    this.myListSub = mode;
    if (mode === "hub") this.activeCustomListId = null;
    const isHub = mode === "hub";
    const navMyListBtn =
      document.querySelector('.glass-nav .nav-btn[onclick*="mylist"]') ||
      document.querySelectorAll(".glass-nav .nav-btn")[2];
    if (navMyListBtn) navMyListBtn.classList.toggle("active", isHub);
    this.updateBackBtn("mylist");
    if (hubEl) hubEl.style.display = cfg.hub;
    if (customHubEl) customHubEl.style.display = cfg.custom;
    if (catalogGridEl) catalogGridEl.style.display = cfg.catalog;
    if (titleEl) titleEl.innerText = cfg.title;
    if (renameBtn) renameBtn.style.display = cfg.rename;
    if (bookmarkIoEl)
      bookmarkIoEl.style.display = mode === "bookmark" ? "inline-flex" : "none";
    if (clearBtn) clearBtn.style.display = cfg.clear ? "inline-flex" : "none";
    if (mode === "bookmark") {
      const sortedBm = this._applyListSort(bDetailSorted, "bookmark");
      this.renderGridList(
        "mylist-grid",
        "clear-mylist-btn",
        sortedBm,
        "Bookmark list is empty.",
        "bookmark",
      );
      this._setMyListSubCount("mylist-count-subtitle", bDetailSorted);
      this._renderListSortBar(
        "mylist-sort-bar",
        bDetailSorted.length > 0,
        "bookmark",
      );
    } else if (mode === "custom_hub") {
      this.toggleNewListInput(false);
      this.renderCustomListHub();
      this._setMyListSubCount("mylist-count-subtitle", []);
      this._renderListSortBar("mylist-sort-bar", false);
    } else if (mode === "custom_detail") {
      const clKey = "custom_" + listId;
      const sortedCl = this._applyListSort(listItems, clKey);
      this.renderGridList(
        "mylist-grid",
        "clear-mylist-btn",
        sortedCl,
        this.getCustomListEmptyHtml(listName),
        "custom_list:" + listId,
      );
      this._setMyListSubCount("mylist-count-subtitle", listItems);
      this._renderListSortBar("mylist-sort-bar", listItems.length > 0, clKey);
    } else {
      this.renderMyListHub();
      this._setMyListSubCount("mylist-count-subtitle", []);
      this._renderListSortBar("mylist-sort-bar", false);
    }
    this.syncHistoryUrl(
      { view: "mylist", sub: this.myListSub, listId: this.activeCustomListId },
      cfg.page,
      cfg.url,
      Boolean(pushState),
      !pushState,
    );
    this.hidePageReloadOverlay();
  },
  _collageImgHtml: function (url, attrs = "") {
    return (
      '<div class="mylist-collage-item"' +
      attrs +
      '><img class="mylist-collage-img" src="' +
      url +
      '" alt="" loading="lazy" onload="requestAnimationFrame(() => this.classList.add(\'loaded\'))"></div>'
    );
  },
  renderCollageHtml: function (items) {
    const list = (items || [])
      .filter((i) => i && (i.poster_path || i.backdrop_path))
      .slice(0, 6);
    const h = [];
    for (let idx = 0; idx < list.length; idx++) {
      const it = list[idx];
      h.push(
        this._collageImgHtml(
          this.getImg(it.poster_path || it.backdrop_path, "poster"),
        ),
      );
    }
    return h.join("");
  },
  applyCollageLayoutClass: function (collageEl, count) {
    if (!collageEl) return;
    Array.from(collageEl.classList)
      .filter((c) => c.startsWith("collage-custom-"))
      .forEach((c) => collageEl.classList.remove(c));
    const n = Math.min(6, count || 0);
    if (n > 0) collageEl.classList.add("collage-custom-" + n);
  },
  advanceMyListCollageSets: function () {
    this.myListCollageIdx = ((this.myListCollageIdx || 0) + 1) % 6;
  },
  getMyListPlaceholderUrls: async function (slotOffset = 0) {
    if (!this.exploreSets)
      this.exploreSets =
        this.$storeGet("str_c_exploresets_v7", null) ||
        this.$sessGet("str_c_exploresets_v7", null);
    let pool = [];
    if (
      this.exploreSets &&
      (this.exploreSets.movie?.length || this.exploreSets.tv?.length)
    ) {
      pool = this.zipInterleave(
        [
          (this.exploreSets.movie || []).flat(),
          (this.exploreSets.tv || []).flat(),
        ],
        (u) => u,
      );
    } else if (
      this._myListPlaceholderPool &&
      this._myListPlaceholderPool.length >= 12
    ) {
      pool = this._myListPlaceholderPool;
    } else {
      try {
        const [mRes, sRes] = await Promise.all([
          this.api("/discover/movie", {
            sort_by: "revenue.desc",
            page: 1,
          }).catch(() => ({ results: [] })),
          this.api("/discover/tv", {
            sort_by: "vote_count.desc",
            page: 1,
          }).catch(() => ({ results: [] })),
        ]);
        const toUrls = (res) =>
          (res?.results || [])
            .filter((i) => i && i.poster_path)
            .map((i) => this.getImg(i.poster_path, "poster"));
        pool = this.zipInterleave([toUrls(mRes), toUrls(sRes)], (u) => u);
        this._myListPlaceholderPool = pool;
      } catch (e) {}
    }
    if (pool.length === 0) return [];
    const uniq = [...new Set(pool)];
    const idx = this.myListCollageIdx || 0;
    const start = (idx * 12 + slotOffset * 6) % uniq.length;
    const out = [];
    for (let i = 0; i < 6 && i < uniq.length; i++) {
      out.push(uniq[(start + i) % uniq.length]);
    }
    return out;
  },
  renderMyListHub: function () {
    const renderSlot = (collageId, items, slotOffset, isStillEmpty) => {
      const col = this.$g(collageId);
      if (!col) return;
      const card = col.closest(".mylist-hub-card");
      const shape = card
        ? card.querySelector(".mylist-folder-shape") || card
        : null;
      if (items.length > 0) {
        this.applyCollageLayoutClass(col, items.length);
        col.innerHTML = this.renderCollageHtml(items);
        if (shape) this.applyCardPosterBg(shape, items[0].poster_path);
      } else {
        this.applyCollageLayoutClass(col, 0);
        col.innerHTML = "";
        if (shape) shape.style.backgroundColor = "";
        this.getMyListPlaceholderUrls(slotOffset).then((urls) => {
          if (urls.length > 0 && isStillEmpty(col)) {
            this.applyCollageLayoutClass(col, Math.min(6, urls.length));
            col.innerHTML = urls.map((u) => this._collageImgHtml(u)).join("");
          }
        });
      }
    };
    renderSlot(
      "hub-collage-bookmark",
      this.dedupSavedItems(Object.values(this.myList || {}), true).slice(0, 6),
      0,
      () => Object.keys(this.myList || {}).length === 0,
    );
    const toTimed = (it, idx, base = 0) => ({
      item: it,
      time:
        typeof it.addedAt === "number" && it.addedAt > 0
          ? it.addedAt
          : base + (idx + 1) * 1000,
    });
    const withPoster = (map) =>
      Object.values(map || {}).filter((it) => it && it.id && it.poster_path);
    const allCustom = (this.customLists || [])
      .flatMap((cl, clIdx) => {
        const base =
          parseInt(String(cl.id).replace(/\D/g, ""), 10) ||
          (clIdx + 1) * 1000000;
        return withPoster(cl.items).map((it, i) => toTimed(it, i, base));
      })
      .concat(withPoster(this.watchedList).map((it, i) => toTimed(it, i)))
      .sort((a, b) => b.time - a.time);
    const seen = new Set(),
      cItems = [];
    for (const entry of allCustom) {
      const idKey = String(entry.item.id);
      if (!seen.has(idKey)) {
        seen.add(idKey);
        cItems.push(entry.item);
        if (cItems.length >= 6) break;
      }
    }
    const bmAllDedup = this.dedupSavedItems(Object.values(this.myList || {}));
    const bmCountEl = this.$g("hub-count-bookmark");
    if (bmCountEl) {
      if (bmAllDedup.length > 0) {
        bmCountEl.innerHTML =
          STAR_SVG(11, 11) + "<span>" + bmAllDedup.length + "</span>";
        bmCountEl.style.display = "inline-flex";
      } else {
        bmCountEl.innerHTML = "";
        bmCountEl.style.display = "none";
      }
    }
    const watchedDedupCount = this.dedupSavedItems(
      Object.values(this.watchedList || {}),
    ).length;
    const customHubCount =
      (this.customLists || []).length + (watchedDedupCount > 0 ? 1 : 0);
    const cuCountEl = this.$g("hub-count-custom");
    if (cuCountEl) {
      if (customHubCount > 0) {
        cuCountEl.innerHTML =
          svgStroke(EDIT_PATH, 11, 11) + "<span>" + customHubCount + "</span>";
        cuCountEl.style.display = "inline-flex";
      } else {
        cuCountEl.innerHTML = "";
        cuCountEl.style.display = "none";
      }
    }
    renderSlot(
      "hub-collage-custom",
      cItems,
      1,
      (col) => col.children.length === 0,
    );
  },
  applyCardPosterBg: function (cardEl, posterPath) {
    if (!posterPath) return;
    if (cardEl) cardEl.style.transition = "background-color 0.4s ease";
    if (!this._posterBgCache) this._posterBgCache = {};
    if (this._posterBgCache[posterPath]) {
      const cachedHex = this._posterBgCache[posterPath];
      if (cardEl)
        requestAnimationFrame(() => {
          cardEl.style.backgroundColor = cachedHex;
        });
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const hex = this._sampleImgAvgHex(img, 21, 0.75);
      if (hex) {
        this._posterBgCache[posterPath] = hex;
        if (cardEl) cardEl.style.backgroundColor = hex;
      }
    };
    const srcUrl = this.getImg(posterPath, "poster");
    img.src = srcUrl + (srcUrl.includes("?") ? "&" : "?") + "cors=1";
  },
  renderCustomListHub: function () {
    const grid = this.$g("mylist-custom-grid");
    if (!grid) return;
    const cardItems = [];
    const makeCard = (
      rawList,
      title,
      clickAct,
      delBtn = "",
      badgeIcon = "",
    ) => {
      const dedupCount = this.dedupSavedItems(rawList).length;
      const badgeHtml = badgeIcon
        ? this._listCountBadgeHtml(badgeIcon, dedupCount)
        : "";
      const items = this.sortByAddedAt(rawList)
        .filter((i) => i && (i.poster_path || i.backdrop_path))
        .slice(0, 6);
      cardItems.push(items);
      const collageHtml =
        items.length > 0
          ? '<div class="mylist-card-collage collage-custom-' +
            items.length +
            '">' +
            this.renderCollageHtml(items) +
            '</div><div class="mylist-card-overlay"></div>'
          : "";
      return (
        '<div class="custom-list-card" onclick="' +
        clickAct +
        '">' +
        collageHtml +
        delBtn +
        '<div class="custom-list-card-title">' +
        title +
        "</div>" +
        badgeHtml +
        "</div>"
      );
    };
    const watchedCard = makeCard(
      Object.values(this.watchedList || {}),
      "Watched",
      "app.navigate('markedaswatched')",
      "",
      EYE_SVG(11, 11, false),
    );
    const customCards = (this.customLists || [])
      .map((cl) =>
        makeCard(
          Object.values(cl.items || {}),
          this.escListHtml(cl.name),
          "app.openMyListSub('custom_detail', '" + cl.id + "')",
          '<button type="button" class="custom-list-del-btn" onclick="event.stopPropagation();app.showCustomPrompt(\'delete_custom_list\',\'' +
            cl.id +
            '\')" title="Delete List">&times;</button>',
          PLAYLIST_SVG(11, 11, 1.8),
        ),
      )
      .join("");
    grid.innerHTML = watchedCard + customCards;
    cardItems.forEach((items, idx) => {
      if (items.length > 0 && grid.children[idx])
        this.applyCardPosterBg(grid.children[idx], items[0].poster_path);
    });
  },
  validateListName: function (name, excludeId = null) {
    if (!name) return false;
    const lower = name.toLowerCase();
    if (lower === "bookmark" || lower === "my list") {
      this.showToast("Name is reserved. Please pick another name.");
      return false;
    }
    if (
      (this.customLists || []).some(
        (l) =>
          (!excludeId || String(l.id) !== String(excludeId)) &&
          l.name.toLowerCase() === lower,
      )
    ) {
      this.showToast("A list with this name already exists.");
      return false;
    }
    return true;
  },
  toggleListInput: function (isRename, show) {
    const trigger = this.$g(
      isRename ? "mylist-title-wrap" : "btn-show-new-list",
    );
    const wrap = this.$g(
      isRename ? "rename-list-input-wrap" : "new-list-input-wrap",
    );
    const input = this.$g(
      isRename ? "rename-list-name-input" : "new-list-name-input",
    );
    if (trigger) trigger.style.display = show ? "none" : "inline-flex";
    if (wrap) wrap.style.display = show ? "inline-flex" : "none";
    if (show && input) {
      const target = isRename
        ? (this.customLists || []).find(
            (l) => String(l.id) === String(this.activeCustomListId),
          )
        : null;
      input.value = target ? target.name : "";
      setTimeout(() => {
        input.focus();
        if (isRename) input.select();
      }, 60);
    } else if (input) {
      input.value = "";
    }
  },
  toggleNewListInput: function (show) {
    this.toggleListInput(false, show);
  },
  toggleRenameListInput: function (show) {
    this.toggleListInput(true, show);
  },
  submitNewList: function () {
    const input = this.$g("new-list-name-input");
    if (!input) return;
    const name = input.value.trim();
    if (!this.validateListName(name)) return;
    if (!this.customLists) this.customLists = [];
    const newList = {
      id: "cl_" + Date.now(),
      name: name.slice(0, 40),
      items: {},
    };
    this.customLists.push(newList);
    this.$storeSet("sh_custom_lists", this.customLists);
    this.toggleNewListInput(false);
    this.renderCustomListHub();
    this.showToast(`List "${newList.name}" created.`);
  },
  submitRenameList: function () {
    const input = this.$g("rename-list-name-input");
    if (!input || !this.activeCustomListId) return;
    const name = input.value.trim();
    const targetList = (this.customLists || []).find(
      (l) => String(l.id) === String(this.activeCustomListId),
    );
    if (!targetList) return;
    if (!name || name === targetList.name) {
      this.toggleRenameListInput(false);
      return;
    }
    if (!this.validateListName(name, this.activeCustomListId)) return;
    targetList.name = name.slice(0, 40);
    this.$storeSet("sh_custom_lists", this.customLists);
    const titleEl = this.$g("mylist-view-title");
    if (titleEl) titleEl.innerText = targetList.name;
    const emptyEl = this.$g("mylist-grid")?.querySelector(".msg-box");
    if (emptyEl)
      emptyEl.innerHTML = this.getCustomListEmptyHtml(targetList.name);
    document.title = `${targetList.name} - My List`;
    this.toggleRenameListInput(false);
    this.showToast(`List renamed to "${targetList.name}".`);
  },
  saveCustomLists(toastMsg) {
    this.$storeSet("sh_custom_lists", this.customLists);
    this.renderMyListHub();
    this.syncAllCardStars();
    if (toastMsg) this.showToast(toastMsg);
  },
  deleteCustomList: function (listId) {
    const idx = (this.customLists || []).findIndex(
      (l) => String(l.id) === String(listId),
    );
    if (idx !== -1) {
      const listName = this.customLists[idx].name;
      this.customLists.splice(idx, 1);
      this.renderCustomListHub();
      this.saveCustomLists(`List "${listName}" deleted.`);
    }
  },
  confirmClearActiveList: function () {
    if (this.myListSub === "bookmark") {
      this.showCustomPrompt("clear_bookmark");
    } else if (this.myListSub === "custom_detail" && this.activeCustomListId) {
      this.showCustomPrompt("clear_custom_list", this.activeCustomListId);
    }
  },
  clearActiveCustomList: function (listId) {
    const target = (this.customLists || []).find(
      (l) => String(l.id) === String(listId),
    );
    if (target) {
      target.items = {};
      this.openMyListSub("custom_detail", listId, false);
      this.saveCustomLists(`List "${target.name}" cleared.`);
    }
  },
  toggleBookmark: function (item) {
    this.mutateSavedItem("toggle", "bookmark", item);
  },
  _removeSavedById: function (target, store, idStr) {
    let found = null;
    if (store) {
      for (const eid of this.getEquivalentIds(idStr)) {
        if (store[eid]) {
          found = store[eid];
          break;
        }
      }
    }
    this.mutateSavedItem("remove", target, { id: idStr, ...(found || {}) });
  },
  removeFromBookmark: function (idStr) {
    this._removeSavedById("bookmark", this.myList, idStr);
  },
  removeFromCustomList: function (listId, idStr) {
    const targetList = (this.customLists || []).find(
      (l) => String(l.id) === String(listId),
    );
    this._removeSavedById(listId, targetList && targetList.items, idStr);
  },
  handleBookmarkBtnClick: function (safeStrOrItem, btnEl) {
    const item =
      typeof safeStrOrItem === "string"
        ? this.decodeItem(safeStrOrItem)
        : safeStrOrItem;
    if (!item || !item.id) return;
    const idStr = String(item.id);
    if (this.activePopoverShowId) {
      const wasActive = this.activePopoverShowId === idStr;
      this.closeAddToListPopover();
      if (wasActive) return;
    }
    if (!this.customLists || this.customLists.length === 0) {
      this.toggleBookmark(item);
      return;
    }
    this.openAddToListPopover(item, btnEl);
  },
  openAddToListPopover: function (item, btnEl) {
    const pop = this.$g("add-to-list-popover");
    if (!pop || !btnEl) return;
    clearTimeout(this.heroTimer);
    clearInterval(this.heroTimer);
    this.heroTimer = null;
    document
      .querySelectorAll(".poster-card.popover-active")
      .forEach((c) => c.classList.remove("popover-active"));
    const card = btnEl.closest ? btnEl.closest(".poster-card") : null;
    if (card) card.classList.add("popover-active");
    const parentRow = btnEl.closest ? btnEl.closest(".scroll-row") : null;
    if (parentRow) parentRow.dataset.userInteracting = "1";
    this.activePopoverShowId = String(item.id);
    this.activePopoverOpenTime = Date.now();
    this.renderAddToListPopover(item);
    pop.style.display = "block";
    const r = btnEl.getBoundingClientRect();
    const popW = pop.offsetWidth || 195;
    const popH = pop.offsetHeight || 150;
    let left = r.right - popW;
    if (left < 10) left = 10;
    if (left + popW > window.innerWidth - 10)
      left = window.innerWidth - popW - 10;
    let top = r.bottom + 6;
    if (top + popH > window.innerHeight - 10 && r.top - popH - 6 > 0) {
      top = r.top - popH - 6;
    }
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  },
  closeAddToListPopover: function () {
    document
      .querySelectorAll(".poster-card.popover-active")
      .forEach((c) => c.classList.remove("popover-active"));
    const lastShowId = this.activePopoverShowId;
    this.activePopoverShowId = null;
    this.activePopoverOpenTime = 0;
    const pop = this.$g("add-to-list-popover");
    const wasOpen = Boolean(
      lastShowId || (pop && pop.style.display !== "none"),
    );
    if (pop) pop.style.display = "none";
    if (
      wasOpen &&
      this.currentView === "home" &&
      typeof this.startHeroTimer === "function"
    ) {
      this.startHeroTimer();
    }
    if (lastShowId && this.currentView === "mylist") {
      if (
        this.myListSub === "bookmark" &&
        !this.getSavedStatus(lastShowId).inBookmark
      ) {
        this.openMyListSub("bookmark", null, false);
      } else if (
        this.myListSub === "custom_detail" &&
        this.activeCustomListId
      ) {
        const targetList = (this.customLists || []).find(
          (l) => String(l.id) === String(this.activeCustomListId),
        );
        const inThisCustom =
          targetList &&
          targetList.items &&
          Array.from(this.getEquivalentIds(lastShowId)).some(
            (eid) => targetList.items[eid],
          );
        if (targetList && !inThisCustom) {
          this.openMyListSub("custom_detail", this.activeCustomListId, false);
        }
      }
    }
  },
  renderAddToListPopover: function (item) {
    const pop = this.$g("add-to-list-popover");
    if (!pop) return;
    const idStr = String(item.id);
    const eqIds = this.getEquivalentIds(idStr, item);
    const encodedItem = this.encodeItem(this.toCardSummary(item));
    const checkSvg = PLAYLIST_SVG(15, 15, 1.8);
    const starSvg =
      '<span style="color:#378EF0;display:inline-flex;">' +
      STAR_SVG(15, 15) +
      "</span>";
    const { inBookmark } = this.getSavedStatus(idStr, item);
    const makeRow = (target, name, icon) =>
      '<div class="popover-row" onclick="event.stopPropagation();app.togglePopoverListItem(\'' +
      target +
      "', '" +
      encodedItem +
      '\', this)"><span class="popover-row-name">' +
      name +
      '</span><span class="popover-row-check">' +
      icon +
      "</span></div>";
    let rowsHtml = makeRow("bookmark", "Bookmark", inBookmark ? starSvg : "");
    (this.customLists || []).forEach((cl) => {
      const inCustom = Boolean(
        cl.items && Array.from(eqIds).some((eid) => cl.items[eid]),
      );
      rowsHtml += makeRow(
        cl.id,
        this.escListHtml(cl.name || ""),
        inCustom ? checkSvg : "",
      );
    });
    pop.innerHTML =
      '<div class="popover-header" onclick="app.closeAddToListPopover()" title="Close">Add to List</div><div class="popover-list">' +
      rowsHtml +
      "</div>";
  },
  togglePopoverListItem: function (listTarget, encodedItem, rowEl) {
    const item =
      typeof encodedItem === "string"
        ? this.decodeItem(encodedItem)
        : encodedItem;
    if (!item || !item.id) return;
    const added = this.mutateSavedItem("toggle", listTarget, item);
    const chkSpan = rowEl ? rowEl.querySelector(".popover-row-check") : null;
    const isBookmark = listTarget === "bookmark";
    const iconSvg = isBookmark
      ? '<span style="color:#378EF0;display:inline-flex;">' +
        STAR_SVG(15, 15) +
        "</span>"
      : PLAYLIST_SVG(15, 15, 1.8);
    if (chkSpan) chkSpan.innerHTML = added ? iconSvg : "";
  },
  loadMarkedAsWatch: function () {
    const dedup = this.dedupSavedItems(Object.values(this.watchedList || {}));
    const emptyWatchedHtml =
      '<div class="msg-box-sub">No titles marked as <span class="msg-box-btn-mock" style="color:#4ade80;">' +
      EYE_SVG(12, 12, false) +
      "</span></div>";
    this.renderGridList(
      "markedaswatched-grid",
      "clear-markedaswatched-btn",
      this._applyListSort(dedup, "watched"),
      emptyWatchedHtml,
      "watched",
    );
    this._setMyListSubCount("markedaswatched-count-subtitle", dedup);
    this._renderListSortBar("watched-sort-bar", dedup.length > 0, "watched");
  },
  getRecentSearches: function () {
    return this.$storeGet("sh_recent_searches", []);
  },
  saveRecentSearch: function (q) {
    if (!q) {
      const inp = this.$g("search-input");
      if (inp) q = inp.value;
    }
    if (!q) return;
    q = q.trim();
    if (q.length < 2) return;
    let list = this.getRecentSearches().filter(
      (s) => s.toLowerCase() !== q.toLowerCase(),
    );
    list.unshift(q);
    if (list.length > 5) list = list.slice(0, 5);
    this.$storeSet("sh_recent_searches", list);
    this.renderRecentSearches();
  },
  removeRecentSearch: function (idx) {
    let list = this.getRecentSearches();
    list.splice(idx, 1);
    this.$storeSet("sh_recent_searches", list);
    this.renderRecentSearches();
  },
  _setSearchInput: function (text) {
    const inp = this.$g("search-input");
    if (inp) inp.value = text;
    this.toggleClearBtn("search-input", "main-clear-btn");
    this.updateSearchFilterBar();
  },
  _applySearchQuery: function (text, saveRecent = false) {
    this._setSearchInput(text);
    if (saveRecent) this.saveRecentSearch(text);
    this.$display(["search-suggestion"], "none");
    this.$clear(["search-suggestion"]);
    this.executeSearch(text);
  },
  _syncSearchFilterBtns: function (type) {
    document
      .querySelectorAll(".search-filter-btn")
      .forEach((b) => b.classList.remove("active"));
    const activeBtn = this.$g("sfb-" + (type || "all"));
    if (activeBtn) activeBtn.classList.add("active");
  },
  _clearShortSearch: function (clearSugg = true) {
    this.searchReqId = (this.searchReqId || 0) + 1;
    this.lastSearchQuery = null;
    this.lastSearchFullResults = null;
    this.$clear(
      clearSugg ? ["search-grid", "search-suggestion"] : ["search-grid"],
    );
    if (clearSugg)
      this.$display(["search-suggestion", "search-year-sort-wrap"], "none");
    this.renderRecentSearches();
  },
  applyRecentSearch: function (text) {
    this._applySearchQuery(text, true);
  },
  renderRecentSearches: function () {
    const container = this.$g("search-recents");
    if (!container) return;
    const list = this.getRecentSearches();
    const hasCards = Boolean(
      document.querySelector("#search-grid .poster-card") ||
      (this.lastSearchFullResults && this.lastSearchFullResults.length > 0),
    );
    if (list.length === 0 || hasCards) {
      container.innerHTML = "";
      container.style.display = "none";
      return;
    }
    container.style.display = "flex";
    container.innerHTML = list
      .map((item, idx) => {
        const safeItem = this.escListHtml(
          item.replace(/\\/g, "\\\\").replace(/'/g, "\\'"),
        );
        return (
          '<div class="search-recent-item"><button class="recent-del-btn" onclick="event.stopPropagation();app.removeRecentSearch(' +
          idx +
          ')">&times;</button><span class="recent-text" onclick="app.applyRecentSearch(\'' +
          safeItem +
          "')\">" +
          this.escListHtml(item) +
          "</span></div>"
        );
      })
      .join("");
  },
  resetSearchInput: function (keepSimilar = false) {
    this._setSearchInput("");
    this.searchFilter = "all";
    this._syncSearchFilterBtns("all");
    const g = this.$g("search-grid");
    if (g && !keepSimilar) g.innerHTML = "";
    this.$display(["search-suggestion"], "none");
    this.$clear(["search-suggestion"]);
    if (!keepSimilar) {
      this.lastSearchQuery = null;
      this.lastSearchFullResults = null;
      this.similarSearch = null;
      this.similarScrollPos = 0;
      const wrapEl = this.$g("similar-search-badge-wrap");
      if (wrapEl) wrapEl.style.display = "none";
    }
    this.resetSearchYearSort();
  },
  searchFilter: "all",
  setSearchFilter: function (type) {
    this.searchFilter = type;
    this._syncSearchFilterBtns(type);
    this._rerunCurrentSearch();
  },
  triggerSearch: function () {
    clearTimeout(this.searchDebounceTimer);
    const query = this.$g("search-input").value.trim();
    this.updateSearchFilterBar();
    if (query.length < 2) {
      this._clearShortSearch(false);
      return;
    }
    if (
      this.lastSearchQuery &&
      this.lastSearchQuery.toLowerCase() === query.toLowerCase() &&
      this.lastSearchFullResults &&
      !this.$g("search-grid")?.querySelector(".dots-loader")
    ) {
      return;
    }
    this.saveRecentSearch(query);
    this.executeSearch(query);
  },
  async executeSearch(query) {
    clearTimeout(this.searchDebounceTimer);
    const currentReqId = ++this.searchReqId || (this.searchReqId = 1);
    if (this.similarSearch) this.similarSearch = null;
    this.$display(
      ["similar-search-badge-wrap", "search-recents", "search-suggestion"],
      "none",
    );
    this.$clear(["search-recents", "search-suggestion"]);
    const grid = this.$g("search-grid");
    if (grid) grid.innerHTML = DOTS_HTML;
    const qTrim = (query || "").trim();
    const isImdbQuery = /^tt\d+$/i.test(qTrim);
    let results = [];
    const aniSearchQ = `query ($s: String) { Page(page: 1, perPage: 15) { media(search: $s, type: ANIME, isAdult: false) { id idMal format status season seasonYear title { romaji english userPreferred } coverImage { extraLarge large } bannerImage startDate { year month day } averageScore description countryOfOrigin genres studios(isMain: true) { nodes { name isAnimationStudio } } trailer { id site } relations { edges { relationType node { id idMal format status episodes startDate { year month day } studios(isMain: true) { nodes { name isAnimationStudio } } title { romaji english userPreferred } } } } } } }`;
    const aniPromise = !isImdbQuery
      ? this.aniApi(aniSearchQ, { s: qTrim }).catch(() => null)
      : Promise.resolve(null);
    if (isImdbQuery) {
      const findRes = await this.api(`/find/${qTrim}`, {
        external_source: "imdb_id",
      });
      results = [
        ...(findRes.movie_results || []).map((i) => ({
          ...i,
          media_type: "movie",
        })),
        ...(findRes.tv_results || []).map((i) => ({ ...i, media_type: "tv" })),
      ].filter((i) => i.poster_path);
    }
    if (results.length === 0 && !isImdbQuery) {
      const [multiData, mData, tData] = await Promise.all([
        this.api("/search/multi", { query }),
        this.api("/search/movie", { query }),
        this.api("/search/tv", { query }),
      ]);
      const merged = [];
      const seenKey = new Set();
      [
        [multiData, null],
        [mData, "movie"],
        [tData, "tv"],
      ].forEach(([res, defType]) => {
        (res?.results || []).forEach((i) => {
          const t = defType || i.media_type;
          if (
            (t === "movie" || t === "tv") &&
            i.poster_path &&
            !seenKey.has(`${t}_${i.id}`)
          ) {
            seenKey.add(`${t}_${i.id}`);
            merged.push(defType ? { ...i, media_type: t } : i);
          }
        });
      });
      merged.forEach((r) => {
        if (!r._norm) r._norm = this.normTitle(r.title || r.name);
        if (!r._year) r._year = this.getItemYear(r);
      });
      results = merged.filter((i) => {
        if (
          i.media_type === "movie" &&
          merged.some(
            (r) =>
              r.media_type === "tv" &&
              r._norm === i._norm &&
              r._year === i._year,
          )
        )
          return false;
        return !this.isBlocked(i, i.media_type);
      });
      const person = (multiData?.results || []).find(
        (i) => i.media_type === "person",
      );
      if (person) {
        const credits = await this.api(`/person/${person.id}/combined_credits`);
        if (credits) {
          const works = [...(credits.cast || []), ...(credits.crew || [])]
            .filter(
              (i) =>
                (i.media_type === "movie" || i.media_type === "tv") &&
                i.poster_path,
            )
            .sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
          const seen = new Set(results.map((r) => String(r.id)));
          for (const item of works) {
            if (!seen.has(String(item.id))) {
              seen.add(String(item.id));
              results.push(item);
            }
          }
        }
      }
    }
    if (currentReqId !== this.searchReqId) return;
    const mergeAniResults = (aniRes) => {
      let addedCount = 0;
      try {
        const aniList = aniRes?.data?.Page?.media || [];
        if (aniList.length > 0) {
          const existingTitles = new Set();
          results.forEach((r) => {
            const t = r._norm || this.normTitle(r.title || r.name);
            if (t) existingTitles.add(t);
            if (r.original_title)
              existingTitles.add(this.normTitle(r.original_title));
            if (r.original_name)
              existingTitles.add(this.normTitle(r.original_name));
          });
          const normTitles = (tObj) =>
            [tObj?.english, tObj?.romaji, tObj?.userPreferred]
              .map((s) => this.normTitle(s))
              .filter(Boolean);
          aniList.forEach((m) => {
            if (
              m.isAdult ||
              (m.genres && m.genres.includes("Hentai")) ||
              this.isUnreleasedAniMedia(m)
            )
              return;
            const mNorms = normTitles(m.title);
            const matchedTmdb = results.find((r) =>
              [r.title || r.name, r.original_title, r.original_name]
                .map((s) => this.normTitle(s))
                .filter(Boolean)
                .some((rt) => mNorms.includes(rt)),
            );
            if (matchedTmdb) {
              if (!matchedTmdb.genres || matchedTmdb.genres.length === 0)
                matchedTmdb.genres = m.genres || [];
              return;
            }
            if (mNorms.some((mt) => existingTitles.has(mt))) return;
            if (["TV", "TV_SHORT"].includes(m.format)) {
              if (
                m.relations?.edges?.some(
                  (e) =>
                    (e.relationType === "PREQUEL" &&
                      [
                        "TV",
                        "TV_SHORT",
                        "ONA",
                        "SPECIAL",
                        "OVA",
                        "MOVIE",
                      ].includes(e.node?.format)) ||
                    (e.relationType === "PARENT" &&
                      ["TV", "TV_SHORT", "ONA"].includes(e.node?.format)),
                )
              )
                return;
              if (
                mNorms.some((tn) =>
                  Array.from(existingTitles).some(
                    (et) => et.length >= 4 && tn.startsWith(et),
                  ),
                )
              )
                return;
              const rawTitles = [
                m.title?.english,
                m.title?.romaji,
                m.title?.userPreferred,
              ].filter(Boolean);
              if (
                rawTitles.some(
                  (rt) =>
                    this.isAnimeSeasonSequel(rt) &&
                    existingTitles.has(
                      this.normTitle(this.getAnimeBaseTitle(rt)),
                    ),
                )
              )
                return;
              if (
                m.relations?.edges?.some(
                  (e) =>
                    e.relationType === "PREQUEL" &&
                    e.node &&
                    normTitles(e.node.title).some((pt) =>
                      existingTitles.has(pt),
                    ),
                )
              )
                return;
            }
            const aItem = this.toAniCard(m, m.format === "MOVIE");
            if (aItem && !this.isBlocked(aItem, aItem.media_type)) {
              results.push(aItem);
              addedCount++;
            }
          });
        }
      } catch (e) {}
      return addedCount;
    };
    if (!isImdbQuery) {
      const aniRace = await Promise.race([
        aniPromise.then((r) => ({ done: true, res: r })),
        new Promise((r) =>
          setTimeout(
            () => r({ done: false, res: null }),
            results.length > 0 ? 350 : 3500,
          ),
        ),
      ]);
      if (currentReqId !== this.searchReqId) return;
      if (aniRace.done) {
        mergeAniResults(aniRace.res);
      } else if (results.length > 0) {
        aniPromise
          .then((aniRes) => {
            if (currentReqId !== this.searchReqId) return;
            if (mergeAniResults(aniRes) > 0) {
              this.lastSearchFullResults = [...results];
              this.renderCurrentSearchResults(query);
            }
          })
          .catch(() => {});
      }
    }
    if (results.length === 0) {
      results = await this.fetchExternalFallbacks(qTrim, isImdbQuery, false);
      if (currentReqId !== this.searchReqId) return;
    }
    this.lastSearchQuery = query;
    this.lastSearchFullResults = [...results];
    this.renderCurrentSearchResults(query);
    this.checkSearchSuggestion(query);
  },
  renderCurrentSearchResults: function (query) {
    if (!this.lastSearchFullResults) return false;
    let results = [...this.lastSearchFullResults];
    if (this.searchFilter !== "all") {
      results = results.filter((i) => i.media_type === this.searchFilter);
    }
    const syWrap = this.$g("search-year-sort-wrap");
    if (syWrap)
      syWrap.style.display = results.length > 1 ? "inline-flex" : "none";
    if (this.searchYearSortOrder)
      this.sortMediaByYear(results, this.searchYearSortOrder);
    const grid = this.$g("search-grid");
    const renderedHtml = results.map((i) => this.buildCard(i)).join("");
    const hasCards = Boolean(renderedHtml.trim());
    if (!hasCards) {
      grid.innerHTML =
        query && query.trim().length >= 2
          ? '<div class="msg-box">No results found.</div>'
          : "";
    } else {
      grid.innerHTML = renderedHtml;
      if (typeof this.enrichAnimeTmdbPosters === "function")
        this.enrichAnimeTmdbPosters(results);
      const recentsEl = this.$g("search-recents");
      if (recentsEl) recentsEl.style.display = "none";
    }
    return hasCards;
  },
  checkSearchSuggestion: async function (query) {
    const box = this.$g("search-suggestion");
    if (!box) return;
    const hideBox = () => {
      box.style.display = "none";
      box.innerHTML = "";
    };
    const qTrim = (query || "").trim();
    if (!qTrim || qTrim.length < 2) return hideBox();
    const cleanStr = (s) => this.normTitle(s);
    const cleanWords = (s) =>
      (s || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 2);
    const qClean = cleanStr(qTrim);
    if (!qClean) return hideBox();
    const qWords = cleanWords(qTrim);
    const visibleCardEls = Array.from(
      document.querySelectorAll("#search-grid .poster-card"),
    );
    const visibleCardCount = visibleCardEls.length;
    if (visibleCardCount > 0) {
      const visibleIds = new Set(
        visibleCardEls.map((el) => String(el.dataset.showId || "")),
      );
      const visibleTitles = [];
      visibleCardEls.forEach((el) => {
        const tEl = el.querySelector(".card-title");
        if (tEl && tEl.textContent) visibleTitles.push(tEl.textContent);
      });
      (this.lastSearchFullResults || []).forEach((item) => {
        if (item && item.id && visibleIds.has(String(item.id))) {
          [
            item.title,
            item.name,
            item.original_title,
            item.original_name,
            item.romaji,
          ]
            .filter(Boolean)
            .forEach((t) => visibleTitles.push(t));
        }
      });
      const cleanTitles = visibleTitles.map(cleanStr).filter(Boolean);
      const allTitleWords = new Set();
      visibleTitles.forEach((t) =>
        cleanWords(t).forEach((w) => allTitleWords.add(w)),
      );
      const hasExactTitle = cleanTitles.some((ct) => ct === qClean);
      const hasSubstrTitle =
        qClean.length >= 4 &&
        cleanTitles.some(
          (ct) =>
            ct.includes(qClean) || (ct.length >= 4 && qClean.includes(ct)),
        );
      const allWordsMatch =
        qWords.length > 0 &&
        qWords.every(
          (qw) =>
            allTitleWords.has(qw) || cleanTitles.some((ct) => ct.includes(qw)),
        );
      if (
        hasExactTitle ||
        hasSubstrTitle ||
        (allWordsMatch && (visibleCardCount > 1 || qWords.length > 1))
      )
        return hideBox();
    }
    try {
      const cleanSugg = (s) => (s || "").replace(/\s*\([^)]*\)/g, "").trim();
      const pick = (arr) =>
        Array.isArray(arr)
          ? arr.map(cleanSugg).find((x) => x && cleanStr(x) !== qClean) || null
          : null;
      let candidate = null;
      const res = await fetch(
        `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(qTrim)}&utf8=&format=json&origin=*`,
      );
      if (res.ok) {
        const data = await res.json();
        candidate =
          cleanSugg(data?.query?.searchinfo?.suggestion) ||
          pick((data?.query?.search || []).map((s) => s.title));
      }
      if (!candidate) {
        const openRes = await fetch(
          `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(qTrim)}&limit=3&namespace=0&format=json&origin=*`,
        );
        if (openRes.ok) candidate = pick((await openRes.json())?.[1]);
      }
      if (!candidate && visibleCardCount === 0) {
        try {
          const dmRes = await fetch(
            `https://api.datamuse.com/sug?s=${encodeURIComponent(qTrim)}`,
          ).then((r) => r.json());
          candidate = pick((dmRes || []).map((x) => x.word));
        } catch (e) {}
      }
      if (candidate) {
        candidate = cleanSugg(candidate);
        const candClean = cleanStr(candidate);
        if (candClean && candClean !== qClean) {
          box.innerHTML =
            'Did you mean: <span id="sugg-val" style="color:#ffffff;font-weight:bold;text-decoration:underline;cursor:pointer;">' +
            this.escListHtml(candidate) +
            "</span>?";
          box.style.display = "block";
          const suggEl = this.$g("sugg-val");
          if (suggEl) suggEl.onclick = () => app.applySuggestion(candidate);
          return;
        }
      }
    } catch (e) {}
    hideBox();
  },
  applySuggestion: function (text) {
    this._applySearchQuery(text, false);
  },
  syncHistoryUrl: function (state, title, url, pushState, replaceState) {
    if (title) document.title = title;
    if (pushState && !replaceState) window.history.pushState(state, title, url);
    else if (replaceState) window.history.replaceState(state, title, url);
  },
  restorePreviousSearchState: function (shouldRestoreScroll = true) {
    const inp = this.$g("search-input");
    if (inp) inp.style.display = "";
    const goBtn = document.querySelector("#view-search .btn-search-go");
    if (goBtn) goBtn.style.display = "";
    if (this.lastSearchQuery && this.lastSearchFullResults) {
      this._setSearchInput(this.lastSearchQuery);
      this._syncSearchFilterBtns(this.searchFilter);
      const syWrap = this.$g("search-year-sort-wrap");
      if (syWrap)
        syWrap.style.display =
          this.lastSearchFullResults.length > 1 ? "inline-flex" : "none";
      const recentsEl = this.$g("search-recents");
      if (recentsEl) recentsEl.style.display = "none";
      const grid = this.$g("search-grid");
      if (grid && !grid.children.length)
        this.renderCurrentSearchResults(this.lastSearchQuery);
      if (shouldRestoreScroll && this.searchScrollPos > 0)
        this.restoreScroll(this.searchScrollPos);
    } else if (inp && inp.value.trim().length >= 2) {
      this.executeSearch(inp.value.trim());
    } else {
      this._setSearchInput("");
      this.resetSearchYearSort();
      const grid = this.$g("search-grid");
      if (grid) grid.innerHTML = "";
      this.renderRecentSearches();
    }
  },
  setupSearch: function () {
    const inp = this.$g("search-input");
    inp.addEventListener("input", (e) => {
      clearTimeout(this.searchDebounceTimer);
      const query = e.target.value.trim();
      this.toggleClearBtn("search-input", "main-clear-btn");
      this.updateSearchFilterBar();
      if (query.length < 2) {
        this._clearShortSearch(true);
        return;
      }
      this.$clear(["search-recents"]);
      this.$display(["search-recents"], "none");
      const grid = this.$g("search-grid");
      if (grid) grid.innerHTML = DOTS_HTML;
      this.searchDebounceTimer = setTimeout(
        () => this.executeSearch(query),
        800,
      );
    });
    inp.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        clearTimeout(this.searchDebounceTimer);
        this.saveRecentSearch();
        this.triggerSearch();
      }
    });
    inp.addEventListener("blur", () => {
      const q = inp.value.trim();
      if (q.length >= 2) this.saveRecentSearch(q);
    });
  },
  toggleCollapse: function (side) {
    const bar = this.$g("w-controls-bar");
    const epPanel = this.$g("w-ep-panel");
    const srvPanel = this.$g("w-server-panel");
    if (epPanel) epPanel.classList.remove("active");
    if (srvPanel) srvPanel.classList.remove("active");
    const gBtn = this.$g("w-gear-btn");
    if (gBtn) gBtn.classList.remove("drawer-active");
    const cur = "collapsed-" + side;
    const wasCollapsed = bar.classList.contains(cur);
    bar.classList.remove(
      "collapsed-left",
      "collapsed-right",
      "collapsed-up",
      "collapsed-down",
    );
    this.resetCollapseBtns();
    const sideCfg = {
      left: ["w-col-left-btn", "m19 12-12 9V3z"],
      right: ["w-col-right-btn", "m5 12 12-9v18z"],
      up: ["w-col-up-btn", "m12 19 9-12H3z"],
      down: ["w-col-down-btn", "m12 5 9 12H3z"],
    };
    if (!wasCollapsed && sideCfg[side]) {
      bar.classList.add(cur);
      const btn = this.$g(sideCfg[side][0]);
      if (btn) btn.innerHTML = TRI_ARROW_SVG(sideCfg[side][1]);
    }
  },
  syncWatchGearPlacement: function () {
    const gBtn = this.$g("w-gear-btn");
    const left = document.querySelector("#w-controls-bar .w-controls-left");
    const right = document.querySelector("#w-controls-bar .w-controls-right");
    if (!gBtn || !left || !right) return;
    const isFs = Boolean(
      document.fullscreenElement || document.webkitFullscreenElement,
    );
    const isMovie = this.watchState?.type === "movie";
    if (isFs && isMovie) {
      if (gBtn.parentElement !== right)
        right.insertBefore(gBtn, right.firstChild);
    } else {
      if (gBtn.parentElement !== left) left.appendChild(gBtn);
    }
  },
  syncWatchServerPanelHost: function () {
    const srv = this.$g("w-server-panel");
    const bar = this.$g("w-controls-bar");
    const layout = this.$g("w-layout");
    if (!srv || !bar || !layout) return;
    const isFs = Boolean(
      document.fullscreenElement || document.webkitFullscreenElement,
    );
    const isPort = Boolean(
      window.matchMedia && window.matchMedia("(orientation: portrait)").matches,
    );
    if (isFs || !isPort) {
      if (srv.parentElement !== bar) bar.appendChild(srv);
    } else {
      const drawer = this.$g("w-side-drawer");
      if (srv.parentElement !== layout)
        layout.insertBefore(srv, drawer || null);
    }
  },
  _bindWatchOrientationListener: function () {
    if (this._watchOrientBound) return;
    this._watchOrientBound = true;
    const closeAll = () => {
      const srv = this.$g("w-server-panel");
      if (srv) srv.classList.remove("active");
      const gBtn = this.$g("w-gear-btn");
      if (gBtn) gBtn.classList.remove("drawer-active");
      const ep = this.$g("w-ep-panel");
      if (ep) ep.classList.remove("active");
      const c = this.$g("global-player-container");
      if (c) c.classList.remove("ui-locked");
      if (typeof this.closeWatchDrawer === "function") this.closeWatchDrawer();
    };
    if (window.matchMedia) {
      const mq = window.matchMedia("(orientation: landscape)");
      const onOrient = () => {
        if (this.currentView !== "watch") return;
        this.syncWatchServerPanelHost();
        closeAll();
      };
      if (mq.addEventListener) mq.addEventListener("change", onOrient);
      else if (mq.addListener) mq.addListener(onOrient);
    }
    const onFs = () => {
      this.syncWatchGearPlacement();
      this.syncWatchServerPanelHost();
      closeAll();
    };
    document.addEventListener("fullscreenchange", onFs);
    document.addEventListener("webkitfullscreenchange", onFs);
  },
  toggleWatchMenu: function (target, e) {
    if (e && e.stopPropagation) e.stopPropagation();
    const epPanel = this.$g("w-ep-panel");
    const srvPanel = this.$g("w-server-panel");
    const container = this.$g("global-player-container");
    const gBtn = this.$g("w-gear-btn");
    const isFs = Boolean(
      document.fullscreenElement || document.webkitFullscreenElement,
    );
    const isPort = Boolean(
      window.matchMedia && window.matchMedia("(orientation: portrait)").matches,
    );
    if (target === "ep") {
      if (isFs || isPort) {
        if (srvPanel) srvPanel.classList.remove("active");
        if (gBtn) gBtn.classList.remove("drawer-active");
      }
      if (!isFs && typeof this.toggleWatchDrawer === "function") {
        container.classList.remove("ui-locked");
        this.toggleWatchDrawer("ep");
        return;
      }
      epPanel.classList.toggle("active");
    } else {
      if (epPanel) epPanel.classList.remove("active");
      if (!isFs && isPort && typeof this.closeWatchDrawer === "function")
        this.closeWatchDrawer();
      const nextActive = srvPanel
        ? !srvPanel.classList.contains("active")
        : false;
      if (srvPanel) srvPanel.classList.toggle("active", nextActive);
      if (gBtn) gBtn.classList.toggle("drawer-active", !isFs && nextActive);
      if (!isFs) {
        container.classList.remove("ui-locked");
        return;
      }
    }
    if (
      epPanel.classList.contains("active") ||
      srvPanel.classList.contains("active")
    ) {
      container.classList.add("ui-locked");
    } else {
      container.classList.remove("ui-locked");
    }
  },
  watchChangeType: function (val) {
    if (this.watchState && this.watchState.isAnime) {
      this.$storeSet("preferredAnimeVariant", val);
      const pKey =
        val === "dub" ? "preferredAnimeDubPlayer" : "preferredAnimePlayer";
      const savedP = this.$storeGet(pKey, "1") || "1";
      this.updatePlayerDropdown(val, savedP);
    } else {
      this.$storeSet("preferredType", val);
      this.updatePlayerDropdown(val, "1");
      this.$storeSet("preferredPlayer", "1");
    }
    this.updateIframeSrc();
  },
  async watchChangeSeason(val) {
    const sVal = String(val);
    const reqId = (this._watchSeasonBrowseReqId =
      (this._watchSeasonBrowseReqId || 0) + 1);
    const showId = this.watchState?.id;
    if (!showId) return;
    const sSel = this.$g("w-season-sel");
    const dSel = this.$g("w-drawer-season-sel");
    if (sSel) sSel.value = sVal;
    if (dSel) dSel.value = sVal;
    const isHyb = sVal.startsWith("hyb_"),
      isVirt = sVal.startsWith("virt_");
    const _pSVal = parseInt(sVal, 10);
    let tmdbSeason = isNaN(_pSVal) ? 1 : _pSVal;
    let dispSeason = tmdbSeason;
    let hybridSeason = null;
    let isSpecial = tmdbSeason === 0;
    let epsList = [];
    const animeInfo =
      isHyb || isVirt ? this.getShowAnimeInfo(String(showId), 1) : null;
    if (isHyb) {
      const tS = parseInt(sVal.slice(4), 10) || 1;
      const validWatchSeasons = (this.currentShow?.seasons || []).filter((s) =>
        this.isSeasonAired(s),
      );
      const hybridList =
        animeInfo?.hybridSeasonList ||
        (validWatchSeasons.length > 1 && animeInfo?.sequelChain
          ? this.buildHybridSeasonList(
              validWatchSeasons,
              animeInfo.sequelChain,
              this.currentShow,
            )
          : null);
      const targetH = hybridList
        ? hybridList.find((h) => h.season_number === tS)
        : null;
      if (!targetH) return;
      tmdbSeason = targetH._tmdbSeason !== undefined ? targetH._tmdbSeason : 1;
      dispSeason = tmdbSeason;
      hybridSeason = tS;
      isSpecial = Boolean(targetH._isSpecialGroup || tmdbSeason === 0);
      const sData = await this.fetchSeasonEpisodes(
        showId,
        targetH._isSpecialGroup ? 0 : tmdbSeason,
      );
      if (
        reqId !== this._watchSeasonBrowseReqId ||
        String(this.watchState?.id) !== String(showId)
      )
        return;
      const rawEps =
        sData && Array.isArray(sData.episodes) ? sData.episodes : [];
      epsList = targetH._isSpecialGroup
        ? this.resolveSpecialGroupEps(
            rawEps,
            targetH._specialEntries,
            targetH.season_number,
          )
        : rawEps.filter(
            (e) =>
              e.episode_number >= (targetH._epStart || 1) &&
              e.episode_number <= (targetH._epEnd || 99999),
          );
    } else if (isVirt) {
      const tS = parseInt(sVal.slice(5), 10) || 1;
      tmdbSeason = this.watchState.season || 1;
      dispSeason = tS;
      hybridSeason = tS;
      const sData = await this.fetchSeasonEpisodes(showId, tmdbSeason);
      if (
        reqId !== this._watchSeasonBrowseReqId ||
        String(this.watchState?.id) !== String(showId)
      )
        return;
      const rawEps =
        sData && Array.isArray(sData.episodes) ? sData.episodes : [];
      epsList = animeInfo?.sequelChain
        ? rawEps.filter(
            (e) =>
              this.resolveAnimeSequelEp(e.episode_number, animeInfo.sequelChain)
                .season === tS,
          )
        : rawEps;
    } else {
      const sData = await this.fetchSeasonEpisodes(showId, tmdbSeason);
      if (
        reqId !== this._watchSeasonBrowseReqId ||
        String(this.watchState?.id) !== String(showId)
      )
        return;
      epsList = sData && Array.isArray(sData.episodes) ? sData.episodes : [];
    }
    const isSameSeason =
      Number(tmdbSeason) === Number(this.watchState?.season) &&
      (!hybridSeason ||
        Number(hybridSeason) ===
          Number(this.showSeasons?.[showId] || this.watchState?.season));
    this._watchBrowseSeason = isSameSeason
      ? null
      : {
          selVal: sVal,
          tmdbSeason: tmdbSeason,
          dispSeason: dispSeason,
          hybridSeason: hybridSeason,
          isSpecial: isSpecial,
          eps: epsList,
        };
    const epSel = this.$g("w-ep-sel");
    if (epSel) {
      const opts = [];
      if (!isSameSeason)
        opts.push('<option value="" selected disabled>Select Episode</option>');
      for (let i = 0; i < epsList.length; i++) {
        const e = epsList[i];
        const epN =
          isSpecial && e._relEp
            ? e._relEp
            : isVirt && animeInfo?.sequelChain
              ? this.resolveAnimeSequelEp(
                  e.episode_number,
                  animeInfo.sequelChain,
                ).ep
              : e.episode_number;
        const cleanE = this._cleanEpName(e.name);
        const optLabel =
          isSpecial && cleanE
            ? cleanE
            : "Episode " + epN + (cleanE ? " - " + cleanE : "");
        const sel =
          isSameSeason && e.episode_number === this.watchState.episode
            ? " selected"
            : "";
        opts.push(
          '<option value="' +
            e.episode_number +
            '"' +
            sel +
            ">" +
            optLabel +
            "</option>",
        );
      }
      epSel.innerHTML = opts.join("");
    }
    if (
      this._watchDrawerMode === "ep" &&
      typeof this.renderWatchEpDrawer === "function"
    ) {
      this.renderWatchEpDrawer();
    }
  },
  watchChangeEpisode: function (val) {
    if (!val) return;
    const browse = this._watchBrowseSeason;
    const targetS = browse ? browse.tmdbSeason : this.watchState.season;
    const targetHyb = browse
      ? browse.hybridSeason
      : this.showSeasons[this.watchState.id];
    this.openWatch(
      this.watchState.id,
      this.watchState.type,
      targetS,
      val,
      true,
      false,
      targetHyb,
    );
  },
  watchChangeServer: function (val) {
    if (this.watchState && this.watchState.isAnime) {
      const typeSel = this.$g("w-player-type-sel");
      const curVariant =
        (typeSel ? typeSel.value : null) ||
        this.$storeGet("preferredAnimeVariant", "sub") ||
        "sub";
      const pKey =
        curVariant === "dub"
          ? "preferredAnimeDubPlayer"
          : "preferredAnimePlayer";
      this.$storeSet(pKey, val);
    } else {
      this.$storeSet("preferredPlayer", val);
    }
    this.updateIframeSrc();
  },
  lastNonMinPos: {
    portrait: "bottom-mid",
    landscape: "top-right",
  },
  lastPort: null,
  minNavIdleTimer: null,
  resetMinNavTimer: function () {
    const nav = document.querySelector(".glass-nav");
    if (!nav) return;
    clearTimeout(this.minNavIdleTimer);
    if (!nav.classList.contains("is-minimized")) {
      nav.classList.remove("is-idle-hidden");
      return;
    }
    nav.classList.remove("is-idle-hidden");
    this.minNavIdleTimer = setTimeout(() => {
      if (
        nav.classList.contains("is-minimized") &&
        !nav.classList.contains("is-dragging")
      ) {
        nav.classList.add("is-idle-hidden");
      }
    }, 1800);
  },
  setNavPosition: function (posId, save = true, animType = false) {
    const nav = document.querySelector(".glass-nav");
    if (!nav) return;
    const isPort = window.matchMedia("(orientation: portrait)").matches;
    const isMin = posId === "mid-left" || posId === "mid-right";
    nav.classList.remove(
      "pos-top-left",
      "pos-top-mid",
      "pos-top-right",
      "pos-bottom-left",
      "pos-bottom-mid",
      "pos-bottom-right",
      "pos-mid-left",
      "pos-mid-right",
      "is-minimized",
      "nav-anim",
      "nav-fade",
      "nav-collapsing",
      "is-idle-hidden",
    );
    if (animType) void nav.offsetWidth;
    if (!isMin) {
      this.lastNonMinPos[isPort ? "portrait" : "landscape"] = posId;
    }
    nav.classList.add(`pos-${posId}`);
    const isTop = typeof posId === "string" && posId.startsWith("top-");
    document.body.classList.toggle("nav-pos-top", isTop);
    if (isMin) {
      nav.classList.add("is-minimized");
      const btn = this.$g("nav-min-btn");
      if (btn) btn.innerHTML = posId === "mid-left" ? "&#9654;" : "&#9664;";
      this.resetMinNavTimer();
    } else {
      clearTimeout(this.minNavIdleTimer);
    }
    if (animType === "slide" || animType === true) {
      nav.classList.add("nav-anim");
    } else if (animType === "fade") {
      nav.classList.add("nav-fade");
    }
    if (save) {
      this.$storeSet(
        isPort ? "sh_nav_pos_portrait" : "sh_nav_pos_landscape",
        posId,
      );
    }
    if (typeof this.syncWatchNavMode === "function") this.syncWatchNavMode();
  },
  restoreNav: function () {
    const nav = document.querySelector(".glass-nav");
    if (!nav) return;
    clearTimeout(this.minNavIdleTimer);
    nav.classList.remove("is-idle-hidden");
    if (
      nav.classList.contains("pos-mid-left") ||
      nav.classList.contains("pos-mid-right")
    ) {
      nav.classList.remove("is-minimized", "nav-collapsing", "nav-anim");
      void nav.offsetWidth;
      nav.classList.add("nav-anim");
      setTimeout(() => nav.classList.remove("nav-anim"), 220);
      return;
    }
    const isPort = window.matchMedia("(orientation: portrait)").matches;
    const target =
      this.lastNonMinPos[isPort ? "portrait" : "landscape"] ||
      (isPort ? "top-mid" : "top-right");
    this.setNavPosition(target, true, "slide");
  },
  renderFilterBars: function () {
    const sortBtns = (
      idPfx,
      cycleFn,
      wrapCls = "",
      btnCls = "",
      activeDesc = false,
      initLabel = "Order",
    ) => {
      const actCls = activeDesc ? " active" : "";
      const btnActCls = activeDesc ? " has-active-sort" : "";
      return (
        '<div class="year-sort-wrap' +
        wrapCls +
        '" id="' +
        idPfx +
        '-wrap"' +
        (wrapCls ? "" : ' style="display:none;"') +
        '><button type="button" class="year-sort-btn' +
        btnCls +
        btnActCls +
        '" id="' +
        idPfx +
        '-btn" onclick="app.' +
        cycleFn +
        '" title="Order by Release Year"><span class="year-sort-label" id="' +
        idPfx +
        '-label">' +
        initLabel +
        '</span><span class="year-sort-arrows"><span class="year-sort-half year-sort-desc' +
        actCls +
        '" id="' +
        idPfx +
        '-desc-btn">' +
        SORT_DESC_SVG(9, 9) +
        '</span><span class="year-sort-half year-sort-asc" id="' +
        idPfx +
        '-asc-btn">' +
        SORT_ASC_SVG(9, 9) +
        "</span></span></button></div>"
      );
    };
    const sBtn = (cls, id, clickJs, icon, lbl, hide = false) =>
      '<button type="button" class="' +
      cls +
      '" id="' +
      id +
      '"' +
      (hide ? ' style="display:none;"' : "") +
      ' onclick="' +
      clickJs +
      '">' +
      icon +
      "<span>" +
      lbl +
      "</span></button>";
    const sWrap = (idPfx, closeJs, ph, onInp, onKey) =>
      '<div class="explore-entity-search-wrap" id="' +
      idPfx +
      '-wrap" style="display:none;"><button type="button" id="' +
      idPfx +
      '-close" class="explore-entity-search-close" onclick="' +
      closeJs +
      '">&times;</button><input type="text" id="' +
      idPfx +
      '-input" class="explore-entity-search-input" placeholder="' +
      ph +
      '" autocomplete="off" oninput="' +
      onInp +
      "\" onkeydown=\"if(event.key==='Enter')" +
      onKey[0] +
      ";else if(event.key==='Escape')" +
      onKey[1] +
      '"></div>';
    const build = (prefix, scope) => {
      const isExp = scope === "explore",
        isPerson = scope === "person",
        isSource = scope === "source";
      const mBox = (k, fk, ph, fn = "", hide = false, ro = false) => {
        const hideAttr = hide ? ' style="display:none;"' : "";
        const roAttr = ro ? " readonly" : "";
        const onInp = ro
          ? ""
          : ' oninput="app.' +
            (fn
              ? fn + "(this.value,'" + scope + "')"
              : "searchFilterDropdown('" +
                k +
                "',this.value,'" +
                scope +
                "')") +
            '"';
        return (
          '<div class="comp-net-wrap" id="' +
          prefix +
          fk +
          '-wrap"' +
          hideAttr +
          '><div class="filter-multi-box" onclick="app.activateMultiInput(\'' +
          k +
          "','" +
          scope +
          '\')"><div class="filter-tags-wrap" id="' +
          prefix +
          fk +
          '-tags"></div><input type="text" class="filter-multi-input" id="' +
          prefix +
          fk +
          '-input" placeholder="' +
          ph +
          '"' +
          roAttr +
          ' autocomplete="off"' +
          onInp +
          '></div><div class="comp-net-dropdown" id="' +
          prefix +
          fk +
          '-drop"></div></div>'
        );
      };
      const sBox = (idSfx, ph, clickFn, clearFn, val, hide = false) =>
        '<div class="comp-net-wrap" id="' +
        prefix +
        idSfx +
        '-wrap"' +
        (hide ? ' style="display:none;"' : "") +
        '><input type="text" class="filter-select filter-type-select" id="' +
        prefix +
        idSfx +
        '-input" placeholder="' +
        ph +
        '" readonly autocomplete="off" onclick="app.' +
        clickFn +
        "('" +
        scope +
        '\')"><button type="button" class="comp-net-clear-btn" id="' +
        prefix +
        idSfx +
        '-clear" onclick="event.stopPropagation();app.' +
        clearFn +
        "('" +
        scope +
        '\')">&times;</button><input type="hidden" id="' +
        prefix +
        idSfx +
        '" value="' +
        val +
        '"><div class="comp-net-dropdown" id="' +
        prefix +
        idSfx +
        '-drop"></div></div>';
      const typePh = isExp || isPerson || isSource ? "Sort By" : "Type";
      const cnPh = isExp ? "Studio" : "Studio / Network";
      const mkToggleBar = (
        btnId,
        togFn,
        sBtnId,
        sClick,
        swId,
        swClose,
        swPh,
        swInp,
        swEnter,
        swEsc,
        extraHtml,
        infoId,
      ) =>
        sBtn(
          "btn-filter-toggle",
          btnId,
          togFn,
          FILTER_BTN_SVG(18, 18),
          "Filters",
        ) +
        sBtn(
          "btn-explore-search",
          sBtnId,
          sClick,
          EXPLORE_SEARCH_SVG(18, 18),
          "Search",
          isExp,
        ) +
        sWrap(swId, swClose, swPh, swInp, [swEnter, swEsc]) +
        extraHtml +
        '<div class="filter-minimized-info" id="' +
        infoId +
        '"></div>';
      let filterControls = "";
      if (isExp) {
        filterControls = mkToggleBar(
          "btn-filter-toggle",
          "app.toggleExploreFilterBar()",
          "btn-explore-search",
          "app.toggleExploreEntitySearch()",
          "explore-entity-search",
          "app.closeExploreEntitySearch()",
          "Search...",
          "app.onExploreEntitySearchInput(this.value)",
          "app.triggerExploreEntitySearch()",
          "app.closeExploreEntitySearch()",
          sBtn(
            "btn-anime",
            "btn-explore-anime",
            "app.toggleAnimeExplore()",
            ANIME_BTN_SVG(18, 18),
            "Anime",
          ) +
            sBtn(
              "btn-lucky",
              "btn-explore-random",
              "app.toggleExploreRandom()",
              LUCKY_DICE_SVG(18, 18),
              "Random",
            ),
          "filter-minimized-info",
        );
      } else if (isPerson || isSource) {
        filterControls = mkToggleBar(
          "btn-" + scope + "-filter-toggle",
          "app." +
            (isPerson ? "togglePersonFilterBar" : "toggleSourceFilterBar") +
            "()",
          "btn-" + scope + "-search",
          "app.toggleCatalogSearch('" + scope + "')",
          scope + "-search",
          "app.closeCatalogSearch('" + scope + "')",
          "Search titles...",
          "app.onCatalogSearchInput('" + scope + "',this.value)",
          "app.triggerCatalogSearch('" + scope + "')",
          "app.closeCatalogSearch('" + scope + "')",
          sortBtns(
            scope + "-year-sort",
            isPerson ? "cyclePersonYearSort()" : "cycleSourceYearSort()",
            " catalog-year-sort-wrap",
            " catalog-year-sort-btn",
            true,
            "Newest",
          ),
          scope + "-filter-minimized-info",
        );
      }
      const typeWrap = sBox(
        "type",
        typePh,
        "toggleTypeDropdown",
        "clearType",
        isExp ? "all" : "",
      );
      const mtypeWrap =
        isPerson || isSource
          ? sBox(
              "mtype",
              "Type",
              "toggleCatalogMediaTypeDropdown",
              "clearCatalogMediaType",
              "all",
              true,
            )
          : "";
      const genreBox = mBox("genre", "genre", "Genre"),
        yearBox = mBox("year", "year", "Year"),
        countryBox = mBox("country", "country", "Country"),
        personBox = mBox("person", "person", "Cast & Crew", "searchPerson");
      const mkActions = (cId, cFn, clrFn, closeFn) =>
        '<div class="filter-actions-row"><button type="button" class="filter-confirm-btn" id="' +
        cId +
        '" onclick="app.' +
        cFn +
        '()" title="Apply Filters">Apply</button><button type="button" class="filter-clear-all-btn" id="' +
        prefix +
        'clear-all-btn" onclick="app.' +
        clrFn +
        '()">Clear</button><button type="button" class="filter-close-btn" onclick="app.' +
        closeFn +
        '()">Close</button></div>';
      let filterBoxes = typeWrap + mtypeWrap + genreBox + yearBox + countryBox,
        actionsRow = "";
      if (isPerson) {
        actionsRow = mkActions(
          "pf-confirm-btn",
          "confirmPersonFilters",
          "clearPersonFilters",
          "togglePersonFilterBar(false)",
        );
      } else if (isSource) {
        filterBoxes += personBox;
        actionsRow = mkActions(
          "sf-confirm-btn",
          "confirmSourceFilters",
          "clearSourceFilters",
          "toggleSourceFilterBar(false)",
        );
      } else {
        filterBoxes =
          typeWrap +
          (isExp
            ? sortBtns("year-sort", "cycleExploreYearSort()") +
              mBox("exp-role", "exp-role", "Department", "", true, true)
            : "") +
          genreBox +
          mBox("genre2", "genre2", "Genre", "", true) +
          (isExp
            ? mBox("aniTag", "ani-tag", "Tags", "searchAniTag", true) +
              mBox("season", "season", "Season", "", true)
            : "") +
          yearBox +
          mBox("compNet", "comp-net", cnPh, "searchCompNet") +
          countryBox +
          personBox +
          (isExp
            ? mBox(
                "aniStudio",
                "ani-studio",
                "Studios",
                "searchAniStudio",
                true,
              ) + mBox("aniStaff", "ani-staff", "Staff", "searchAniStaff", true)
            : "");
        if (isExp)
          actionsRow = mkActions(
            "filter-confirm-btn",
            "confirmExploreFilters",
            "clearAllFilters",
            "toggleExploreFilterBar(false)",
          );
      }
      const wrapId = isExp
        ? "explore-filter-boxes-wrap"
        : prefix + "boxes-wrap";
      const modalTagsId = isExp
        ? "filter-modal-tags"
        : scope + "-filter-modal-tags";
      return isExp || isPerson || isSource
        ? filterControls +
            '<div class="explore-filter-boxes-wrap" id="' +
            wrapId +
            '"><div class="filter-modal-header"><div class="filter-modal-title">Filters</div></div><div class="filter-modal-body">' +
            filterBoxes +
            '</div><div class="filter-modal-tags" id="' +
            modalTagsId +
            '" style="display:none;"></div>' +
            actionsRow +
            "</div>"
        : filterBoxes;
    };
    [
      [
        "explore-filter-bar",
        "filter-",
        "explore",
        "updateExploreFilterToggleUI",
      ],
      ["block-filter-bar", "bc-", "block"],
      [
        "person-catalog-filter-bar",
        "pf-",
        "person",
        "updatePersonFilterToggleUI",
      ],
      [
        "source-catalog-filter-bar",
        "sf-",
        "source",
        "updateSourceFilterToggleUI",
      ],
    ].forEach(([elId, pfx, sc, uiFn]) => {
      const el = this.$g(elId);
      if (!el) return;
      el.innerHTML = build(pfx, sc);
      if (uiFn) this[uiFn]();
    });
  },
  _setSheetTitle: function (title, backMode = null) {
    const hdr = document.querySelector("#options-sheet .sheet-title");
    if (!hdr) return;
    if (backMode) {
      hdr.innerHTML =
        '<div class="sheet-title-wrap"><button type="button" class="acct-back-btn" onclick="app.renderOptionsSheet(\'' +
        backMode +
        "')\">" +
        EXPAND_LEFT_SVG(18, 18) +
        "</button><span>" +
        title +
        "</span></div>";
    } else {
      hdr.textContent = title;
    }
  },
  _acctRpc: async function (fn, body = {}, keepalive = false) {
    return { error: "Cloud sync is disabled." };
  },
  _stableJson: function (val) {
    if (val === null || typeof val !== "object") return JSON.stringify(val);
    if (Array.isArray(val))
      return "[" + val.map((v) => this._stableJson(v)).join(",") + "]";
    const keys = Object.keys(val).sort();
    const parts = [];
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (val[k] !== undefined)
        parts.push(JSON.stringify(k) + ":" + this._stableJson(val[k]));
    }
    return "{" + parts.join(",") + "}";
  },
  _normalizeSyncData: function (data) {
    const d = data && typeof data === "object" ? data : {};
    return {
      mySavedList:
        d.mySavedList &&
        typeof d.mySavedList === "object" &&
        !Array.isArray(d.mySavedList)
          ? d.mySavedList
          : {},
      sh_watched_list:
        d.sh_watched_list &&
        typeof d.sh_watched_list === "object" &&
        !Array.isArray(d.sh_watched_list)
          ? d.sh_watched_list
          : {},
      sh_custom_lists: Array.isArray(d.sh_custom_lists)
        ? d.sh_custom_lists
        : [],
      sh_history: Array.isArray(d.sh_history) ? d.sh_history.slice(0, 750) : [],
      sh_blocklist: Array.isArray(d.sh_blocklist) ? d.sh_blocklist : [],
      sh_cat_blocklist: Array.isArray(d.sh_cat_blocklist)
        ? d.sh_cat_blocklist
        : [],
    };
  },
  _handleExpiredSession: function () {
    clearTimeout(this._syncTimer);
    this._syncTimer = null;
    this._syncDirty = false;
    this._syncInFlight = false;
    this._syncRev = (this._syncRev || 0) + 1;
    this._lastCloudDataJson = "";
    this.accountSession = null;
    this.$storeRemove("sh_account_session");
    this.showToast("Session expired. Please sign in again.", true);
  },
  _buildSyncPayload: function () {
    const hist = Array.isArray(this.getHistory())
      ? this.getHistory().slice(0, 750)
      : [];
    return {
      mySavedList: this.myList || {},
      sh_watched_list: this.watchedList || {},
      sh_custom_lists: Array.isArray(this.customLists) ? this.customLists : [],
      sh_history: hist,
      sh_blocklist: Array.isArray(this.blocklist) ? this.blocklist : [],
      sh_cat_blocklist: Array.isArray(this.catBlocklist)
        ? this.catBlocklist
        : [],
    };
  },
  _mergeSyncData: function (cloud, local) {
    const c = cloud && typeof cloud === "object" ? cloud : {};
    const l = local && typeof local === "object" ? local : {};
    const mergedBookmarks = Object.assign(
      {},
      l.mySavedList || {},
      c.mySavedList || {},
    );
    const mergedWatched = Object.assign(
      {},
      l.sh_watched_list || {},
      c.sh_watched_list || {},
    );
    const cLists = Array.isArray(c.sh_custom_lists) ? c.sh_custom_lists : [];
    const lLists = Array.isArray(l.sh_custom_lists) ? l.sh_custom_lists : [];
    const listKeys = new Set(
      cLists.map((x) => String(x?.id || x?.name || "").toLowerCase()),
    );
    const mergedCustom = cLists.concat(
      lLists.filter(
        (x) => x && !listKeys.has(String(x.id || x.name || "").toLowerCase()),
      ),
    );
    const cHist = Array.isArray(c.sh_history) ? c.sh_history : [];
    const lHist = Array.isArray(l.sh_history) ? l.sh_history : [];
    const hMap = new Map();
    const hOrder = new Map();
    let hSeq = 0;
    cHist.forEach((x) => {
      if (!x || !x.id) return;
      const k = String(x.id);
      if (!hMap.has(k)) {
        hMap.set(k, x);
        hOrder.set(k, hSeq++);
      } else if (
        (Number(x.watchedAt) || 0) > (Number(hMap.get(k).watchedAt) || 0)
      )
        hMap.set(k, x);
    });
    lHist.forEach((x) => {
      if (!x || !x.id) return;
      const k = String(x.id);
      if (!hMap.has(k)) {
        hMap.set(k, x);
        hOrder.set(k, hSeq++);
      } else if (
        (Number(x.watchedAt) || 0) > (Number(hMap.get(k).watchedAt) || 0)
      )
        hMap.set(k, x);
    });
    const mergedHist = Array.from(hMap.entries())
      .sort((a, b) => {
        const ta = Number(a[1].watchedAt) || 0;
        const tb = Number(b[1].watchedAt) || 0;
        if (ta !== tb) return tb - ta;
        return (hOrder.get(a[0]) || 0) - (hOrder.get(b[0]) || 0);
      })
      .map((e) => e[1])
      .slice(0, 750);
    const cBlk = Array.isArray(c.sh_blocklist) ? c.sh_blocklist : [];
    const lBlk = Array.isArray(l.sh_blocklist) ? l.sh_blocklist : [];
    const bKeys = new Set(
      cBlk.map((x) => String(x?.id || "") + "_" + (x?.type || "")),
    );
    const mergedBlk = cBlk.concat(
      lBlk.filter(
        (x) => x && !bKeys.has(String(x.id || "") + "_" + (x.type || "")),
      ),
    );
    const cCat = Array.isArray(c.sh_cat_blocklist) ? c.sh_cat_blocklist : [];
    const lCat = Array.isArray(l.sh_cat_blocklist) ? l.sh_cat_blocklist : [];
    const mergedCat = cCat.concat(
      lCat.filter(
        (r) => r && !cCat.some((cr) => this.isSameCatBlockRule(cr, r)),
      ),
    );
    return {
      mySavedList: mergedBookmarks,
      sh_watched_list: mergedWatched,
      sh_custom_lists: mergedCustom,
      sh_history: mergedHist,
      sh_blocklist: mergedBlk,
      sh_cat_blocklist: mergedCat,
    };
  },
  _applySyncData: function (data) {
    const d = this._normalizeSyncData(data);
    const prev = this._normalizeSyncData(this._buildSyncPayload());
    const bmChanged =
      this._stableJson(d.mySavedList) !== this._stableJson(prev.mySavedList);
    const waChanged =
      this._stableJson(d.sh_watched_list) !==
      this._stableJson(prev.sh_watched_list);
    const clChanged =
      this._stableJson(d.sh_custom_lists) !==
      this._stableJson(prev.sh_custom_lists);
    const histChanged =
      this._stableJson(d.sh_history) !== this._stableJson(prev.sh_history);
    const blkChanged =
      this._stableJson(d.sh_blocklist) !==
        this._stableJson(prev.sh_blocklist) ||
      this._stableJson(d.sh_cat_blocklist) !==
        this._stableJson(prev.sh_cat_blocklist);
    if (!bmChanged && !waChanged && !clChanged && !histChanged && !blkChanged)
      return;
    this._isApplyingCloudSync = true;
    try {
      this.myList = d.mySavedList;
      this.watchedList = d.sh_watched_list;
      this.customLists = d.sh_custom_lists;
      this.blocklist = d.sh_blocklist;
      this.catBlocklist = d.sh_cat_blocklist;
      if (bmChanged) this.$storeSet("mySavedList", this.myList);
      if (waChanged) this.$storeSet("sh_watched_list", this.watchedList);
      if (clChanged) this.$storeSet("sh_custom_lists", this.customLists);
      if (blkChanged) {
        this.$storeSet("sh_blocklist", this.blocklist);
        this.$storeSet("sh_cat_blocklist", this.catBlocklist);
      }
      if (histChanged) this.$storeSet("sh_history", d.sh_history);
    } finally {
      this._isApplyingCloudSync = false;
    }
    if ((bmChanged || clChanged) && typeof this.syncAllCardStars === "function")
      this.syncAllCardStars();
    if (this.currentView === "home") {
      if (histChanged && typeof this.updateContinueWatching === "function")
        this.updateContinueWatching();
      if (
        (bmChanged || clChanged || histChanged) &&
        typeof this.syncHeroActions === "function"
      )
        this.syncHeroActions();
    } else if (
      this.currentView === "history" &&
      histChanged &&
      typeof this.loadHistoryView === "function"
    )
      this.loadHistoryView("watch");
    else if (
      this.currentView === "blocklist" &&
      blkChanged &&
      typeof this.loadBlockList === "function"
    )
      this.loadBlockList();
    else if (
      this.currentView === "markedaswatched" &&
      waChanged &&
      typeof this.loadMarkedAsWatch === "function"
    )
      this.loadMarkedAsWatch();
    else if (
      this.currentView === "mylist" &&
      (bmChanged || clChanged || waChanged) &&
      typeof this.openMyListSub === "function"
    )
      this.openMyListSub(
        this.myListSub || "hub",
        this.activeCustomListId || null,
        false,
      );
  },
  scheduleCloudSync: function () {
    if (!this.accountSession?.token || this._isApplyingCloudSync) return;
    this._syncDirty = true;
    this._syncRev = (this._syncRev || 0) + 1;
    clearTimeout(this._syncTimer);
    this._syncTimer = setTimeout(() => {
      this._syncTimer = null;
      this.pushCloudSync();
    }, 600);
  },
  pushCloudSync: async function (keepalive = false) {
    if (!this.accountSession?.token) return;
    clearTimeout(this._syncTimer);
    this._syncTimer = null;
    if (this._syncInFlight) {
      this._syncDirty = true;
      return;
    }
    const rev = this._syncRev || 0;
    const payload = this._normalizeSyncData(this._buildSyncPayload());
    const payloadJson = this._stableJson(payload);
    this._syncInFlight = true;
    this._syncDirty = false;
    try {
      const res = await this._acctRpc(
        "strim_save_sync",
        { p_token: this.accountSession.token, p_data: payload },
        keepalive,
      );
      if (res && res.error) {
        if (/session expired/i.test(res.error)) {
          this._handleExpiredSession();
          return;
        }
        this._syncDirty = true;
        return;
      }
      this._lastCloudDataJson = payloadJson;
      this._lastCloudPullTs = Date.now();
    } finally {
      this._syncInFlight = false;
    }
    if ((this._syncRev || 0) !== rev || this._syncDirty)
      this.scheduleCloudSync();
  },
  pullCloudSync: async function (mergeLocal = false) {
    if (!this.accountSession?.token || this._pullInFlight) return;
    if (!mergeLocal && (this._syncDirty || this._syncInFlight)) {
      this.pushCloudSync();
      return;
    }
    const startRev = this._syncRev || 0;
    this._pullInFlight = true;
    this._lastCloudPullTs = Date.now();
    try {
      const res = await this._acctRpc("strim_get_sync", {
        p_token: this.accountSession.token,
      });
      if (!res) return;
      if (res.error) {
        if (/session expired/i.test(res.error)) this._handleExpiredSession();
        return;
      }
      if (res.username && res.username !== this.accountSession.username) {
        this.accountSession.username = res.username;
        this.$storeSet("sh_account_session", this.accountSession);
      }
      if (
        typeof res.avatar === "string" &&
        res.avatar !== (this.accountSession.avatar || "")
      ) {
        this.accountSession.avatar = res.avatar;
        this.$storeSet("sh_account_session", this.accountSession);
      }
      if (
        !mergeLocal &&
        ((this._syncRev || 0) !== startRev ||
          this._syncDirty ||
          this._syncInFlight)
      )
        return;
      const hasCloudKeys = Boolean(
        res.data &&
        typeof res.data === "object" &&
        Object.keys(res.data).length > 0,
      );
      const cloudData = this._normalizeSyncData(res.data);
      const cloudJson = this._stableJson(cloudData);
      const localData = this._normalizeSyncData(this._buildSyncPayload());
      const localJson = this._stableJson(localData);
      if (mergeLocal) {
        const merged = this._normalizeSyncData(
          this._mergeSyncData(cloudData, localData),
        );
        const mergedJson = this._stableJson(merged);
        this._lastCloudDataJson = cloudJson;
        if (mergedJson !== localJson) this._applySyncData(merged);
        if (mergedJson !== cloudJson) await this.pushCloudSync();
      } else if (hasCloudKeys) {
        this._lastCloudDataJson = cloudJson;
        if (cloudJson !== localJson) this._applySyncData(cloudData);
      }
    } finally {
      this._pullInFlight = false;
    }
  },
  _validAcctUsername: function (u) {
    return /^[A-Za-z0-9_.-]{3,24}$/.test(String(u || ""));
  },
  _acctAvatarUrl: function (code) {
    const c = String(code || "").trim();
    return /^PP(?:0[1-9]|[1-3]\d|4[0-3])$/.test(c)
      ? "YOUR_AVATAR_BASE_URL/" + c + ".webp"
      : "";
  },
  _acctAvatarIconHtml: function () {
    const url = this._acctAvatarUrl(this.accountSession?.avatar);
    return url
      ? '<img src="' + url + '" class="acct-avatar-img" alt="">'
      : PICTURE_SVG;
  },
  selectAccountAvatar: async function (code) {
    if (!this.accountSession?.token) return;
    const nextCode = this._acctAvatarUrl(code) ? String(code) : "";
    const prevCode = this.accountSession.avatar || "";
    this.accountSession.avatar = nextCode;
    this.$storeSet("sh_account_session", this.accountSession);
    this.renderOptionsSheet("account");
    const res = await this._acctRpc("strim_update_account", {
      p_token: this.accountSession.token,
      p_avatar: nextCode,
    });
    if (res && res.error) {
      if (/session expired/i.test(res.error)) {
        this._handleExpiredSession();
        this.renderOptionsSheet("login");
        return;
      }
      this.accountSession.avatar = prevCode;
      this.$storeSet("sh_account_session", this.accountSession);
      this.renderOptionsSheet("account");
      this.showToast(res.error || "Failed to update avatar.", true);
      return;
    }
    this.showToast(nextCode ? "Avatar updated." : "Avatar reset.", true);
  },
  _acctSecQuestionsHtml: function (id, selected = "") {
    const qs = [
      ["color", "What is your favorite color?"],
      ["food", "What is your favorite food?"],
      ["animal", "What is your favorite animal?"],
    ];
    let opts =
      '<option value=""' +
      (selected ? "" : " selected") +
      " disabled>Select a security question</option>";
    for (let i = 0; i < qs.length; i++) {
      opts +=
        '<option value="' +
        qs[i][0] +
        '"' +
        (selected === qs[i][0] ? " selected" : "") +
        ">" +
        qs[i][1] +
        "</option>";
    }
    return (
      '<select id="' +
      id +
      '" class="acct-input acct-select">' +
      opts +
      "</select>"
    );
  },
  _applyLoginSession: function (res, toastHtml, nextSheet = "account") {
    this.accountSession = {
      token: res.token,
      username: res.username,
      avatar: res.avatar || "",
    };
    this.$storeSet("sh_account_session", this.accountSession);
    this.showToast(toastHtml, true);
    this.renderOptionsSheet(nextSheet);
    const cloudData = this._normalizeSyncData(res.data);
    const cloudJson = this._stableJson(cloudData);
    const localData = this._normalizeSyncData(this._buildSyncPayload());
    const localJson = this._stableJson(localData);
    const merged = this._normalizeSyncData(
      this._mergeSyncData(cloudData, localData),
    );
    const mergedJson = this._stableJson(merged);
    this._lastCloudDataJson = cloudJson;
    this._lastCloudPullTs = Date.now();
    this._syncDirty = false;
    if (mergedJson !== localJson) this._applySyncData(merged);
    if (mergedJson !== cloudJson) this.pushCloudSync();
  },
  _countSyncItems: function (d) {
    const x = this._normalizeSyncData(d);
    const customCount = x.sh_custom_lists.reduce(
      (s, cl) => s + Object.keys((cl && cl.items) || {}).length,
      0,
    );
    return (
      Object.keys(x.mySavedList).length +
      Object.keys(x.sh_watched_list).length +
      customCount +
      x.sh_history.length +
      x.sh_blocklist.length +
      x.sh_cat_blocklist.length
    );
  },
  submitAccountAuth: async function (mode) {
    const uInp = this.$g("acct-username");
    const pInp = this.$g("acct-password");
    const cInp = this.$g("acct-password-confirm");
    const btn = this.$g("acct-submit-btn");
    const username = uInp ? uInp.value : "";
    const password = pInp ? pInp.value : "";
    const confirmPw = cInp ? cInp.value : "";
    if (/\s/.test(username)) {
      this.showToast("Username cannot contain spaces.", true);
      return;
    }
    if (!this._validAcctUsername(username)) {
      this.showToast(
        "Username must be 3-24 chars (letters, numbers, _ . -).",
        true,
      );
      return;
    }
    if (!password || password.length < 4) {
      this.showToast("Password must be at least 4 characters.", true);
      return;
    }
    if (mode === "signup" && password !== confirmPw) {
      this.showToast("Passwords do not match.", true);
      return;
    }
    if (btn) btn.disabled = true;
    const rpcFn = mode === "signup" ? "strim_signup" : "strim_login";
    const res = await this._acctRpc(rpcFn, {
      p_username: username,
      p_password: password,
    });
    if (btn) btn.disabled = false;
    if (!res || res.error) {
      this.showToast((res && res.error) || "Authentication failed.", true);
      return;
    }
    if (mode === "signup") {
      this._applyLoginSession(res, "Account created.", "recovery_setup");
    } else {
      this._applyLoginSession(
        res,
        '<span class="toast-title">Signed in as</span> <strong>' +
          this.escListHtml(res.username) +
          "</strong>",
        "account",
      );
    }
  },
  submitRecoverySetup: async function (origin) {
    const qEl = this.$g("acct-sec-q");
    const aEl = this.$g("acct-sec-a");
    const btn = this.$g("acct-sec-save-btn");
    const q = qEl ? qEl.value : "";
    const a = aEl ? aEl.value.trim() : "";
    if (!q) {
      this.showToast("Please select a security question.", true);
      return;
    }
    if (!a) {
      this.showToast("Please enter an answer.", true);
      return;
    }
    if (!this.accountSession?.token) {
      this.renderOptionsSheet("login");
      return;
    }
    if (btn) btn.disabled = true;
    const res = await this._acctRpc("strim_set_recovery", {
      p_token: this.accountSession.token,
      p_question: q,
      p_answer: a,
    });
    if (btn) btn.disabled = false;
    if (!res || res.error) {
      if (res && /session expired/i.test(res.error)) {
        this._handleExpiredSession();
        this.renderOptionsSheet("login");
        return;
      }
      this.showToast(
        (res && res.error) || "Failed to save security question.",
        true,
      );
      return;
    }
    this.showToast("Security question saved.", true);
    this.renderOptionsSheet(
      origin === "post_signup" ? "account" : "account_settings",
    );
  },
  verifyForgotPassword: async function () {
    const uEl = this.$g("acct-fp-user");
    const qEl = this.$g("acct-fp-q");
    const aEl = this.$g("acct-fp-a");
    const btn = this.$g("acct-fp-verify-btn");
    const username = uEl ? uEl.value : "";
    const q = qEl ? qEl.value : "";
    const a = aEl ? aEl.value.trim() : "";
    if (/\s/.test(username)) {
      this.showToast("Username cannot contain spaces.", true);
      return;
    }
    if (!this._validAcctUsername(username)) {
      this.showToast("Enter a valid username.", true);
      return;
    }
    if (!q) {
      this.showToast("Please select a security question.", true);
      return;
    }
    if (!a) {
      this.showToast("Please enter an answer.", true);
      return;
    }
    if (btn) btn.disabled = true;
    const res = await this._acctRpc("strim_verify_recovery", {
      p_username: username,
      p_question: q,
      p_answer: a,
    });
    if (btn) btn.disabled = false;
    if (!res || res.error || !res.reset_token) {
      this.showToast((res && res.error) || "Verification failed.", true);
      return;
    }
    this._acctResetToken = res.reset_token;
    const wrap = this.$g("acct-fp-wrap");
    if (wrap) {
      wrap.innerHTML =
        '<div class="acct-tip">Verified. Enter your new password.</div>' +
        '<div class="acct-pw-wrap"><input type="password" id="acct-fp-pw" class="acct-input" placeholder="New password" autocomplete="new-password" onkeydown="if(event.key===\'Enter\')app.submitForgotPasswordReset()"><button type="button" class="acct-pw-eye" aria-label="Toggle password visibility" onclick="app.toggleAcctPw(this,\'acct-fp-pw\')">' +
        EYE_SVG(16, 16, true) +
        "</button></div>" +
        '<div class="acct-pw-wrap"><input type="password" id="acct-fp-pw-confirm" class="acct-input" placeholder="Confirm new password" autocomplete="new-password" onkeydown="if(event.key===\'Enter\')app.submitForgotPasswordReset()"><button type="button" class="acct-pw-eye" aria-label="Toggle password visibility" onclick="app.toggleAcctPw(this,\'acct-fp-pw-confirm\')">' +
        EYE_SVG(16, 16, true) +
        "</button></div>" +
        '<button type="button" id="acct-fp-reset-btn" class="acct-btn" onclick="app.submitForgotPasswordReset()">Confirm</button>';
    }
    this.showToast("Verified. Enter your new password.", true);
  },
  submitForgotPasswordReset: async function () {
    const pEl = this.$g("acct-fp-pw");
    const cEl = this.$g("acct-fp-pw-confirm");
    const btn = this.$g("acct-fp-reset-btn");
    const pw = pEl ? pEl.value : "";
    const cpw = cEl ? cEl.value : "";
    if (!this._acctResetToken) {
      this.showToast("Reset session expired. Please try again.", true);
      this.renderOptionsSheet("forgot_password");
      return;
    }
    if (!pw || pw.length < 4) {
      this.showToast("Password must be at least 4 characters.", true);
      return;
    }
    if (pw !== cpw) {
      this.showToast("Passwords do not match.", true);
      return;
    }
    if (btn) btn.disabled = true;
    const res = await this._acctRpc("strim_reset_password", {
      p_reset_token: this._acctResetToken,
      p_new_password: pw,
    });
    if (btn) btn.disabled = false;
    if (!res || res.error) {
      this.showToast((res && res.error) || "Failed to reset password.", true);
      return;
    }
    this._acctResetToken = "";
    this._applyLoginSession(
      res,
      '<span class="toast-title">Password reset. Signed in as</span> <strong>' +
        this.escListHtml(res.username) +
        "</strong>",
      "account",
    );
  },
  submitAccountUsername: async function () {
    const inp = this.$g("acct-new-username");
    const btn = this.$g("acct-save-user-btn");
    const newU = inp ? inp.value : "";
    if (/\s/.test(newU)) {
      this.showToast("Username cannot contain spaces.", true);
      return;
    }
    if (newU === (this.accountSession?.username || "")) {
      this.showToast("That is already your current username.", true);
      return;
    }
    if (!this._validAcctUsername(newU)) {
      this.showToast(
        "Username must be 3-24 chars (letters, numbers, _ . -).",
        true,
      );
      return;
    }
    if (btn) btn.disabled = true;
    const res = await this._acctRpc("strim_update_account", {
      p_token: this.accountSession.token,
      p_new_username: newU,
    });
    if (btn) btn.disabled = false;
    if (!res || res.error) {
      this.showToast((res && res.error) || "Failed to update username.", true);
      return;
    }
    this.accountSession.username = res.username || newU;
    this.$storeSet("sh_account_session", this.accountSession);
    if (inp) inp.value = "";
    this.showToast("Username updated.", true);
  },
  submitAccountPassword: async function () {
    const inp = this.$g("acct-new-password");
    const btn = this.$g("acct-save-pw-btn");
    const newP = inp ? inp.value : "";
    if (!newP || newP.length < 4) {
      this.showToast("Password must be at least 4 characters.", true);
      return;
    }
    if (btn) btn.disabled = true;
    const res = await this._acctRpc("strim_update_account", {
      p_token: this.accountSession.token,
      p_new_password: newP,
    });
    if (btn) btn.disabled = false;
    if (!res || res.error) {
      this.showToast((res && res.error) || "Failed to update password.", true);
      return;
    }
    if (inp) inp.value = "";
    this.showToast("Password updated.", true);
  },
  signOutAccount: function () {
    clearTimeout(this._syncTimer);
    this._syncTimer = null;
    this._syncDirty = false;
    this._syncRev = (this._syncRev || 0) + 1;
    this._lastCloudDataJson = "";
    this.accountSession = null;
    this.$storeRemove("sh_account_session");
    this.showToast("Signed out.", true);
    this.renderOptionsSheet("options");
  },
  executeDeleteAccountData: async function () {
    clearTimeout(this._syncTimer);
    this._syncTimer = null;
    this._syncDirty = false;
    this._syncRev = (this._syncRev || 0) + 1;
    const emptyData = {
      mySavedList: {},
      sh_watched_list: {},
      sh_custom_lists: [],
      sh_history: [],
      sh_blocklist: [],
      sh_cat_blocklist: [],
    };
    this._applySyncData(emptyData);
    if (this.accountSession?.token) {
      const res = await this._acctRpc("strim_save_sync", {
        p_token: this.accountSession.token,
        p_data: emptyData,
      });
      if (res && res.error && /session expired/i.test(res.error)) {
        this._handleExpiredSession();
        return;
      }
      this._lastCloudDataJson = this._stableJson(emptyData);
      this._lastCloudPullTs = Date.now();
    }
    this.showToast("Account data deleted.", true);
  },
  executeDeleteAccount: async function () {
    if (!this.accountSession?.token) return;
    const res = await this._acctRpc("strim_delete_account", {
      p_token: this.accountSession.token,
    });
    if (res && res.error) {
      this.showToast(res.error, true);
      return;
    }
    clearTimeout(this._syncTimer);
    this._syncTimer = null;
    this._syncDirty = false;
    this._syncRev = (this._syncRev || 0) + 1;
    this._lastCloudDataJson = "";
    this.accountSession = null;
    this.$storeRemove("sh_account_session");
    this.showToast("Account deleted.", true);
    this.renderOptionsSheet("options");
  },
  toggleAcctPw: function (btn, inputId) {
    const inp = this.$g(inputId);
    if (!inp) return;
    const show = inp.type === "password";
    inp.type = show ? "text" : "password";
    if (btn) btn.innerHTML = EYE_SVG(16, 16, !show);
  },
  renderOptionsSheet: function (mode = "options") {
    const sl = this.$g("sheet-list");
    if (!sl) return;
    if (mode === "login" || mode === "signup") {
      const isSignUp = mode === "signup";
      this._setSheetTitle(isSignUp ? "Sign up" : "Sign in", "options");
      const submitLabel = isSignUp ? "Sign up" : "Sign in";
      const altMode = isSignUp ? "login" : "signup";
      const altLabel = isSignUp ? "Sign in" : "Sign up";
      const confirmPwHtml = isSignUp
        ? '<div class="acct-pw-wrap"><input type="password" id="acct-password-confirm" class="acct-input" placeholder="Confirm password" autocomplete="new-password" onkeydown="if(event.key===\'Enter\')app.submitAccountAuth(\'' +
          mode +
          '\')"><button type="button" class="acct-pw-eye" aria-label="Toggle password visibility" onclick="app.toggleAcctPw(this,\'acct-password-confirm\')">' +
          EYE_SVG(16, 16, true) +
          "</button></div>"
        : "";
      const forgotHtml = isSignUp
        ? ""
        : '<button type="button" class="acct-btn acct-btn-alt" onclick="app.renderOptionsSheet(\'forgot_password\')">Forgot password</button>';
      const tipHtml = isSignUp
        ? '<div class="acct-tip"><b>Username is case-sensitive.</b><div style="margin-top:6px;font-style:italic;">By creating an account, you agree to the Disclaimer &amp; Data Sync notice.</div></div>'
        : "";
      sl.innerHTML =
        '<div class="acct-form">' +
        '<input type="text" id="acct-username" class="acct-input" placeholder="Username" maxlength="24" autocomplete="username" oninput="this.value=this.value.replace(/\\s+/g,\'\')" onkeydown="if(event.key===\'Enter\')app.submitAccountAuth(\'' +
        mode +
        "')\">" +
        '<div class="acct-pw-wrap"><input type="password" id="acct-password" class="acct-input" placeholder="Password" autocomplete="' +
        (isSignUp ? "new-password" : "current-password") +
        "\" onkeydown=\"if(event.key==='Enter')app.submitAccountAuth('" +
        mode +
        '\')"><button type="button" class="acct-pw-eye" aria-label="Toggle password visibility" onclick="app.toggleAcctPw(this,\'acct-password\')">' +
        EYE_SVG(16, 16, true) +
        "</button></div>" +
        confirmPwHtml +
        '<button type="button" id="acct-submit-btn" class="acct-btn" onclick="app.submitAccountAuth(\'' +
        mode +
        "')\">" +
        submitLabel +
        "</button>" +
        '<button type="button" class="acct-btn acct-btn-alt" onclick="app.renderOptionsSheet(\'' +
        altMode +
        "')\">" +
        altLabel +
        "</button>" +
        forgotHtml +
        tipHtml +
        "</div>";
      return;
    }
    if (mode === "recovery_setup" || mode === "recovery_settings") {
      const isPostSignup = mode === "recovery_setup";
      this._setSheetTitle(
        isPostSignup ? "Password Recovery" : "Security Question",
        isPostSignup ? null : "account_settings",
      );
      const origin = isPostSignup ? "post_signup" : "settings";
      const tipMsg = isPostSignup
        ? "Optional. Choose a security question in case you forget your password."
        : "Set or update your security question for password recovery.";
      const btnsHtml = isPostSignup
        ? '<div class="acct-row"><button type="button" class="acct-btn acct-btn-alt" onclick="app.renderOptionsSheet(\'account\')">Skip</button><button type="button" id="acct-sec-save-btn" class="acct-btn" onclick="app.submitRecoverySetup(\'post_signup\')">Save</button></div>'
        : '<button type="button" id="acct-sec-save-btn" class="acct-btn" onclick="app.submitRecoverySetup(\'settings\')">Save</button>';
      sl.innerHTML =
        '<div class="acct-form">' +
        '<div class="acct-tip">' +
        tipMsg +
        "</div>" +
        this._acctSecQuestionsHtml("acct-sec-q") +
        '<input type="text" id="acct-sec-a" class="acct-input" placeholder="Your answer" autocomplete="off" onkeydown="if(event.key===\'Enter\')app.submitRecoverySetup(\'' +
        origin +
        "')\">" +
        btnsHtml +
        "</div>";
      return;
    }
    if (mode === "forgot_password") {
      this._acctResetToken = "";
      this._setSheetTitle("Forgot password", "login");
      sl.innerHTML =
        '<div class="acct-form" id="acct-fp-wrap">' +
        '<input type="text" id="acct-fp-user" class="acct-input" placeholder="Username" maxlength="24" autocomplete="username" oninput="this.value=this.value.replace(/\\s+/g,\'\')" onkeydown="if(event.key===\'Enter\')app.verifyForgotPassword()">' +
        this._acctSecQuestionsHtml("acct-fp-q") +
        '<input type="text" id="acct-fp-a" class="acct-input" placeholder="Your answer" autocomplete="off" onkeydown="if(event.key===\'Enter\')app.verifyForgotPassword()">' +
        '<button type="button" id="acct-fp-verify-btn" class="acct-btn" onclick="app.verifyForgotPassword()">Verify</button>' +
        "</div>";
      return;
    }
    if (mode === "avatar_picker") {
      this._setSheetTitle("Change Avatar", "account");
      const cur = this.accountSession?.avatar || "";
      const cells = [
        '<button type="button" class="acct-avatar-item' +
          (!cur ? " is-selected" : "") +
          '" title="Default" onclick="app.selectAccountAvatar(\'\')">' +
          PICTURE_SVG +
          "</button>",
      ];
      for (let i = 1; i <= 43; i++) {
        const code = "PP" + String(i).padStart(2, "0");
        const cls = "acct-avatar-item" + (cur === code ? " is-selected" : "");
        cells.push(
          '<button type="button" class="' +
            cls +
            '" onclick="app.selectAccountAvatar(\'' +
            code +
            '\')"><img src="YOUR_AVATAR_BASE_URL/' +
            code +
            '.webp" loading="lazy" draggable="false" alt=""></button>',
        );
      }
      sl.innerHTML =
        '<div class="acct-avatar-grid" oncontextmenu="return false">' +
        cells.join("") +
        "</div>";
      return;
    }
    if (mode === "account") {
      this._setSheetTitle("Account", "options");
      const uName = this.escListHtml(this.accountSession?.username || "");
      sl.innerHTML =
        '<div class="sheet-item" onclick="app.renderOptionsSheet(\'avatar_picker\')"><div class="sheet-item-icon">' +
        this._acctAvatarIconHtml() +
        '</div><div class="sheet-item-label">' +
        uName +
        "</div></div>" +
        '<div class="sheet-item" onclick="app.renderOptionsSheet(\'account_settings\')"><div class="sheet-item-icon">' +
        W_GEAR_SVG(20, 20) +
        '</div><div class="sheet-item-label">Settings</div></div>' +
        '<div class="sheet-item" onclick="app.signOutAccount()"><div class="sheet-item-icon">' +
        W_BACK_SVG(20, 20) +
        '</div><div class="sheet-item-label">Sign Out</div></div>';
      return;
    }
    if (mode === "account_settings") {
      this._setSheetTitle("Settings", "account");
      sl.innerHTML =
        '<div class="acct-form">' +
        '<input type="text" id="acct-new-username" class="acct-input" placeholder="New username" maxlength="24" autocomplete="username" oninput="this.value=this.value.replace(/\\s+/g,\'\')" onkeydown="if(event.key===\'Enter\')app.submitAccountUsername()">' +
        '<button type="button" id="acct-save-user-btn" class="acct-btn acct-btn-alt" onclick="app.submitAccountUsername()">Change Username</button>' +
        '<div class="acct-divider"></div>' +
        '<div class="acct-pw-wrap"><input type="password" id="acct-new-password" class="acct-input" placeholder="New password" autocomplete="new-password" onkeydown="if(event.key===\'Enter\')app.submitAccountPassword()"><button type="button" class="acct-pw-eye" aria-label="Toggle password visibility" onclick="app.toggleAcctPw(this,\'acct-new-password\')">' +
        EYE_SVG(16, 16, true) +
        "</button></div>" +
        '<button type="button" id="acct-save-pw-btn" class="acct-btn acct-btn-alt" onclick="app.submitAccountPassword()">Change Password</button>' +
        '<div class="acct-divider"></div>' +
        '<button type="button" class="acct-btn acct-btn-alt" onclick="app.renderOptionsSheet(\'recovery_settings\')">Security Question</button>' +
        '<div class="acct-divider"></div>' +
        '<div class="acct-mini-header">Account Data</div>' +
        '<div class="acct-row"><button type="button" class="acct-btn acct-btn-alt" onclick="app.triggerListImport(\'account_backup\')">Import</button><button type="button" class="acct-btn acct-btn-alt" onclick="app.exportAccountBackup()">Export</button></div>' +
        '<div class="acct-divider"></div>' +
        '<button type="button" class="acct-btn acct-btn-danger" onclick="app.showCustomPrompt(\'delete_account_data\')">Delete Data</button>' +
        '<button type="button" class="acct-btn acct-btn-danger" onclick="app.showCustomPrompt(\'delete_account\')">Delete Account</button>' +
        '<div class="acct-tip">Inactive accounts are automatically deleted.</div>' +
        "</div>";
      return;
    }
    this._setSheetTitle("Options");
    sl.innerHTML = OPTIONS_ITEMS_DATA.map((it) => {
      if (!it) return '<div class="sheet-divider"></div>';
      const [opt, label, svgPaths, vb, isFill] = it;
      const clickAct =
        opt === "github"
          ? "app.closeOptionsSheet();window.open('https://github.com/rzocey/Strim/','_blank','noopener,noreferrer')"
          : "app.openOption('" + opt + "')";
      const iconHtml =
        opt === "account"
          ? this._acctAvatarIconHtml()
          : "<svg " +
            (isFill
              ? 'width="18" height="18" viewBox="' +
                (vb || "0 0 16 16") +
                '" fill="currentColor"'
              : 'width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"') +
            ">" +
            svgPaths +
            "</svg>";
      const rowLabel =
        opt === "account" && this.accountSession?.token ? "You" : label;
      return (
        '<div class="sheet-item" onclick="' +
        clickAct +
        '"><div class="sheet-item-icon">' +
        iconHtml +
        '</div><div class="sheet-item-label">' +
        rowLabel +
        "</div></div>"
      );
    }).join("");
  },
  _prefRow: function (title, desc, ctrlHtml = "") {
    return (
      '<div class="pref-row"><div class="pref-info"><div class="pref-title">' +
      title +
      '</div><div class="pref-desc">' +
      desc +
      "</div></div>" +
      ctrlHtml +
      "</div>"
    );
  },
  renderCustomizeModal: function () {
    const cb = this.$g("customize-body");
    if (!cb) return;
    const qOpts = [
      { v: "low", l: "Low" },
      { v: "mid", l: "Medium" },
      { v: "high", l: "High" },
    ];
    const qRow = (pref, title, desc, id, opts = qOpts) =>
      this._prefRow(
        title,
        desc,
        '<select id="' +
          id +
          '" class="w-select" style="width:auto;min-width:120px;padding:6px 10px;" onchange="app.updatePref(\'' +
          pref +
          "', this.value)\">" +
          opts
            .map(
              (o) =>
                '<option value="' +
                o.v +
                '"' +
                (o.v === "high" ? " selected" : "") +
                ">" +
                o.l +
                "</option>",
            )
            .join("") +
          "</select>",
      );
    const sRow = (pref, title, desc, id) =>
      this._prefRow(
        title,
        desc,
        '<label class="pref-switch"><input type="checkbox" id="' +
          id +
          '" onchange="app.updatePref(\'' +
          pref +
          '\', this.checked)"><span class="pref-slider"></span></label>',
      );
    const q4Opts = [...qOpts, { v: "vhigh", l: "Very High" }];
    cb.innerHTML =
      this._prefRow(
        "Change Navigation Bar Location",
        "Press and hold the navigation bar to drag it to a different position.",
      ) +
      sRow(
        "titleLogo",
        "Title Logo Image",
        "Shows visual logo art on title instead of header text.",
        "pref-title-logo",
      ) +
      sRow(
        "showBackdrop",
        "Info Backdrop",
        "Renders backdrop imagery inside info page.",
        "pref-show-backdrop",
      ) +
      qRow(
        "backdropQuality",
        "Banner & Backdrop Quality",
        "Resolution for banner and backdrop imagery.",
        "pref-backdrop-quality",
      ) +
      qRow(
        "posterQuality",
        "Poster Quality",
        "Resolution for poster art, catalog, and preview.",
        "pref-poster-quality",
        q4Opts,
      ) +
      qRow(
        "logoQuality",
        "Title Logo Quality",
        "Resolution for show and movie logo artwork.",
        "pref-logo-quality",
        q4Opts,
      ) +
      sRow(
        "turnOffAutoSlide",
        "Turn Off Homepage Auto Slide",
        "Disables auto-scrolling for homepage rows.",
        "pref-turn-off-auto-slide",
      ) +
      sRow(
        "turnOffAnim",
        "Turn Off Animations",
        "Disables transitions, card zooms, and movements.",
        "pref-turn-off-anim",
      );
  },
  renderStorageModal: function () {
    const sb = this.$g("storage-body");
    if (!sb) return;
    const actRow = (title, desc, type) =>
      this._prefRow(
        title,
        desc,
        '<button type="button" class="storage-action-btn" onclick="app.showCustomPrompt(\'' +
          type +
          '\')" title="' +
          title +
          '">' +
          TRASH_SVG +
          "</button>",
      );
    sb.innerHTML =
      '<div id="storage-stats-container" class="pref-row" style="opacity:0.85;font-size:0.85rem;display:flex;flex-direction:column;align-items:flex-start;gap:6px;padding:10px 14px;"><div id="storage-stat-cache">Data Cache: Calculating...</div><div id="storage-stat-user">User Data: Calculating...</div></div>' +
      actRow(
        "Clear Data Cache",
        "Removes stored API responses, metadata, and search results. Keeping this cache helps the app load faster and reduces data usage, though it is safe to clear while preserving saved lists and history.",
        "clear_cache",
      ) +
      actRow(
        "Reset User Data",
        "Permanently erases all saved preferences, custom lists, watch history, and caches, returning the app to its default state.",
        "reset_default",
      );
    this.updateStorageStats();
  },
  updateStorageStats: function () {
    const formatBytes = (b) => {
      if (!b || b < 0) b = 0;
      if (b < 1024) return b + " B";
      if (b < 1048576) return (b / 1024).toFixed(1) + " KB";
      if (b < 1073741824) return (b / 1048576).toFixed(2) + " MB";
      return (b / 1073741824).toFixed(2) + " GB";
    };
    const cacheLsKeys = new Set([
      "meta_details_cache",
      "cached_home_showcase",
      "tmdb_genres_cache",
      "tmdb_countries_cache",
      "tmdb_languages_cache",
      "sh_recent_searches",
    ]);
    let jsUserBytes = 0;
    let jsLsCacheBytes = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      const sz = (k.length + (localStorage.getItem(k) || "").length) * 2;
      if (k.startsWith("str_c_") || cacheLsKeys.has(k)) jsLsCacheBytes += sz;
      else jsUserBytes += sz;
    }
    const uEl = this.$g("storage-stat-user");
    if (uEl) uEl.innerText = `User Data: ${formatBytes(jsUserBytes)}`;
    const cEl = this.$g("storage-stat-cache");
    if (cEl) cEl.innerText = `Data Cache: ${formatBytes(jsLsCacheBytes)}`;
  },
  renderExploreHub: function () {
    const eh = this.$g("explore-hub");
    if (!eh) return;
    eh.innerHTML = [
      ["series", "tv", TV_CARD_SVG(26, 26), "Shows"],
      ["movies", "movie", MOVIE_CARD_SVG(26, 26), "Movies"],
      ["companies", "company", COMPANY_SVG, "Companies"],
      ["people", "person", PICTURE_SVG, "People"],
    ]
      .map(
        ([cls, cat, svg, lbl]) =>
          `<div class="explore-card explore-card-${cls}" onclick="app.selectExploreCategory('${cat}')"><div class="explore-collage" id="explore-${cls}-collage"></div><div class="explore-card-overlay"></div><div class="explore-card-glow"></div><div class="explore-card-content"><div class="explore-card-icon">${svg}</div><div class="explore-card-title">${lbl}</div></div></div>`,
      )
      .join("");
  },
  renderWatchControls: function () {
    const wc = this.$g("w-controls-bar");
    if (!wc) return;
    const wBtn = (id, fn, icon, extra = "") =>
      '<button class="w-btn w-btn-icon' +
      extra +
      '" id="' +
      id +
      '" onclick="app.' +
      fn +
      '">' +
      icon +
      "</button>";
    wc.innerHTML =
      wBtn(
        "w-col-left-btn",
        "toggleCollapse('left')",
        EXPAND_LEFT_SVG(18),
        " w-collapse-btn",
      ) +
      wBtn(
        "w-col-up-btn",
        "toggleCollapse('up')",
        EXPAND_UP_SVG(18),
        " w-collapse-btn",
      ) +
      '<div class="w-controls-left">' +
      wBtn("w-back-btn", "playerGoBack()", W_BACK_SVG(24, 24)) +
      wBtn("w-refresh-btn", "refreshPlayer()", W_REFRESH_SVG(21, 21)) +
      wBtn(
        "w-gear-btn",
        "toggleWatchMenu('server', event)",
        W_GEAR_SVG(17, 17),
      ) +
      "</div>" +
      '<div class="w-controls-right">' +
      wBtn("w-menu-btn", "toggleWatchMenu('ep', event)", W_MENU_SVG(21, 21)) +
      '<button class="w-btn w-btn-icon" id="w-cast-btn" style="display:none;" onclick="app.toggleWatchDrawer(\'cast\')" title="Cast">' +
      PICTURE_SVG +
      "</button>" +
      wBtn("w-prev-btn", "watchNextPrev(-1)", W_PREV_SVG(21, 21)) +
      wBtn("w-next-btn", "watchNextPrev(1)", W_NEXT_SVG(21, 21)) +
      wBtn("w-fs-btn", "toggleFullscreen()", W_FS_SVG(21, 21)) +
      "</div>" +
      wBtn(
        "w-col-down-btn",
        "toggleCollapse('down')",
        EXPAND_DOWN_SVG(18),
        " w-collapse-btn",
      ) +
      wBtn(
        "w-col-right-btn",
        "toggleCollapse('right')",
        EXPAND_RIGHT_SVG(18),
        " w-collapse-btn",
      ) +
      '<div class="w-menu-panel" id="w-ep-panel" onclick="event.stopPropagation()"><select class="w-select" id="w-season-sel" onchange="app.watchChangeSeason(this.value)"></select><select class="w-select" id="w-ep-sel" onchange="app.watchChangeEpisode(this.value)"></select></div>' +
      '<div class="w-menu-panel" id="w-server-panel" onclick="event.stopPropagation()"><div class="w-server-mini-header">Server</div><select class="w-select" id="w-server-num-sel" onchange="app.watchChangeServer(this.value)"></select><select class="w-select" id="w-player-type-sel" onchange="app.watchChangeType(this.value)" style="display:none;"></select><div class="w-auto-next-row" id="w-auto-next-row"><span class="w-auto-next-label">Auto Next</span><label class="pref-switch"><input type="checkbox" id="w-auto-next-toggle" onchange="app.toggleAutoNext(this.checked)"><span class="pref-slider"></span></label></div></div>';
    const autoNextChk = this.$g("w-auto-next-toggle");
    if (autoNextChk)
      autoNextChk.checked = this.$storeGet("sh_auto_next", true) !== false;
    this._bindWatchOrientationListener();
    this.syncWatchGearPlacement();
    this.syncWatchServerPanelHost();
  },
  renderModals: function () {
    const mc = this.$g("dynamic-modals-container");
    if (!mc) return;
    const modals = [
      [
        "customize",
        "Customize",
        "customize-box",
        '<div class="customize-body" id="customize-body"></div>',
      ],
      [
        "storage",
        "Data & Storage",
        "customize-box",
        '<div class="customize-body" id="storage-body"></div>',
      ],
      [
        "about",
        "Disclaimer",
        "about-box",
        '<div class="about-body"><div class="about-card"><p>This site is an open-source media indexer and catalog designed to provide a personalized, customizable browsing experience. All title details, metadata, and artwork are aggregated automatically via third-party services and public APIs. This site does not use cookies. All watchlists, preferences, history, and API caches are saved locally using browser localStorage.</p></div><div class="about-card"><p>Optional Cloud Sync : Creating an account is optional and does not require an email address, just a username and password. If you create an account, your watch history, bookmarks, custom lists, blocklist, and selected profile icon are saved and synced using a Supabase (PostgreSQL) database. You can export an offline backup, clear your data, or permanently delete your account at any time in Account Settings. Inactive accounts are automatically deleted.</p></div><div class="about-card"><p>This project uses the TMDB API but is not endorsed or certified by TMDB. Additional metadata and artwork are sourced from AniList, MAL, OMDb, TVmaze, Fanart.tv, Wikipedia, and Datamuse.</p></div><div class="about-card"><p>This site is a client-side web application that does not host, store, upload, restream, or re-broadcast any video files or media content. All playback is provided entirely by independent, unaffiliated third-party services via external iframe embeds. This site acts solely as a user interface and has no control over, ownership of, or affiliation with the content, cookies, or advertisements operated by external servers.</p></div><div class="about-card"><p>This site is provided "as is" without warranties of any kind, either express or implied. No guarantees are made regarding the availability, accuracy, safety, or legality of third-party APIs or external embedded content. Use is entirely at your own risk, and users are solely responsible for their interactions with any third-party services accessed through this site.</p></div></div>',
      ],
    ];
    const mkDots = (id) =>
      '<div class="dots-loader" id="' +
      id +
      '" style="display:none;">' +
      DOTS_HTML +
      "</div>";
    const peBox = (id, boxCls, closeFn, hdrCls, hdrHtml, midHtml, lpfx) =>
      '<div id="' +
      id +
      '" class="custom-prompt-overlay" onclick="app.' +
      closeFn +
      '(event)"><div class="person-ep-box' +
      boxCls +
      '" onclick="event.stopPropagation()"><div class="pe-header' +
      hdrCls +
      '">' +
      hdrHtml +
      '<button type="button" class="sheet-close-btn pe-close-btn" onclick="app.' +
      closeFn +
      '()">&times;</button></div>' +
      midHtml +
      '<div class="pe-list-wrap"><div id="' +
      lpfx +
      '-loader" class="pe-loader-overlay" style="display:none;">' +
      DOTS_HTML +
      '</div><div id="' +
      lpfx +
      '-list" class="pe-ep-list"></div></div></div></div>';
    const h = [
      '<div id="trailer-modal"><div class="trailer-modal-content" onclick="event.stopPropagation()"><button class="trailer-close-btn" onclick="app.closeTrailer(null)">&times;</button><div class="trailer-iframe-wrapper">' +
        mkDots("trailer-loader") +
        '<iframe id="trailer-iframe" src="" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div></div></div>',
      '<div class="custom-prompt-overlay" id="custom-prompt" onclick="app.closeCustomPrompt(event)" onwheel="event.preventDefault()"><div class="custom-prompt-box" onclick="event.stopPropagation()"><div class="custom-prompt-title">Confirm Action</div><div class="custom-prompt-msg" id="custom-prompt-msg">Are you sure?</div><div class="custom-prompt-actions"><button class="custom-prompt-btn cancel" onclick="app.closeCustomPrompt()">Cancel</button><button class="custom-prompt-btn confirm" id="custom-prompt-confirm-btn">OK</button></div></div></div>',
      '<div id="media-lightbox-modal" onclick="app.closeMediaLightbox(event)">' +
        mkDots("media-lightbox-loader") +
        '<div class="media-lightbox-content" onclick="event.stopPropagation()"><img id="media-lightbox-img" class="media-lightbox-img" src="" alt="Media Preview"></div></div>',
      peBox(
        "person-ep-modal",
        "",
        "closePersonEpisodesModal",
        "",
        '<img id="pe-poster" class="pe-poster" alt=""><div class="pe-header-info"><div id="pe-title" class="pe-title-row clickable" onclick="app.openShowFromPersonModal()"></div><div id="pe-sub" class="pe-sub"></div></div>',
        '<div class="pe-season-label">SEASON</div><div class="scroll-row-container pe-seasons-container"><div id="pe-seasons-row" class="scroll-row pe-seasons-row" onscroll="app.checkScrollArrow(this)"></div></div>',
        "pe",
      ),
      peBox(
        "ep-cast-modal",
        " ep-cast-box",
        "closeEpisodeCastModal",
        " epc-header",
        '<div class="pe-header-info"><div id="epc-title" class="epc-title"></div></div>',
        '<div id="epc-cast-toggle" role="button" class="si-cast-toggle-title epc-cast-toggle" onclick="app.toggleEpCastViewMode()" style="display:none;"><span>Cast</span><span class="si-cast-toggle-icon">' +
          EXPAND_DOWN_SVG(16, 16) +
          "</span></div>",
        "epc",
      ),
      '<div class="custom-prompt-overlay" id="list-io-modal" onclick="app.closeListIoModal(event)" onwheel="event.stopPropagation()"><div class="customize-box list-io-box" onclick="event.stopPropagation()"><div class="customize-header"><div class="customize-title" id="list-io-title"></div><button type="button" class="sheet-close-btn" onclick="app.closeListIoModal()">&times;</button></div><div class="customize-body" id="list-io-body"></div><div class="list-io-footer" id="list-io-footer"></div></div></div>',
    ];
    for (let i = modals.length - 1; i >= 0; i--) {
      const m = modals[i];
      h.unshift(
        '<div id="' +
          m[0] +
          '-modal" class="custom-prompt-overlay" onclick="app.toggleAppModal(\'' +
          m[0] +
          '\',false,event)"><div class="' +
          m[2] +
          '" onclick="event.stopPropagation()"><div class="customize-header"><div class="customize-title">' +
          m[1] +
          '</div><button type="button" class="sheet-close-btn" onclick="app.toggleAppModal(\'' +
          m[0] +
          "',false,event)\">&times;</button></div>" +
          m[3] +
          "</div></div>",
      );
    }
    mc.innerHTML = h.join("");
  },
  getMediaPageCapacity() {
    const w = window.innerWidth;
    const isPortrait =
      window.matchMedia("(orientation: portrait)").matches ||
      window.innerHeight > window.innerWidth;
    if (isPortrait && w <= 800) return 4;
    return 6;
  },
  navigateMovieMedia(direction) {
    const capacity = this.getMediaPageCapacity();
    const totalPages = Math.ceil(this.movieMediaState.items.length / capacity);
    const targetPage = this.movieMediaState.page + direction;
    if (targetPage >= 0 && targetPage < totalPages) {
      this.renderMovieMediaSet(targetPage);
    }
  },
  toggleVoteFluctuate(btn, targetId) {
    const target = this.$g(targetId);
    if (!target) return;
    const isActive = target.classList.contains("active");
    document
      .querySelectorAll(
        ".vote-fluctuate-msg.active, .ep-vote-fluctuate-msg.active, .rating-hint-btn.active",
      )
      .forEach((el) => el.classList.remove("active"));
    if (!isActive) {
      target.classList.add("active");
      if (btn) btn.classList.add("active");
    }
  },
  escListHtml: function (str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  },
  formatExportFilename: function (listName) {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const safe =
      String(listName || "List")
        .trim()
        .replace(/[\\/:*?"<>|]+/g, "")
        .replace(/\s+/g, "_") || "List";
    return "SiteName_" + safe + "_" + yyyy + "-" + mm + "-" + dd + ".json";
  },
  _pl: function (n, w = "title") {
    return n + " " + w + (n === 1 ? "" : "s");
  },
  serializeListItems: function (items, requireTitle = false) {
    const out = [];
    if (!Array.isArray(items)) return out;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it || it.id === undefined || it.id === null || it.id === "")
        continue;
      if (requireTitle && !it.title && !it.name) continue;
      const sum = this.toCardSummary(it);
      if (typeof it.addedAt === "number" && it.addedAt > 0)
        sum.addedAt = it.addedAt;
      out.push(sum);
    }
    return out;
  },
  _ioBtn: function (
    label,
    clickJs,
    cls = "btn-primary",
    extraStyle = "border-radius:10px;",
  ) {
    return (
      '<button type="button" class="' +
      cls +
      '" style="padding:10px 18px;' +
      extraStyle +
      '" onclick="' +
      clickJs +
      '">' +
      label +
      "</button>"
    );
  },
  buildExportEnvelope: function (type, extra) {
    return {
      app: "SiteName",
      version: 1,
      exportedAt: new Date().toISOString(),
      type,
      ...extra,
    };
  },
  buildListExportPayload: function (type, lists) {
    return this.buildExportEnvelope(type, {
      lists: lists.map((l) => ({
        name: l.name,
        isWatched: Boolean(l.isWatched),
        items: this.serializeListItems(l.items || []),
      })),
    });
  },
  downloadJsonFile: function (filename, payloadObj) {
    const jsonStr = JSON.stringify(payloadObj, null, 2);
    try {
      const blob = new Blob([jsonStr], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.showToast("Exported " + filename);
    } catch (e) {
      this.showToast("Failed to export file.");
    }
  },
  triggerListImport: function (scope) {
    this._pendingImportScope = scope || "bookmark";
    const inp = this.$g("list-json-file-input");
    if (!inp) return;
    inp.value = "";
    inp.click();
  },
  handleListFileSelected: function (inputEl) {
    const file = inputEl && inputEl.files && inputEl.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      this.processImportedJsonText(
        String(reader.result || ""),
        this._pendingImportScope || "bookmark",
      );
    };
    reader.onerror = () => {
      this.showToast("Failed to read JSON file.");
    };
    reader.readAsText(file);
  },
  parseImportedListData: function (rawText) {
    let parsed = null;
    try {
      parsed = JSON.parse(rawText);
    } catch (e) {
      return null;
    }
    const lists = [];
    if (Array.isArray(parsed)) {
      const items = this.serializeListItems(parsed, true);
      if (items.length > 0)
        lists.push({ name: "Imported List", isWatched: false, items: items });
    } else if (
      parsed &&
      (Array.isArray(parsed.lists) || Array.isArray(parsed.items))
    ) {
      const src = Array.isArray(parsed.lists) ? parsed.lists : [parsed];
      src.forEach((entry, i) => {
        if (!entry || typeof entry !== "object") return;
        const defName = Array.isArray(parsed.lists)
          ? "Imported List " + (i + 1)
          : "Imported List";
        const name =
          String(entry.name || defName)
            .trim()
            .slice(0, 40) || defName;
        lists.push({
          name: name,
          isWatched:
            Boolean(entry.isWatched) || name.toLowerCase() === "watched",
          items: this.serializeListItems(entry.items, true),
        });
      });
    }
    if (lists.length === 0) return null;
    const fileType =
      parsed && typeof parsed.type === "string"
        ? parsed.type.trim().toLowerCase()
        : null;
    return { type: fileType, lists: lists };
  },
  hasListConflict: function (existingMap, incomingItems) {
    const entries = Object.values(existingMap || {}).filter(
      (it) => it && it.id,
    );
    if (entries.length === 0) return false;
    const incomingSet = new Set();
    for (let i = 0; i < incomingItems.length; i++) {
      const it = incomingItems[i];
      this.getEquivalentIds(it.id, it).forEach((eid) =>
        incomingSet.add(String(eid)),
      );
    }
    for (let i = 0; i < entries.length; i++) {
      const ex = entries[i];
      if (
        !Array.from(this.getEquivalentIds(ex.id, ex)).some((eid) =>
          incomingSet.has(String(eid)),
        )
      )
        return true;
    }
    return false;
  },
  applyItemsToMap: function (existingMap, incomingItems, mode) {
    const result = mode === "replace" ? {} : { ...(existingMap || {}) };
    for (let i = 0; i < incomingItems.length; i++) {
      const it = incomingItems[i];
      if (!it || !it.id) continue;
      const eqIds = this.getEquivalentIds(it.id, it);
      eqIds.forEach((eid) => {
        delete result[String(eid)];
      });
      const sum = this.toCardSummary(it);
      sum.addedAt =
        typeof it.addedAt === "number" && it.addedAt > 0
          ? it.addedAt
          : Date.now();
      result[String(it.id)] = sum;
    }
    return result;
  },
  openListIoModal: function (titleText, bodyHtml, footerHtml) {
    if (!this.$g("list-io-modal")) return;
    [
      ["list-io-title", "innerText", titleText],
      ["list-io-body", "innerHTML", bodyHtml],
      ["list-io-footer", "innerHTML", footerHtml],
    ].forEach(([id, prop, val]) => {
      const el = this.$g(id);
      if (el) el[prop] = val || "";
    });
    this._openHistoryModal("list-io-modal", "list_io");
  },
  closeListIoModal: function (e = null, fromPop = false) {
    this._closeHistoryModal("list-io-modal", "list_io", e, fromPop);
  },
  exportBookmarkList: function () {
    const items = this.sortByAddedAt(Object.values(this.myList || {}));
    if (items.length === 0) {
      this.showToast("Bookmark list is empty.");
      return;
    }
    const filename = this.formatExportFilename("Bookmark");
    const payload = this.buildListExportPayload("bookmark", [
      { name: "Bookmark", isWatched: false, items: items },
    ]);
    this.downloadJsonFile(filename, payload);
  },
  exportBlocklist: function () {
    const titles = this.serializeListItems(this.blocklist || []);
    const categories = (this.catBlocklist || []).filter(
      (c) => c && typeof c === "object",
    );
    if (titles.length === 0 && categories.length === 0) {
      this.showToast("Blocklist is empty.");
      return;
    }
    const filename = this.formatExportFilename("Blocklist");
    this.downloadJsonFile(
      filename,
      this.buildExportEnvelope("blocklist", { titles, categories }),
    );
  },
  exportAccountBackup: function () {
    const data = this._normalizeSyncData(this._buildSyncPayload());
    if (this._countSyncItems(data) === 0) {
      this.showToast("No account data to export.", true);
      return;
    }
    const filename = this.formatExportFilename("Backup");
    this.downloadJsonFile(
      filename,
      this.buildExportEnvelope("account_backup", { data }),
    );
  },
  _listNoteHtml: function (msg) {
    return (
      '<div class="list-io-conflict-note">' + this.escListHtml(msg) + "</div>"
    );
  },
  _promptListConflict: function (hasConflict, title, msg, runFn) {
    if (hasConflict)
      this.openListConflictModal(
        title,
        msg,
        () => runFn("merge"),
        () => runFn("replace"),
      );
    else runFn("replace");
  },
  openListIoNotice: function (titleText, msgText) {
    this.openListIoModal(
      titleText,
      this._listNoteHtml(msgText),
      this._ioBtn("OK", "app.closeListIoModal()"),
    );
  },
  processImportedJsonText: function (rawText, scope) {
    if (!rawText) return;
    if (scope === "account_backup") {
      let parsed = null;
      try {
        parsed = JSON.parse(rawText);
      } catch (e) {
        this.showToast("Invalid or empty JSON file.", true);
        return;
      }
      const fileType =
        parsed && typeof parsed.type === "string"
          ? parsed.type.trim().toLowerCase()
          : "";
      if (
        fileType !== "account_backup" ||
        !parsed.data ||
        typeof parsed.data !== "object" ||
        Array.isArray(parsed.data)
      ) {
        this.openListIoNotice(
          "Wrong File Type",
          "This is not a valid Account Backup file.",
        );
        return;
      }
      const incomingData = this._normalizeSyncData(parsed.data);
      const currentData = this._normalizeSyncData(this._buildSyncPayload());
      const finishBackupImport = (mode) => {
        const nextData =
          mode === "merge"
            ? this._normalizeSyncData(
                this._mergeSyncData(incomingData, currentData),
              )
            : incomingData;
        this._applySyncData(nextData);
        if (this.accountSession?.token) this.pushCloudSync();
        this.closeListIoModal();
        this.showToast("Account backup imported.", true);
      };
      const hasConflict =
        this._countSyncItems(currentData) > 0 &&
        this._stableJson(incomingData) !== this._stableJson(currentData);
      this._promptListConflict(
        hasConflict,
        "Import Account Backup",
        "Your current account data differs from this backup file. Merge will combine both, while Replace will overwrite your current data.",
        finishBackupImport,
      );
      return;
    }
    if (scope === "blocklist") {
      let parsed = null;
      try {
        parsed = JSON.parse(rawText);
      } catch (e) {
        this.showToast("Invalid or empty JSON file.");
        return;
      }
      const fileType =
        parsed && typeof parsed.type === "string"
          ? parsed.type.trim().toLowerCase()
          : "";
      if (fileType !== "blocklist") {
        this.openListIoNotice(
          "Wrong File Type",
          "This is not a valid Blocklist file.",
        );
        return;
      }
      const incomingTitles = this.serializeListItems(
        Array.isArray(parsed.titles) ? parsed.titles : [],
        true,
      );
      const incomingCats = Array.isArray(parsed.categories)
        ? parsed.categories.filter(
            (c) =>
              c &&
              typeof c === "object" &&
              (c.label ||
                c.type ||
                (Array.isArray(c.genres) && c.genres.length)),
          )
        : [];
      if (incomingTitles.length === 0 && incomingCats.length === 0) {
        this.showToast("No valid blocklist entries found in file.");
        return;
      }
      const sameTitle = (a, b) =>
        String(a.id) === String(b.id) && a.type === b.type;
      const mergeUniq = (cur, inc, eq) => {
        const out = cur.slice();
        inc.forEach((x) => {
          if (!out.some((y) => eq(y, x))) out.push(x);
        });
        return out;
      };
      const finishBlocklistImport = (mode) => {
        if (mode === "replace") {
          this.blocklist = incomingTitles.slice();
          this.catBlocklist = incomingCats.map((c) => ({ ...c }));
        } else {
          this.blocklist = mergeUniq(
            this.blocklist || [],
            incomingTitles,
            sameTitle,
          );
          this.catBlocklist = mergeUniq(
            this.catBlocklist || [],
            incomingCats,
            (r, ic) => this.isSameCatBlockRule(r, ic),
          ).map((c) => ({ ...c }));
        }
        this.$storeSet("sh_blocklist", this.blocklist);
        this.$storeSet("sh_cat_blocklist", this.catBlocklist);
        this.loadBlockList();
        this.triggerGlobalRefresh();
        this.closeListIoModal();
        const totalImp = incomingTitles.length + incomingCats.length;
        this.showToast(
          "Imported " +
            totalImp +
            " blocklist entr" +
            (totalImp === 1 ? "y." : "ies."),
        );
      };
      const curTitles = this.blocklist || [];
      const curCats = this.catBlocklist || [];
      const hasTitleConflict = curTitles.some(
        (b) => !incomingTitles.some((it) => sameTitle(it, b)),
      );
      const hasCatConflict = curCats.some(
        (r) => !incomingCats.some((ic) => this.isSameCatBlockRule(r, ic)),
      );
      this._promptListConflict(
        hasTitleConflict || hasCatConflict,
        "Import Blocklist",
        "Your Blocklist currently has entries (" +
          curTitles.length +
          " titles, " +
          curCats.length +
          " rules) that differ from this file.",
        finishBlocklistImport,
      );
      return;
    }
    const parsedData = this.parseImportedListData(rawText);
    if (!parsedData) {
      this.showToast("Invalid or empty JSON list file.");
      return;
    }
    const targetScope = scope === "custom" ? "custom" : "bookmark";
    if (parsedData.type !== targetScope) {
      const curLabel = targetScope === "bookmark" ? "Bookmark" : "Custom List";
      const otherType = targetScope === "bookmark" ? "custom" : "bookmark";
      const otherLabel = otherType === "bookmark" ? "Bookmark" : "Custom List";
      const errMsg =
        parsedData.type === otherType
          ? "This is a " +
            otherLabel +
            " file, not a " +
            curLabel +
            " file. Please import it on the " +
            otherLabel +
            " page."
          : "This is not a valid " + curLabel + " file.";
      this.openListIoNotice("Wrong File Type", errMsg);
      return;
    }
    const lists = parsedData.lists;
    if (targetScope === "custom") {
      this.openCustomImportModal(lists);
      return;
    }
    const mergedItems = [];
    const seenEq = new Set();
    lists
      .flatMap((l) => l.items || [])
      .forEach((it) => {
        const eqIds = Array.from(this.getEquivalentIds(it.id, it)).map(String);
        if (!eqIds.some((eid) => seenEq.has(eid))) {
          eqIds.forEach((eid) => seenEq.add(eid));
          mergedItems.push(it);
        }
      });
    if (mergedItems.length === 0) {
      this.showToast("No valid titles found in file.");
      return;
    }
    const finishBookmarkImport = (mode) => {
      this.myList = this.applyItemsToMap(this.myList, mergedItems, mode);
      this.$storeSet("mySavedList", this.myList);
      this.openMyListSub("bookmark", null, false);
      this.renderMyListHub();
      this.syncAllCardStars();
      this.closeListIoModal();
      this.showToast(
        "Imported " + this._pl(mergedItems.length) + " to Bookmark.",
      );
    };
    this._promptListConflict(
      this.hasListConflict(this.myList, mergedItems),
      "Import Bookmark",
      "Your Bookmark currently has " +
        this._pl(Object.keys(this.myList || {}).length) +
        " that differ from this file (" +
        this._pl(mergedItems.length) +
        ").",
      finishBookmarkImport,
    );
  },
  openListConflictModal: function (titleText, noteText, onMerge, onReplace) {
    this._listIoConflictMerge = onMerge;
    this._listIoConflictReplace = onReplace;
    const footerHtml =
      this._ioBtn("Cancel", "app.closeListIoModal()") +
      this._ioBtn("Merge", "app.runListIoConflict('merge')") +
      this._ioBtn(
        "Replace",
        "app.runListIoConflict('replace')",
        "custom-prompt-btn confirm",
        "",
      );
    this.openListIoModal(titleText, this._listNoteHtml(noteText), footerHtml);
  },
  runListIoConflict: function (mode) {
    const fn =
      mode === "merge"
        ? this._listIoConflictMerge
        : this._listIoConflictReplace;
    this._listIoConflictMerge = null;
    this._listIoConflictReplace = null;
    if (typeof fn === "function") fn();
  },
  toggleListIoSelectAll: function (masterChk) {
    const checked = Boolean(masterChk && masterChk.checked);
    document
      .querySelectorAll("#list-io-body .list-io-item-check")
      .forEach((chk) => {
        chk.checked = checked;
      });
  },
  syncListIoSelectAll: function () {
    const master = this.$g("list-io-select-all-chk");
    if (!master) return;
    const items = Array.from(
      document.querySelectorAll("#list-io-body .list-io-item-check"),
    );
    master.checked = items.length > 0 && items.every((c) => c.checked);
  },
  toggleListIoRowClick: function (e, rowEl) {
    if (e && e.target && e.target.tagName === "INPUT") return;
    const chk = rowEl ? rowEl.querySelector(".list-io-item-check") : null;
    if (chk) {
      chk.checked = !chk.checked;
      this.syncListIoSelectAll();
    }
  },
  _openListChecklistModal: function (
    title,
    sub,
    countLabel,
    allChecked,
    rows,
    actionLabel,
    actionFn,
  ) {
    const mkDots = (id) =>
      '<div class="dots-loader" id="' +
      id +
      '" style="display:none;">' +
      DOTS_HTML +
      "</div>";
    const peBox = (id, boxCls, closeFn, hdrCls, hdrHtml, midHtml, lpfx) =>
      '<div id="' +
      id +
      '" class="custom-prompt-overlay" onclick="app.' +
      closeFn +
      '(event)"><div class="person-ep-box' +
      boxCls +
      '" onclick="event.stopPropagation()"><div class="pe-header' +
      hdrCls +
      '">' +
      hdrHtml +
      '<button type="button" class="sheet-close-btn pe-close-btn" onclick="app.' +
      closeFn +
      '()">&times;</button></div>' +
      midHtml +
      '<div class="pe-list-wrap"><div id="' +
      lpfx +
      '-loader" class="pe-loader-overlay" style="display:none;">' +
      DOTS_HTML +
      '</div><div id="' +
      lpfx +
      '-list" class="pe-ep-list"></div></div></div></div>';
    const h = [
      '<div class="list-io-sub">' + sub + "</div>",
      '<label class="list-io-select-all"><span class="list-io-row-left"><input type="checkbox" id="list-io-select-all-chk" class="list-io-check"' +
        (allChecked ? " checked" : "") +
        ' onchange="app.toggleListIoSelectAll(this)"><span>Select All</span></span><span class="list-io-count">' +
        countLabel +
        "</span></label>",
      '<div class="list-io-list">',
    ];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      h.push(
        '<div class="list-io-row" onclick="app.toggleListIoRowClick(event, this)"><div class="list-io-row-left"><input type="checkbox" class="list-io-check list-io-item-check" data-io-idx="' +
          i +
          '"' +
          (r.checked ? " checked" : "") +
          ' onchange="app.syncListIoSelectAll()"><span class="list-io-name">' +
          this.escListHtml(r.name) +
          '</span></div><div class="list-io-meta">' +
          (r.badge || "") +
          '<span class="list-io-count">' +
          r.cntLabel +
          "</span></div></div>",
      );
    }
    h.push("</div>");
    const footerHtml =
      this._ioBtn("Cancel", "app.closeListIoModal()") +
      this._ioBtn(actionLabel, "app." + actionFn + "()");
    this.openListIoModal(title, h.join(""), footerHtml);
  },
  openCustomExportModal: function () {
    const watchedItems = this.sortByAddedAt(
      Object.values(this.watchedList || {}),
    );
    const exportables = [
      {
        key: "__watched__",
        name: "Watched",
        isWatched: true,
        items: watchedItems,
      },
    ];
    (this.customLists || []).forEach((cl) => {
      exportables.push({
        key: String(cl.id),
        name: cl.name,
        isWatched: false,
        items: this.sortByAddedAt(Object.values(cl.items || {})),
      });
    });
    if (!exportables.some((l) => l.items.length > 0)) {
      this.showToast("No titles found in Custom Lists or Watched.");
      return;
    }
    this._listIoExportables = exportables;
    const rows = exportables.map((l) => ({
      name: l.name,
      checked: l.items.length > 0,
      cntLabel: this._pl(l.items.length),
    }));
    this._openListChecklistModal(
      "Export Lists",
      "Select lists to export as JSON.",
      exportables.length + " lists",
      exportables.every((l) => l.items.length > 0),
      rows,
      "Export",
      "confirmCustomExport",
    );
  },
  getSelectedListIoItems: function (pool) {
    const selected = [];
    document
      .querySelectorAll("#list-io-body .list-io-item-check:checked")
      .forEach((chk) => {
        const idx = parseInt(chk.getAttribute("data-io-idx"), 10);
        if (!isNaN(idx) && pool[idx]) selected.push(pool[idx]);
      });
    return selected;
  },
  confirmCustomExport: function () {
    const selected = this.getSelectedListIoItems(this._listIoExportables || []);
    if (selected.length === 0) {
      this.showToast("Select at least one list to export.");
      return;
    }
    const fname =
      selected.length === 1
        ? this.formatExportFilename(selected[0].name)
        : this.formatExportFilename("CustomLists");
    const payload = this.buildListExportPayload("custom", selected);
    this.closeListIoModal();
    this.downloadJsonFile(fname, payload);
  },
  findExistingCustomMatch: function (entry) {
    const lower = String(entry.name || "")
      .trim()
      .toLowerCase();
    if (entry.isWatched || lower === "watched")
      return { isWatched: true, name: "Watched", map: this.watchedList || {} };
    const existing = (this.customLists || []).find(
      (cl) =>
        String(cl.name || "")
          .trim()
          .toLowerCase() === lower,
    );
    if (existing)
      return {
        isWatched: false,
        list: existing,
        name: existing.name,
        map: existing.items || {},
      };
    return null;
  },
  openCustomImportModal: function (lists) {
    this._listIoImportables = lists;
    const rows = lists.map((l) => ({
      name: l.name,
      checked: true,
      badge: this.findExistingCustomMatch(l)
        ? '<span class="list-io-badge">Exists</span>'
        : "",
      cntLabel: this._pl(l.items ? l.items.length : 0),
    }));
    this._openListChecklistModal(
      "Import Lists",
      "Select lists from this file to import.",
      this._pl(lists.length, "list"),
      true,
      rows,
      "Import",
      "confirmCustomImport",
    );
  },
  confirmCustomImport: function () {
    const selected = this.getSelectedListIoItems(this._listIoImportables || []);
    if (selected.length === 0) {
      this.showToast("Select at least one list to import.");
      return;
    }
    const conflictingNames = [];
    for (let i = 0; i < selected.length; i++) {
      const match = this.findExistingCustomMatch(selected[i]);
      if (match && this.hasListConflict(match.map, selected[i].items || [])) {
        conflictingNames.push(match.name);
      }
    }
    const executeImport = (mode) => {
      if (!this.customLists) this.customLists = [];
      let watchedChanged = false;
      let totalTitles = 0;
      for (let i = 0; i < selected.length; i++) {
        const entry = selected[i];
        const items = entry.items || [];
        totalTitles += items.length;
        const match = this.findExistingCustomMatch(entry);
        if (match) {
          if (match.isWatched) {
            this.watchedList = this.applyItemsToMap(
              this.watchedList,
              items,
              mode,
            );
            watchedChanged = true;
          } else {
            match.list.items = this.applyItemsToMap(
              match.list.items,
              items,
              mode,
            );
          }
        } else {
          let cleanName =
            String(entry.name || "Imported List")
              .trim()
              .slice(0, 40) || "Imported List";
          const lower = cleanName.toLowerCase();
          if (lower === "bookmark" || lower === "my list") {
            cleanName = (cleanName + " (Imported)").slice(0, 40);
          }
          this.customLists.push({
            id: "cl_" + Date.now() + "_" + i,
            name: cleanName,
            items: this.applyItemsToMap({}, items, "replace"),
          });
        }
      }
      if (watchedChanged) {
        this.$storeSet("sh_watched_list", this.watchedList);
        if (typeof this.updateWatchedBtnUI === "function" && this.currentShow)
          this.updateWatchedBtnUI();
      }
      this.renderCustomListHub();
      this.closeListIoModal();
      this.saveCustomLists(
        "Imported " +
          this._pl(selected.length, "list") +
          " (" +
          totalTitles +
          " titles).",
      );
    };
    this._promptListConflict(
      conflictingNames.length > 0,
      "Merge or Replace?",
      "Existing list" +
        (conflictingNames.length === 1 ? "" : "s") +
        " (" +
        conflictingNames.join(", ") +
        ") differ from the imported file.",
      executeImport,
    );
  },
});
window.app = app;
document.addEventListener("DOMContentLoaded", () => {
  [
    "renderFilterBars",
    "renderOptionsSheet",
    "renderModals",
    "renderCustomizeModal",
    "renderStorageModal",
    "renderExploreHub",
    "renderWatchControls",
    "renderStaticIcons",
  ].forEach((fn) => {
    try {
      app[fn]();
    } catch (e) {
      console.error(e);
    }
  });
  app.init();
});
