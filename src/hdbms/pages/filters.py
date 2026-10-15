"""Shared search-filter controls."""

import streamlit as st
from hdbms.models.records import SearchFilters


class FilterPanel:
    def __init__(self, analysis):
        self.analysis = analysis

    def render(self):
        choices = self.analysis.choices()
        with st.sidebar:
            st.subheader("Search filters")
            town = st.selectbox(
                "Town",
                [None] + choices["town"],
                format_func=lambda x: x or "All towns",
            )
            flat_type = st.selectbox(
                "Flat type",
                [None] + choices["flat_type"],
                format_func=lambda x: x or "All flat types",
            )
            a, b = st.columns(2)
            month_from = a.text_input("From month", "2017-01")
            month_to = b.text_input("To month", "2026-09")
            minimum = st.number_input(
                "Minimum price (S$)", min_value=0, step=10000
            )
            maximum = st.number_input(
                "Maximum price (S$, 0 = any)", min_value=0, step=10000
            )
            extra = {}
            with st.expander("Property and lease filters"):
                extra["street_name"] = st.selectbox(
                    "Street",
                    [None] + choices["street_name"],
                    format_func=lambda x: x or "All streets",
                )
                extra["flat_model"] = st.selectbox(
                    "Flat model",
                    [None] + choices["flat_model"],
                    format_func=lambda x: x or "All models",
                )
                extra["area_min"] = (
                    st.number_input("Minimum area (m²)", 0, step=5) or None
                )
                extra["area_max"] = (
                    st.number_input("Maximum area (m², 0 = any)", 0, step=5)
                    or None
                )
                extra["storey_min"] = (
                    st.number_input("Minimum storey", 0, step=1) or None
                )
                extra["storey_max"] = (
                    st.number_input("Maximum storey (0 = any)", 0, step=1)
                    or None
                )
                extra["lease_min"] = (
                    st.number_input(
                        "Minimum remaining lease (years)", 0, step=1
                    )
                    * 12
                    or None
                )
                extra["completed_from"] = (
                    st.number_input("Completed from year (0 = any)", 0, 2200)
                    or None
                )
                extra["residential"] = st.selectbox(
                    "Residential property",
                    [None, True, False],
                    format_func=lambda x: (
                        "Any" if x is None else ("Yes" if x else "No")
                    ),
                )
        return SearchFilters(
            town=town,
            flat_type=flat_type,
            month_from=month_from,
            month_to=month_to,
            price_min=minimum or None,
            price_max=maximum or None,
            **extra,
        )
