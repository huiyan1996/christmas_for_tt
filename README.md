# 🎄 3D 互动圣诞祝福树 · Interactive 3D Christmas Wish Tree

Vue 3 + Vite · Three.js (bloom / particles) · MediaPipe HandLandmarker · Netlify Functions · MongoDB Atlas · 中 / EN / ไทย

- **`/`**: a full-screen 3D tree. Every wish hangs on it as an ornament. You control the tree with mouse, touch or **hand gestures**.
- **`/submit`**: a wish form. The server translates each wish into Chinese, English and Thai automatically, then stores it in MongoDB.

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
│   │   └── create-wish.js          # POST validate → rate-limit → translate → insert
│   └── lib/
│       ├── db.js                   # cached MongoClient (serverless connection reuse)
│       ├── translate.js            # Google gtx → MyMemory → original (graceful fallback)
│       ├── sanitize.js             # validation, XSS stripping, honeypot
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
    │   ├── ChristmasScene.js       # tree, star, snow, bloom, golden-angle layout, input fusion
    │   └── ornaments.js            # 6 ornament types, shared geometry/material
    ├── components/                 # AppHeader, GesturePanel, WishModal, OrnamentIcon, SnowBackground
    └── views/                      # TreeView.vue, SubmitView.vue
```

## 2. 交互 / Interaction

| Input | Card closed (browse) | Card open |
|---|---|---|
| Left-drag / one-finger swipe | Rotate the tree (with inertia) | – |
| Wheel / two-finger pinch | Zoom | – |
| Click / tap an ornament | Open its wish card | Opens the clicked one |
| `←` `→` `Esc` | – | Previous / next / close |
| 🖐️ Open palm held on the left / right of the camera frame | Tree keeps spinning that way (further out = faster); a quick wave also flicks it | – |
| 🤏 Thumb + index pinch | Open the ornament nearest the **centre crosshair** | – |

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

To work on the frontend only, run `npm run dev:vite` (http://localhost:5173). Without the API, the app switches to **demo mode**: it shows 12 sample wishes, and new wishes are saved only in that browser's localStorage, untranslated.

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
| `GET` | `/api/wishes` | `?limit=300` (max 500) | `200 { wishes: Wish[], count }` |
| `POST` | `/api/wishes` | `{ nickname ≤24, message ≤200, ornamentType }` | `201 { wish }` · `400 { fields }` · `429` |

`ornamentType` must be one of: `gold_bell`, `red_ball`, `glowing_star`, `gingerbread`, `candy_cane`, `snowflake`.

Stored document:
```json
{
  "_id": "…", "nickname": "Ming", "originalLang": "zh",
  "content": { "original": "祝大家圣诞快乐，万事胜意！", "zh": "…", "en": "…", "th": "…" },
  "ornamentType": "gold_bell", "createdAt": "2026-12-14T15:00:00Z",
  "translationStatus": { "en": "google", "zh": "original", "th": "google" },
  "ipHash": "…"
}
```
The API never returns `translationStatus` or `ipHash`.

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
- **API:** `/api/admin`, handled by `netlify/functions/admin.js`. Every call except `?action=login` needs `Authorization: Bearer <token>`.

## 9. 背景音乐 / Background music

Six public-domain Christmas recordings by **U.S. Air Force bands**, in `public/audio/`. As works of the U.S. federal government they are public domain. They were downloaded from Wikimedia Commons. Titles, performers and source links are in [`public/audio/CREDITS.md`](public/audio/CREDITS.md).

- **Playback:**
  - Music is on by default. Browsers only allow sound after a user action, so it starts on the visitor's first click, tap or key press.
  - The header button turns it on or off, and the choice is remembered. ⏭ skips to the next song, and hovering shows the song name.
  - The playlist is shuffled, fades between songs, and pauses while the tab is in the background.
  - Only the song that is playing gets downloaded.
- **Adding your own:** put an `.mp3` in `public/audio/` and add it to `TRACKS` in `src/music.js`. Only use music you have the rights to.
