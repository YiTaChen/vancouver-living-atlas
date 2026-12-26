# SkyTrain passenger passages

## Photo comparison

These references informed the shape, colour and placement of the fixtures. The renderer builds all parts from geometry. It carries no third-party images. Spacing and dimensions are visual estimates fitted to the Atlas routes.

| Photographs                                                                                                                                                                                                                                          | What to look for in the model                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Granville escalator bank](https://commons.wikimedia.org/wiki/File:Granville_Station_escalator_2026.JPG)                                                                                                                                             | The rubber handrail turns back into a rounded end above each status lamp. Stainless dividers link the three lanes. Side lights and repeated ribs follow the slope of the acoustic vault. |
| [Granville Street entrance](https://commons.wikimedia.org/wiki/File:Granville_Station_Granville_Street_Concourse_2026.JPG) and [Dunsmuir concourse](https://commons.wikimedia.org/wiki/File:Granville_Station_Dunsmuir_Street_Concourse_2024.JPG)    | Compact lights under the original dark ceiling, square fixtures and grille slots on the Dunsmuir route, blue readers and ticket machines with screens, keypads and recessed trays.       |
| [Burrard street stairs](https://buzzer.translink.ca/wp-content/uploads/2022/10/The-escalators-and-stairs-to-street-level-at-Burrard-Station.jpg) and [Burrard concourse](https://commons.wikimedia.org/wiki/File:Burrard_Station_Concourse_2018.jpg) | Pale handrail uprights and tread-mounted collars, glazing bars across the pitched roof and walls, pendant stems and lamp housings in the atrium.                                         |
| [Main Street–Science World upgrade, platform and street views](https://www.wpe.ca/projects/main-street-science-world-skytrain-station-upgrade/)                                                                                                      | Curved steel ribs outside the guideways, linear platform lights and a steel grid around the glazed east lobby. Open bays between the outer ribs preserve views through to the city.      |
| [Vancouver City Centre platform](https://commons.wikimedia.org/wiki/File:Vancouver_City_Centre_Station.jpg)                                                                                                                                          | Bright overhead strips and yellow contrast at changes of level. The adapted public routes retain the fixed stairs in the existing model.                                                 |

## Placement and performance

`buildPassageFinishes` takes the station owner's adapted geometry and cutaway plane. It uses the tread vertices, existing rail alignment, wall and ceiling faces, bench footprints and island deck. A new station with a different gate or ceiling layout can opt in through the named part checks in `lib/city/skytrain-passage-finishes.ts`. Keep openings and existing custom fittings clear. Coordinate display bays with `skytrain-advertising.ts` before changing the rear lobby mullions.

The passenger visibility switch creates one indexed vertex-colour mesh and releases its geometry and material on departure. The detail batch adds no textures, light sources, pick targets, walk surfaces or collision objects. The base material treatment is documented in [SkyTrain interior finishes](./SKYTRAIN_STATION_FINISHES.md).

## Verification

Run `node --test tests/skytrain-passage-finishes.test.mjs tests/station-walking-wayfinding.test.mjs`. Tests cover the seven adapted stations, every flight's clear lane, both Main Street train openings, bench feet, mesh budget, clipping and repeated entry and exit.

In a first-person preview, look down Granville's long bank from the original fare hall and back up from below. Walk the Cordova passage and check the strip lights on the incline. At Main Street, check the platform sightline through the curved ribs and inspect the three poster bays from the foot of the east stairs. Switch to the cutaway and back before leaving the station.
