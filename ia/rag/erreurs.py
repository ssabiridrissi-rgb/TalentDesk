"""Erreurs du RAG, avec un code que l'interface peut utiliser."""


class ErreurDocument(Exception):
    """Un document ne peut pas être utilisé. Le message est écrit pour l'utilisateur."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
