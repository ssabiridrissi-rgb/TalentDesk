"""Valeurs des règles, lues dans corpus/regles.json.

Les documents lus par l'assistant sont créés à partir du même fichier : la règle appliquée et la règle
expliquée sont donc toujours les mêmes.
"""

import json
from pathlib import Path

_CONTENU = json.loads((Path(__file__).parents[1] / "corpus" / "regles.json").read_text(encoding="utf-8"))

REGLES: dict = {regle["id"]: regle["valeur"] for regle in _CONTENU["regles"]}
JOURS_FERIES: list[dict] = _CONTENU["jours_feries"]
