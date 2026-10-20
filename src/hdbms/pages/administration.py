"""Administrator sign-in and source-record editing."""

import json
import streamlit as st


class AdministrationPage:
    def __init__(self, administration, auth):
        self.administration = administration
        self.auth = auth

    def render(self):
        st.title("Manage source records")
        try:
            self.auth.require()
        except PermissionError:
            with st.form("login"):
                username = st.text_input("Username")
                password = st.text_input("Password", type="password")
                if st.form_submit_button("Sign in"):
                    try:
                        self.auth.login(username, password)
                        st.rerun()
                    except PermissionError as exc:
                        st.error(str(exc))
            return
        if st.button("Sign out"):
            self.auth.logout()
            st.rerun()
        kind = st.selectbox("Record type", list(self.administration.kinds))
        action = st.radio(
            "Action", ["Read / update", "Create", "Delete"], horizontal=True
        )
        self.record_browser(kind)
        identifier = st.number_input("Record ID", min_value=1, step=1)
        editor_key = f"editor_{kind}_{action}_{identifier}"
        if action == "Delete":
            if st.button("Preview record for deletion"):
                st.json(self.administration.read(kind, identifier))
            confirmed = st.checkbox(
                "I confirm deletion of this record and its owned child "
                "records.",
                key=f"confirm_delete_{kind}_{identifier}",
            )
            if st.button("Delete record", disabled=not confirmed):
                self.administration.remove(kind, identifier, confirmed=True)
                st.success("Record deleted.")
            return
        if action == "Read / update":
            if st.button("Load record"):
                record = self.administration.read(kind, identifier)
                st.session_state[editor_key] = json.dumps(
                    record, indent=2, ensure_ascii=False
                )
            if editor_key not in st.session_state:
                st.info("Load a record before editing.")
                return
        elif editor_key not in st.session_state:
            template = self.administration.template(kind)
            st.session_state[editor_key] = json.dumps(
                template, indent=2, ensure_ascii=False
            )
        st.caption(
            "Edit the source fields below. Creating a record starts with "
            "an example; replace its identifying values."
        )
        content = st.text_area(
            "Source record (JSON)", height=450, key=editor_key
        )
        if st.button(
            "Create record" if action == "Create" else "Save changes"
        ):
            try:
                payload = json.loads(content)
            except json.JSONDecodeError:
                st.error("Enter a valid JSON object.")
                return
            if not isinstance(payload, dict):
                st.error("The source record must be a JSON object.")
                return
            saved = self.administration.save(
                kind,
                payload,
                None if action == "Create" else identifier,
            )
            st.success(f"Record {saved} saved.")

    def record_browser(self, kind):
        text = st.text_input("Find records by name or address")
        if st.session_state.get("record_filter") != (kind, text):
            st.session_state["record_filter"] = (kind, text)
            st.session_state["record_page"] = 1
        page = st.session_state["record_page"]
        rows, has_more = self.administration.browse(kind, text, page)
        st.dataframe(rows, hide_index=True, width="stretch")
        previous, following = st.columns(2)
        if previous.button("Previous records", disabled=page == 1):
            st.session_state["record_page"] = page - 1
            st.rerun()
        if following.button("Next records", disabled=not has_more):
            st.session_state["record_page"] = page + 1
            st.rerun()
        st.caption(f"Page {page}. Use the record ID below.")
