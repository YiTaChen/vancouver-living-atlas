# Winter in Vancouver Living Atlas

Use **Layers** in the right toolbar. Snow and Christmas are independent, including during early exploration. First visits to this branch start with both enabled. The two sliders each accept 0–100. Set snowfall to zero to keep existing snow and tracks. Setting cover to zero or turning snow off clears the tracks. Preferences persist locally. A URL overrides only the specified preferences for that visit.

| Scene | Append to the site URL |
| --- | --- |
| Snow | `?snow=1&christmas=0&snowfall=60&accumulation=78` |
| Christmas in snow | `?snow=1&christmas=1&snowfall=60&accumulation=78` |
| Christmas without snow | `?snow=0&christmas=1` |
| After the storm | `?snow=1&christmas=0&snowfall=0&accumulation=90` |
| Follow a sleigh delivery at night | `?christmas=1&snow=1&snowfall=32&accumulation=85&santa=1` |
| Gallery at night | `?christmas=1&snow=1&plaza=night` |
| Gallery in daylight | `?christmas=1&snow=1&plaza=day` |
| Arrive on foot | `?christmas=1&snow=1&plaza=walk` |
| Illuminated harbour stag | `?christmas=1&snow=1&plaza=stag` |
| Harbour market | `?christmas=1&snow=1&plaza=market` |
| Gastown on foot | `?christmas=1&snow=1&street=gastown&trip=walk` |
| Drive along Robson | `?christmas=1&snow=1&street=robson&trip=drive` |
| Granville Island after dark | `?christmas=1&snow=0&street=island&trip=walk` |
| Original | `?snow=0&christmas=0` |

A successful holiday shortcut updates the address with the chosen starting point and weather. Reopening it starts the trip again. The link does not save your progress or start music. You can return to Orbit and reopen Layers to find your last street still selected.

## Where to look

* Start walking in Gastown or driving on Robson Street. Pull the camera back to see alternating footprints and paired tyre treads. Try the same trip with traffic on and off.
* After the city has loaded, use the four Christmas shortcuts in Layers in Orbit mode. The Gallery walk shortcut puts you on foot facing the tree. These controls keep your clock setting. The optional plaza links above choose a paused clock and the orbit links open a clear view. The eye button restores the controls. For the lights and their glow on the plaza, choose After dark and pause time.
* Two large trees anchor the Art Gallery and Jack Poole Plaza. Six smaller displays appear within 750 m in Robson, Victory Square, English Bay, Granville Island, Yaletown and Stanley Park. The installations are artistic placements for the atlas.
* In Orbit, open **Layers → Christmas streets**, choose a neighbourhood and press **Walk** or **Drive**. These take you to a starting point. Steering, camera controls, traffic and navigation remain active. Interactive visits keep the current clock. Street links select a paused evening at 22:00 and leave the HUD visible.

## Christmas music

With Christmas decorations enabled, go to **Layers → Christmas music**. Play starts the selected instrumental at 35% volume by default. Skip chooses the other track and the two alternate when left playing. Playback is independent of the city ambience and snow. The player is silent on page load, including direct links. Only the selected recording is requested when playback begins. The same stream follows you into the full city and between travel modes. The player pauses while the page is hidden. Switching off Christmas pauses music until Play is pressed again.

Both pieces are AI-generated instrumentals made with OpenAI Sound. See the [music source and rights review](WINTER_MUSIC.md) for playback assets and their checksums.

## Santa’s sleigh

After the full city opens, leave Christmas enabled and look up from the street. The sleigh can appear with or without snow, even with a paused sun clock. The first visit is scheduled 13–35 active seconds after the roof index is ready. Trips have 76–171 seconds of quiet time between them. Some pass overhead and some visit one or two buildings. These are local, randomized events, so you may miss a visit behind the skyline. They never steer the player or move the camera on their own.

In **Orbit → Layers → Follow Santa’s sleigh**, start an immediate visit and ride alongside the team until the first takeoff. Drag, zoom, press Escape or start another trip to leave the tracking camera. A new visit chooses another route. The direct link above starts at 22:00 and hides the controls. Use the eye button to restore them. Keep buildings enabled to see a landing. With buildings off, Santa flies through without dropping parcels.

