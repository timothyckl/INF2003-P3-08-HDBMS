"""Map interface."""

import streamlit as st
from hdbms.pages.formatting import transaction_label


class MapPage:
    def __init__(self, analysis, filters, amenities):
        self.analysis = analysis
        self.filters = filters
        self.amenities = amenities

    def render(self):
        filters = self.filters.render()
        st.title("Map and nearby amenities")
        records = self.analysis.mapped_transactions(filters)
        if not records:
            st.info(
                "No transactions with prepared coordinates match "
                "these filters."
            )
            return
        current = st.session_state.get("selected_id")
        identifiers = {record["resale_id"] for record in records}
        if current and current not in identifiers:
            records += self.analysis.selected([current])
        choice = st.selectbox(
            "Transaction location",
            records,
            index=next(
                (
                    i
                    for i, r in enumerate(records)
                    if r["resale_id"] == current
                ),
                0,
            ),
            format_func=transaction_label,
        )
        st.caption(
            "Showing up to 200 recent transactions with coordinates, "
            "plus the selected transaction. "
            "Coordinate coverage may be incomplete."
        )
        self.amenities.render(
            choice["block_id"], show_map=True, key="map_radius"
        )
