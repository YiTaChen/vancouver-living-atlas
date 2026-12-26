# SkyTrain campaign artwork

A single catalogue supplies station lightboxes, landscape platform panels and long interior cards on trains. All art is drawn locally. These are fictional house promotions for experiences in Vancouver Living Atlas. The Tesla Roadster card names an in-app vehicle. None of the artwork represents a paid placement, an endorsement or a schedule. The displays and Waterfront shop windows are scenery and have no click targets, tracking or network dependencies.

## Reference study

- [TransLink commercial partnerships](https://www.translink.ca/translink/about-us/doing-business-with-translink/commercial-partnerships) and [Lamar SkyTrain formats](https://links.lamar.com/transit/ratecards/BC_Vancouver_SkyTrain.pdf) informed the distinction between the framed platform posters and 35 × 11 inch interior cards. Art fits the model’s existing frames.
- The dark opposing wall and repeating name boards at [Granville](https://commons.wikimedia.org/wiki/File:Granville_Station_Platform_2026.JPG) informed paired frames in the Dunsmuir stations. The [Granville escalator views](https://dailyhive.com/vancouver/skytrain-granville-station-long-escalators-reopen) informed placement on wall segments clear of landings.
- [Vancouver City Centre](https://flight-report.com/fr/report/44271/lufthansa-lh493-vancouver-yvr-frankfurt-fra/) shows banks separated by station identifiers. [Yaletown–Roundhouse](https://commons.wikimedia.org/wiki/File:Yaletown%E2%80%93Roundhouse_station_08.jpg) has a different wall treatment. The Atlas uses banks of four at City Centre and keeps the existing wider frames at Yaletown.
- At [Waterfront](https://commons.wikimedia.org/wiki/File:Waterfront_Station_interior_-_Vancouver,_Canada_-_DSC00053.JPG) high arches and the upper decorative band dominate the hall. Small pillar cases keep the view open. The recessed shop displays and illustrated mountain frieze interpret the existing shell.

The photographs informed proportions and rhythm. All placements are approximate. No source photography is distributed. See [station finishes](SKYTRAIN_STATION_FINISHES.md), [passages](SKYTRAIN_PASSAGE_FINISHES.md) and [car interiors](SKYTRAIN_CAR_FINISHES.md) for additional references and checks.

## Add a campaign

1. Add one record to `campaigns` in `lib/city/atlas-campaigns.ts`. Use a unique stable ID, two short lines, a caption and five six-digit hex colours. The sky colour also supplies the translucent text fade. Set `darkSubtitle` for dark text on a light background. Reuse an existing illustration or add a painter to `atlas-poster-art.ts` in the same coordinate system. The current IDs are `snow`, `sleigh`, `drive`, `flight`, `electric`, `launch`, `cruise` and `rail`.

   ```ts
   {
     id: 'winter-harbour',
     title: ['COAL', 'HARBOUR'],
     caption: 'Take a winter flight',
     palette: ['#0c3155', '#87bec7', '#fff4de', '#ffca67', '#12233b'],
     illustrate: flight,
   },
   ```

2. Run `npx vite --config tools/station-interiors/vite.preview.config.mjs` from the repository root. Open [the print gallery](http://127.0.0.1:3201/tools/station-interiors/campaigns.html). Inspect each layout and use **Save PNG** to export individual prints. This tool is local to the development server. Use [the station preview](http://127.0.0.1:3201/tools/station-interiors/preview.html) for placement.
3. For other in-world displays call `drawCampaign(context, idOrRecord, x, y, width, height)` with a 2D canvas context. The painter clips to the supplied rectangle and chooses the layout from the aspect ratio. Passing a record previews a one-off without changing the shared rotation. `chooseCampaign(host, index)` walks the complete roster in a repeatable order. Adding a record changes the sequence on the next build.
4. Run `node --test tests/skytrain-advertising.test.mjs tests/skytrain-car-finishes.test.mjs` and check the new art from both sides of the train. The test covers original campaign availability, extra entries and seven stations.

## Placement and rendering budget

- Add wall hosts to `skytrain-advertising.ts` by stable part ID, local face sign and offsets in metres. `stationPosters` applies the actual quaternion and checks rectangular host bounds. Some sites use final wall pieces generated around stairs and portals. Keep the exit boards and vending machines clear. The automated sightline test casts outward from each centre. Check corners and oblique views by eye.
- Station sheets are created by the passenger-detail switch on a walking approach or during active station use. One indexed mesh combines all cases on a sheet. Each unique campaign and format gets one cell. The first sheet also carries the wall name bands and cable details. The current seven stations each fit one sheet. Additional distinct prints spill onto another page after 16 cells, capped at 1408 × 2048 pixels per page.
- The station releases its sheets and detail meshes on departure. No poster adds walking geometry, modifies a seat, changes a boarding anchor or requires a real-time update. Shared car sheets follow the lifetime of the model owners.
