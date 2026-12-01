import pandas as pd
import geopandas as gpd
import folium
from pathlib import Path
from branca.element import MacroElement, Template

# =========================================================
# FILE NAMES
# =========================================================
CSV_FILE = "Zip Code 4-7-26.csv"
SHAPEFILE = "tl_2020_us_zcta520.shp"
DIVIDER_FILE = "territory_divider_line.geojson"
OUTPUT_HTML = "index.html"

# =========================================================
# LOAD CSV
# =========================================================
df = pd.read_csv(CSV_FILE)
df.columns = df.columns.str.strip()

# Rename first column to ZIP Code
df.rename(columns={df.columns[0]: "ZIP Code"}, inplace=True)
df["ZIP Code"] = df["ZIP Code"].astype(str).str.strip().str.zfill(5)

# Clean numeric fields
df["Average Property Value"] = pd.to_numeric(df["Average Property Value"], errors="coerce")
df["Latitude"] = pd.to_numeric(df["Latitude"], errors="coerce")
df["Longitude"] = pd.to_numeric(df["Longitude"], errors="coerce")

# Drop bad rows
df = df[df["Average Property Value"].notnull()]
df = df[df["Latitude"].notnull() & df["Longitude"].notnull()]

# =========================================================
# LOAD SHAPEFILE AND DIVIDER
# =========================================================
zips = gpd.read_file(SHAPEFILE, engine="pyogrio")
divider = gpd.read_file(DIVIDER_FILE, engine="pyogrio")

zips["ZCTA5CE20"] = zips["ZCTA5CE20"].astype(str).str.strip().str.zfill(5)

# Only keep ZIPs from your spreadsheet
zips = zips[zips["ZCTA5CE20"].isin(df["ZIP Code"])]

# =========================================================
# MERGE CSV TO SHAPEFILE
# =========================================================
merged = zips.merge(df, left_on="ZCTA5CE20", right_on="ZIP Code", how="inner")

# =========================================================
# PROJECT FOR CENTROID / SPATIAL CALCS
# =========================================================
merged_proj = merged.to_crs(epsg=3857)
divider_proj = divider.to_crs(epsg=3857)

divider_line = divider_proj.geometry.iloc[0]
merged_proj["centroid_geom"] = merged_proj.geometry.centroid

# Territory assignment using projected centroid vs projected divider line
merged_proj["side"] = merged_proj["centroid_geom"].apply(
    lambda pt: pt.y > divider_line.interpolate(divider_line.project(pt)).y
)

merged_proj["Territory"] = merged_proj["side"].map({
    True: "PM1 - Bonnie/Landry",
    False: "PM2 - Shelby/Michael"
})

# =========================================================
# MANUAL ZIP OVERRIDES
# =========================================================
landry_override_zips = {
    "75042", "75423", "75041", "75043", "75088",
    "75089", "75048", "75040", "75087", "75189",
    "75243", "75032", "75044", "76188",
    "76020", "76179"
}

michael_override_zips = {
    "75702", "75701", "75709"
}

merged_proj.loc[merged_proj["ZIP Code"].isin(landry_override_zips), "Territory"] = "PM1 - Bonnie/Landry"
merged_proj.loc[merged_proj["ZIP Code"].isin(michael_override_zips), "Territory"] = "PM2 - Shelby/Michael"

# =========================================================
# CONVERT CENTROIDS BACK TO LAT/LON FOR LABELS
# =========================================================
centroids_geo = gpd.GeoSeries(merged_proj["centroid_geom"], crs=merged_proj.crs).to_crs(epsg=4326)
merged_proj["centroid_lat"] = centroids_geo.y.values
merged_proj["centroid_lon"] = centroids_geo.x.values

# Convert polygons back to WGS84 for folium display
merged_final = merged_proj.to_crs(epsg=4326)

merged_final["centroid_lat"] = merged_proj["centroid_lat"].values
merged_final["centroid_lon"] = merged_proj["centroid_lon"].values
merged_final["Territory"] = merged_proj["Territory"].values

# =========================================================
# STYLE SETTINGS
# =========================================================
def get_fill_color(row):
    value = float(row["Average Property Value"])
    territory = row["Territory"]

    if territory == "PM1 - Bonnie/Landry":
        if value < 200000:
            return "#e5f5e0"
        elif value < 350000:
            return "#a1d99b"
        elif value < 500000:
            return "#74c476"
        elif value < 700000:
            return "#31a354"
        else:
            return "#006d2c"
    else:
        if value < 200000:
            return "#deebf7"
        elif value < 350000:
            return "#9ecae1"
        elif value < 500000:
            return "#6baed6"
        elif value < 700000:
            return "#3182bd"
        else:
            return "#08519c"

