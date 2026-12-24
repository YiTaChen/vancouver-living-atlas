# Winter in Vancouver Living Atlas

Use **Layers** in the right toolbar. Snow and Christmas are independent, including during early exploration. First visits to this branch start with both enabled. The two sliders each accept 0–100. Set snowfall to zero to keep existing snow and tracks. Setting cover to zero or turning snow off clears the tracks. Preferences persist locally. A URL overrides only the specified preferences for that visit.

| Scene | Append to the site URL |
| --- | --- |
| Snow | `?snow=1&christmas=0&snowfall=60&accumulation=78` |
| Christmas in snow | `?snow=1&christmas=1&snowfall=60&accumulation=78` |
| Christmas without snow | `?snow=0&christmas=1` |
| After the storm | `?snow=1&christmas=0&snowfall=0&accumulation=90` |
| Gallery at night | `?christmas=1&snow=1&plaza=night` |
| Gallery in daylight | `?christmas=1&snow=1&plaza=day` |
| Arrive on foot | `?christmas=1&snow=1&plaza=walk` |
| Harbour market | `?christmas=1&snow=1&plaza=market` |
| Original | `?snow=0&christmas=0` |

## Where to look

* Start walking in Gastown or driving on Robson Street. Pull the camera back to see alternating footprints and paired tyre treads. Try the same trip with traffic on and off.
* After the city has loaded, use the four Christmas shortcuts in Layers in Orbit mode. The Gallery walk shortcut puts you on foot facing the tree. These controls keep your clock setting. The optional plaza links above choose a paused clock and the orbit links open a clear view. The eye button restores the controls. For the lights and their glow on the plaza, choose After dark and pause time.
* Two large trees anchor the Art Gallery and Jack Poole Plaza. Six smaller displays appear within 750 m in Robson, Victory Square, English Bay, Granville Island, Yaletown and Stanley Park. The installations are artistic placements for the atlas.
* Wreaths are attached to intact lamp poles within 128 m, capped at 20. Light spans follow paired poles in six pedestrian areas. The wire stag loads within 175 m of its waterfront site. The driver and walker share the displays' obstacle footprints.

## Visual references

The gallery draws on the [Vancouver tree lighting](https://www.treelightingvancouver.com/) and views of the north square from [Georgia Street](https://ameblo.jp/richardhuang/entry-12644872564.html), [the event stage](https://www.nsnews.com/in-the-community/the-largest-christmas-tree-in-vancouver-will-be-lit-during-virtual-ceremony-3149150), [the hotel side](https://aubergevancouver.com/blog/merry-bright-in-vancouver/) and [beside the tree](https://lifevancouver.jp/event/vancouver-christmastree-lighting-celebration2023). The tree has 100,000 coloured lights, snowflake frames and a hollow star. The portico, lions, copper dome, café chairs and paving anchor the sightline from the pavement.

The compact harbour lane takes inspiration from the [Vancouver Christmas Market](https://www.vancouverisawesome.com/events-and-entertainment/vancouver-christmas-market-2022-5913582). Side lighting and shop windows draw on [Toronto](https://torontolife.com/food/twelve-of-torontos-festive-holiday-food-and-drink-events-ranked/), [Montréal](https://www.mtlblog.com/montreal/montreals-3-christmas-markets-are-officially-coming-back-heres-whats-new-exclusive) and [Québec City](https://www.quebec-cite.com/fr/quoi-faire-quebec/evenements/marche-de-noel-allemand). All model geometry, printed textures and lighting are authored for the atlas. The displays combine references from multiple years. They are illustrative and provide no event schedules or surveyed booth positions.

## Implementation and verification

The opening overview, streamed districts, early navigation and live renderer share the same seasonal state. Snow uses world coordinates, orientation and a seeded powder texture. Cover is a visual percentage, with no change to ground heights, tyre friction or the city navigation mesh. The high-altitude space renderer and dedicated cabin exhibits retain their own scenes. Underground and sheltered views suppress precipitation. Returning to the city preserves weather.

One bounded point cloud draws the snowfall. A single 2,048-quad ring stores recent prints and ribbons, including a sample of nearby traffic. Fresh snowfall gradually fills them in. Full buffers overwrite the oldest segments. There is no second set of city assets. New seasonal settings update in place.

The gallery is requested inside 280 m, with close details inside 180 m and visitors inside 115 m. The market loads inside 175 m with visitors inside 95 m. Both displays build in stages. The detailed gallery replaces the measured courthouse visually and leaves the underlying GIS available. One set of fine branches and lights moves between the other seven displays when you approach within 135 m.

The gallery and harbour sculpture use original Blender curves and meshes. To rebuild its packed paths and save an editable file, run the following from the repository root with Blender 4.5.

```sh
blender --background --factory-startup --python tools/season/gallery.py -- /tmp/Vancouver-Art-Gallery.blend
blender --background --factory-startup --python tools/season/stag.py -- /tmp/Harbour-Stag.blend
```

Use the Node version in the repository workflow and install dependencies with `npm ci`. Rebuild the startup packets when changing the overview water tags. The production build performs this step automatically.

```sh
npm run check
node --test tests/season*.test.mjs tests/snow*.test.mjs tests/christmas.test.mjs tests/gallery*.test.mjs
npm run build:firebase
python3 -m http.server 5190 --bind 127.0.0.1 --directory dist/client
```

For browser verification, try an early departure before the full city takes over. Walk and drive on a slope, switch between travel modes and return to orbit. Check clear and overcast skies, midday and after dark, each layer combination, both slider endpoints, reloading a shared URL and the built-in PNG capture. Verify the sculpture bundle is absent from the initial network requests and appears on approaching the harbour.
