"""Mesure la qualité de la recherche sur 94 questions, et compare avec des questions sans réponse.

Commande, depuis la racine du projet : uv run --directory ia python -m tests.evaluer_recherche
"""

import json
from pathlib import Path

from rag.recherche import NOMBRE_PASSAGES, rechercher

SANS_REPONSE = [
    "Quelle sera l'augmentation générale l'an prochain ?",
    "Quel est le montant de la prime de fin d'année ?",
    "Y a-t-il une crèche d'entreprise ?",
    "Quelle mutuelle propose l'entreprise ?",
    "Quel est le menu de la cantine demain ?",
    "Qui a gagné la dernière Coupe du monde ?",
]


def trouver_rangs(passages: list, attendus: list) -> list[int]:
    """Renvoie les positions des passages attendus : 1 pour le premier."""
    rangs = []
    for rang, (fragment, _score) in enumerate(passages, start=1):
        infos = fragment.metadata
        if [infos["document"], int(infos["section"].split(".")[0])] in attendus:
            rangs.append(rang)
    return rangs


def evaluer() -> None:
    """Affiche les erreurs et les taux de réussite."""
    questions = json.loads((Path(__file__).parent / "questions_rag.json").read_text(encoding="utf-8"))
    premiers, trouves, scores = 0, 0, []
    for attendu in questions:
        passages = rechercher(attendu["question"])
        rangs = trouver_rangs(passages, attendu["attendu"])
        premiers += rangs[:1] == [1]
        trouves += bool(rangs)
        scores.append(passages[0][1] if passages else 0)
        if rangs[:1] != [1]:
            obtenu = passages[0][0].metadata if passages else {"document": "rien", "section": ""}
            position = f"en position {rangs[0]}" if rangs else "absent"
            print(f"- {attendu['question']}\n  attendu {position}, premier : {obtenu['document']}, {obtenu['section']}")

    print(f"\nBon passage en premier : {premiers}/{len(questions)}")
    print(f"Bon passage parmi les {NOMBRE_PASSAGES} : {trouves}/{len(questions)}")
    print(f"Score du premier passage : de {min(scores):.3f} à {max(scores):.3f}")
    print("\nQuestions sans réponse :")
    for question in SANS_REPONSE:
        passages = rechercher(question)
        print(f"  {passages[0][1] if passages else 0:.3f}  {question}")


if __name__ == "__main__":
    evaluer()
