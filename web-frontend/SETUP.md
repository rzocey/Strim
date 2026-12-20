# Setup Guide

This guide explains how to configure your own API keys, add embed servers, or replace the player with a custom web player (such as HLS.js or JW Player).

---

## 1. Replace API Keys (`app.js`)

Open `app.js` and find the 4 constants at the top of the file:

```js
const TApi = "TMDB_API";
const FApi = "FANART.TV_API";
const OApi = "OMDB_API";
const MApi = "MAL_API";
```

Replace each placeholder with your own API key:

| Constant | Service | Required? | Purpose |
| :--- | :--- | :--- | :--- |
| `TApi` | [TMDB](https://www.themoviedb.org/settings/api) | **Yes** | Core movie/TV metadata, search, images, and explore catalogs |
| `FApi` | [Fanart.tv](https://fanart.tv/get-an-api-key/) | Optional | Extra title logos (fallback when TMDB has no logo) |
| `OApi` | [OMDb](https://www.omdbapi.com/apikey.aspx) | Optional | IMDb ratings and episode ratings |
| `MApi` | [MyAnimeList](https://myanimelist.net/apiconfig) | Optional | Fallback anime ID lookup if AniList fails |

> **Note:** Leave optional keys as `""` if you don't have them. AniList (`https://graphql.anilist.co`) does not require an API key.

---

## 2. Add Your Own Embed Servers (`fuse.js`)

By default, this site is built around iframe embed servers. `fuse.js` includes one placeholder entry for movies/TV and one for anime, which you can replace or expand with your own sources.

### Movies & TV (`embedDefs`)
Add entries inside `embedDefs` using the `srv(name, host, moviePathFn, tvPathFn)` helper:

```js
const embedDefs = [
srv("MyServer", "example.com", P_EMBED_M, P_EMBED_TV)
];
```

Available path helpers already defined in `fuse.js`:
- `P_EMBED_M` / `P_EMBED_TV` → `/embed/movie/{id}` and `/embed/tv/{id}/{s}/{e}`
- `P_PLAIN_M` / `P_PLAIN_TV` → `/movie/{id}` and `/tv/{id}/{s}/{e}`
- `P_WATCH_M` / `P_WATCH_TV` → `/watch/movie/{id}` and `/watch/tv/{id}/{s}/{e}`
- `wq(fn, query)` → appends a query string (e.g. `wq(P_EMBED_TV, "autoplay=true")`)

You can also pass custom functions:
```js
srv("Custom", "example.com", id => `/m/${id}`, (id, s, e) => `/s/${id}?season=${s}&ep=${e}`)
```

### Anime (`animeDefs`)
Add entries inside `animeDefs` using the format `[label, urlBuilder]`:

```js
const animeDefs = [
["MyAnime (Anilist)", (mal, ani, ep, t) => `https://example.com/anime/${ani}/${ep}/${t}`]
];
```

Parameters passed to the URL builder:
- `mal` — MyAnimeList ID
- `ani` — AniList ID
- `ep` — Episode number
- `t` — Variant (`"sub"` or `"dub"`)

---

## 3. Use Your Own Web Player (HLS.js / JW Player / Video.js)

If you have direct stream URLs (such as `.m3u8` HLS or `.mp4`) instead of iframe embed pages:

1. **Include your player library** in `index.html` (for example, HLS.js or JW Player's script tag).
2. **Replace the iframe** in `index.html` (`<iframe id="main-iframe">`) and in `resetPlayerIframe()` inside `app.js` with a `<video id="main-video">` or container `<div id="main-player">`.
3. **Update playback loading** in `canvas.js` (`updateIframeSrc()` / `loadPlayer()`) to pass your stream URL to your player instance instead of setting `iframe.src`.
4. **Update progress & auto-next events** in `app.js` (`setupPlayerListeners()`):
   - For `<video>` / HLS.js, listen to `timeupdate`, `pause`, and `ended` events instead of `window.addEventListener('message', ...)`.
   - Call `this.saveWatchProgress(pKey, currentTime, isPause, duration)` to keep watch progress and resume working.
   - Call `this.watchNextPrev(1)` on `ended` to keep auto-next working.
