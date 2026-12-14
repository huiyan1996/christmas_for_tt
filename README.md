# 🎄 3D 互动圣诞祝福树 · Interactive 3D Christmas Wish Tree

Vue 3 + Vite · Three.js (bloom / particles) · MediaPipe HandLandmarker · Netlify Functions · MongoDB Atlas · 中 / EN / ไทย

- **`/`**: a full-screen 3D particle tree ("Winter Keepsakes" design). Every wish hangs on it, either as a **polaroid** (a wish with a photo) or as a **3D ornament**. Click empty space and the tree swirls apart into rings of light; click again and it gathers back. Click a polaroid or ornament and it flies to the front with the wish beside it. You control the tree with mouse, touch or **hand gestures**.
- **`/submit`**: a wish form. Choose a polaroid (upload a photo) or an ornament. Photos are compressed in the browser and uploaded to [picui.cn](https://picui.cn/page/api-docs.html). The server translates each wish into Chinese, English and Thai automatically, then stores it in MongoDB.

---

## 1. 目录结构 / Project structure

```
christmas_project_tt/
├── netlify.toml                    # build + /api/* → functions + SPA fallback + dev server
├── package.json
├── vite.config.js
├── index.html
├── .env.example                    # MONGODB_URI etc.
├── scripts/
│   └── copy-mediapipe-wasm.mjs     # self-hosts MediaPipe WASM in public/mediapipe/wasm
├── netlify/
│   ├── functions/
│   │   ├── wishes.js               # /api/wishes  → GET / POST dispatcher
│   │   ├── get-wishes.js           # GET  list wishes
│   │   ├── create-wish.js          # POST validate → rate-limit → translate → insert
│   │   ├── upload.js               # POST /api/upload  photo → picui.cn, returns a signed URL
│   │   └── photo.js                # GET  /api/photo   same-origin proxy for polaroid pictures
│   └── lib/
│       ├── db.js                   # cached MongoClient (serverless connection reuse)
│       ├── translate.js            # Google gtx → MyMemory → original (graceful fallback)
│       ├── sanitize.js             # validation, XSS stripping, honeypot
│       ├── photo.js                # picui upload/delete, URL signing, image sniffing
│       └── http.js                 # JSON/CORS helpers, public serialiser
└── src/
    ├── main.js · App.vue · constants.js
    ├── router/index.js             # / and /submit (history mode)
    ├── i18n/                       # tiny reactive i18n + zh/en/th dictionary
    ├── api/                        # fetch client + demo-mode fallback data
    ├── gestures/
    │   ├── geometry.js             # pinch / fist / palm
    │   └── GestureController.js    # MediaPipe init, loop, state machine, cooldown
    ├── three/
    │   ├── KeepsakeTree.js         # scene: wish layout (polaroids + ornaments), tree ⇄ rings, focus, camera, input
    │   ├── treeParts.js            # particle needles, bead lights, garland, baubles, gifts, star, selective bloom
    │   └── ornaments.js            # 6 ornament types, shared geometry/material
    ├── photo/compress.js           # in-browser photo resize / re-encode before upload
    ├── components/                 # AppHeader, GesturePanel, FocusMemo, OrnamentIcon, SnowBackground
    └── views/                      # TreeView.vue, SubmitView.vue
```

## 2. 交互 / Interaction

| Input | Card closed (browse) | Card open |
|---|---|---|
| Left-drag / one-finger swipe | Rotate the tree (with inertia) | – |
| Wheel / two-finger pinch | Zoom | – |
| Click / tap a polaroid or ornament | It flies to the front, the wish shows beside it | Opens the clicked one |
| Click / tap empty space, `Space`, or the 展开 / 合拢 button | Spread the tree into rings / gather it back | Back to the tree |
| `←` `→` `Esc` | – | Previous / next / close |
| 🖐️ Open palm held on the left / right of the camera frame | Tree keeps spinning that way (further out = faster); a quick wave also flicks it | – |
| 🤏 Thumb + index pinch | Open the item nearest the **centre crosshair** | – |
| ✊ Fist held for ~0.5 s | Spread / gather the tree | Back to the tree |

Safeguards against false triggers:
- A pinch has a **900 ms cooldown**.
- Pinch uses hysteresis (enter < 0.32, release > 0.5 hand-lengths) and fires only on the closing edge.
- Two visible hands do nothing.
- Gestures act only while browsing. While a card is open they are paused, and the card is used with the mouse, touch or keyboard.

Camera frames are processed locally in the browser and never uploaded.

## 3. 本地运行 / Run locally

Requirements: **Node ≥ 20.19** (the MongoDB 7 driver requires it).

```bash
npm install                 # also copies MediaPipe WASM into public/mediapipe/wasm
cp .env.example .env        # fill in MONGODB_URI (see §4)
npm i -g netlify-cli        # once
npm run dev                 # netlify dev → http://localhost:8888 (Vite + Functions together)
```

To work on the frontend only, run `npm run dev:vite` (http://localhost:5173). Without the API, the app switches to **demo mode**: it shows 18 sample wishes (6 of them polaroids), and new wishes are saved only in that browser's localStorage, untranslated; photos are kept there as small data URLs instead of being uploaded.

> The camera needs a **secure context**: `localhost` or HTTPS. To test gestures on a phone, use the deployed HTTPS site.

## 4. MongoDB Atlas

1. Create a free **M0** cluster at <https://cloud.mongodb.com>.
2. Under **Database Access**, add a user with *Read and write to any database*. You can restrict it to the `christmas` DB instead.
3. Under **Network Access**, add `0.0.0.0/0`. Netlify Functions have no fixed egress IPs.
4. Go to **Connect → Drivers** and copy the connection string:
   `mongodb+srv://USER:PASS@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority`
5. Nothing else to set up. The `christmas` database, the `wishes` collection and its indexes are created on the first request.

## 5. 部署到 Netlify / Deploy

**Git-based (recommended)**
1. Push this folder to GitHub or GitLab.
2. In Netlify, choose **Add new site → Import an existing project** and pick the repo. `netlify.toml` already sets the build command (`npm run build`), the publish dir (`dist`), the functions dir and Node 22.
3. Under **Site configuration → Environment variables**, add:

| Key | Value | Required |
|---|---|---|
| `MONGODB_URI` | your Atlas connection string | ✅ |
| `MONGODB_DB` | `christmas` | optional |
| `MONGODB_COLLECTION` | `wishes` | optional |
| `IP_HASH_SALT` | any random string (used by the rate limiter) | recommended |
| `PICUI_TOKEN` | picui.cn API token (user centre). Without it, photos are guest uploads | recommended |
| `PICUI_STRATEGY_ID` / `PICUI_ALBUM_ID` | picui storage strategy / album | optional |
| `PHOTO_SIGNING_SECRET` | key that signs photo URLs (default: derived from `IP_HASH_SALT` + `MONGODB_URI`; changing it breaks existing photos) | optional |

4. Deploy. Then check `https://<site>.netlify.app/api/wishes`; it should return `{"wishes":[],"count":0}`.

**CLI**
```bash
netlify login
netlify init                      # link / create the site
netlify env:set MONGODB_URI "mongodb+srv://..."
netlify deploy --build --prod
```

## 6. API

| Method | Path | Body / Query | Response |
|---|---|---|---|
| `GET` | `/api/wishes` | `?limit=300` (max 500) | `200 { wishes: Wish[], count }`: approved wishes only |
| `POST` | `/api/wishes` | `{ nickname ≤24, message, ornamentType, photo? }` | `201 { wish, pending: true }` · `400 { fields }` · `429` |
| `POST` | `/api/upload` | raw image bytes (JPEG / PNG / WebP / GIF, ≤ 4 MB) | `201 { url, key, sig, src }` · `413` · `415` · `429` |
| `GET` | `/api/photo` | `?u=<picui url>&s=<signature>` | the image (immutable, CDN-cached) · `403` |

`ornamentType` must be one of: `gold_bell`, `red_ball`, `glowing_star`, `gingerbread`, `candy_cane`, `snowflake`, or `polaroid`. A `polaroid` needs `photo: { url, sig, key }` exactly as `/api/upload` returned it.

**How photos work**
1. The browser shrinks the photo (long edge ≤ 1280 px, JPEG, usually 150–400 KB) and posts it to `/api/upload`.
2. The function checks the bytes really are an image, rate-limits (10 uploads per IP per 10 minutes), forwards it to `https://picui.cn/api/v1/upload` with `PICUI_TOKEN`, and signs the returned URL with an HMAC.
3. `create-wish` only accepts a photo whose signature checks out, so nobody can hang an arbitrary URL on the tree.
4. picui sends no CORS headers, and WebGL cannot draw cross-origin pictures without them, so the tree loads every photo through `/api/photo` (same origin). That proxy only fetches signed URLs and is cached by the browser and Netlify's CDN.
5. Deleting a polaroid wish in `/admin` also deletes its picui image (only when `PICUI_TOKEN` is set and owns that image).

Photos on picui are public: anyone with the link can see them.

Stored document:
```json
{
  "_id": "…", "nickname": "Ming", "originalLang": "zh",
  "content": { "original": "祝大家圣诞快乐，万事胜意！", "zh": "…", "en": "…", "th": "…" },
  "ornamentType": "polaroid", "photo": { "url": "https://…", "key": "…" }, "createdAt": "2026-12-14T15:00:00Z",
  "translationStatus": { "en": "google", "zh": "original", "th": "google" },
  "ipHash": "…"
}
```
The API never returns `translationStatus` or `ipHash`, and returns photos only as `photo.src` (the `/api/photo` proxy path).

Security:
- Input is cleaned on the server: tags, `<>` and backticks, `javascript:`, control and bidi characters are stripped, lengths are enforced, and `ornamentType` must be on the allow-list.
- A honeypot field catches bots.
- Each IP may post 5 wishes per 10 minutes (the IP is stored only as a salted hash).
- Request bodies are capped at 4 KB.
- The frontend renders wish text only through Vue interpolation, never `v-html`.

## 7. 翻译降级 / Translation fallback

Each target language is tried in this order:
1. Google `translate_a/single?client=gtx`. This call also detects the source language.
2. MyMemory, if Google fails.
3. The original text, if both fail.

A failed translation never blocks saving the wish. Both services are free, unofficial endpoints with rate limits. For heavy traffic, swap `netlify/lib/translate.js` for a paid API.

## 8. 管理页面 / Admin page

A wish manager lives at **`/admin`**. It is not linked from the menu, so open it by typing the URL.

- **Sign in:** use the password in the `ADMIN_PASSWORD` environment variable (at least 8 characters). Without it, the admin page stays disabled. Locally the password is in `.env`. On Netlify, add it under Site configuration → Environment variables, then redeploy.
- **Features:**
  - List wishes, newest first, 50 per page.
  - Search by nickname or wish text.
  - Multi-select and bulk delete.
  - Edit every field except the submit date: nickname, ornament style, original language, and the original, 中文, English and ไทย text.
  - "Re-translate from original" refills the three translations automatically.
- **Security:**
  - Signing in issues a signed token valid for 12 hours, kept in `sessionStorage`, so it is cleared when the tab closes.
  - 10 wrong passwords from one IP lock that IP out for 15 minutes.
  - Changing `ADMIN_PASSWORD` signs out every session.
  - Admin responses are never cached or indexed.
- **Review:** new wishes are saved with `status: 'pending'` and stay off the tree until an admin approves them on `/admin` (the 待审核 tab). Approved wishes can be taken down again. Older wishes without a `status` count as approved.
- **API:** `/api/admin`, handled by `netlify/functions/admin.js`. Review: `GET ?status=pending|approved`, `POST ?action=moderate { ids, status: 'approved'|'pending' }`. Every call except `?action=login` needs `Authorization: Bearer <token>`.

## 9. 背景音乐 / Background music

Six public-domain Christmas recordings by **U.S. Air Force bands**, in `public/audio/`. As works of the U.S. federal government they are public domain. They were downloaded from Wikimedia Commons. Titles, performers and source links are in [`public/audio/CREDITS.md`](public/audio/CREDITS.md).

- **Playback:**
  - Music is on by default. Browsers only allow sound after a user action, so it starts on the visitor's first click, tap or key press.
  - The header button turns it on or off, and the choice is remembered. ⏭ skips to the next song, and hovering shows the song name.
  - The playlist is shuffled, fades between songs, and pauses while the tab is in the background.
  - Only the song that is playing gets downloaded.
- **Adding your own:** put an `.mp3` in `public/audio/` and add it to `TRACKS` in `src/music.js`. Only use music you have the rights to.
