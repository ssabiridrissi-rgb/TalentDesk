"""PDF d'une attestation, avec un QR code qui mène à la page de vérification."""

import io
from datetime import date
from xml.sax.saxutils import escape

from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib.colors import HexColor
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Paragraph

from backend.configuration import lire_url_interface
from base.modeles import Demande

LARGEUR, HAUTEUR = A4
MARGE = 25 * mm
COTE_QR = 30 * mm
ENCRE, GRIS, TRAIT, ACCENT = (HexColor(code) for code in ("#1c2433", "#667085", "#d0d5dd", "#2f5bd7"))
MOIS = "janvier février mars avril mai juin juillet août septembre octobre novembre décembre".split()
TEXTE = ParagraphStyle("texte", fontName="Helvetica", fontSize=11.5, leading=18, textColor=ENCRE)
TITRE = ParagraphStyle("titre", TEXTE, fontName="Helvetica-Bold", fontSize=20, leading=26, alignment=TA_CENTER)
NOTE = ParagraphStyle("note", TEXTE, fontSize=9, leading=13, textColor=GRIS)


def ecrire_date(jour: date) -> str:
    return f"{'1er' if jour.day == 1 else jour.day} {MOIS[jour.month - 1]} {jour.year}"


def ecrire_paragraphes(demande: Demande) -> list[str]:
    """Texte de l'attestation. Le salaire apparaît seulement dans une attestation de salaire."""
    employe, contrat = demande.employe, demande.employe.contrat
    nature = "à durée indéterminée (CDI)" if contrat.type_contrat == "CDI" else "à durée déterminée (CDD)"
    if contrat.date_fin:
        nature += f", jusqu'au {ecrire_date(contrat.date_fin)}"
    paragraphes = [
        "Le service des ressources humaines de TalentDesk atteste que :",
        f"<b>{escape(employe.nom_complet)}</b> travaille dans notre entreprise depuis le "
        f"<b>{ecrire_date(contrat.date_embauche)}</b>, avec un contrat {nature}.",
        f"Poste occupé : <b>{escape(employe.poste)}</b>, service {escape(employe.service.nom)}.",
    ]
    if demande.sous_type == "salaire":
        salaire = f"{contrat.salaire:,}".replace(",", " ")
        paragraphes.append(f"Salaire mensuel : <b>{salaire} dirhams</b>.")
    paragraphes.append("Cette attestation est délivrée à sa demande, pour servir et valoir ce que de droit.")
    return paragraphes


def ecrire(page: Canvas, texte: str, style: ParagraphStyle, haut: float, largeur: float = LARGEUR - 2 * MARGE) -> float:
    """Écrit un paragraphe et renvoie la hauteur où il se termine."""
    paragraphe = Paragraph(texte, style)
    _, hauteur = paragraphe.wrap(largeur, HAUTEUR)
    paragraphe.drawOn(page, MARGE, haut - hauteur)
    return haut - hauteur


def dessiner_entete(page: Canvas, numero: str, emise_le: date) -> None:
    page.setFillColor(ACCENT)
    page.rect(0, HAUTEUR - 6 * mm, LARGEUR, 6 * mm, stroke=0, fill=1)
    page.setFont("Helvetica-Bold", 16)
    page.drawString(MARGE, HAUTEUR - 27 * mm, "TalentDesk")
    page.setFillColor(GRIS)
    page.setFont("Helvetica", 9.5)
    page.drawString(MARGE, HAUTEUR - 33 * mm, "Service des ressources humaines")
    page.drawRightString(LARGEUR - MARGE, HAUTEUR - 27 * mm, f"Demande {numero}")
    page.drawRightString(LARGEUR - MARGE, HAUTEUR - 33 * mm, f"Émise le {ecrire_date(emise_le)}")


def dessiner_verification(page: Canvas, code: str) -> None:
    """Ajoute le code, son adresse et le QR code en bas de page."""
    adresse = f"{lire_url_interface()}/verifier/{code}"
    page.setStrokeColor(TRAIT)
    page.line(MARGE, 74 * mm, LARGEUR - MARGE, 74 * mm)
    texte = (
        f"<b>Vérifier ce document</b><br/>Scannez le code ou ouvrez :<br/>{escape(adresse)}<br/>Code : <b>{code}</b>"
    )
    ecrire(page, texte, NOTE, 68 * mm, LARGEUR - 2 * MARGE - COTE_QR - 8 * mm)
    ecrire(page, "Document fictif, créé pour un projet d'études. Il n'a aucune valeur juridique.", NOTE, 28 * mm)

    qr = QrCodeWidget(adresse, barLevel="M")
    gauche, bas, droite, haut = qr.getBounds()
    echelle = [COTE_QR / (droite - gauche), 0, 0, COTE_QR / (haut - bas), 0, 0]
    dessin = Drawing(COTE_QR, COTE_QR, transform=echelle)
    dessin.add(qr)
    dessin.drawOn(page, LARGEUR - MARGE - COTE_QR, 39 * mm)


def creer_pdf(demande: Demande) -> bytes:
    """Crée le document à chaque téléchargement, à partir du dossier. Aucun fichier ne reste sur le serveur."""
    attestation = demande.attestation
    titre = "Attestation de salaire" if demande.sous_type == "salaire" else "Attestation de travail"
    tampon = io.BytesIO()
    page = Canvas(tampon, pagesize=A4)
    page.setTitle(f"{titre}, {demande.employe.nom_complet}")
    page.setAuthor("TalentDesk")

    dessiner_entete(page, demande.numero, attestation.emise_le)
    haut = ecrire(page, titre, TITRE, HAUTEUR - 62 * mm) - 14 * mm
    for paragraphe in ecrire_paragraphes(demande):
        haut = ecrire(page, paragraphe, TEXTE, haut) - 5 * mm
    signataire = escape(demande.validation.validateur.nom_complet)
    ecrire(page, f"Pour le service RH,<br/><b>{signataire}</b>", TEXTE, haut - 8 * mm)
    dessiner_verification(page, attestation.code)
    page.save()
    return tampon.getvalue()
