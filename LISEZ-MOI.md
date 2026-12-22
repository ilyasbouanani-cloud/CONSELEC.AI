# Conso GTE — suivi de consommation (électrique vs essence)

Application web installable (PWA), sans compte, sans serveur de données, sans publicité ni statistiques.
Les données restent dans le stockage local de l'iPhone. Technologie : HTML, CSS et JavaScript simples, sans dépendance ni étape de compilation.

## Contenu du dossier
- `index.html`, `css/style.css`, `js/app.js` : l'interface
- `js/calc.js` : les calculs (mêmes formules que le classeur)
- `js/importer.js` + `vendor/` : lecture des PDF et CSV
- `sw.js` + `manifest.webmanifest` + `icons/` : installation et mode hors connexion

## 1. Essayer sur ton ordinateur
Dans le dossier : `python3 -m http.server 8080`, puis ouvre http://localhost:8080

## 2. La rendre accessible depuis l'iPhone
Safari n'active le mode hors connexion et l'installation « comme une app » que sur une adresse **HTTPS**.
Il faut donc déposer ces fichiers (statiques, sans données) sur un hébergement HTTPS gratuit. Au choix :
- **Netlify Drop** (app.netlify.com/drop) : glisser-déposer le dossier, tu obtiens une adresse en `https://…`
- **GitHub Pages** ou **Cloudflare Pages** : publier le dossier comme site statique