The optional module builds a roof index in small slices after the full scene loads. It rejects gables, small roofs, courtyards, rooftop equipment and taller obstructions. Flight arcs use the height of buildings and bridge volumes along the approach. The runner lights and hoof shadows meet the supporting surface. An animated parcel transfers from Santa’s mitten to the roof. Up to eight deliveries stay visible locally until replaced, the Christmas layer is disabled or the session ends. Removing the supporting building hides its gift.

## Along the street

The city uses its existing geographic extent. The source road network reaches from Stanley Park across the downtown peninsula and includes portions of Kitsilano and the south shore of False Creek. The seasonal layer does not extend the underlying map. The boundaries, displays and palettes are art direction for the atlas, combining references from different dates.

| Street link | Area | Details to look for |
| --- | --- | --- |
| `gastown` | Water Street | Brass clockwork and steam, nine-globe lamps, amber tree lights and red ribbons |
| `robson` | Robson near Bute | Champagne light, illuminated leaf outlines, blue and green baubles and winter displays |
| `yaletown` | Mainland Street | Candy-coloured wraps, storefront garlands and wreaths |
| `granville` | Granville Street | Rose and golden stars in the theatre district |
| `chinatown` | East Pender | Red silk lanterns, tassels, warm gold lights |
| `davie`, `denman` | West End | Violet branch lights and cooler stars |
| `harbour` | Coal Harbour | Cool stars and winter whites. View Canada Place from the water for the red and green sail projections |
| `island` | Johnston Street | Bronze arches, wire spheres and a canopy interrupted at the crossing and bridge piers |
| `kits` | West 4th Avenue | Fir wreaths and red, green and warm white tree lights |
| `village` | Olympic Village | Blue and white waterfront lights |
| `georgia` | West Georgia | Warm commercial lighting near the Art Gallery |

The opening districts have a small fallback set of lamp wreaths and spans. The complete street layer loads after the navigation surface is available when the camera comes below 190 m. Its close details are active within 56 m of ground. A 72 m grid indexes existing street segments. Addresses share their retail corridor's intensity and fade into side streets. A small texture around the camera stores coloured light and surface height. The same light reaches walls and snow without adding a separate light source per bulb.

The full scene draws up to 24 decorated lamps, 44 lit trees, 9 shopfront sections and 11 shoppers nearby in Balanced. High and Ultra allow up to 72 trees, 14 storefronts and 17 shoppers. The clock casing, shoppers and island arches load as separate modules. Switching off Christmas releases the added objects and restores the original tree canopies. The harbour stag loads within 175 m of its waterfront site.

## Visual references

