"""Trends interface."""

import pandas as pd
import plotly.express as px
import streamlit as st
from hdbms.pages.formatting import display_labels


class TrendsPage:
    def __init__(self, analysis, filters):
        self.analysis = analysis
        self.filters = filters

    def render(self):
        filters = self.filters.render()
        st.title("Resale price trends")
        records = self.analysis.summaries(filters)
        if not records:
            st.info("No transactions match these filters.")
            return
        frame = pd.DataFrame(records)
        st.plotly_chart(
            px.line(
                frame,
                x="month",
                y=["mean_price", "median_price"],
                labels={
                    "value": "Price (S$)",
                    "month": "Month",
                    "variable": "Measure",
                },
            ),
            width="stretch",
        )
        st.plotly_chart(
            px.bar(
                frame,
                x="month",
                y="transactions",
                labels={"transactions": "Transactions", "month": "Month"},
            ),
            width="stretch",
        )
        st.dataframe(display_labels(frame), hide_index=True, width="stretch")
        st.caption(
            "These summaries describe recorded sales and do not establish "
            "causation."
        )
