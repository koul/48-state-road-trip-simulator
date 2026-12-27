# Route48 user guide

Choose a start state, an optional end state, and **Fastest time** or **Fewest miles**. Select **Optimize route** to watch the search. Auto leaves the finish unconstrained. Pick the same state twice to return to the start. Click an itinerary row to zoom, or play the route to follow it across the map.

## Start at a border crossing

Select **1,203 crossings** on the map to highlight all crossings in the dataset. Choose a marker or search by state, road or crossing number. Enter a number with a hash sign for an exact match, for example `#0001`. The list lets you choose roads that overlap at the current zoom. **Show all** resets the search and map.

Choose **Start in** on either side to calculate immediately using the current goal and end state. You can also select a crossing in the starting-point menu and press **Optimize route**. Select **Auto start** to release the crossing. If the two states match, the route returns to the same anchor.

Each side has a road point just inside the state, generally within 360 m along the road from the line. These are routing coordinates, not designated parking areas. Live routing can snap to a nearby road within the selected state. Shared links preserve the crossing and side, for example `?from=AL&to=auto&crossing=1`. A pinned start enters the crossing search directly because the 99-location baseline does not include every crossing. If routing cannot verify the requested start or trip, an estimated route is shown with dashed lines and GPX export is disabled until verification.

## Publish with GitHub Pages

1. Create a public GitHub repository and unzip the package locally.
2. Use **Add file → Upload files** to upload the extracted files to the root of the main branch. Check that `index.html` appears at the top level. Commit.
3. Under **Settings → Pages**, select **Deploy from a branch**, choose **main** and **/ (root)**, then save.
4. Once the Pages deployment completes, open the URL shown in Settings. Share route makes links with the selected endpoints, for example `?from=CA&to=FL`. No build step, backend or API key is needed.

To test locally, run `python3 -m http.server 3000` in the extracted folder and open http://localhost:3000/. The standalone HTML edition can also be opened directly. Link sharing needs a web host.

## Multi-resolution search

Select the badge beside Itinerary to compare the route with the 99-location baseline. Pass-through states appear in the order they are first detected, even if the route returns later.

1. The original route search establishes a benchmark using driving times and distances between 99 OSRM locations.
2. The solver samples crossings broadly, refines by region and then uses all 1,203 clustered border sites across 103 state pairs. The active count depends on the objective. Amber dots show the active set. Blue and green lines illustrate a candidate and the best order in the current model. Counts include repeated orders.
3. The screening graph estimates travel on US Census primary and secondary roads. It cannot model all access rules, one-way streets or turns. Only OSRM driving totals are used for completed routes.
4. V2 checks state coverage against Census polygons, tests removing stops covered by other legs, and checks the new trace again. When the baseline applies, the app keeps a route only if it improves or matches the benchmark on the selected objective. Results are heuristic. Fewest miles compares OSRM driving routes, which do not necessarily use every available shortcut.

## California examples

Leave the finish on Auto. Select a specific California start to compare with the same origin. The automatic mileage result starts on US-395 near the Oregon line. The automatic time result starts near Floriston.

| Start | Goal | Finish | Miles | Driving time |
| --- | --- | --- | ---: | ---: |
| Auto | Fastest time | Vermont | 7,240 | 133 h 11 min |
| Auto | Fewest miles | Maine | 6,799 | 133 h 57 min |
| Floriston | Fewest miles | Maine | 6,857 | 134 h 45 min |
| Needles | Fastest time | Vermont | 7,202 | 133 h 42 min |
| Needles | Fewest miles | Maine | 6,999 | 137 h 36 min |

For the California mileage result, append `?from=CA&to=auto&goal=miles` to the hosted app URL. Append `&origin=Needles` or `&origin=Floriston` to lock a specific departure.

## Limits and hosting

The default and selected examples have bundled road geometry. Other custom trips send waypoint coordinates to the public OSRM demo service for routing. A link saves the requested settings. Live road data can change. If the service fails, the app uses available saved routes or the baseline estimates. Purple dashes indicate missing geometry. GPX export requires a complete trace.

This public service is intended for light testing and has no availability guarantee. For substantial traffic, configure your own endpoint in app.js and review the [OSRM usage policy](https://github.com/Project-OSRM/osrm-backend/wiki/Api-usage-policy).

The crossing inventory covers major roads and is not exhaustive. Times exclude stops, live traffic, weather and closures. Arrival times within a leg are interpolated by distance. State entry checks use samples along the trace and simplified boundaries. GPX is a planning track. Locations can be on highways. Verify road access, international border requirements, safe starting points and current conditions before driving.

See [V2 data and tests](../v2/README.md) for the network build and regression checks.

## Credits

- Road data and derived routing tables and geometry in data.js, extra.js and verified.js © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), routed by [OSRM](https://project-osrm.org/).
- Screening road network and coverage polygons from the [US Census Bureau, 2024 TIGER/Line](https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.2024.html).
- Public domain Natural Earth shaded relief, land, lakes and roads. State outlines from US Atlas, based on US Census data. Albers equal-area projection.
- Inter and Lucide license files are included.
