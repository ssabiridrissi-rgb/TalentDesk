import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";

type Commun = { libelle: string; aide?: ReactNode; erreur?: string | null };
type Attributs = { id: string; "aria-describedby"?: string; "aria-invalid"?: true };

/** Relie le nom du champ, son aide et son erreur : un lecteur d'écran lit les trois. */
function Enveloppe({ libelle, aide, erreur, children }: Commun & { children: (attributs: Attributs) => ReactNode }) {
  const id = useId();
  const decrit = [aide && `${id}-aide`, erreur && `${id}-erreur`].filter(Boolean).join(" ");
  return (
    <div className="champ">
      <label htmlFor={id}>{libelle}</label>
      {children({ id, "aria-describedby": decrit || undefined, "aria-invalid": erreur ? true : undefined })}
      {aide && (
        <p className="aide" id={`${id}-aide`}>
          {aide}
        </p>
      )}
      {erreur && (
        <p className="texte-erreur" id={`${id}-erreur`}>
          {erreur}
        </p>
      )}
    </div>
  );
}

export function ChampTexte({ libelle, aide, erreur, ...reste }: Commun & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Enveloppe libelle={libelle} aide={aide} erreur={erreur}>
      {(attributs) => <input {...reste} {...attributs} />}
    </Enveloppe>
  );
}

export function ChampLong({ libelle, aide, erreur, ...reste }: Commun & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Enveloppe libelle={libelle} aide={aide} erreur={erreur}>
      {(attributs) => <textarea rows={3} {...reste} {...attributs} />}
    </Enveloppe>
  );
}

type Options = Record<string, string>;

/** Liste déroulante. `options` relie chaque valeur au texte affiché ; `vide` ajoute un premier choix sans valeur. */
export function ChampListe({
  libelle,
  aide,
  erreur,
  options,
  vide,
  ...reste
}: Commun & { options: Options; vide?: string } & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Enveloppe libelle={libelle} aide={aide} erreur={erreur}>
      {(attributs) => (
        <select {...reste} {...attributs}>
          {vide !== undefined && <option value="">{vide}</option>}
          {Object.entries(options).map(([valeur, texte]) => (
            <option key={valeur} value={valeur}>
              {texte}
            </option>
          ))}
        </select>
      )}
    </Enveloppe>
  );
}

/** Choix unique parmi quelques options visibles. */
export function ChoixUnique<V extends string>({
  libelle,
  nom,
  options,
  valeur,
  surChoix,
}: Readonly<{
  libelle: string;
  nom: string;
  options: Record<V, string>;
  valeur: V;
  surChoix: (valeur: V) => void;
}>) {
  return (
    <fieldset className="choix">
      <legend>{libelle}</legend>
      <div className="choix-options">
        {(Object.entries(options) as [V, string][]).map(([cle, texte]) => (
          <label key={cle}>
            <input type="radio" name={nom} value={cle} checked={valeur === cle} onChange={() => surChoix(cle)} />
            <span>{texte}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Place le curseur sur le premier champ en erreur, après l'affichage des messages. */
export function montrerPremiereErreur(formulaire: HTMLFormElement): void {
  requestAnimationFrame(() => formulaire.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
}
