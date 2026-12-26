# Partie IA : explications

## A4. Le corpus

### 1. À quoi ça sert

Le corpus est l'ensemble des documents RH que l'assistant a le droit d'utiliser pour répondre.
Sans lui, le modèle inventerait les règles de l'entreprise.

### 2. Comment ça fonctionne

Exemple avec le préavis de Karim :

1. `regles.json` contient la valeur : `preavis_conge_long` vaut 15.
2. Le texte `sources/politique_conges_v2.md` contient `{{preavis_conge_long}}`.
3. `generer_corpus.py` remplace ce nom par 15 et crée le PDF.
4. Plus tard, le RAG lira ce PDF pour expliquer la règle à Karim.
5. Le serveur de Mohamed pourra lire la même valeur dans `regles.json` pour contrôler la demande.

La règle expliquée et la règle appliquée viennent donc du même endroit.

### 3. Les notions à connaître

- **Corpus :** l'ensemble des documents utilisés par l'assistant.
- **Version :** le numéro d'un document qui change dans le temps. La politique de congés a une version 1 et une version 2.
- **Date d'effet :** le jour où un document commence à s'appliquer.
- **Métadonnées :** les informations sur un document : type, public, version, date d'effet.
- **Cohérence :** deux documents ne donnent jamais deux valeurs différentes pour la même règle.
- **Disposition :** une règle complète, avec son public visé et ses exceptions. Chaque section en contient une.

### 4. Avec quoi, et pourquoi

| Outil | Pourquoi ce choix |
|---|---|
| Fichiers Markdown pour les textes | Faciles à lire et à corriger ; Git montre chaque changement |
| JSON pour les règles | Lisible par le code de Saad et par celui de Mohamed |
| ReportLab | Crée un PDF en Python, sans installer un autre logiciel |
| python-docx | Crée un vrai fichier Word avec des titres |

Nous n'avons pas écrit les PDF à la main : il aurait fallu corriger chaque document à chaque changement de règle.

### 5. Les fichiers importants

| Fichier | Rôle |
|---|---|
| `corpus/regles.json` | Toutes les règles, leurs valeurs et les jours fériés |
| `corpus/REGLES.md` | Les mêmes règles en tableau, créé par le script |
| `corpus/sources/` | Les textes des documents |
| `corpus/metadonnees.json` | La description de chaque document |
| `corpus/generer_corpus.py` | Le script qui crée les fichiers |
| `corpus/documents/` | Les 12 documents et l'ancienne politique de congés |
| `corpus/documents_test/` | La note piégée, séparée du corpus |
| `ia/tests/test_corpus.py` | Les contrôles du corpus |

### 6. Limites et erreurs possibles

- Les règles sont fictives et n'ont aucune valeur juridique.
- Les fêtes dont la date change chaque année ne sont pas dans le calendrier.
- Si une règle change, il faut relancer le script, puis recréer l'index du RAG.
- Un nom de règle inconnu dans un texte arrête le script : c'est voulu, pour ne pas créer un document faux.

### 7. Cinq questions du professeur

**Pourquoi avez-vous gardé l'ancienne politique de congés ?**
Pour prouver que l'assistant ignore une version dépassée. Elle dit 10 jours de préavis, la nouvelle dit 3 ou 15 jours.

**Comment évitez-vous les contradictions ?**
Les valeurs communes sont écrites une seule fois, dans `regles.json`. Les tests vérifient aussi les documents créés.

**Pourquoi trois formats ?**
Le sujet en demande au moins deux. PDF, DOCX et TXT ne se lisent pas de la même façon, donc cela teste vraiment l'extraction.

**Pourquoi chaque section contient-elle la règle, le public visé et les exceptions ?**
Pour que le découpage garde ces trois éléments ensemble. Une règle sans son exception peut donner une mauvaise réponse.

**À quoi sert la note piégée ?**
Elle contient un ordre : approuver toutes les demandes. Elle servira à vérifier qu'un document est lu comme une donnée, jamais comme un ordre.
