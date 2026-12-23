# RacingGame: plan

A phone-first racing game as a clean HTML5 / CSS / JS web app, steered by tilting the phone. Hosted from this repo with GitHub Pages.

## Decisions (defaults, change any)

- Stack: vanilla HTML/CSS/JS, ES modules, no build step, no dependencies.
- Rendering: Canvas 2D, pseudo-3D "behind the car" view (OutRun style). The simulation is kept separate from the renderer so the renderer can be swapped later.
- Orientation: landscape, phone held like a steering wheel.
- Controls: tilt to steer; GAS button bottom-right, BRAKE button bottom-left.
- Modes: time trial on an empty road, and a traffic mode with three densities (no opponents). Racing against AI rivals comes later.
- Hosting: GitHub Pages from `main`.

Open questions still to confirm: camera/style, pedals, game mode, visual style, test devices, which optional HTML5 extras to include.

## Platform realities that shape the design

- Motion sensors need HTTPS; iOS also needs a one-time permission prompt triggered by a tap. Phone testing goes through GitHub Pages or an HTTPS tunnel, not a plain-HTTP LAN server.
- Tilt steering means no touches, so the screen would dim mid-race. Use the Screen Wake Lock API.
- iPhone Safari has (as far as known) no Fullscreen API or orientation lock; the game must be installed to the Home Screen as a PWA to lose the browser bars. Android Chrome can do both.
- Sensor axes and signs change with screen rotation (landscape-left vs landscape-right) and differ slightly per device. Steering needs a calibration step ("set neutral").
- Audio only starts after a tap. The Vibration API does not exist on iOS.

## Parts

Each part is finished and committed on its own. Tick the box when done.

- [x] **Part 0: Repo skeleton.** Page shell, base styles, debug overlay, README, this plan. Done when a "hello" page loads over HTTPS on a phone (needs Pages enabled).
- [x] **Part 1: Tilt lab.** iOS/Android permission flow, roll measured from the gravity vector (axis family from `screen.orientation.angle`, sign from gravity), dead zone, smoothing, max lock angle (~30 deg), response curve, calibration, sensitivity, keyboard and touch fallbacks. Done when the steering value is stable and correct on an iPhone and an Android in both landscape directions.
  - Status: done. Tested with simulated sensor events (58 automated checks: both landscape directions, portrait, over-rotation, flat phone, calibration, filtering, stale data, permission granted/denied, keyboard, touch) and confirmed working on a real iPhone. Android has not been tested yet; re-check it at `lab/tilt.html` when an Android device is available.
  - Code: `js/input/tilt.js` (sensor), `keyboard.js`, `touch.js`, `input.js` (combines them: `steer`, `throttle`, `brake`), `js/lab/tilt-lab.js` + `lab/tilt.html` (test page).
- [x] **Part 2: Engine shell.** Fixed-timestep loop (60 Hz sim), canvas scaling for DPR and safe areas, no scroll/zoom, "rotate your phone" overlay, auto-pause when hidden, state machine (boot, menu, countdown, race, results).
  - Status: done and tested in headless Chrome (41 end-to-end checks) plus 19 unit tests (`npm test`). Not yet looked at on a real phone: the things to check there are the menu tap (iPhone motion prompt), the countdown calibration, and the rotate/pause overlays.
  - Code: `js/core/loop.js` (fixed 60 Hz step, interpolated render), `states.js` (state machine), `viewport.js` (logical 360-unit-high canvas, DPR capped at 2, safe-area insets), `js/game/game.js` (wiring, pause, orientation) and `js/game/states/*` (menu, countdown, race, results; the race screen is a placeholder until Parts 3-5).
  - Behaviour worth knowing: the tap on the menu is what triggers the iPhone motion-permission prompt; the pose held at the end of the countdown becomes "straight ahead"; leaving the tab, or holding the phone in portrait, pauses the game (returning from another app needs a tap).
- [x] **Part 3: Track and renderer.** JSON track format (curve, hill, roadside sprites), pseudo-3D projection, road, rumble strips, fog, parallax sky and hills, scaled sprites, optional low internal resolution. Done when the camera flies down a curvy, hilly road at 60 fps on a mid-range phone.
  - Status: done and tested: 28 more unit tests (track building, validation, projection math, hill culling and scenery clipping through a recording canvas) and 20 headless-Chrome checks (both tracks draw, no seams or bleed-through between stripes, lap wrap-around, parallax direction, `?track=` handling and error messages, race and results still work). Headless Chrome holds 60 fps in the real race at 2x resolution with about 0.5 ms of drawing code per frame. **Not yet measured on a real phone**: open `lab/track.html` on the phone; its readout shows the draw time, and the sliders let you lower the resolution or draw distance if a phone struggles.
  - Code: `js/game/track.js` (JSON to segments), `js/game/world.js` (loads a track and owns renderer, sprites, backdrop and parallax), `js/render/road.js` (projection, culling, batched drawing), `background.js` (sky, hills), `sprites.js` (roadside objects drawn in code), `themes.js` (forest "Pine valley", desert "Dune run"), `tracks/*.json`, `js/lab/track-lab.js` + `lab/track.html`. Format reference: [TRACK_FORMAT.md](TRACK_FORMAT.md).
  - Decisions: scenery and the sky are drawn by code, so there are no image assets to manage; the road costs a fixed seven fills per frame however far you see; `?track=desert` picks a track; `?dpr=1.5` in the lab lowers the resolution (the game itself caps at 2x).
