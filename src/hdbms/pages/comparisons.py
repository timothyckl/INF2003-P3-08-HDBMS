"""Comparison interface."""

import pandas as pd
import streamlit as st
from hdbms.pages.formatting import transaction_label


class ComparisonPage:
    def __init__(self, analysis, filters):
        self.analysis = analysis
        self.filters = filters

    def render(self):
        filters = self.filters.render()
        st.title("Compare flats and towns")
        ids = st.session_state.get("comparison_ids", [])
        selected = self.analysis.selected(ids)
        if selected:
            keep = st.multiselect(
                "Selected transactions",
                selected,
                default=selected,
                format_func=transaction_label,
            )
            st.session_state["comparison_ids"] = [r["resale_id"] for r in keep]
            radius = st.slider(
                "Comparison radius (metres)", 100, 5000, 1000, 100
            )
            rows = self.analysis.compare(keep, radius)
            if rows:
                st.dataframe(
                    pd.DataFrame(rows).set_index("resale_id").T.astype(str),
                    width="stretch",
                )
            st.caption(
                "Distances are geographical. Nearest results are "
                "restricted to the selected radius."
            )
        else:
            st.info(
                "Add transactions from Search to compare prices, "
                "properties and amenity access."
            )
        st.subheader("Town summaries")
        towns = pd.DataFrame(self.analysis.summaries(filters, by="town"))
        if not towns.empty:
            selected_towns = st.multiselect(
                "Towns to compare",
                towns["town"].tolist(),
                default=towns["town"].tolist()[:3],
            )
            st.dataframe(
                towns[towns["town"].isin(selected_towns)],
                hide_index=True,
                width="stretch",
            )
