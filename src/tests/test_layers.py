"""Protect the API, service, and database boundaries."""

import ast

from hdbms.config import ROOT


def test_layer_dependencies():
    boundaries = {
        "api": ("streamlit", "pandas", "plotly", "pydeck"),
        "services": (
            "sqlalchemy",
            "pymongo",
            "hdbms.database",
            "hdbms.models.schema",
            "streamlit",
            "pandas",
            "plotly",
            "pydeck",
        ),
        "database": (
            "hdbms.services",
            "streamlit",
            "pandas",
            "plotly",
            "pydeck",
        ),
        "models": ("hdbms.services", "hdbms.database"),
    }
    for layer, forbidden in boundaries.items():
        for path in (ROOT / "src/hdbms" / layer).glob("*.py"):
            for node in ast.walk(ast.parse(path.read_text())):
                names = []
                if isinstance(node, ast.Import):
                    names = [alias.name for alias in node.names]
                elif isinstance(node, ast.ImportFrom):
                    names = [node.module or ""]
                for name in names:
                    assert not any(
                        name == prefix or name.startswith(prefix + ".")
                        for prefix in forbidden
                    ), f"{path.name} imports {name} across a layer boundary"
