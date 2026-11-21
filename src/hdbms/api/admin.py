"""Session-protected source-record administration."""

import re
import secrets

from flask import Blueprint, current_app, request, session

from hdbms.api.transactions import (
    MAX_ID,
    InvalidQuery,
    filters_and_page,
    not_found,
    whole_number,
)
from hdbms.errors import StaleSummary
from hdbms.models.records import FILES, SALE_SORTS, SORT_ORDERS
from hdbms.services.administration import AdministrationService
from hdbms.services.auth import AuthService


admin = Blueprint("admin", __name__)
SUMMARY_WARNING = (
    "The change was saved, but the MRT station summary could not be "
    "refreshed. Run python -m hdbms.cli setup to rebuild it."
)


def _auth():
    username, password = current_app.extensions["hdbms_admin_credentials"]()
    auth = AuthService(username, password)
    auth.authenticated = session.get("admin") is True
    return auth


def _service():
    auth = _auth()
    auth.require()
    repository = current_app.extensions["hdbms_admin_repository"]()
    return AdministrationService(repository, auth)


def _csrf():
    supplied = request.headers.get("X-CSRF-Token", "")
    expected = session.get("csrf_token", "")
    if not expected or not secrets.compare_digest(supplied, expected):
        return {
            "error": {
                "code": "csrf_failed",
                "message": "Refresh the page and try again.",
            }
        }, 403
    return None


def _json_object():
    if not request.is_json:
        raise InvalidQuery("Send a JSON object.")
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise InvalidQuery("Send a valid JSON object.")
    return payload


def _kind(kind):
    if kind not in FILES:
        raise InvalidQuery("Unknown record type.")


def _identifier(value):
    return whole_number("id", value, minimum=1, maximum=MAX_ID)


@admin.get("/session")
def session_status():
    if "csrf_token" not in session:
        session["csrf_token"] = secrets.token_urlsafe(32)
    return {
        "authenticated": session.get("admin") is True,
        "csrf_token": session["csrf_token"],
    }


@admin.post("/login")
def login():
    failed = _csrf()
    if failed:
        return failed
    payload = _json_object()
    if set(payload) != {"username", "password"} or not all(
        isinstance(payload[key], str) for key in ("username", "password")
    ):
        raise InvalidQuery("Enter a username and password.")
    session.pop("admin", None)
    auth = _auth()
    try:
        auth.login(payload["username"], payload["password"])
    except PermissionError:
        return {
            "error": {
                "code": "invalid_credentials",
                "message": "Invalid administrator credentials.",
            }
        }, 401
    session.clear()
    session.permanent = True
    session["admin"] = True
    session["csrf_token"] = secrets.token_urlsafe(32)
    return {"authenticated": True, "csrf_token": session["csrf_token"]}


@admin.post("/logout")
def logout():
    _auth().require()
    failed = _csrf()
    if failed:
        return failed
    session.clear()
    session["csrf_token"] = secrets.token_urlsafe(32)
    return {"authenticated": False, "csrf_token": session["csrf_token"]}


@admin.get("/counts")
def counts():
    if request.args:
        raise InvalidQuery("Counts do not accept query parameters.")
    return {"counts": _service().counts()}


@admin.get("/records/<kind>")
def browse(kind):
    service = _service()
    _kind(kind)
    arguments = request.args.copy()
    if any(len(values) != 1 for _name, values in arguments.lists()):
        raise InvalidQuery("Use one value for each parameter.")
    text = arguments.pop("q", "")
    if text != text.strip() or len(text) > 100:
        raise InvalidQuery("Search text must be at most 100 characters.")
    page = whole_number("page", arguments.pop("page", "1"), minimum=1)
    page_size = whole_number(
        "page_size", arguments.pop("page_size", "20"), minimum=1, maximum=50
    )
    sort = arguments.pop("sort", "id")
    if sort not in SALE_SORTS:
        raise InvalidQuery(f"sort must be one of {', '.join(SALE_SORTS)}.")
    order = arguments.pop("order", "asc")
    if order not in SORT_ORDERS:
        raise InvalidQuery("order must be asc or desc.")
    filters = None
    if kind == "transactions":
        filters = filters_and_page(arguments)[0]
    elif arguments or (sort, order) != ("id", "asc"):
        raise InvalidQuery("Only resale transactions have filters or sorts.")
    items, has_more = service.browse(
        kind, text, page, page_size, filters, sort, order
    )
    return {
        "kind": kind,
        "items": items,
        "page": page,
        "page_size": page_size,
        "has_more": has_more,
    }


@admin.get("/records/<kind>/template")
def template(kind):
    service = _service()
    _kind(kind)
    return {"kind": kind, "record": service.template(kind)}


@admin.get("/records/<kind>/<identifier>")
def read(kind, identifier):
    service = _service()
    _kind(kind)
    record_id = _identifier(identifier)
    try:
        record = service.read(kind, record_id)
    except ValueError as exc:
        if str(exc) == "Record not found.":
            return not_found("not_found", "Record not found.")
        raise
    return {"kind": kind, "id": record_id, "record": record}


@admin.post("/records/<kind>")
def create(kind):
    service = _service()
    failed = _csrf()
    if failed:
        return failed
    _kind(kind)
    record_id = service.save(kind, _json_object())
    return {"kind": kind, "id": record_id}, 201


@admin.put("/records/<kind>/<identifier>")
def update(kind, identifier):
    service = _service()
    failed = _csrf()
    if failed:
        return failed
    _kind(kind)
    record_id = _identifier(identifier)
    try:
        service.save(kind, _json_object(), record_id)
    except ValueError as exc:
        if str(exc) == "Record not found.":
            return not_found("not_found", "Record not found.")
        raise
    return {"kind": kind, "id": record_id}


@admin.delete("/records/<kind>/<identifier>")
def delete(kind, identifier):
    service = _service()
    failed = _csrf()
    if failed:
        return failed
    _kind(kind)
    record_id = _identifier(identifier)
    payload = _json_object()
    if payload.get("confirmed") is not True or set(payload) != {"confirmed"}:
        raise InvalidQuery("Confirm deletion before removing a record.")
    try:
        service.remove(kind, record_id, confirmed=True)
    except ValueError as exc:
        if str(exc) == "Record not found.":
            return not_found("not_found", "Record not found.")
        raise
    return {"kind": kind, "id": record_id, "deleted": True}


@admin.errorhandler(StaleSummary)
def saved_with_stale_summary(exc):
    """The change was saved; only the derived station summary is stale."""
    body = {
        "kind": (request.view_args or {}).get("kind"),
        "id": exc.identifier,
        "warning": SUMMARY_WARNING,
    }
    if request.method == "DELETE":
        body["deleted"] = True
    return body, 201 if request.method == "POST" else 200


@admin.errorhandler(PermissionError)
def denied(_exc):
    return {
        "error": {
            "code": "authentication_required",
            "message": "Sign in as an administrator.",
        }
    }, 401


@admin.errorhandler(InvalidQuery)
def invalid_request(exc):
    return {"error": {"code": "invalid_request", "message": str(exc)}}, 400


@admin.errorhandler(ValueError)
def invalid_record(exc):
    message = str(exc)
    if not re.fullmatch(r"[\w (),.°²–/-]{1,160}", message):
        message = "The record is invalid."
    return {"error": {"code": "invalid_record", "message": message}}, 422
