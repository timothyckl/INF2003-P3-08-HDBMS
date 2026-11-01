"""Database failures that other layers handle without driver details."""


class DatabaseUnavailable(RuntimeError):
    """PostgreSQL or MongoDB could not complete an operation."""

    def __init__(self, backend):
        super().__init__(f"{backend} is unavailable.")
        self.backend = backend


class RecordConflict(Exception):
    """A change conflicted with an existing record or constraint."""

    def __init__(self, backend):
        super().__init__(f"{backend} rejected a conflicting change.")
        self.backend = backend
