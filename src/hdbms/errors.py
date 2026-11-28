"""Database failures that other layers handle without driver details."""


class DatabaseUnavailable(RuntimeError):
    """PostgreSQL or MongoDB could not complete an operation."""

    def __init__(self, backend):
        super().__init__(f"{backend} is unavailable.")
        self.backend = backend


class StaleSummary(Exception):
    """A record change was saved, but its derived summary was not rebuilt."""

    def __init__(self, identifier):
        super().__init__("The station summary could not be refreshed.")
        self.identifier = identifier


class RecordConflict(Exception):
    """A change conflicted with an existing record or constraint."""

    def __init__(self, backend):
        super().__init__(f"{backend} rejected a conflicting change.")
        self.backend = backend
