# 🎄 3D 互动圣诞祝福树 · Interactive 3D Christmas Wish Tree

Vue 3 + Vite · Three.js (bloom / particles) · MediaPipe HandLandmarker · fully static · 中 / EN / ไทย

- **`/`**: a full-screen particle Christmas tree in midnight navy and champagne gold: an emerald particle cone, a golden ribbon that lights up from the bottom, metal beads, a crystal star, glowing ground with particle snowflakes, a "Merry Christmas" caption in gold dust and falling snow. Every wish hangs on it as a **polaroid**. A magic wand follows the mouse (or your index finger) and locks onto the nearest polaroid; click it and it flies to the front with the letter beside it. The tree can also burst into a galaxy with the polaroids orbiting around it. Small synthesized sound effects play on lock-on, open, close and scatter (🔊 button to mute).
- The letters are closed and the site is static: every letter is in `public/data/wishes.json`, uploaded photos are in `public/data/photos/`. No database or functions. The old backend (submit form, `/admin`, MongoDB) is kept on the branch `backup/admin-mongodb`.
- **`/submit`**: shows that letters are closed.

---

## 1. 目录结构 / Project structure

```
christmas_project_tt/
├── netlify.toml                    # build + SPA fallback + headers
├── package.json
├── vite.config.js
├── index.html
├── public/data/                    # wishes.json + photos/ (the exported letters)
├── scripts/
│   ├── export-static.mjs           # how public/data was exported from the old live site
│   └── copy-mediapipe-wasm.mjs     # self-hosts MediaPipe WASM in public/mediapipe/wasm
└── src/
    ├── main.js · App.vue · constants.js
    ├── router/index.js             # / and /submit (history mode)
    ├── i18n/                       # tiny reactive i18n + zh/en/th dictionary
    ├── api/                        # loads /data/wishes.json
    ├── gestures/
    │   └── GestureController.js    # MediaPipe (2 hands), gesture classifier, aim / pinch / swipe / fist events
    ├── three/
    │   ├── CyberTree.js            # scene: polaroids on the tree, intro, tree ⇄ galaxy, wand lock, focus, camera, input
    │   ├── cyberParts.js           # particle cone, ribbon, beads, star, ground, caption, snow, wand
    │   └── focusLayout.js          # where the focused polaroid and the letter sit (shared with the UI)
    ├── sfx.js                      # synthesized sound effects (WebAudio), on/off remembered
    ├── components/                 # AppHeader, GesturePanel, WishModal (letter), OrnamentIcon, SnowBackground
    └── views/                      # TreeView.vue, SubmitView.vue
```

## 2. 交互 / Interaction

| Input | Browsing the tree | Letter open |
|---|---|---|
| Mouse move | The magic wand follows and locks onto the polaroid under / near the cursor | – |
| Click a polaroid / tap a polaroid | It flies to the front and the letter opens beside it | – |
| Left-drag / one-finger swipe | Spin the tree (with inertia) | – |
| Wheel / two-finger pinch | Zoom | – |
| Click / tap empty space, `Space`, or the 展开 / 合拢 button | Scatter the tree into a galaxy / gather it back | Close the letter |
| `←` `→` `Esc` | – | Previous / next / close |
| ☝️ Point your index finger | The wand follows your fingertip and snaps to the nearest polaroid | – |
| 👌 Pinch thumb + index | Open the locked polaroid | – |
| 🖐️ Open palm, push sideways | Spin the tree | – |
| 👐 Both hands open | Scatter into the galaxy | – |
| ✊✊ Both fists | Gather back into the tree | – |
| ✊ One fist (~0.35 s) | Gather (when scattered) | Close the letter |

Safeguards against false triggers:
- A gesture counts only when it wins 60 % of the last 6 frames.
- Nothing fires during the first 1.5 s after the camera starts.
- A pinch / fist fires once; the hand must change shape before it fires again, plus a 0.7 s cooldown.
- While the fingers close for a pinch the lock is frozen, so the target does not jump.
- With a letter open only the fist works.

Camera frames are processed locally in the browser and never uploaded.

## 3. 本地运行 / Run locally

Requirements: **Node ≥ 20.19** (the MongoDB 7 driver requires it).

```bash
npm install                 # also copies MediaPipe WASM into public/mediapipe/wasm
npm run dev                 # http://localhost:5173
```

> The camera needs a **secure context**: `localhost` or HTTPS. To test gestures on a phone, use the deployed HTTPS site.

## 4. 部署到 Netlify / Deploy

Push to `main`. `netlify.toml` sets the build command (`npm run build`) and the publish dir (`dist`). No environment variables are needed.

To fix a typo in a letter, edit `public/data/wishes.json` and push.

## 5. 背景音乐 / Background music

One song on a loop, in two files: `public/audio/bgm-lite.mp3` (96 kbps, ~4 MB) and the original `public/audio/bgm.mp3` (320 kbps, ~13 MB).

- **Playback:**
  - Music is on by default. Browsers only allow sound after a user action, so it starts on the visitor's first click, tap or key press.
  - The header button turns it on or off, and the choice is remembered.
  - It fades in and out, and pauses while the tab is in the background.
  - The lite file plays first so music starts quickly. The original downloads in the background a few seconds later, and from the second time round the loop plays the original. If it is not ready yet, the lite file loops again.
  - Nothing is downloaded until music starts.
- **Changing it:** replace `public/audio/bgm.mp3`, then make a new lite copy, e.g. `ffmpeg -i bgm.mp3 -map 0:a -map_metadata -1 -b:a 96k bgm-lite.mp3`. Only use music you have the rights to.
