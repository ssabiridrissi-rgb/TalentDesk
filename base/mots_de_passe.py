"""Empreintes des mots de passe, avec scrypt. Le mot de passe lui-même n'est jamais enregistré."""

import hashlib
import hmac
import secrets


def _calculer(mot_de_passe: str, sel: bytes) -> bytes:
    return hashlib.scrypt(mot_de_passe.encode(), salt=sel, n=2**14, r=8, p=5)


def creer_empreinte(mot_de_passe: str) -> str:
    """Crée une empreinte avec un sel au hasard : deux mots de passe égaux ont des empreintes différentes."""
    sel = secrets.token_bytes(16)
    return f"{sel.hex()}:{_calculer(mot_de_passe, sel).hex()}"


def verifier_mot_de_passe(mot_de_passe: str, empreinte: str) -> bool:
    """Compare un mot de passe avec une empreinte."""
    sel, attendu = (bytes.fromhex(partie) for partie in empreinte.split(":"))
    return hmac.compare_digest(_calculer(mot_de_passe, sel), attendu)