The gallery draws on the [Vancouver tree lighting](https://www.treelightingvancouver.com/) and views of the north square from [Georgia Street](https://ameblo.jp/richardhuang/entry-12644872564.html), [the event stage](https://www.nsnews.com/in-the-community/the-largest-christmas-tree-in-vancouver-will-be-lit-during-virtual-ceremony-3149150), [the hotel side](https://aubergevancouver.com/blog/merry-bright-in-vancouver/) and [beside the tree](https://lifevancouver.jp/event/vancouver-christmastree-lighting-celebration2023). The tree has 100,000 coloured lights, snowflake frames and a hollow star. The portico, lions, copper dome, café chairs and paving anchor the sightline from the pavement.

The compact harbour lane takes inspiration from the [Vancouver Christmas Market](https://www.vancouverisawesome.com/events-and-entertainment/vancouver-christmas-market-2022-5913582). Side lighting and shop windows draw on [Toronto](https://torontolife.com/food/twelve-of-torontos-festive-holiday-food-and-drink-events-ranked/), [Montréal](https://www.mtlblog.com/montreal/montreals-3-christmas-markets-are-officially-coming-back-heres-whats-new-exclusive) and [Québec City](https://www.quebec-cite.com/fr/quoi-faire-quebec/evenements/marche-de-noel-allemand). All model geometry, printed textures and lighting are authored for the atlas. The displays combine references from multiple years. They are illustrative and provide no event schedules or surveyed booth positions.

The Water Street design compares the [Gastown business district holiday programming](https://gastown.org/holidays/) with the [clock and street lamps](https://matadornetwork.com/destinations/north-america/canada/vancouver/neighborhoods/) and [a second street-level view](https://kr.trip.com/moments/detail/vancouver-354-11713755/). Compare the [Robson Street Business Association winter lights](https://robsonstreet.ca/2020/11/six-tips-to-shop-the-season-on-robson/) with [Robson at night from the sidewalk](https://note.com/sayakaaoyama/n/n8445de392e44). The emphasis changes from warm branch lighting around the steam clock to bright foliage outlines and coloured baubles along the shopping street.

Other references include [Yaletown CandyTown](https://vancouversbestplaces.com/events-calendar/festivals-and-events/yaletown-candytown-festival/), [West End Lumière](https://miss604.com/2020/11/lumiere-vancouver-staycation-contest/), [Canada Place](https://www.vancouverisawesome.com/sponsored/christmas-at-canada-place-vancouver-2021-4815950), [Granville Island](https://lifesincrediblejourney.com/free-light-displays-near-vancouver/), [Granville Street](https://vancouver.ca/news-calendar/council-approves-20-year-plan-revitalize-granville-st-june-2025.aspx), [Kitsmas](https://www.shopwest4th.com/kitsmas) and [Chinatown lanterns](https://www.maryannliubronze.com/dragon-lanterns). All artwork and geometry are generated locally. No photographs are embedded in the app.

## Implementation and verification

The opening overview, streamed districts, early navigation and live renderer share the same seasonal state. Snow uses world coordinates, orientation and a seeded powder texture. Cover is a visual percentage, with no change to ground heights, tyre friction or the city navigation mesh. The high-altitude space renderer and dedicated cabin exhibits retain their own scenes. Underground and sheltered views suppress precipitation. Returning to the city preserves weather.

One bounded point cloud draws the snowfall. A single 2,048-quad ring stores recent prints and ribbons, including a sample of nearby traffic. Fresh snowfall gradually fills them in. Full buffers overwrite the oldest segments. There is no second set of city assets. New seasonal settings update in place.

The gallery is requested inside 280 m, with close details inside 180 m and visitors inside 115 m. The market loads inside 175 m with visitors inside 95 m. Both displays build in stages. The detailed gallery replaces the measured courthouse visually and leaves the underlying GIS available. One set of fine branches and lights moves between the other seven displays when you approach within 135 m.

The gallery, harbour sculpture and ornamental Steam Clock casing use original Blender geometry. Run these scripts from the repository root with Blender 4.5 to rebuild their packed data and save editable files. The live clock face, hands and vapour are added by the renderer.

```sh
blender --background --factory-startup --python tools/season/gallery.py -- /tmp/Vancouver-Art-Gallery.blend
blender --background --factory-startup --python tools/season/water_clock.py -- /tmp/Water-Street-Clock.blend
blender --background --factory-startup --python tools/season/stag.py -- /tmp/Harbour-Stag.blend
```

Use the Node version in the repository workflow and install dependencies with `npm ci`. Rebuild the startup packets when changing the overview water tags. The production build performs this step automatically.

```sh
npm run check
node --test tests/santa-*.test.mjs tests/festival-*.test.mjs
node --test tests/season*.test.mjs tests/snow*.test.mjs tests/christmas.test.mjs tests/gallery*.test.mjs
npm run build:firebase
python3 -m http.server 5190 --bind 127.0.0.1 --directory dist/client
```

For browser verification, try an early departure before the full city takes over. Walk and drive on a slope, switch between travel modes and return to orbit. Check clear and overcast skies, midday and after dark, each layer combination, both slider endpoints, reloading a shared URL and the built-in PNG capture. Verify the sculpture bundle is absent from the initial network requests and appears on approaching the harbour.
