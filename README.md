# RacingGame

A racing game for phones, built as a plain HTML5 / CSS / JavaScript web app. You steer by tilting your phone like a steering wheel. No frameworks, no build step.

**Status:** in development. See [docs/PLAN.md](docs/PLAN.md) for the plan and the progress checklist.

## Play

The game is served by GitHub Pages (Settings → Pages → Deploy from a branch → `main` / root) at:

`https://6g9427jttj.github.io/RacingGame/`

Open it on your phone, hold it in landscape, and tap to enable steering. To get it from a computer screen onto a phone, press **QR code** in the bottom-left corner of the main menu and point the phone's camera at it. The **GitHub** link in the other corner leads to this repository.

## Tilt lab (test steering on your phone)

`https://6g9427jttj.github.io/RacingGame/lab/tilt.html`

1. Open it on your phone and tap **Enable steering** (iPhone shows a motion-access prompt; tap Allow).
2. Hold the phone in landscape like a steering wheel. Turning it **clockwise must steer right**.
3. Rotate the phone 180° (landscape the other way) and check it behaves the same.
4. Tap **Set neutral** while holding the pose you find comfortable, and tune sensitivity, dead zone, smoothing and curve with the sliders (they are remembered on the device).
5. If it misbehaves, the readout on the page shows the raw numbers; a screenshot of it is all that is needed to diagnose.

If your phone has rotation lock on, the page stays in portrait and the lab shows a warning; turn the lock off.

## Track lab (look at the road and check performance)

`https://6g9427jttj.github.io/RacingGame/lab/track.html`

Flies through a track automatically. The panel shows how long drawing takes on your device and has sliders for speed, draw distance and resolution. Options in the address: `?track=desert`, `?dpr=1.5`, `?speed=9000`, `?distance=300`. Add `?track=desert` to the game's own address to race on that track. Track format: [docs/TRACK_FORMAT.md](docs/TRACK_FORMAT.md).

## Choosing a race

The menu offers four races; tap one to start it (keyboard: left / right to choose, Enter to start). The last choice is remembered.

- **Time trial:** the road is yours, you race the clock.
- **Light / Medium / Heavy traffic:** you share the motorway with cars, vans and trucks. There are no opponents, only the clock. How busy it is rises and falls along the way.

The other drivers follow German rules for right-hand traffic: they keep as far right as their speed allows, overtake only on the left, stay patient longer in the middle lane than in the left one, keep trucks out of the left lane and indicate before changing lanes. They also move over for somebody much faster coming up behind. You are not bound by any of it.

Running into the back of somebody is a crash; touching a flank pushes you off and costs a little speed. Orange arrows at the bottom edge announce traffic coming up from behind.

## Controls

- **Steer:** tilt the phone like a steering wheel (keyboard: arrow keys or A/D). The car never follows the road by itself. There are two styles, chosen on the menu:
  - **Direct** (default): tilting moves the car across the road, level holds your line. Bends push you outward, harder the sharper and faster, so you hold the tilt into the bend. A yellow marker under the steering bar shows how far.
  - **Classic:** tilting turns the car like a steering wheel. After turning off your line you have to steer back.
- **Tilt:** Low, Normal or High on the menu sets how far you have to tilt.
- **Re-centre:** the way you hold the phone at "GO!" counts as straight ahead. If your grip has shifted, tap the steering bar at the top during the race.
- **Gas:** hold the GAS button, bottom-right (keyboard: Up arrow or W). The car only moves while the gas is down.
- **Brake:** hold the BRAKE button, bottom-left (keyboard: Space, Down arrow or S). Brake wins over gas. Braking before a sharp bend makes it much easier to hold.

## The race

Three laps of the track (a track can set its own number with `"laps"`). The lap counter and lap time are at the top right; each finished lap shows its time and whether it was your best. Trees, rocks, cacti and signs are solid: hitting one costs most of your speed. After the last lap the car brakes to a stop by itself, then the results show every lap. Your best race time and best lap are remembered on the device, separately for every track, kind of race and steering style.

Address options: `?track=desert` picks the track, `?traffic=0` to `3` preselects the race (0 = time trial), `?seed=7` makes the traffic the same every time.

## Tuning the driving feel

Open the game with `?tune=1` (for example `https://6g9427jttj.github.io/RacingGame/?tune=1`) and tap **Tune** in the top-left corner. The sliders change top speed, acceleration, braking, the numbers behind both steering styles, off-road slowdown, camera lag and how far the view turns with the car. The game pauses while the panel is open; changes apply immediately and are remembered on that device.

## Run locally

```bash
python3 -m http.server 8080
# then open http://localhost:8080 on the same computer
```

`localhost` counts as a secure context, so everything works on the desktop (use the keyboard: arrow keys or A/D, Enter to start). The game wants a landscape window; add `?anyorientation=1` to the URL to develop in a tall window.

**Testing on a phone:** motion sensors only work on HTTPS pages, so a plain `http://<computer-ip>:8080` address will not give you tilt steering. Use the GitHub Pages deployment (push, wait a minute, reload), or an HTTPS tunnel to your local server.

## Debug overlay

Add `?debug=1` to the URL, or triple-tap the top-left corner of the screen. It shows FPS, device and feature support (sensors, wake lock, fullscreen, ...), live values that modules publish with `debug.set()`, and the latest console output and errors, so you can debug on a phone without remote inspector tools.

## Project structure

```
index.html            page shell
css/style.css         base styles (full-screen, no scroll/zoom)
js/main.js            entry point
js/core/              engine pieces: game loop, state machine, canvas viewport, debug overlay, helpers
js/input/             tilt, keyboard, touch, and the combined InputManager
js/lab/ + lab/        developer test pages (tilt lab, track lab)
js/game/              the Game class and its screens (js/game/states), track, world, car, race rules, traffic and contacts
js/render/            road, background, sprites, themes, drawing helpers; HUD in Part 6
js/audio/             Web Audio (Part 7)
tracks/               track data as JSON (see docs/TRACK_FORMAT.md)
tools/                helper scripts (make-qr.py redraws the menu's QR code if the address changes)
tests/                unit tests (run with `npm test`; needs Node 20+, no packages to install)
docs/PLAN.md          plan, decisions, progress checklist
docs/TRACK_FORMAT.md  how to write a track
```

Folders are added as the part that needs them is built.

## Working on it

- Work is split into parts (see the plan). Each part ends in something testable.
- One commit (at least) per finished part, straight on `main`; no extra branches unless agreed first.
