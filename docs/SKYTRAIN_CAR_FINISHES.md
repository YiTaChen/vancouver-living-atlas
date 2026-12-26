# SkyTrain car interiors

## Photo comparison

| Reference views                                                                                                                                                                                                                                                                                                                                 | Details used in the Atlas                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| TransLink’s [Mark V interior](https://buzzer.translink.ca/wp-content/uploads/2025/07/Mark_V_Interior_20250707_008.jpg) and [view down the aisle](https://buzzer.translink.ca/wp-content/uploads/2025/07/Mark_V_Art_20250707_001.jpg) from its [launch coverage](https://buzzer.translink.ca/2025/07/translinks-mark-v-skytrain-enters-service/) | Narrow ceiling coves, long light strips, pale handholds over blue seats, clamps on the clear dividers and yellow support rails in the open bays. |
| [Canada Line interior](https://commons.wikimedia.org/wiki/File:Canada_Line_train_interior.jpg) and [second cabin view](https://commons.wikimedia.org/wiki/File:SkyTrain_during_COVID-19_pandemic.jpg)                                                                                                                                           | Deeper angled coves, black suspended grips, yellow handles at doorways, dark window seals and pale shells around blue seating.                   |

These are visual references. The app creates the fixtures and advertisements locally and includes no photo pixels or copies of the trains’ artwork. The existing models determine the layout, including longitudinal Canada Line seats and the open aisle. Placements are approximate. Static signs identify each line. The passenger interface provides journey information.

## Adding interior cards

Add a campaign to `lib/city/atlas-campaigns.ts` and supply its illustration. The station and cabin renderers share this catalogue. Preview the illustration in both the station frame and the wide [35 × 11 inch interior card format](https://links.lamar.com/transit/ratecards/BC_Vancouver_SkyTrain.pdf).

`buildCarFinishes` in `lib/city/skytrain-car-finishes.ts` selects campaigns deterministically by cabin type and slot. The `locations` arrays give distances in metres along the car, mirrored onto both side walls. Four Mark V cards and eight Canada Line cards sit above the windows, clear of doorways and line signs. Each card gets 496 × 156 pixels with a gutter. Changing the roster requires no geometry edits.

## Loading and verification

The cabin loader adds two meshes after validating the GLB anchors. The ride and exhibit use the same code. A single 1024 × 448 Mark V or 1024 × 784 Canada Line canvas holds the cards, line identifier and light diffuser. Concurrent owners of a model share the sheet across both detail levels. The reversed Canada Line car also shares the lead car’s geometry and materials. The final owner releases the sheet. The exhibit adds two fill lights, while moving trains keep the existing light pool.

Run `node --test tests/skytrain-car-finishes.test.mjs tests/skytrain-cabin.test.mjs tests/skytrain-passenger-cars.test.mjs tests/skytrain-ride-train.test.mjs tests/skytrain-passenger-space.test.mjs`. Check the doorway approach, both sides of the aisle, a seated view and the reversed Canada Line car. The tests bound the new geometry, exercise the original door animations and passenger anchors, and check text orientation and texture disposal.