L'hébergeur ne sert que les fichiers de l'application. Tes données ne quittent jamais l'iPhone.
(Une adresse locale en `http://192.168…` permet d'afficher l'app, mais pas de l'utiliser hors connexion.)

## 3. Installer sur l'iPhone
1. Ouvre l'adresse HTTPS dans **Safari**.
2. Bouton **Partager** → **Sur l'écran d'accueil** → **Ajouter**.
3. Lance l'app **depuis l'icône**. Après une première ouverture avec réseau, elle marche hors connexion.

⚠️ Les données de Safari et celles de l'icône d'écran d'accueil sont séparées : saisis tout depuis l'icône.

## 4. Sauvegarde
Réglages → **Exporter la sauvegarde (.json)** (enregistrer dans Fichiers). **Importer** permet de fusionner ou de remplacer.
Un export `.csv` est aussi disponible pour Excel. Pense à sauvegarder régulièrement : si l'app est supprimée de l'iPhone, les données le sont aussi.

## 5. Mettre à jour l'application
Remplace les fichiers sur l'hébergeur (GitHub) et change `conso-gte-v17` en `v18` dans `sw.js` (le numéro doit changer à chaque version). À l'ouverture suivante, l'app détecte la nouvelle version, se met à jour et se recharge toute seule.
Les données déjà saisies (anciennes recharges maison / extérieur / pleins) sont converties automatiquement au nouveau format.

## Import de relevés (PDF ou CSV)
Ajouter → **Choisir un PDF ou un CSV…** (plusieurs fichiers possibles). Tout est lu sur l'iPhone, rien n'est envoyé.
Formats reconnus automatiquement :
- **Facture Ze-Watt** (PDF) : une entrée par recharge, kWh et prix TTC ;
- **Rapport de sessions Wallbox** (PDF) : une entrée par session, avec contrôle du total du document ;
- **Reçu Electroverse** (PDF, ex. Belib') : kWh consommés et montant payé ;
- **CSV** : colonnes reconnues par leur nom (date, kWh ou km ou litres, coût…). Un modèle est téléchargeable dans l'app.
Un écran de vérification s'affiche avant l'ajout : lignes à cocher, doublons détectés (un même fichier réimporté ne crée rien de plus), option « regrouper par jour ».
La lecture des PDF utilise pdf.js (licence Apache 2.0, dossier `vendor/`), embarqué dans l'app.

## Saisie
- **Électricité** : quantité en kWh ou en km, coût en €/kWh ou en prix total. Les km et les kWh se convertissent avec 31 km pour 7 kWh.
- **Essence** : litres, coût en €/L ou en prix total.
- Résultats et comparaison avec le SP98 et le diesel (mêmes km) recalculés à chaque frappe.

## Seuils de couleur
Coût électrique aux 100 km : **orange** dès qu'il atteint celui du diesel, **rouge** dès qu'il atteint celui du SP98 (prix au litre × consommation fixe : 6,1 L/100 km pour le SP98, 5,3 pour le diesel). Les prix au litre sont modifiables dans Réglages.

## Calculs (références au classeur « GTE »)
| Calcul | Formule | Cellule |
|---|---|---|
| Km ↔ kWh | km = kWh × 31 ÷ 7 | E2 |
| Coût recharge | €/kWh × kWh, ou prix total saisi | G2 |
| €/kWh payé | coût ÷ kWh (le 3,8 du classeur est remplacé par 31/7) | F3 |
| €/100 km électrique | coût × 100 ÷ km | H2, H3 |
| €/100 km carburant (référence) | €/L × L/100 km | K2, K3 |
| Durée, minutes, prix (au temps) | kWh ÷ kW ; × 60 ; × €/min | F6, G6, H6 |
| Gain (ajout) | coût des mêmes km en carburant − coût électrique payé | — |

Ajouts par rapport au classeur : gain cumulé contre SP98 et diesel, courbes, seuils de couleur, saisie en km ou kWh, équivalent €/kWh dans le simulateur.
Non repris : la cellule B6 (8,4), utilisée par aucune formule.


## Simulateur, historique, accueil (V5)
- **Simulateur** : énergie en kWh ou en km, prix à la minute, au kWh ou au total ; puissance fixe de 3,7 kW. Le prix passe en orange (≥ diesel) ou en rouge (≥ SP98) selon le coût aux 100 km, avec le tableau « mêmes km en essence ».
- **Historique** : barre de recherche (date, lieu, montant, type).
- **Accueil** : carte « Prix du kWh comparé à l'essence » ; le bloc « Dernières entrées » est retiré.
- **Réglages** : prix au litre et consommation (L/100 km) du SP98 et du diesel sont modifiables.

## Prix des carburants automatiques (V6)
- À chaque ouverture (si l'option est activée dans Réglages), l'app interroge les données publiques « Prix des carburants en France » (data.economie.gouv.fr) et remplace les prix au litre **SP98** et **gazole** par le prix **le plus bas** parmi les stations du code postal (91090 par défaut ; repli sur le département si aucune station du code postal n'a les deux prix).
- C'est la seule requête réseau de l'app : aucune donnée personnelle n'est envoyée (ton adresse IP est visible du serveur, comme pour tout site). Hors ligne ou en cas d'erreur, les derniers prix sont conservés.
- Désactive l'option pour garder des prix saisis à la main. Les consommations (L/100 km) restent les tiennes.
- Accueil : liens vers Electroverse, Chargemap et Ze-Watt.

## Historique des prix et logos (V7)
- L'app garde **un relevé de prix SP98 / gazole par jour** (mise à jour automatique ou saisie manuelle). Chaque recharge est comparée au prix du carburant **de son jour** (avant le premier relevé : le plus ancien connu). Les moyennes de l'accueil, les courbes (seuils orange/rouge qui bougent dans le temps), l'historique et l'export CSV suivent cette règle. Le simulateur et l'ajout d'une entrée utilisent le prix de la date choisie.
- Logos : dépose `electroverse.png`, `chargemap.png` et `zewatt.png` dans `icons/logos/` (fond transparent, ~200 px de large). Sans fichier, le nom de l'appli s'affiche à la place.

- Couleurs des trois boutons d'applis : à la fin de `css/style.css` (`.ap-electroverse`, `.ap-chargemap`, `.ap-zewatt`). Le lien Electroverse ouvre sa fiche App Store (l'appli si elle est installée).

## Import de documents : vérification (V8)
- Lecture **100 % sur l'iPhone, sans IA en ligne** : le PDF est lu par des règles précises (formats Ze-Watt, Wallbox, Electroverse). Rien n'est envoyé nulle part.
- Écran de vérification : chaque ligne montre date, heure, quantité, montant, prix par kWh et coût aux 100 km. Le crayon ✎ permet de corriger une valeur.
- Valeur absente ou illisible → ligne « À compléter » (non importable tant qu'elle n'est pas remplie, jamais devinée). Valeur douteuse (prix inhabituel, date future, montant à 0 €) → pastille orange « À vérifier ».
- Doublons : un document déjà importé est reconnu (identifiant du reçu, ou date + quantité + montant) et sa ligne est décochée, étiquetée « Déjà présent ».
- Un PDF d'un autre format est refusé avec une explication au lieu de créer des champs au hasard.

## Lecture de documents par IA — Gemini (V9)
- **Quand** (V10) : **tous** les PDF passent par l'IA. La lecture « maison » des formats Ze-Watt, Wallbox et Electroverse a été retirée. Sur l'iPhone, l'app ne fait plus qu'extraire le texte du PDF ; un bouton « Lire avec l'IA (Gemini) » apparaît ensuite. Les CSV restent lus localement.
- **Ce qui part** : uniquement le **texte** du PDF (extrait sur l'iPhone), jamais le fichier. Avant l'envoi, l'app masque tes « mots à masquer » (Réglages : nom, rue, code postal, n° de badge…) ainsi que les e-mails, téléphones, IBAN et numéros de carte, puis te montre le texte exact qui sera envoyé. Rien ne part sans ton « Envoyer ».
- **Où** : directement de l'iPhone vers `generativelanguage.googleapis.com` (API Gemini de Google). Aucun autre serveur, aucun Google Drive.
- **Clé** : à créer dans Google AI Studio, collée dans Réglages. Elle reste dans le stockage local de l'iPhone (clé `conso-gte:ai`), n'est jamais exportée dans la sauvegarde. Quiconque aurait accès à ton iPhone déverrouillé et à Safari pourrait la lire : utilise une clé dédiée à cette app, que tu peux supprimer dans AI Studio.
- **Pas d'invention** : chaque date, quantité et montant renvoyé par l'IA est recherché tel quel dans le texte envoyé ; sinon il est vidé et la ligne passe en « À compléter ». Les doublons sont détectés comme pour les autres imports.
- Modèle par défaut : `gemini-flash-latest` (modifiable dans Réglages).

- V10.1 : consigne à l'IA renforcée (tableaux de PDF aplatis, toutes les sessions d'un relevé), lecture tolérante aux noms de champs et aux nombres écrits en texte, et panneau « Réponse brute de l'IA (diagnostic) » sous chaque document lu.

## Choix du modèle Gemini (V10.2)
- Réglages › Lecture par IA : **modèle principal** et **modèle de secours** (listes déroulantes). « Charger la liste des modèles de ma clé » interroge Google pour n'afficher que les modèles que ta clé peut utiliser.
- Modèle saturé (erreur 503, ou 500/502/504) : 2 nouveaux essais espacés, puis bascule sur le modèle de secours. Quota atteint (429) ou modèle introuvable (404) : bascule immédiate.
- L'ancien alias `gemini-flash-latest` (toujours le dernier modèle, souvent saturé) n'est plus utilisé par défaut. Le modèle réellement utilisé s'affiche dans le panneau de diagnostic.
- Les limites de requêtes de l'offre gratuite sont propres à chaque modèle : voir Google AI Studio › Rate limit.

## V10.3 : kWh et masquage
- Réponse de l'IA : toutes les clés sont désormais obligatoires (`null` si l'info est absente), avec une description par champ (l'énergie est le nombre suivi de « kWh », colonne « Total energy » d'un rapport Wallbox). Avant, un modèle léger pouvait omettre les kWh.
- Masquage : un e-mail, même tronqué (`nom@yah...`), est masqué ; son prénom et son nom sont ensuite masqués partout dans le texte. Un numéro de téléphone n'est plus confondu avec une date + heure.

## Images et bulles d'aide (V11)
- **Images** : tu peux choisir une capture d'écran ou une photo (PNG, JPEG, HEIC, WebP) comme un PDF. Comme l'app ne peut pas repérer ton nom ou ton adresse sur une image, **tu traces toi-même des rectangles noirs** dessus (doigt) avant l'envoi. Seule l'image redimensionnée (2000 px max) et ré-encodée en JPEG, donc sans métadonnées (GPS, appareil), part vers Gemini.
- **Contrôle** : sur une image, il n'y a pas de texte du document pour vérifier l'IA. Elle doit donc recopier la ligne lue (« preuve ») ; une valeur absente de cette preuve est supprimée. Toutes les lignes arrivent **décochées**, avec la mention « lue sur une image » : compare avec ta capture, puis coche.
- **Bulles d'aide** : les textes explicatifs sont remplacés par un petit « i » à côté du titre ou du champ ; toucher le « i » ouvre l'explication. Les informations qui changent (prix des seuils, date de la dernière mise à jour des prix, doublons) restent affichées.

- V11.1 : bouton d'import renommé « Insère ta facture » ; courbes de l'accueil lissées (interpolation sans dépassement), points plus petits au-delà de 24 recharges.
