# SkyTrain interior finishes

## Photographic references

The photos informed the visual design. The app generates its own surfaces and uses no image pixels from these sources. Tile dimensions, fixture spans and colours are estimates chosen for the existing station models.

| Location | Visible features translated into the model |
| --- | --- |
| [Burrard platform](https://commons.wikimedia.org/wiki/File:Burrard_Station_platforms.jpg) and [glass concourse](https://commons.wikimedia.org/wiki/File:Burrard_Station_Concourse_2018.jpg) | Small brown platform tiles, a dark concourse floor, warm curved acoustic panels, bright ribs, pale metal wall panels and the yellow tactile edge. |
| [Granville platform](https://commons.wikimedia.org/wiki/File:Granville_Station_Platform_2026.JPG) and [Dunsmuir concourse](https://commons.wikimedia.org/wiki/File:Granville_Station_Dunsmuir_Street_Concourse_2024.JPG) | Dark track backing and perforated vault, enamel panel seams, a polished strip reflected in the warm floor and lighter speckled paving in the newer concourse. |
| [Waterfront heritage hall](https://commons.wikimedia.org/wiki/File:Waterfront_Station_interior_-_Vancouver,_Canada_-_DSC00053.JPG) and [Canada Line platform](https://commons.wikimedia.org/wiki/File:Waterfront_Station_Canada_Line_Platform_2025.JPG) | Blue recesses with cream and warm mouldings, rectangular grey stone and dark guide bands. The separate Expo surface retains its warm finish from the [earlier station review](qa/station-interiors-20261023/waterfront.md). |
| [Stadium–Chinatown](https://commons.wikimedia.org/wiki/File:Stadium_Chinatown_from_above.jpg) | Open-air concrete paving with large bays, pale truss paint and tactile edging. |
| [Main Street–Science World upgrade](https://www.wpe.ca/projects/main-street-science-world-skytrain-station-upgrade/) | Pale square platform modules, dark guide courses and a bright edge under suspended linear lights. |
| [Vancouver City Centre](https://commons.wikimedia.org/wiki/File:Vancouver_City_Centre_Station_34.jpg) | Cool stone paving, bright lenses in the dropped ceiling and a charcoal recess over the tracks. |
| [Yaletown–Roundhouse](https://commons.wikimedia.org/wiki/File:Yaletown%E2%80%93Roundhouse_station_08.jpg) | Pale panels and narrow strips over the island edge, concrete supports above the rail void, blue accents and dark backing behind framed advertisements. |

## Extending the finishes

`lib/city/skytrain-station-finishes.ts` decorates the station owner's existing material batches. Add a station to `paving` with platform colour, hall colour, tile width and tile length in metres. The station packet supplies the platform quaternion, nominal width, length and supported height. The floor outline supplies the centre. The two lines at Waterfront are oriented independently. The overlapping floors at Burrard and Granville have independent contact shading.

The shader reads dimensions from the instance matrix for each box face. Baked triangle slabs use the same station coordinate frame. This keeps courses in scale across long walls, split slabs and angled platform edges. The existing Howe finishes, signage, advertising canvases and transparent glass retain their own materials.

One deterministic 64 × 512 RGBA texture per owner holds aggregate variation in red and green and contact shadows in blue and alpha. Raw storage is 128 KiB per station, plus mip levels on the GPU. The station owns and disposes that texture. There are no additional downloads, dynamic lights or per-frame obstacle queries. A single optional passenger-detail mesh at each of the two downtown Canada Line islands adds edge housings, diffusers, service beams, grilles and ceiling panels. It shares the station cutaway plane and is removed on departure.

Run `node --test tests/skytrain-station-finishes.test.mjs tests/skytrain-stations.test.mjs` for footprint, clipping, shader, texture ownership and navigation regressions. For visual review use the station preview's platform camera, then move close to the tactile strip and look along the platform. Check both sides of the island and both stacked levels.
