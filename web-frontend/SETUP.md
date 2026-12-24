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

---

## 4. Account & Cloud Sync (Proof of Concept)

The account and cloud syncing feature is a very early experimental proof of concept, currently built only around Supabase / PostgreSQL. With this setup, you can sync your account across devices (history, bookmarks, custom lists, and blocklists). By default, it is disconnected so the site runs locally with `localStorage`, and you can safely remove it if you don't need it.

### Option A: Remove / Disable It Completely
- **`app.js`:** Leave `SUPABASE_URL` and `SUPABASE_KEY` as `""`.
- **`easy.js`:** Remove the `['account', ...]` entry from `OPTIONS_ITEMS_DATA` to hide the Account option from the menu.
- **`dock.js`:** In `_acctRpc(fn, body)`, return `{ error: 'Cloud sync disabled.' }` immediately so no network calls are made. All user data will stay in `localStorage`.
- **Optional UI cleanup (`dock.js` & `section.css`):** You can also remove the account modes (`login`, `signup`, `recovery_setup`, `recovery_settings`, `forgot_password`, `account`, `account_settings`, `avatar_picker`), their helpers (`submitAccountAuth`, `submitRecoverySetup`, `verifyForgotPassword`, `submitForgotPasswordReset`, `exportAccountBackup`, `account_backup` import branch, `_acctAvatarUrl`, `_acctAvatarIconHtml`, `selectAccountAvatar`), and the `.acct-*` styles (including `.acct-avatar-*`) if you don't need them.

### Option B: Connect Your Own Supabase Project
1. Create a free project at [Supabase](https://supabase.com/) and get your **Project URL** and **anon/publishable API key**.
2. In **`app.js`**, set both constants:
   ```js
   const SUPABASE_URL = "https://your-project.supabase.co";
   const SUPABASE_KEY = "your-anon-or-publishable-key";
   ```
3. In **`easy.js`**, add the Account menu item back into `OPTIONS_ITEMS_DATA`:
   ```js
   ['account', 'Account', ''],
   ```
4. In **`dock.js`**, restore `_acctRpc(fn, body)` to send `POST` requests to `${SUPABASE_URL}/rest/v1/rpc/${fn}` with headers `Content-Type: application/json`, `apikey: SUPABASE_KEY`, and `Authorization: Bearer ${SUPABASE_KEY}` (instead of returning the disabled error).
5. In your Supabase SQL Editor, create the 3 tables (`strim_accounts`, `strim_sessions`, `strim_deleted_accounts`) and the 9 RPC functions that `_acctRpc()` calls:
   - **Auth & sync:** `strim_signup`, `strim_login`, `strim_get_sync`, `strim_save_sync`, `strim_update_account`, `strim_delete_account`
   - **Password recovery:** `strim_set_recovery`, `strim_verify_recovery`, `strim_reset_password`
   *(Optional: add `strim_cleanup_inactive()` with `pg_cron` for auto-deleting inactive accounts.)*
6. Make sure each RPC returns JSON (e.g. `{ token, username, data }` on login/signup/reset, `{ reset_token }` on verify recovery, `{ data }` on get sync, `{ ok: true }` on set recovery, or `{ error: "..." }` on failure) so the built-in UI works out of the box—including:
   - **Sign up:** Confirm password check and optional post-signup security question setup.
   - **Sign in:** Forgot password flow (verify security question, then reset password).
   - **Account → Settings:** Update security question, Import/Export account backup (`.json`), and Delete Data / Delete Account.
   - **Avatars:** Upload `PP01.webp`–`PP43.webp` to your own host/repo, update the base URL inside `_acctAvatarUrl()` and the `avatar_picker` mode in `dock.js`, and keep `p_avatar` supported in `strim_update_account` (it updates both the **Options → You** icon and **Account → Username** icon).
   *(If you stripped those UI pieces, make sure to keep their matching `section.css` styles: `.acct-select`, `.acct-row`, `.acct-mini-header`, `.acct-avatar-img`, `.acct-avatar-grid`, `.acct-avatar-item`, and `#list-io-modal, #custom-prompt { z-index: 100020; }`.)*