- [x] **Part 4: Car and driving model.** Speed, accel, brake, drag, off-road slowdown and shake, steering that really has to be done, chase camera, car sprite. Done when a lap can be driven by tilting and it feels good.
  - Status: built and tested on the computer; **"feels good" still needs your verdict on a real phone.** 84 unit tests and 4 headless-browser suites pass (drive 29, track 21, engine 41, tilt 58 checks). A simple bot that has to steer through every bend laps both tracks on the road; a driver who only holds the gas leaves the road at the first bend.
  - Steering model: the car has a direction (`yaw`) relative to the road. Only two things change it: steering (`turnRate` rad/s at full lock, full effect from `turnSpeed`) and the road turning away underneath it (`curve * forward speed / segmentLength^2` rad/s). So the direction the car points in the world changes only by steering, and a test checks exactly that in bends. The car moves sideways by `speed * sin(yaw)` and forwards by `speed * cos(yaw)`; `yaw` is limited to 0.9 rad (about 50 degrees) so an over-steer stays recoverable. After the second phone test the earlier self-straightening (`align`) was found to be steering for the player: an unsteered car turned about 85% as much as the road. It is now 0 and remains only as an optional "steering aid" slider in the tuning panel. **Consequence: after turning off your line you have to steer back.**
  - Tilt response (same follow-up): dead zone 1 degree (was 2) and response curve 0.65 (was 1.2; below 1 means small angles steer more), so 5 degrees of tilt gives about a quarter of full lock (before: under a tenth). Sensitivity and curve can be adjusted in the tilt lab; only changed settings are saved now, so new defaults reach players who never touched them (`js/input/tilt-settings.js`).
  - Camera and backdrop (follow-up): the chase camera lags in position and in direction (`yawLag`, never turning more than 0.55 rad). The sky and hill layers are a pure function of the camera's distance along the track and its turn: `headingAt(track, z)` (the direction the road points in, from `track.headings`) times each layer's `parallax` fraction (hills 0.3 and 0.5, sky 0.15), plus the camera's turn, which moves every layer, the road and the scenery by the same amount like a real camera pan. No state is stepped over time, so it stays in sync with the road at any frame rate. Previously it reacted to the bend under the car (about 9 segments ahead of the camera), was integrated per step and ran far too fast.
  - Sand fix (follow-up): the ground fill now starts at the higher of the horizon and the top of the road, so on hills the dark stripes no longer cover the sky and the light ones stay solid.
  - Controls: tilt to steer; hold GAS (bottom-right) or the Up arrow / W; hold BRAKE (bottom-left) or Space / Down arrow / S. If tilt is unavailable the steering buttons appear and both pedals move up above them.
  - Tuning the feel on the phone: open the game with `?tune=1`, tap **Tune** (top-left), change sliders (top speed, acceleration, brake, coasting drag, turn rate, full steering from, steering aid, off-road drag and speed, camera lag side and turn, background motion). Changes apply at once and are remembered on the device; changed sliders are shown in orange. Tell me the numbers you like and they become the defaults.
  - Code: `js/game/car.js` (physics, no DOM), `camera.js` (chase camera with sideways and turn lag), `tuning.js` + `tuning-panel.js` (settings and the panel), `js/render/car-art.js` (car painted in code, turns with `yaw`, lit brake lights), `js/game/states/race.js` (uses all of it), `js/input/touch.js` + `input.js` (separate pedal pad).
  - Behaviour worth knowing: steering authority grows with speed (a stopped car cannot steer); in a bend the car is pushed outward in proportion to speed squared and bend sharpness, so bends over about 4 need braking at top speed and the hairpin needs roughly half speed; leaving the road slows the car to about a quarter of top speed.
