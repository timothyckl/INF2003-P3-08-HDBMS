"""Shared amenity table and map controls."""

import pandas as pd
import pydeck as pdk
import streamlit as st
from hdbms.pages.formatting import display_labels


class AmenityPanel:
    def __init__(self, amenities):
        self.amenities = amenities

    def render(self, block_id, show_map, key):
        radius = st.slider("Radius (metres)", 100, 5000, 1000, 100, key=key)
        result = self.amenities.nearby(block_id, radius)
        for message in result["notices"]:
            st.info(message)
        if not result["location"]:
            return
        items = result["amenities"]
        if show_map:
            colours = {
                "School": [42, 120, 190],
                "Hawker centre": [230, 145, 30],
                "MRT exit": [160, 65, 155],
                "HDB block": [30, 150, 95],
            }
            points = [
                dict(**item, colour=colours[item["kind"]]) for item in items
            ]
            points.append(
                dict(
                    **result["location"],
                    name="Selected HDB block",
                    kind="HDB block",
                    colour=colours["HDB block"],
                )
            )
            kinds = st.multiselect(
                "Map layers", list(colours), default=list(colours)
            )
            points = [point for point in points if point["kind"] in kinds]
            st.pydeck_chart(
                pdk.Deck(
                    initial_view_state=pdk.ViewState(
                        **result["location"], zoom=14
                    ),
                    layers=[
                        pdk.Layer(
                            "ScatterplotLayer",
                            points,
                            get_position="[longitude, latitude]",
                            get_fill_color="colour",
                            get_radius=30,
                            radius_min_pixels=5,
                            pickable=True,
                        )
                    ],
                    tooltip={"text": "{name}\n{kind}"},
                    map_style=(
                        "https://basemaps.cartocdn.com/gl/"
                        "positron-gl-style/style.json"
                    ),
                )
            )
        if items:
            st.dataframe(
                display_labels(
                    pd.DataFrame(items)[["kind", "name", "distance_metres"]]
                ),
                hide_index=True,
                width="stretch",
            )
            if result["collection_available"]["mrt_exits"]:
                st.caption(
                    f"{len(result['stations'])} distinct MRT stations "
                    "within the radius."
                )
            st.caption("Distances are geographical, not walking distances.")
        else:
            st.info(
                "No amenities were found in the available data within "
                "this radius."
            )
