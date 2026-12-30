# Publier les packages sur npm

Le projet utilise [Changesets](https://github.com/changesets/changesets) pour gérer les versions et GitHub Actions pour publier sur npm. Une publication réelle doit toujours partir d'une GitHub Release stable : elle ne doit pas être lancée en local.

Ce document est la référence pour la procédure de publication. La politique de versioning (ce qui relève d'une version mineure ou majeure, rapports d'API publique) est décrite dans [`docs/release.md`](docs/release.md).

Huit packages publics sont publiés ensemble sous le scope npm `@glowhop` :

1. `@glowhop/core-tour`
2. `@glowhop/styles-tour`
3. `@glowhop/react-tour`
4. `@glowhop/vue-tour`
5. `@glowhop/angular-tour`
6. `@glowhop/solid-tour`
7. `@glowhop/svelte-tour`
8. `@glowhop/vanilla-tour`

Le playground est privé et n'est jamais publié.

## Configuration initiale

### Organisation npm

L'organisation npm `glowhop` doit exister et le compte chargé de l'initialisation doit avoir les droits de publication sur ce scope. L'authentification à deux facteurs doit être activée.

### Trusted Publishing

Chaque package existant sur npm doit autoriser le workflow GitHub Actions qui réalise la publication. Dans les réglages npm de chacun des huit packages, configurer un **Trusted Publisher** avec les valeurs suivantes :

- fournisseur : `GitHub Actions`
- organisation ou utilisateur GitHub : `Glowhop`
- dépôt : `GlowTour.js`
- nom du workflow : `release.yml`
- environnement : aucun
- action autorisée : `npm publish`

Cette configuration utilise OIDC. Aucun `NPM_TOKEN` permanent ne doit être ajouté au workflow de release.

Un Trusted Publisher ne peut être configuré que pour un package qui existe déjà sur npm. Pour un nouveau package, suivre d'abord la procédure ci-dessous. Une configuration qui n'a servi à aucune publication dans les deux jours expire.

Documentation npm : [Trusted publishing for npm packages](https://docs.npmjs.com/trusted-publishers/).

### Ajouter un nouveau package

`release.yml` ne peut pas publier un nom encore absent de npm. Il faut d'abord créer le package avec une publication en attente (*staged publishing*) : npm crée alors une version publique vide, `0.0.0-stage`, et garde le contenu envoyé en attente d'une approbation qui ne sera pas donnée. À faire le jour de la GitHub Release, une fois la PR de version fusionnée. Ne pas amorcer le package depuis un poste local.

1. Sur npm, créer un token granulaire : permission `Read and write (stage only)`, scope `@glowhop`, expiration la plus courte. L'enregistrer comme secret GitHub `NPM_BOOTSTRAP_TOKEN`.
2. Depuis `main`, créer la branche `bootstrap/npm` et y ajouter `.github/workflows/bootstrap-npm.yml`, en remplaçant `<id>` par le dossier du package :

   ```yaml
   name: Bootstrap npm package
   on:
     push:
       branches: [bootstrap/npm]
   permissions:
     contents: read
   jobs:
     stage:
       runs-on: ubuntu-latest
       steps:
         - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
           with:
             persist-credentials: false
         - uses: oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6 # v2.2.0
           with:
             bun-version: 1.3.12
         - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
           with:
             node-version: 22.14.0
             registry-url: https://registry.npmjs.org
         - run: npm install --global npm@11.21.0
         - run: bun install --frozen-lockfile
         - run: bun run build
         - run: npm pkg set version=0.0.0-bootstrap.0
           working-directory: packages/<id>/dist
         - run: npm stage publish ./packages/<id>/dist --access public --tag bootstrap
           env:
             NODE_AUTH_TOKEN: ${{ secrets.NPM_BOOTSTRAP_TOKEN }}
   ```

3. Pousser la branche, puis vérifier que le package existe sur npm.
4. Dans l'onglet « Staged Packages » de npm, rejeter `0.0.0-bootstrap.0`.
5. Configurer le Trusted Publisher du package comme ci-dessus, en cochant `npm publish` : par défaut, npm n'autorise que `npm stage publish`.
6. Révoquer le token, supprimer le secret GitHub et la branche `bootstrap/npm`, sans la fusionner.
7. Publier la GitHub Release dans les deux jours.

Documentation npm : [Staged publishing](https://docs.npmjs.com/staged-publishing).

## Processus pour chaque version

### 1. Créer un Changeset

Toute PR qui modifie le comportement publié doit contenir un Changeset :

```bash
bun run changeset
```

Choisir le niveau de version approprié :

- `patch` (`1.2.3` → `1.2.4`) : correction compatible avec l'API actuelle ;
- `minor` (`1.2.3` → `1.3.0`) : nouvelle fonctionnalité rétrocompatible ;
- `major` (`1.2.3` → `2.0.0`) : changement incompatible.

Sélectionner les packages concernés et écrire un résumé factuel destiné au changelog. Tous les packages publics appartiennent au même groupe de versions : le niveau le plus élevé demandé détermine leur prochaine version commune.

Commiter le fichier généré dans `.changeset/` avec les modifications concernées.

### 2. Fusionner la PR fonctionnelle

Fusionner la PR dans `main` après validation de la CI. Le workflow `Changesets` crée ou met alors à jour une PR de version.

### 3. Fusionner la PR de version

Vérifier que la PR de version :

- applique la même version aux huit packages publics ;
- met à jour les changelogs attendus ;
- consomme les fichiers Changesets concernés ;
- retire les mentions de version à venir (« the upcoming 1.4 ») de la documentation et des README, comme le prévoit [`docs/release.md`](docs/release.md#documentation-of-an-unreleased-version) ;
- passe toute la CI.

Fusionner ensuite cette PR dans `main`.

### 4. Publier la GitHub Release

Créer une GitHub Release depuis le commit de la PR de version fusionnée :

1. utiliser un tag au format exact `vX.Y.Z`, par exemple `v1.3.0` ;
2. faire correspondre le tag à la version présente dans les `package.json` ;
3. cibler un commit appartenant à `main` ;
4. publier une release stable, sans activer l'option de préversion.

La publication de la GitHub Release déclenche le workflow `Publish release`. Celui-ci exécute les contrôles, les tests, les builds, la validation des archives, puis publie les versions absentes de npm dans l'ordre indiqué plus haut.

Le workflow peut être relancé après un échec partiel : les packages dont la version existe déjà sur npm sont ignorés et la publication reprend sur les suivants.

## Vérification locale sans publication

Les artefacts peuvent être vérifiés localement sans modifier npm :

```bash
bun run check
bun run typecheck
bun test
bun run test:browser
bun run build
bun run pack
bun run test:tarballs
bun run --cwd apps/playground build
bun run --cwd apps/website build
bun run release:prepare
bun run release:publish -- --dry-run
```

Ne jamais exécuter directement `npm publish` depuis un poste local.

## Corriger une version défectueuse

Une version npm publiée est immuable : ne jamais essayer de la remplacer ou de réutiliser son numéro.

1. Déprécier la version défectueuse sur npm avec une raison concise.
2. Préparer un Changeset de niveau `patch` contenant la correction.
3. Publier une nouvelle version avec le processus normal décrit ci-dessus.