border_colors = {
    "PM1 - Bonnie/Landry": "#2ca02c",
    "PM2 - Shelby/Michael": "#1f77b4"
}

merged_final["fillColor"] = merged_final.apply(get_fill_color, axis=1)
merged_final["Avg Value"] = merged_final["Average Property Value"].apply(lambda v: f"${int(v):,}")
merged_final["borderColor"] = merged_final["Territory"].map(border_colors)

if "centroid_geom" in merged_final.columns:
    merged_clean = merged_final.drop(columns=["centroid_geom"])
else:
    merged_clean = merged_final.copy()

# Supplemental ZIPs retain their source geometry, territory, and labeled ACS medians.
additions_file = Path(__file__).with_name("territory-additions.geojson")
if not additions_file.exists():
    raise FileNotFoundError("territory-additions.geojson is required to preserve all added ZIPs")
if additions_file.exists():
    additions = gpd.read_file(additions_file).to_crs(merged_clean.crs)
    merged_clean = merged_clean[~merged_clean["ZIP Code"].isin(additions["ZIP Code"])]
    merged_clean = gpd.GeoDataFrame(
        pd.concat([merged_clean, additions], ignore_index=True), crs=merged_clean.crs
    )

# =========================================================
# CREATE MAP
# =========================================================
m = folium.Map(location=[32.7767, -96.7970], zoom_start=9, tiles=None)
m.get_root().header.add_child(folium.Element("<title>PCG Territory Map</title>"))

# Standard OpenStreetMap background; browser defaults preserve referrer and caching.
folium.TileLayer(
    tiles="https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attr='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    name="OpenStreetMap",
    max_zoom=20,
    max_native_zoom=19
).add_to(m)

# =========================================================
# ADD ZIP POLYGONS
# =========================================================
geojson_layer = folium.GeoJson(
    merged_clean,
    name="ZIPs",
    style_function=lambda feature: {
        "fillColor": feature["properties"]["fillColor"],
        "color": feature["properties"]["borderColor"],
        "weight": 2,
        "fillOpacity": 0.5
    },
    tooltip=folium.GeoJsonTooltip(
        fields=["ZIP Code", "Avg Value", "Territory"],
        aliases=["ZIP Code:", "Property value:", "Territory:"],
        sticky=True
    )
)
geojson_layer.add_to(m)

# =========================================================
# SEARCH BAR
# =========================================================
# Keep the generated HTML portable by embedding the shared ZIP search script.
zip_search = MacroElement()
zip_search._template = Template(
    "{% macro script(this, kwargs) %}\n"
    + Path(__file__).with_name("zip-search.js").read_text(encoding="utf-8")
    + "\npcgAddZipSearch(" + m.get_name() + ", " + geojson_layer.get_name() + ");\n"
    + "{% endmacro %}"
)
zip_search.add_to(m)

# City labels are managed by zip-search.js at the current zoom level.

# =========================================================
# PCG WAREHOUSE
# Address pin from PCG's published Google Maps address link.
# =========================================================
m.get_root().header.add_child(folium.Element('''
<style>
.pcg-warehouse-label {font-weight: 700; font-size: 12px; color: #991b1b; border: 1px solid #b91c1c; background: #fff; padding: 5px 8px;}
</style>
'''))
folium.Marker(
    location=[32.9011982, -96.576295],
    title="PCG Warehouse",
    alt="PCG Warehouse",
    z_index_offset=1000,
    icon=folium.Icon(color="red", icon="home", prefix="fa"),
    tooltip=folium.Tooltip("PCG Warehouse", permanent=True, direction="right",
                          offset=(12, -26), class_name="pcg-warehouse-label"),
    popup=folium.Popup("<strong>PCG Warehouse</strong><br>2802 Singleton St<br>Rowlett, TX 75088")
).add_to(m)

# Territory navigation, shading legend, and ZIP details are managed by zip-search.js.

# =========================================================
# SAVE MAP
# =========================================================
m.save(OUTPUT_HTML)
print("Map saved successfully as index.html")
print("Landry manual overrides applied:", sorted(landry_override_zips))
print("Michael manual overrides applied:", sorted(michael_override_zips))

