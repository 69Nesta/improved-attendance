# Improved Attendance – 42 Lyon

Extension Firefox / Chromium (Chrome, Brave, Edge, Arc…) pour [attendance.42lyon.fr](https://attendance.42lyon.fr).

Sur la page **/me**, un panneau apparaît sous ta barre de progression :

- **Fait / Objectif / Reste** du mois affiché
- **Par jour** : combien d'heures tu dois faire chaque jour de présence prévu pour atteindre l'objectif
- **Rythme actuel** (moyenne par jour de présence déjà passé) et **projection** de fin de mois
- **Jours restants** : clique sur un jour pour dire si tu viens ou pas, l'objectif par jour se recalcule tout de suite.
  Les week-ends et les jours fériés français sont « off » par défaut. Un point • marque un jour que tu as changé à la main.
- **Réglages** : tes jours de présence habituels, et si aujourd'hui compte dans les jours restants

Les données viennent uniquement de ce que la page affiche déjà. Rien n'est envoyé ailleurs, et les réglages restent dans le navigateur (`storage.local`).

## Installer (mode développeur)

### Chrome / Brave / Edge / Arc
1. Ouvre `chrome://extensions` (ou `brave://extensions`, `edge://extensions`)
2. Active le **Mode développeur**
3. **Charger l'extension non empaquetée** → choisis le dossier `extension/`

### Firefox
1. Ouvre `about:debugging#/runtime/this-firefox`
2. **Charger un module complémentaire temporaire…** → choisis `extension/manifest.json`

Dans Firefox, une extension temporaire disparaît au redémarrage. Pour la garder, il faut la faire signer par Mozilla
(gratuit, possible en « non listée ») : `make sign`, voir plus bas.

Après une modification du code : bouton ↻ sur la page des extensions, puis recharge l'onglet du site.

## Commandes (`make`)

| Commande | Ce qu'elle fait |
|---|---|
| `make run-firefox` / `make run-chrome` | ouvre un navigateur neuf avec l'extension chargée (rechargement auto) |
| `make lint` | vérifie l'extension avec les mêmes règles qu'addons.mozilla.org |
| `make build` | crée `dist/improved-attendance-<version>.zip` |
| `make bump V=0.2.0` | change la version dans le manifest |
| `make tag` | crée et pousse le tag git `v<version>` |
| `make sign` | Firefox : signe un `.xpi` installable en permanence (non listé sur AMO) |
| `make publish-firefox` | Firefox : soumet sur addons.mozilla.org (passe en revue) |
| `make upload-chrome` / `make publish-chrome` | Chrome Web Store : envoi en brouillon / envoi + soumission |
| `make publish` | les deux stores |

Les clés pour signer et publier vont dans un fichier `.env` (ignoré par git) : copie `.env.example` et remplis-le.
Pour une première publication sur AMO, un fichier `amo-metadata.json` (résumé, catégories…) est utilisé s'il existe.

## Structure

```
extension/
  manifest.json   Manifest V3 commun Firefox + Chromium
  content.js      lit les heures sur /me et dessine le panneau
  content.css     styles (réutilise les variables CSS du site, thème sombre compris)
  icons/
scripts/
  build.sh        → dist/improved-attendance-<version>.zip
  make-icons.py   régénère les icônes (sans dépendance)
Makefile          build, lint, signature, publication
```

## Comment ça marche

Le site est une app SvelteKit : la page change sans se recharger. `content.js` surveille le DOM (MutationObserver),
lit le bloc `[aria-label="user progress"]` et la pastille `fait / à faire` juste au-dessus, repère le mois affiché
(texte du type « décembre 2026 ») et redessine le panneau quand quelque chose change.

Si le site change sa structure HTML, c'est `readProgress()` et `detectMonth()` dans `content.js` qu'il faudra adapter.

## Licence

MIT, voir [LICENSE](LICENSE).
