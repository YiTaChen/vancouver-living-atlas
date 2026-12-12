# Coastal light and street materials

Based on [Vancouver Living Atlas by YiTaChen](https://github.com/YiTaChen/vancouver-living-atlas) under Vancouver Living Atlas Noncommercial Research and Attribution 1.0. These changes extend the winter streets branch. The game still starts in snow, clears on the second day and keeps the same subsequent forecast.

## What to inspect

- At Robson Street, hold the clock at 13:30 and switch between clear, overcast, drizzle, rain, downpour, fog and snow. Watch the diffuse light, clouds, damp asphalt, wheel paths and leaf colour. Allow the surface state to settle between weather changes. Buildings and trees can be hidden independently without leaving their ground shading behind.
- At 21:00 in rain, look for warm highlights beneath nearby lamp heads and readable dark shop windows. In Gastown, inspect the staggered joints and difference between footway and carriageway. Look across Coal Harbour at sunset to compare glass coatings, sky, water and tree cover.
- Move between street level and an aerial view. The marine layer thins with altitude. Keep the view close enough to see the mapped waterfront. The surrounding regional terrain still has a coarse coastline beyond the playable peninsula.

## Rendering choices

The sky and hemisphere share a seven-weather palette. The existing two PMREM families and three-entry cache remain bounded. Cloud masks use the two noise samples in the existing sky draw. Exposure and diffuse fill change with sunlight, with extra ground bounce during snow. The clock and the weather selection can change independently.

The façade uses per-building tints, facing direction, recessed frames, blinds and separate night occupancy. Window reflections approximate a facing street and a sky vault, and do not trace real neighbouring geometry. Harbour reflections use filtered wind ripples and the existing horizon, moon and vessel data. Hull motion is unchanged.

Street shade is baked at startup from the GIS polygons and tree positions in two independently toggleable channels. The 2048² RG8 grid spans 5,632 m with mips (about 10.7 MiB on the GPU). It represents fixed surroundings. Destruction of a single tree does not rebake the grid. Balanced uses a short solar offset. High and Ultra retain the directional shadow pass, with the ambient occlusion cutoff expressed in metres. Crown cutouts are excluded from opaque normal draws.

Street surfaces share one 128² noise tile. Signed lane coordinates cost eight bytes per asphalt vertex. Compatibility mode uses a 1024² shade grid and skips those attributes and wheel tracks, retaining surface grain, snow, wet reflections and lighting. Reflections sample the canopy and building grid and up to four each of street lamps, signs and vehicle lights. All these changes run on existing draws. Rendering cost still depends on the number of visible pixels, the device and quality tier.

## Repeated camera checks

Compared the 000ae41 winter streets baseline against this revision in Chrome WebGL, manual Balanced, 1440 × 900. The orbit eye was set to (295, 38, 219), looking at (320, 36, 244). Camera, hour and weather were held equal. In the development inspection harness the existing weather integrator was advanced to equilibrium for each view. Traffic, cloud movement and particles can differ. Values below use the lower two thirds of the rendered canvas, before JPEG compression, without the HUD.

| Robson Street | Old mean | New mean | Old near black | New near black |
|---|---:|---:|---:|---:|
| Clear at 13:30 | 91.0 | 100.0 | 1.3% | 0.0% |
| Overcast at 13:30 | 69.7 | 88.7 | 0.2% | 0.0% |
| Drizzle at 13:30 | 79.5 | 93.9 | 0.2% | 0.0% |
| Rain at 13:30 | 95.9 | 105.0 | 0.2% | 0.0% |
| Downpour at 13:30 | 100.3 | 107.6 | 0.2% | 0.0% |
| Fog at 13:30 | 71.0 | 90.8 | 0.2% | 0.0% |
| Snow at 13:30 | 82.5 | 118.6 | 0.3% | 0.0% |
| Rain at 21:00 | 49.5 | 63.8 | 33.9% | 0.8% |

Mean is the per-pixel rounded display luma on a 0–255 scale, using 0.2126 R + 0.7152 G + 0.0722 B. Near black means luma below 25. Percentages are rounded to one decimal. These checks measure shadow readability in fixed views. In the closer Gastown view the brick road became darker (mean 89.8 to 82.1) while the darkest decile improved from 45 to 53. They do not measure frame time or guarantee brightness everywhere. Portrait compatibility checks were made in a desktop browser, with no physical handset measurement.
