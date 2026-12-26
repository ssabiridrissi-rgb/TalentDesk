"""Erreur commune au serveur MCP et au backend."""


class ErreurRH(Exception):
    """Erreur prévue par le contrat, avec un code et un message à montrer tel quel."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
