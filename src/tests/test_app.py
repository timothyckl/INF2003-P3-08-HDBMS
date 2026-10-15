"""Opt-in Streamlit interaction checks against local databases."""

import os

import pytest
from streamlit.testing.v1 import AppTest

from hdbms.config import ROOT

pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(
        os.getenv("HDBMS_INTEGRATION") != "1",
        reason="Requires the local databases.",
    ),
]


def test_viewer_pages_and_comparison(monkeypatch):
    from hdbms.database.queries import Queries

    requested_pages = []
    selections = []
    search = Queries.search
    selected = Queries.selected

    def track_search(self, filters, page=1, page_size=50):
        requested_pages.append(page)
        return search(self, filters, page, page_size)

    def track_selected(self, identifiers):
        selections.append(identifiers)
        return selected(self, identifiers)

    monkeypatch.setattr(Queries, "search", track_search)
    monkeypatch.setattr(Queries, "selected", track_selected)
    app = AppTest.from_file(
        str(ROOT / "src/hdbms/app.py"), default_timeout=20
    ).run()
    assert not app.exception
    assert app.title[0].value == "Explore HDB resale transactions"
    assert app.dataframe
    assert requested_pages == [1]
    first_page = app.dataframe[0].value["Transaction ID"].tolist()
    next(
        widget for widget in app.number_input if widget.label == "Results page"
    ).set_value(2).run()
    assert not app.exception
    assert requested_pages == [1, 2]
    assert not set(first_page) & set(
        app.dataframe[0].value["Transaction ID"].tolist()
    )
    app.button[0].click().run()
    assert not app.exception
    assert app.session_state["comparison_ids"]
    selections.clear()
    for page in ("Comparisons", "Price trends", "Map and amenities"):
        app.sidebar.radio[0].set_value(page).run()
        assert not app.exception, [e.message for e in app.exception]
        assert not app.error, [e.value for e in app.error]
        if page == "Map and amenities" and not app.dataframe:
            assert any(
                "Block coordinates are unavailable" in item.value
                for item in app.info
            )
            next(
                widget
                for widget in app.selectbox
                if widget.label == "Transaction location"
            ).select_index(0).run()
            assert not app.exception
            assert not app.error
        assert app.dataframe, page
        if page == "Comparisons":
            assert len(selections) == 1
    app.sidebar.radio[0].set_value("Search").run()
    next(
        widget
        for widget in app.sidebar.number_input
        if widget.label == "Maximum price (S$, 0 = any)"
    ).set_value(1).run()
    assert not app.exception
    assert app.session_state["results_page"] == 1
    assert any("No transactions" in item.value for item in app.info)
    app.sidebar.radio[0].set_value("Administration").run()
    assert not app.exception
    assert any(button.label == "Sign in" for button in app.button)


def test_admin_sign_in_and_read(monkeypatch):
    import streamlit as st

    st.cache_resource.clear()
    monkeypatch.setenv("ADMIN_USERNAME", "test-admin")
    monkeypatch.setenv("ADMIN_PASSWORD", "test-password-long")
    app = AppTest.from_file(
        str(ROOT / "src/hdbms/app.py"), default_timeout=20
    ).run()
    app.sidebar.radio[0].set_value("Administration").run()
    app.text_input[0].set_value("test-admin")
    app.text_input[1].set_value("test-password-long")
    app.button[0].click().run()
    assert not app.exception
    assert any(button.label == "Sign out" for button in app.button)
    other_session = AppTest.from_file(
        str(ROOT / "src/hdbms/app.py"), default_timeout=20
    ).run()
    other_session.sidebar.radio[0].set_value("Administration").run()
    assert any(button.label == "Sign in" for button in other_session.button)
    for kind in ("transactions", "hawker_centres"):
        app.selectbox[0].set_value(kind).run()
        first_ids = set(app.dataframe[0].value["id"])
        next(b for b in app.button if b.label == "Next records").click().run()
        assert not app.exception
        assert app.session_state["record_page"] == 2
        assert not first_ids & set(app.dataframe[0].value["id"])
        next(
            b for b in app.button if b.label == "Previous records"
        ).click().run()
        assert app.session_state["record_page"] == 1
        assert first_ids == set(app.dataframe[0].value["id"])
    next(b for b in app.button if b.label == "Next records").click().run()
    next(
        w
        for w in app.text_input
        if w.label == "Find records by name or address"
    ).set_value("NO MATCH FOR THIS TEST").run()
    assert app.session_state["record_page"] == 1
    assert next(b for b in app.button if b.label == "Next records").disabled
    assert not app.exception
    next(
        w
        for w in app.text_input
        if w.label == "Find records by name or address"
    ).set_value("").run()
    app.selectbox[0].set_value("transactions").run()
    next(
        button for button in app.button if button.label == "Load record"
    ).click().run()
    assert not app.exception
    assert "resale_price" in (app.text_area[0].value or "")
    next(
        button for button in app.button if button.label == "Sign out"
    ).click().run()
    assert not app.exception
    st.cache_resource.clear()
