# PCG Territory Map

Published at https://dillonpaschall14.github.io/MAP-8-7/.

All mapped ZIP areas are serviced for all trades. Territory assignment identifies the intake coordinator and project manager.

## Controls

- Search by five-digit ZIP or city. Cities with multiple ZIPs return individual ZIP choices with their assigned teams.
- Show All Territories resets the selection and displays the full coverage area. Team buttons filter and fit their respective territories.
- Territory colors are the default. Property-value shading is optional; each selected ZIP shows the available value basis and source information.
- Click a ZIP for its coordinator, project manager, backup coordinator, and escalation contact.
- Purple home-city pins identify Austin Chandler in Justin, Ryan Kanaman in Wylie, and Dylan McKay in Caddo Mills. These are approximate city centers, not home addresses or live locations. Use the checkbox to show or hide the pins; click a pin for details.
- The existing OpenStreetMap layer renders above the lighter territory shading with multiply blending to keep city names dark. ZIP outlines are thinner at regional zoom levels.
- City names come from OpenStreetMap only, avoiding duplicate labels at ZIP-area centers. ZIP-only labels appear at close zoom.
- The red pin identifies the PCG office at 2802 Singleton St, Rowlett.

## Updating the map

`zip-search.js` contains the shared interface and is embedded by `master.py` into the standalone `index.html`. Update both the shared script and the published HTML when changing the interface.

To regenerate from the original geospatial sources, run `master.py` alongside the original `Zip Code 4-7-26.csv`, `territory_divider_line.geojson`, and complete `tl_2020_us_zcta520` shapefile set. These large/local source files are not included in this repository. `territory-additions.geojson` preserves the supplemental ZIPs and their assignments, values, and source metadata. Generation requires pandas, GeoPandas, Folium, and pyogrio.

The original property-value data do not record a source or valuation date. Supplemental entries preserve their recorded ACS 2024 five-year median owner-occupied home values and source links. These are different measures; the interface labels them accordingly. UI update dates are not valuation dates.
