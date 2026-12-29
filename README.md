# Vancouver · Living Atlas

**One city. Six ways to explore: orbit, walk, drive, boat, fly and Tesla.**

Vancouver Living Atlas is an interactive 3D Vancouver that runs in your browser. Wander the streets, drive a red roadster, cross the harbour by boat, or take off in a floatplane or helicopter. Explore Downtown, Stanley Park, English Bay, Kitsilano Beach and False Creek through Science World as daylight gives way to city lights and aurora.

**[Open the live demo →](https://vancouver-living-atlas-yita.web.app/)** · [Watch the film](#watch-vancouver-3d-city) · [Controls](#controls) · [Run locally](#run-locally) · [AI agent policy](AI_AGENT_POLICY.md)

**Built with GPT-6 Astra, TypeScript and Three.js.** Original procedural models sit on public geographic data, with real terrain relief, ten interface languages and desktop/touch controls. All five modes, including pilotable aircraft, are available in `main` and the live demo.

**Source-available with noncommercial and attribution conditions.** Commercial use and reuse outside the granted scope require written permission; AI agents have no special exemption. [License and existing rights](#license).

**Project specification (繁體中文):** [Completed work, architecture, asset pipeline, roadmap and testing](docs/PROJECT_SPECIFICATION.md). The [material-pipeline acceptance report](docs/visual-quality/material-pipeline/README.md) includes matched images, measured limits and editable Blender source validation.

**Robson / Burrard street pilot:** [Original before/after images, measured costs and limits](docs/visual-quality/robson-burrard-round1/RESULTS.md). This local pilot adds frontage details, material finishing and street activity. Fixed-camera corner FPS fell about 7–9% despite lower CPU cost; further city-wide rollout is deferred.

**AI development backlog (繁體中文):** [City-scale to street-scale requirements, asset dimensions/budgets, offline Blender handoff and future bus/SkyTrain interiors and boarding](docs/AI_AGENT_DEVELOPMENT_BACKLOG.md). Asset agents without WebGL can complete offline production; runtime integration and browser acceptance remain separate.

**October Blender delivery (繁體中文):** [Independent verification, adopted city consumers, rejected candidates, performance costs and next steps](docs/BLENDER_INTEGRATION_REPORT_2026_10.md). Nearby roof equipment, general traffic cars and a limited Ultra-only broadleaf-tree cohort use the new models. Historical staging decisions remain in that report; current SkyTrain passenger travel is documented below.

**Ride SkyTrain:** from **Orbit**, select **Walk** and place your character on the street near a station entrance. Walk through the entrance to a platform and wait for a train. Approach an open door and press **F** on desktop, or tap the on-screen interaction prompt on a phone or tablet. Use the same control to get off at an open door. Seven stations have explorable interiors, and you can walk between the Expo and Canada Line platforms at Waterfront. [Passenger controls, station scope and verification](docs/OPEN_WORLD_TRANSIT_INTEGRATION_2026_10.md#controls-and-continuity) · [Official references and reconstruction limits](docs/SKYTRAIN_OPEN_WORLD_STREET_ACCESS_2026_10.md).

**SkyTrain artwork and interiors.** All seven stations and both train types feature original Atlas artwork. [Photo references, station and cabin details, and the reusable campaign gallery](docs/SKYTRAIN_ATLAS_CAMPAIGNS.md)

**Station interiors, October 23:** Waterfront, Burrard, Granville, Stadium–Chinatown and Yaletown–Roundhouse now have separate mapped street entrances, enclosed stairs and escalators, fare boundaries, platform approaches and usable lifts. Close overhead views cut away ceilings for the walking character. [Photograph comparisons, final game captures and verification](docs/qa/station-interiors-20261023/final-acceptance.md) distinguish observed circulation from inferred dimensions.

<a id="explore-vancouver-in-30-seconds"></a>

## Watch Vancouver 3D City

https://github.com/user-attachments/assets/8892839c-6e26-437d-84ae-fad6fc2333b6

**58.8 seconds of the actual running application.** The film travels from the peninsula to Science World's **exterior** changing from day to night, a rotating aurora panorama, walking, the red roadster, boating, floatplane takeoff in cockpit and chase views, helicopter flight, and a speeding stop ending with the officer beside the car.

| README video | Resolution | Duration | Format | Size |
| --- | --- | --- | --- | --- |
| [Download Vancouver-3D-City-readme.mp4](docs/videos/2026-09-07/Vancouver-3D-City-readme.mp4?raw=true) | 1280 × 720 · 16:9 | 58.8 s · 30 fps | H.264 MP4 | **7.85 MB** |

The complete edit is retained at **90.48% less file size** than the 82.5 MB 1080p master, below GitHub's 10 MB free-plan video attachment limit. Real WebGL frames, English titles and captions; no generated video, unrelated footage, narration or music. [Film details, compression recipe and validation](docs/videos/2026-09-07/README.md).

Recorded September 6–7, 2026. The film's **“FLIGHT PREVIEW”** captions describe its pre-merge recording snapshot; those aircraft are now released. The latest mobile layout refinements postdate the recording. The [earlier September 5 film](docs/videos/2026-09-05/README.md) remains archived.

## Explore the city

| Experience | In the live demo |
| --- | --- |
| **A city with real relief** | Downtown slopes, Stanley Park's higher ground, the Seawall, lakes, beaches and four major bridges. **16 viewpoints**, map labels and an automatic city tour help you find your way. |
| **Stanley Park** | Choose Prospect Point for the bluff above the navigation light and Lions Gate Bridge, or Brockton Point for the red-and-white lighthouse with a walk-through seawall arch. Beaver Lake and Siwash Rock have their own map views. The eastern playing fields include the oval track and two cricket grounds. [See the two points before and after](docs/images/stanley-park-coast.jpg). |
| **Landmarks, outside and inside** | Science World, Canada Place, Waterfront Station, BC Place, Harbour Centre, Marine Building, Convention Centre West and Vancouver House. At Central Library, choose **Walk in from the plaza** and follow the glass promenade into Level 2. Face the lift and tap its button or press **F** to visit the lower meeting level and Levels 2–9, including the rooftop garden. [View the route from the plaza to the roof](docs/images/central-library-interior.jpg). Walk into the other three public interiors, follow Waterfront's SeaBus connection, or inspect a close overhead cutaway. |
| **Walk, drive and boat** | Choose your own starting point. Zoom between first-person, character, chase and cabin views, with a local minimap that follows position and heading. Boats have momentum, shoreline contact and a calmer feel on lakes than in the bay. |
| **Floatplane and helicopter** | Two different flight models, original cockpits, water/road launches, landing feedback and a sightseeing cruise around Downtown and Stanley Park. Leave the aircraft cruising while exploring the map, then return to it. |
| **Streets and beaches** | Improved road surfaces, markings, building façades and Stanley Park paths; continuous Lions Gate railings; beach logs, volleyball nets and Kitsilano basketball courts. |
| **A moving city** | Cars and Vancouver-style buses, electric SkyTrains, a fictional steam train with white chimney steam, harbour aircraft, cruise ships and moving boats. Private boats remain moored. |
| **Day, night and sky** | Flowing time, city lights, a moving sun and moon, lunar phases, stars, aurora and meteors—with manual controls. |
| **Phone and tablet controls** | A continuous thumbstick, touch look/zoom, optional map/settings panels and a hide-interface button. Flying keeps the power lever at lower right with Auto cruise directly above it. |

**Try an interior:** open **Layers** and choose the Science World, Canada Place or Waterfront Station entrance. Walk through the doors; follow the station's SeaBus signs through the glazed SkyWalk to its boarding lounge. Close overhead views reveal floors and furnishings. These are representative public spaces, not complete surveyed interiors; boarding SeaBus is not implemented. [Interior scope and references](docs/interiors.md).

**Try the roadster:** Drive starts with an original red convertible and a left-hand-drive cockpit. The original Classic car remains selectable without relocating. The roadster can exceed 200 km/h; sustaining more than 100 km/h in Downtown for five seconds triggers a scripted police stop and safety reminder. [Vehicle design and references](docs/vehicles/red-roadster.md).

**Rocket launch game:** Choose **Rocket**, select Scout (small), Atlas (heavy), or Titan (super-heavy), then place it anywhere on the city. Watch it assemble, assess the foundation, and launch with autopilot or manual controls. Ocean/river placements sink; lake beds and rooftops can fail. Nearby heat and pressure can scorch trees, damage buildings and throw street objects. After crossing 100 km, observe Earth, Sun and Moon. Choose **Return to Earth** (Enter) for the [two-stage tower recovery](docs/ROCKET_LAUNCH_GAME.md#返回地球與工地修復), or **City view** (Esc) for immediate control. Repair crews rebuild damaged structures and replant trees while you explore. Titan fires its core and four side boosters together; the side boosters separate before the core. First/third person and touch controls are included. The rocket game is integrated into `main`; main pushes run the existing validation and Firebase Hosting workflow. [Main integration checks](docs/rocket-launch-game/MAIN_INTEGRATION.md). [Design, references and limitations](docs/ROCKET_LAUNCH_GAME.md).

**Mission broadcast** — Select any rocket and choose **Mission broadcast · Launch from English Bay** before placing it. Launch when assembly finishes. The director follows pad release, ascent, separation, boostback, tower capture, satellite deployment and the ship’s return. Titan’s four outboard boosters land on separate pads. Use **0** for automatic camera cuts, **1** for tracking, **2** for onboard and **3** for wide. Drag and zoom even on return. **H** toggles clean footage and **B** switches back to gameplay. [Filming guide and simulation limits](docs/ROCKET_LAUNCH_GAME.md#任務轉播).

Titan now distinguishes road slope from foundation strength and applies progressive damage from actual city contacts. Collapsed surfaces retain collision, while the HUD identifies the struck part, obstacle and structural damage. [Current collision behavior, accident feedback and acceptance results](docs/rocket-launch-game/FOUNDATION_CONTACT_FEEDBACK.md) include 2,080 passing tests and 12 complete city-to-space missions across three graphics settings.

**Tesla:** A separate reference-based 2026 Roadster Rocket has unlimited game flight, a jet-assisted **Vortex Jump**, automatic swept transitions from streets to building walls and adjoining roofs, and automatic hold when stopped on a wall or roof. Wall Grip is enabled by default; Free Drive disables wall attachment. Its chase camera stays upright while the cockpit follows the car. Desktop and touch controls include Low / Medium / High / Auto car detail. [Controls, references and validation](docs/TESLA_ROADSTER_2026_10.md).

**Try the sky:** choose Science World for a medium exterior view, disable the interior cutaway in Layers if needed, then change the time. Return to a city panorama for the aurora. Time and sky controls work independently of vehicle movement.

## Fly above Vancouver

Choose **Fly**, then place an aircraft on a suitable launch surface. The marker shows the aircraft type and a check/cross before launch; zoom in to place more precisely.

- **Floatplane:** launch on open water, accelerate with throttle, then pitch up to take off. Forward airspeed matters; it cannot hover. Water landings and beach contact have different drag and impact responses.
- **Helicopter:** launch on a clear road, raise collective to lift off, or use hover to hold position. Lower collective or use the desktop descent control to descend. Helicopters cannot land on water.
- **Three camera views:** cockpit, unobstructed first person and chase, connected by zoom. Auto cruise leaves the camera free to look around.
- **Auto cruise** joins a circuit around Downtown and Stanley Park. Zoom out to explore the map while the aircraft continues flying; a separate **Return to aircraft** button brings you back even after panning. Starting another vehicle or flight replaces the previous aircraft.
- **Landing and collision feedback:** harder touchdowns shake the camera more. Invalid landings or impacts with buildings/bridges trigger fire and smoke, return to a local overview after eight simulation seconds, and clear the effect after twenty.

On desktop, the flight information card stays closed until you open **Flight options** in the right toolbar. **Auto cruise** sits directly above the left power lever, with its active state and **C** shortcut visible.

Desktop controls display their keyboard shortcuts; **R / F** and **WASD** keep working after adjusting the power slider. Mobile pilots use the left stick and a separate throttle/collective lever, with tap/hold +/− controls.

This is assisted sightseeing flight with approximate physics. [Development plan, controls, validation and known limits](docs/flight-development.md).

## Controls

| Mode | Desktop | Phone / tablet |
| --- | --- | --- |
| **Orbit** | Drag to rotate; right-drag to pan; scroll or **+ / −** to zoom. | Drag to orbit; pinch to zoom. |
| **Walk** | **W / S** forward/back, **A / D** strafe, **Shift** faster. Drag or use **← / →** to turn while moving. Press **L** on the street for continuous mouse look, then **Esc** to release the cursor. | Left stick moves and strafes. Drag with a second finger to turn while moving. |
| **SkyTrain / bus** | When the nearby vehicle is stopped and its doors are open, press **F** at the interaction prompt to board or get off. | Tap the interaction prompt to board or get off. |
| **Drive** | **W / S** throttle/reverse, **A / D** steer, **Space** brake. | Left stick controls throttle/reverse and steering. |
| **Boat** | **W / S** throttle/reverse, **A / D** rudder, **Space** neutral. | Left stick controls propulsion and steering. |
| **Fly** | **W / S** nose down/up, **A / D** bank, **Q / E** yaw, **R / F** power, **C** cruise; helicopter **H** hover, **X** descend. | Flight stick; lower-right throttle/collective lever with +/− buttons and Auto cruise above it. Camera and other flight settings open from the toolbar. |
| **Rocket** | **W/S**, **A/D** tilt; **R/F** throttle; **Space** launch, **M** auto/manual, **C** camera, **X** shut down engines, **Esc** back to city. | Flight stick, independent throttle, guidance/camera/abort buttons. |
| **Tesla** | **W/S**, **A/D** drive/steer; hold **Space** to jump/climb, **V** Vortex Jump, **Q** descend, **Shift** boost, **B** brake, **E** Wall Grip / Free Drive, optional **P** manual park, **C** camera, **R** recover. Climbing joins a supported roof automatically; stopping on a wall or roof holds automatically. | Left stick plus independent thrust, boost, brake, wall mode, manual park, camera and Vortex Jump buttons; quality and recovery in Tesla options. |

**Choose a starting point.** Use Orbit to explore the city from above. Select Walk, Drive or Boat, then click a suitable place—or drag its icon onto the map. Zoom in for precision. Roads snap to valid driving positions; boats need room clear of shores and docks. On mobile, tap a valid location to start; placement keeps only the Cancel control over the map.

**Change your view.** Scroll, pinch or use **+ / −** while travelling. Walk zooms between first person and an animated character; Drive and Boat zoom into their interiors, with an unobstructed first-person option. Vehicle and cabin selectors are in the camera panel, or **Travel options** on mobile.

**Choose your character.** In Walk, select **Male** or **Female** in the walking controls, or **Travel options** on mobile. Switching keeps your location, view and current walking or seated pose; the selection stays with you when changing travel modes.

**Look around and return.** Zoom beyond a ground/water travel view to a local aerial map. Rotate, then zoom back in to resume the same mode and position. Panning to another coordinate cancels that return. Walk ↔ Drive switches in place; boat/land transitions require a suitable new start. Aircraft use the separate persistent **Return to aircraft** action described above.

**Find yourself.** The local minimap follows your actual position with a heading arrow, nearby roads, shores, building footprints and a distance scale. Its zoom is independent of the 3D camera. Capture exports the rendered view as a PNG.

## Designed for phone and tablet

Move with the **lower-left thumbstick** while dragging the scenery to look and pinching to zoom. Placement leaves only Cancel over the map so the launch location stays visible.

- Open the minimap and travel/flight settings when needed. The large flight information card is absent from the default touch view; camera selection, new flight, helicopter hover and help live in the optional settings panel.
- In flight, the **lower-right power lever** has +/− buttons and an independent **Auto cruise** toggle immediately above it. There is no separate mobile Q/E arrow row; the flight stick handles turning.
- **Hide interface** clears auxiliary panels while keeping the mode selector, joystick, player/vehicle and essential flight power/cruise controls. The GitHub source link is the first entry in **Information**.

Portrait, landscape and tablet layouts have been checked in the browser. The compatible renderer addresses the mobile black-canvas issue, with successful user phone feedback; viewport checks alone are not a physical-device performance guarantee.

## Time, sky and languages

**City sounds:** open **Layers → City sounds** to enable original procedural
footsteps, coastal waves, birds, harbour ambience and nearby SkyTrain sound.
Sound is off by default and starts only after your click or tap. Volume is
independent of vehicle impact sound; entering interiors fades outdoor ambience,
and background tabs suspend the soundscape. These are illustrative synthesized
sounds, not live audio or recordings. [Controls, limits and validation](docs/CITY_SOUNDSCAPE_2026_10.md).

The **Time** button controls the scene clock. Time flows at **300× by default**: a full day takes 4 minutes 48 seconds. Adjust the speed, set a time directly, freeze it, or hide the toolbar's numeric time. Movement and traffic retain their normal speed; the clock pauses while the tab is hidden.

Under **Time → Sky effects**, toggle the sun, moon, stars, aurora and meteors; adjust star density, aurora strength/density and meteor frequency. There are eight lunar phases plus an eclipse preview. The first simulated night after a page load starts with a half moon and aurora; later nights have a one-in-three aurora chance. These cycles are illustrative, not astronomical predictions or live forecasts. [Sky implementation and visual checks](docs/visual-quality/sky-effects-final/README.md).

**Time → Weather atmosphere** selects clear or coastal overcast lighting, with a
coordinated sky, facade glass, fog and environment palette. These are authored
scene conditions, not live weather. Shared building/street finishes and editable
Blender modules are documented in the [material inventory and asset workflow](docs/MATERIAL_PIPELINE.md).

**Ten languages:** English (first-visit default), Français, Español, 中文（繁體）, 中文（简体）, Deutsch, 日本語, 한국어, Українська and Русский. Changing language updates controls and map labels without resetting the scene; the browser remembers the selection.

## Rendering and startup

Choose quality under **Layers → Visual quality**:

| Setting | Intended experience |
| --- | --- |
| **Auto** | Default. New views start at Balanced. Only sustained headroom in the complete city can restore resolution in steps and enable High detail. |
| **Balanced** | Reduced decoration and rendering cost; the default geometry profile on mobile. |
| **High detail** | Nearby façade and tree detail on supported devices. |
| **Ultra detail** | Richer nearby landmarks, trees and façades, with higher resolution on supported renderers. |

Auto holds ordinary quality changes during camera gestures, with a fallback for sustained severe overload. It can reuse a verified setting when you revisit a view. The browser keeps up to 48 coarse scene profiles locally for seven days, grouped by screen size, view, travel mode, time of day and visible layers. Manual settings bypass these hints.

Phones and tablets also use a **compatible rendering path** that avoids the HDR post-processing chain and caps physical rendering resolution. Desktop can force it with `?graphics=compatible`. [Mobile rendering changes and validation](docs/visual-quality/mobile-compatible/README.md).

### Continuous district streaming

Nearby 600 m tiles now stream together as you move. The first layer of textures can appear while the original images are downloading. The city builds roads, collision surfaces and SkyTrain stations in smaller batches to keep the camera responsive. [How it works and how to test frame gaps](docs/performance/continuous-district-streaming.md)

### December 2026 startup update

You can now rotate, pan and zoom the panorama while the rest of Vancouver loads. In our desktop cold-start test, the median wait for the first camera response dropped by **92%**.

| Time from opening the page | Before | December 14 release | Time saved |
| --- | ---: | ---: | ---: |
| First camera response to a drag | 22.694 s | **1.826 s** | 20.868 s (92%) |
| Full city interface appears | 22.597 s | **18.261 s** | 4.336 s (19.2%) |

- **The standard interface opens with the panorama.** Pick a viewpoint, use the minimap, adjust the clock or choose a travel mode while the city streams. The selected district gets priority. Choose a travel mode to see a suggested starting point alongside the placement controls.
- **Panorama first.** Pan or zoom toward the coast to stream local terrain, landmarks and trees alongside streets in 600 m tiles. If you switch destinations, the new area takes priority and the browser cancels obsolete tile requests.
- **Your destination takes priority.** Once you can move the camera, the browser starts preloading four tiles shared by five travel shortcuts. Pick **Waterfront** and its tile moves to the front of the queue. Select **Drive** and the driving controls start loading while you choose a starting point.
- **Smoother handoff.** The browser uploads geometry to the GPU in batches and prepares the shaders for building cutaways before switching to the full scene.

In a separate test on Firebase, [the handoff fix](https://github.com/YiTaChen/vancouver-living-atlas/pull/58) reduced the longest frame gap during the switch to the full city and loading of the seven SkyTrain stations from **1.760 s to 0.652 s** (63%).

<details>
<summary>Test conditions and individual timings</summary>

We ran five pairs of cold starts on the same Mac, alternating which version ran first. The [previous build](https://github.com/YiTaChen/vancouver-living-atlas/tree/8034ca5980417e43a2820e53f68775c2d00771eb) and the [December 14 build](https://github.com/YiTaChen/vancouver-living-atlas/tree/642551d84e8d4d53233375f37127ac171d784887) were production builds served locally. We tested in Chrome 158 at 1280 × 800 with the browser cache disabled, a 20 Mbps download limit and 35 ms of simulated latency. The summary compares medians. Times below are in seconds.

| Run | Camera before | Camera after | Interface before | Interface after |
| --- | ---: | ---: | ---: | ---: |
| 1 | 23.012 | 1.842 | 22.906 | 18.558 |
| 2 | 22.694 | 1.839 | 22.610 | 18.632 |
| 3 | 21.838 | 1.826 | 21.746 | 18.166 |
| 4 | 22.701 | 1.813 | 22.597 | 18.236 |
| 5 | 22.428 | 1.813 | 22.314 | 18.261 |

We dragged the map as soon as the canvas could receive input and recorded the first change to the camera transform submitted to WebGL. In the previous build, the loading screen blocked the first drag until the main controls appeared. Nearby details and station interiors can continue loading afterward.

We tested each Firebase deployment once with a cold cache under the same network limits. After 21 seconds of camera movement, we measured the longest interval between animation frames through the loading of all seven stations. Results vary by device and connection.

</details>

[Startup implementation](https://github.com/YiTaChen/vancouver-living-atlas/pull/57) · [Feature loading order (繁體中文)](docs/performance/feature-dependencies.md) · [Earlier startup measurements](docs/performance/progressive-startup.md) · [Experiment log](docs/performance/experiment-decisions.md) · [Rendering budgets](docs/visual-quality/README.md)

## Built from geography, with original models

**Local performance investigation:** an explicitly instrumented QA build can
separate data header wait, body read/decode and JSON parsing, and export bounded
runtime frame/subsystem timing with optional browser trace and GPU query evidence.
Normal production builds exclude the runtime recorder. The regional terrain
initialization now reuses colour objects while preserving exact geometry and
colour output. [Reproduction and measurement limits](docs/performance/startup-soundscape-20261022.md)
· [Long-frame diagnostics](docs/performance/runtime-diagnostics.md).

- About **7,800 building polygon parts**, derived from City of Vancouver geometry and reconciled OpenStreetMap heights. Parts are not a count of unique buildings.
- A **257 × 273 terrain grid**, roughly 20 m spacing, interpolated from public contours; Stanley Park reaches about 76 m.
- **36,041 rendered trees**, combining public street-tree positions and original forest infill, with distance-based canopy detail.
- Original procedural landmarks, interiors, bridges, façades, vehicles and environmental effects. No Unreal Engine or finished third-party city model is used; reference photographs are not bundled as city textures.

Source dates differ: core terrain/shoreline data date to 2002 and measured buildings to 2009, supplemented by OSM. Façades, interiors, bridge elevations and vehicle behavior are approximations. Rail and harbour routes are demonstration paths; the steam service is fictional, and traffic is not live. This is a geographic visualization, not a photographic reconstruction or certified digital twin. [Data provenance](DATA_SOURCES.md) · [Harbour references](docs/HARBOUR_SOURCES.md).

## Run locally

Requires **Node.js 22.23.4+ (22.x) or 24.22.1+ (24.x)**, npm and a browser with **WebGL 2**. The app serves its own geographic assets; no map API key is required.

`npm ci` enforces the supported Node engines. Development, build, preview, typechecking and test commands also check the Node binary actually executing them, including when npm lifecycle hooks are disabled with `ignore-scripts`; unsupported majors (including Node 26) are rejected even with installed dependencies. Use `nvm use` to select the patched Node 24 release in `.nvmrc`. Vendor security fixes can be backported without changing the reported Brotli library version, so the guard checks supported Node releases rather than Brotli version labels.

```sh
git clone https://github.com/YiTaChen/vancouver-living-atlas.git
cd vancouver-living-atlas
npm ci
npm run dev
```

Open the URL printed in the terminal. All five exploration modes are available from `main`.

```sh
npm run check           # TypeScript
npm test                # Geometry, navigation, simulation and lifecycle checks
npm run build:firebase  # Static production build, asset/locale verification and generated CSP
```

**Stack:** TypeScript, React, Three.js and vinext/Vite. Local development and the separate `npm run build` / `npm start` production preview run on the guarded Node runtime and bind to `127.0.0.1`. The unused Cloudflare/Wrangler/Miniflare preview stack was removed because its bundled native Brotli decoder had no confirmed CVE-2026-111497 fix; this app uses no D1/R2 bindings. The Firebase static export and Hosting deployment remain the same.

| Area | Source |
| --- | --- |
| Interface, responsive layout and controls | [`app/`](app/) · [`components/`](components/) |
| Rendering, geometry, travel and flight simulation | [`lib/city/`](lib/city/) |
| Ten interface locales | [`lib/i18n/`](lib/i18n/) |
| Geographic assets and source preparation | [`public/data/`](public/data/) · [`tools/README.md`](tools/README.md) |
| Simulation and regression checks | [`tests/`](tests/) |
| Showcase compression and media checks | [`tools/encode-city-readme-video.py`](tools/encode-city-readme-video.py) · [film records](docs/videos/2026-09-07/README.md) |

### Firebase Hosting

`npm run build:firebase` exports `dist/client` with geographic assets, textures and local fonts. Its verifier checks the English initial page, ten-language support, key assets and emitted landmark worker. Hosting is static; no Cloud Functions are required. The build also generates `firebase.generated.json` with a Content Security Policy that allows only the exact inline hydration scripts in the verified HTML. Always deploy this generated configuration with its matching build; rebuild after changing code.

For an authorized deployment to **your own** Firebase project, build first, authenticate with the Firebase CLI, then run:

```sh
firebase deploy --only hosting --config firebase.generated.json --project YOUR_FIREBASE_PROJECT_ID
```

The checked-in `.firebaserc` names the owner's project; use an explicit project ID for your own permitted copy. Building locally does not deploy.

## Development and evidence

This project is developed with GPT-6 Astra through a manager loop: **implement → independent review → inspect the running browser → correct → validate → commit**. The public history and records document both successful changes and rejected experiments.

[Development record](docs/PROGRESS.md) · [Ten-stage city upgrade](docs/visual-quality/UPGRADE_TASKS.md) · [Interior checks](docs/interiors.md) · [Startup experiment log](docs/performance/experiment-decisions.md) · [Flight development and validation](docs/flight-development.md)

Reports are dated snapshots with their own test counts, hardware and release state. Desktop/mobile viewport checks are recorded separately from physical-device feedback.

## License

Original material uses the **Vancouver Living Atlas Noncommercial Research and Attribution License 1.0**. This is source-available, not OSI-approved open source. [Full terms](LICENSE).

- **Permitted:** noncommercial academic research, teaching, personal learning and attributed hobby demonstrations.
- **Requires written permission:** commercial products/services, client work, monetization and commercial repackaging. Attribution alone does not authorize commercial use.
- **Credit required:** clearly identify **Vancouver Living Atlas by YiTaChen** and link to [this repository](https://github.com/YiTaChen/vancouver-living-atlas). Preserve the license, identify modifications, and place credit prominently in repositories, demo interfaces, publications and media as specified in LICENSE.
- **No plagiarism or uncredited copies:** do not claim the original material as your own, hide its source or redistribute outside the license conditions.
- **AI agents:** the same limits apply to automated extraction, copying, adaptation and redistribution. An agent cannot authorize itself or erase provenance by rewriting the material. AI-assisted work already permitted by this license remains permitted. [AI agent policy](AI_AGENT_POLICY.md) · [LICENSE section 9](LICENSE).

**中文摘要：** 允許非商用學術研究、教學與個人學習；商用須事先取得書面許可。個人引用、改作或展示亦須明顯註明本 repo 與作者出處。AI agent 不得在沒有合法授權的情況下挪用、散布內容或移除出處；合法研究中的 AI 輔助仍須遵守完整英文 LICENSE。

**Earlier MIT releases retain their grants.** The September 6 license change cannot revoke permissions for material released through [`e380869`](https://github.com/YiTaChen/vancouver-living-atlas/tree/e380869). The [historical MIT notice](docs/licensing/MIT-before-2026-09-06.txt) applies to those releases, not as an alternative license for later additions.

Third-party data, software and fonts retain their own terms, including **Open Government Licence – Vancouver** and **ODbL 1.0**; these are not relicensed by the project's custom terms. See [data attribution](DATA_SOURCES.md). Contact YiTaChen through this repository for permission requests.
