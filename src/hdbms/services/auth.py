"""One configured administrator, with sign-in state per browser session."""


class AuthService:
    def __init__(self, username, password):
        self.username = username
        self.password = password
        self.authenticated = False

    def login(self, username, password):
        self.authenticated = False
        if (
            not self.password
            or username != self.username
            or password != self.password
        ):
            raise PermissionError("Invalid administrator credentials.")
        self.authenticated = True

    def require(self):
        if not self.authenticated:
            raise PermissionError(
                "Sign in as an administrator to change records."
            )

    def logout(self):
        self.authenticated = False
