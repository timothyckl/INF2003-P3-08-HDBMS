"""Search interface."""

import pandas as pd
import streamlit as st
from hdbms.pages.formatting import display_labels, transaction_label


class SearchPage:
    def __init__(self, analysis, filters, amenities):
        self.analysis = analysis
        self.filters = filters
        self.amenities = amenities

    def render(self):
        filters = self.filters.render()
        st.title("Explore HDB resale transactions")
        st.caption(
            "Historical transactions, property details and nearby amenities."
        )
        total = self.analysis.count(filters)
        pages = max(1, (total + 49) // 50)
        st.session_state["results_page"] = min(
            st.session_state.get("results_page", 1), pages
        )
        page = st.number_input("Results page", 1, pages, key="results_page")
        records = self.analysis.search(filters, page) if total else []
        st.write(f"{total:,} matching transactions")
        if not records:
            st.info("No transactions match these filters.")
            return
        frame = pd.DataFrame(records)
        shown = [
            "resale_id",
            "registration_month",
            "town",
            "blk_no",
            "street_name",
            "flat_type",
            "floor_area_sqm",
            "resale_price",
            "price_per_sqm",
        ]
        st.dataframe(
            display_labels(frame[shown]), hide_index=True, width="stretch"
        )
        selected = st.selectbox(
            "Inspect transaction", records, format_func=transaction_label
        )
        st.session_state["selected_id"] = selected["resale_id"]
        left, right = st.columns(2)
        left.metric("Resale price", f"S${selected['resale_price']:,.0f}")
        right.metric("Price per m²", f"S${selected['price_per_sqm']:,.0f}")
        if selected["property_block_id"] is None:
            st.info("Property information is unavailable for this block.")
        with st.expander("Transaction and property details"):
            st.dataframe(
                pd.DataFrame([selected])
                .T.rename(columns={0: "Value"})
                .astype(str),
                width="stretch",
            )
        if st.button("Add to comparison"):
            identifiers = st.session_state.setdefault("comparison_ids", [])
            if selected["resale_id"] not in identifiers:
                if len(identifiers) >= 4:
                    st.warning(
                        "Select up to four transactions for comparison."
                    )
                else:
                    identifiers.append(selected["resale_id"])
                    st.success("Added to Comparisons.")
        with st.expander("Nearby amenities"):
            self.amenities.render(
                selected["block_id"], show_map=False, key="search_radius"
            )