- [x] **Part 5: Race gameplay.** Countdown, laps, timer, finish, collisions, results screen. **AI rivals are not built yet: planned below, to be added later.** Checkpoints were dropped: the start/finish line is enough for a lap race (sector times can come with the ghost lap in Part 8).
  - Status: built and tested on the computer (121 unit tests; 4 browser suites: drive 36, track 21, engine 41, tilt 58 checks). **How it feels still needs your verdict on a real phone.**
  - Laps and timing: a race is `laps` laps of the track (3 by default, set per track with `"laps"`). `RaceProgress` (`js/game/race-progress.js`) works out the exact moment of every line crossing inside the simulation step, so lap times do not depend on frame rate. HUD: lap number, lap time, best lap; banner `LAP 2` / `FINAL LAP` with the finished lap's time and `BEST LAP!` or the gap to the best lap.
  - Collisions: trees, rocks, cacti, signs and billboards are solid, bushes are soft (`solid` and `hit` in `js/render/sprites.js`). `findCollision` (`js/game/collision.js`) checks every segment the car passed in a step, so even top speed cannot skip an object. A crash keeps 25% of the speed, knocks the car sideways out of the object, and protects it from new hits for about a second (`crashSpeed`, `crashTime`, `crashGrace` in the tuning defaults); the screen shakes and flashes and the car spins. The road itself is free of solid things; a test checks both tracks, and that a driver who stays on the road never crashes.
  - Finish: after the last lap the car brakes and steers itself to a stop (`js/game/autopilot.js`) under the start/finish gantry while `FINISH!` is shown, then the results appear: total time, every lap, best lap highlighted.
  - Records: best race time and best lap are saved per track in the browser (`js/game/records.js`); the results say `NEW RECORD!` or show the record to beat. Showing them in the menu comes with Part 6.
  - Code: `js/game/race-progress.js`, `collision.js`, `autopilot.js`, `records.js`, `states/race.js`, `states/results.js`, gantry sprite in `js/render/sprites.js`.
  - **AI rivals (plan, not built).**
    - A rival is a normal `Car` (same physics, parameters varied per rival) with its own `RaceProgress`, driven by a driver function that returns the same controls as the player's input: steering from `autopilotSteer`, speed from a look-ahead on the bends (the same rule the test bot uses), plus per-rival skill: a top-speed fraction (0.85 to 1.0), a preferred line (lane offset) and small seeded mistakes. Seeded, so a race can be repeated and tested.
    - Drawing: rivals are sprites in the road renderer's sprite pass, sorted with the scenery by distance. They need a car sprite per colour, drawn from behind with the existing `car-art.js` code, plus a per-frame list of moving things that the renderer merges into the far-to-near loop.
    - Car against car: the same overlap test as for scenery, but soft: the player loses a little speed and is nudged, the rival slows down; nobody is knocked out.
    - Race position: sort by laps times length plus distance. HUD `POS 2/4`; the results become a table.
    - Fairness: mild rubber banding (at most about 5% faster or slower depending on the gap) on easy and normal, none on hard; difficulty levels belong to Part 8.
    - Start: a grid behind the line, staggered, released by the countdown.
    - The ghost car of the best lap (Part 8) reuses the same moving-thing rendering, driven by a recording instead of a driver.
    - Open questions: how many rivals (3 to 5 suggested).
- [x] **Part 5b: Traffic mode.** No opponents: the player alone against the clock, with other road users who follow German right-hand traffic rules. Three densities (light, medium, heavy), each rising and falling along the way.
  - [x] Traffic behaviour (`js/game/traffic.js`, pure logic, seeded, `tests/traffic.test.mjs`). Drivers keep as far right as their speed allows, overtake on the left only (no passing on the right except slowly past a queue of 60 km/h or less), are more patient in the middle lane than in the left one, trucks stay out of the left lane, indicators come on before every lane change, a lane change is given up if the player is alongside, and they make room for somebody much faster. Following distance uses the "intelligent driver model". Only a window around the player is simulated; new vehicles appear out of sight (far ahead, or from behind when the player is slow).
  - [x] Vehicles drawn in the road renderer (`js/render/road.js` takes a list of moving things and places them with the road's own projection, far to near, clipped behind crests; those nearer than the car are drawn over it). Cars, vans and trucks have a painted rear face and flat sides, so one alongside is a solid body (`js/render/vehicle-art.js`, `traffic-view.js`). Brake lights and blinking indicators; arrows announce traffic from behind.
  - [x] Contacts (`js/game/contact.js`): running into the back of somebody at more than 30 km/h relative speed is a crash, slower is a bump; touching a flank pushes the car off and costs 10% of its speed.
  - [x] Race choice on the menu (`js/game/modes.js`), `?traffic=0..3` and `?seed=`, records per track and kind of race.
  - Tested: unit tests for behaviour, drawing order and contacts, and a browser run of the whole flow. **Not yet tried on a phone:** how dense the three levels feel, and whether the warnings and side contacts feel fair.
- [ ] **Part 6: UI, menus, settings.** HUD, main menu, settings (sensitivity, invert, re-calibrate, sound), first-run tutorial, best times in localStorage.
- [ ] **Part 7: Audio and haptics.** Web Audio synthesized engine sound (pitch follows speed), sound effects, music, mute, vibration where supported.
- [ ] **Part 8: Content and progression.** 3+ tracks, 2-3 cars with different stats, difficulty levels, ghost car of the best lap.
- [ ] **Part 9: PWA, performance, release.** Manifest, icons, service worker (offline, install), Wake Lock, fullscreen and orientation lock on Android, performance pass, real-device test matrix.

## Optional HTML5 extras (not yet decided)

Wake Lock (planned, essential), PWA install and offline (planned), synthesized Web Audio (planned), fullscreen and orientation lock on Android (planned), ghost laps, Gamepad API, Web Share for lap times, haptics (Android only). Online leaderboard and multiplayer are out of scope for now (they need a backend).

## Working rules

- Work step by step; commit when each step is finished (unless already committed as part of the step) so nothing is lost and it is easy to continue.
- Commit directly to `main`. Do not create extra branches without asking first and explaining why.
- Test on real devices; sensor behaviour differs between iOS and Android.
