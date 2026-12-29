# OpenTV sur Dokploy : de la première scène Blender au clip sonorisé

**Cible : VPS CPU, sans achat de GPU.** Les seuils sont des critères de décision proposés. Les mesures du pilote sont consignées ci-dessous.

## État du pilote — 29 décembre 2026

Le déploiement Dokploy à la révision `33bdc54` avait déjà le profil `astra-scene` actif. Hôte x86-64, 8 vCPU, 15,55 Gio de RAM, pas de swap, 379 Gio libres. OpenTV sain, Codex CLI 0.179.0 connecté avec ChatGPT, modèle `codex:astra-scene` annoncé disponible, signal de vie du renderer valide. Isolation et limites conformes au Compose. Aucun redéploiement nécessaire pour les essais synthétiques.

Trois scènes synthétiques exécutées successivement sur le VPS dans des conteneurs éphémères, avec l’image de production `6b02e45d3096`, Blender 4.5.18, 2 vCPU, 3 Gio, `/tmp` de 512 Mio, sans réseau ni volumes de production. Appel direct à `worker.render` : ces mesures ne comprennent ni la génération Astra ni le passage par le canevas.

| Scène | Durée du conteneur | Pic mémoire du conteneur | RAM disponible minimale observée sur l’hôte |
|---|---:|---:|---:|
| Cône animé (référence) | 363,5 s | 499 Mio | 5 847 Mio |
| Anneau en rotation | 370,5 s | 440 Mio | 5 713 Mio |
| Sphère et trois cubes | 380,5 s | 424 Mio | 3 425 Mio |

Chaque MP4 : H.264 muet, 640 × 360, 24 i/s, 120 images, 5 s. Contrôle visuel au début, au milieu et à la fin. Santé HTTP d’OpenTV échantillonnée toutes les 10 s, médianes de 13 à 14 ms, aucune erreur observée. Aucun redémarrage d’OpenTV ni de son renderer. La baisse de RAM sur l’hôte ne peut pas être imputée au seul renderer.

**Premier essai depuis le canevas :** une seule tâche `codex:astra-scene` lancée avec accord sur le quota. Échec de la planification au bout de 180,27 s, avant transmission à Blender. Aucun MP4 produit. Le délai correspond à la limite de 180 s dans `server/providers/astra-scene.ts` ; le message générique et les journaux disponibles ne permettent pas d’établir pourquoi Astra n’a pas rendu de réponse à temps. Aucune relance ni bascule vers un autre fournisseur.

**Deuxième essai autorisé — Orbite turquoise :** la révision `959bde43` déployée via Dokploy porte la planification à 10 min et distingue l’expiration du délai. Les deux projets ont été retrouvés après déploiement. La scène est entrée dans la file Blender en moins de 30 s : le succès ne prouve donc pas que le délai plus long a été nécessaire. Tâche terminée en 337,6 s, sans repli. MP4 récupéré depuis le projet et vérifié par FFprobe : H.264 muet, 640 × 360, 24 i/s, 120 images, 5 s. Six images contrôlées montrent le basculement de l’anneau turquoise autour de la sphère orange. RAM disponible minimale échantillonnée : 6 020 Mio.

**Décision :** conserver une tâche à la fois et 2 vCPU. Ne pas passer en HD à ce stade. La restauration des fichiers projet a été vérifiée avant chiffrement. Restent à tester : restauration depuis la copie chiffrée, annulation et impact sur les autres applications.

**Phase 2 — révision `8b2aac60` déployée sur Dokploy.** L’API annonce `codex:astra-image` en texte → image et `codex:astra-scene` en texte → vidéo et image → vidéo. Les deux projets ont été conservés et le MP4 d’Orbite turquoise a la même empreinte avant et après le déploiement. L’image du renderer déployé, testée sur le VPS dans un conteneur éphémère sans réseau ni volumes de production, a rendu le PNG de référence en 4 s (hors planification). Les données de scène ont été réinsérées et relues localement. Sur Blender local, les pixels de l’aperçu et ceux de la première image de l’animation sont identiques avant encodage. 65 tests ciblés réussis, dont le flux sur le canevas avec doublures de Codex et du worker. À vérifier avec autorisation : un vrai aperçu Astra puis l’animation de son PNG sur le canevas de production, sans deuxième planification.

**Phase 3 — intégration locale, non déployée.** Le profil optionnel `piper` ajoute un service privé de synthèse vocale (Piper 1.9.3, SIWIS fr_FR-medium). [Configuration et crédits](deployment-dokploy.md#voix-française-locale-avec-piper-optionnel). L’intégration utilise le fournisseur compatible OpenAI sans clé, en mode `text-to-speech` avec `local:piper`. Essais reportés : construire l’image, lancer `python3 -B -m unittest discover -s renderer/piper` et `node --experimental-strip-types --test tests/piper.test.ts`, puis générer trois prises sur le canevas avec accents, nombres et noms propres. Vérifier la lisibilité des WAV, l’intelligibilité, la mémoire et le refus sans repli quand le service est arrêté.

**Phase 4 — développement local, non déployé.** [Bruitages locaux et montage avec MCP](deployment-dokploy.md#bruitages-locaux-et-montage-avec-mcp) : `local:sfx` génère un WAV (souffle, impact, clic). `opentv_stitch_video` accepte `protectVoiceover` et `burnSubtitles`. Essais reportés : `node --experimental-strip-types --test tests/local-sfx.test.ts tests/stitch-clip-audio.test.ts tests/mcp-agent.test.ts`, puis le montage de 15 s avec les WAV de Piper et des bruitages. Vérifier la synchro aux coupes, la lisibilité des accents et le refus d’une narration trop longue avant publication.

**Phase 5 — développement local, non déployé.** [Réglages Astra / Blender](deployment-dokploy.md#créer-une-scène-3d-animée-à-partir-de-texte-avec-astra--blender) : 360p et 720p, 16:9, 9:16 et 1:1, 3 à 10 secondes à 24 i/s. Travelling rectiligne à cible fixe et réutilisation d’un PNG de même ratio. Tests reportés : `python3 -B -m unittest discover -s renderer/astra-scene`, puis après build web `node --experimental-strip-types --test tests/astra-scene.test.ts tests/codex-image-browser.test.ts`. Vérifier ensuite un vrai rendu isolé avec la fixture, dont la première image, le mouvement de caméra, le nombre d’images, l’annulation de Blender et FFmpeg et la suppression des temporaires. Pas de publication des nouveaux formats avant mesure sur le VPS.

**Phase 6 — développement local, non déployé.** [Astra Studio](deployment-dokploy.md#piloter-la-production-avec-astra-studio) : guide intégré `opentv://skills/astra-studio` et préfixe `/astra-studio` dans l’agent du canevas. Approbation et reprise pilotées par l’agent sur les prises existantes, sans nouvelle route ni tâche automatique. Contrôles reportés : `npm run skills:check`, puis `node --experimental-strip-types --test tests/skill-distribution.test.ts tests/skill-resource-ownership.test.ts tests/astra-scene.test.ts tests/mcp-agent.test.ts`. En session, vérifier que les modes plan et canevas seul n’exécutent rien, simuler un échec au deuxième plan, puis contrôler que la reprise ne touche ni au premier clip ni aux PNG. Refuser toute nouvelle génération en l’absence d’accord ou si le fournisseur imposé manque.

**Premier livrable :** un MP4 muet de 5 s produit depuis le canevas, lisible après redéploiement. **Livrable final :** trois plans de 5 s, voix française, deux bruitages, sous-titres et export MP4 depuis un seul projet. Valider d’abord le format natif ; ne pas bloquer le montage sur le 720p.

## 1. Avant toute modification du VPS

Depuis une session SSH autorisée, relever les valeurs au repos puis en période chargée. Ne pas publier de `.env`, de sortie complète de `docker inspect` ni de fichiers Codex.

```sh
uname -m
nproc
free -h
df -h / "$(docker info --format '{{.DockerRootDir}}')"
docker compose version
docker network inspect dokploy-network opentv-bifrost --format '{{.Name}} : {{.Driver}}'
docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}'
docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}'
```

- **Arrêt si** architecture autre que `x86_64` (image `linux/amd64`), réseau externe manquant, mémoire `available` inférieure à 6 Gio ou moins de 20 Gio libres sur le stockage Docker. Pour les deux derniers cas, libérer de la marge ou décaler le test ; ne pas purger les volumes. Voir les [prérequis Dokploy](deployment-dokploy.md#préparation-dokploy).
- Noter la révision Git, les images, les profils actifs et le temps de réponse habituel d’OpenTV et des autres services critiques. Prévoir une fenêtre hors pointe pour la compilation et le premier rendu. Les limites du conteneur de rendu ne plafonnent pas la construction des images.
- Suspendre les écritures pendant une sauvegarde cohérente des volumes `opentv-projects`, `opentv-config`, `opentv-runtime` et de la configuration Dokploy. Chiffrer la copie hors VPS : le runtime contient la session Codex. Vérifier la restauration d’un projet dans des volumes distincts. Ne pas lancer un second Compose de recette tel quel : les trois volumes portent des noms fixes et le port local est déjà réservé.

## 2. Activer le pilote existant, sans changer le code

Dans l’application **Docker Compose** de Dokploy, vérifier que la révision contient le [Compose VPS](../docker-compose.vps.yml) et le [renderer](../renderer/astra-scene/Dockerfile). Conserver le chemin `/docker-compose.vps.yml`, les secrets, le domaine, Traefik et les volumes. Dans **Environment**, ajouter `COMPOSE_PROFILES=astra-scene` ou ajouter `astra-scene` à la liste existante séparée par des virgules. Redéployer. Ne créer ni domaine, ni port, ni réseau pour Blender.

Remplacer les deux noms ci-dessous par ceux observés avec `docker ps` après déploiement. Refaire cette sélection si Dokploy recrée les conteneurs.

```sh
APP='nom-du-conteneur-opentv'
RENDER='nom-du-conteneur-astra-scene-renderer'
docker inspect -f '{{.State.Health.Status}}' "$APP"
docker exec "$APP" curl -fsS 'http://127.0.0.1:41730/api/health?media=0'
docker exec "$APP" codex --version
docker exec "$APP" codex login status
docker inspect -f 'network={{.HostConfig.NetworkMode}} readonly={{.HostConfig.ReadonlyRootfs}} {{range .Mounts}}{{.Destination}} {{end}}' "$RENDER"
docker exec "$RENDER" blender --version | head -1
docker exec "$RENDER" ffmpeg -hide_banner -encoders 2>/dev/null | grep -w libx264
docker exec "$APP" node --experimental-strip-types --input-type=module -e 'import { astraWorkerAvailable } from "./server/providers/astra-scene.ts"; const ok = await astraWorkerAvailable(process.env.OPENTV_ASTRA_SCENE_QUEUE); console.log({workerReady:ok}); if (!ok) process.exitCode = 1;'
```

**Attendu :** OpenTV `healthy`, Codex CLI ≥ 0.179.0 connecté avec ChatGPT, Blender 4.5.18, `libx264`, `network=none`, `readonly=true`, seule donnée partagée : `/data/astra-scene-queue`, `workerReady: true`. Le dernier contrôle vérifie le signal de vie de moins de 15 s, pas le succès d’un rendu. Si nécessaire, suivre la [connexion Codex dans OpenTV](deployment-dokploy.md#codex-cli-sur-le-vps). La version de Codex sur le poste de travail ne conditionne pas ce déploiement.

## 3. Valider un plan puis la charge

1. Créer un projet de test 16:9. Choisir **Vidéo → Texte vers vidéo → Codex / Astra Blender Scene** (`codex:astra-scene`). Aucun média connecté, audio désactivé, un seul clip, 5 s, 360p. Exemple : « Caméra fixe, un anneau turquoise tourne lentement autour d’une sphère orange au-dessus d’un socle blanc, lumière douce latérale. »
2. Après accord pour utiliser le quota ChatGPT, générer un plan. Seul le descriptif créatif est envoyé à Astra pour la scène ; le calcul Blender et l’encodage sont sur le VPS. Pas de repli automatique vers un fournisseur payant. Une connexion réussie à Codex ne garantit pas l’accès au modèle.
3. Observer `docker stats` pendant le rendu, notamment la RAM et les autres services. Vérifier à l’œil le mouvement et le cadrage. Télécharger le résultat pour le contrôler avec `ffprobe -v error -show_entries stream=codec_type,codec_name,width,height,r_frame_rate,nb_frames:format=duration -of json clip.mp4` : H.264, 640 × 360, 24 i/s, 120 images, 5 s, aucune piste audio.
4. Si le premier passe, tester deux autres plans en 16:9 : un mouvement plus complexe et une scène avec plusieurs objets. Consigner séparément temps Astra, temps Blender + encodage, pic RAM, erreurs et disponibilité des autres applications. Tester aussi l’annulation et la persistance du MP4 après redéploiement hors rendu.

**Feu vert proposé :** 3 rendus sur 3 réussis, chacun en moins de 20 min côté worker (limite actuelle : 25 min), aucun arrêt par manque de mémoire, au moins 3 Gio de RAM hôte disponibles et pas de doublement durable du temps de réponse des services critiques. Sinon, rester au format pilote et diagnostiquer avant de monter en charge.

| Symptôme | Vérification prioritaire |
|---|---|
| Modèle absent ou grisé | Révision du serveur, profil Compose, session ChatGPT dans OpenTV, `workerReady`, actualisation du catalogue |
| Échec avant le rendu | Accès au modèle Astra, quota, complexité de la scène ; ne pas relancer en boucle |
| Rendu interrompu | `docker inspect -f '{{.State.OOMKilled}} {{.RestartCount}}' "$RENDER"`, `docker exec "$RENDER" df -h /tmp`, délai, validité de la scène |
| Autres applications ralenties | Annuler le rendu ; ne pas augmenter la concurrence ; déplacer les rendus hors pointe |

## 4. Développement par livrables indépendants

| Ordre | Travail à faire | Critère de livraison |
|---|---|---|
| 1. Aperçu et image 3D | Réutiliser la scène JSON validée, rendre une seule image PNG et conserver la scène dans le projet pour l’animation. Séparer la validation d’une image statique de l’exigence de mouvement en vidéo. | Après validation de l’aperçu, animer la même scène sans second appel à Astra ; vérifier la correspondance avec la première image. |
| 2. Voix française | Tester Piper sur CPU avec une voix française dont la licence autorise l’usage visé. Épingler moteur, modèle et somme de contrôle. Sortie WAV importée au projet ; garder Bifrost/ElevenLabs comme choix payant explicite, jamais comme secours automatique. | Écouter trois phrases avec nombres, accents et noms propres. Vérifier durée, intelligibilité et fonctionnement sans Internet une fois le modèle installé. |
| 3. Bruitages et montage | Produire localement quelques effets simples (souffle, impact, clic) avec des paramètres bornés. Réutiliser `stitchClips` et `opentv_stitch_video` pour la voix, les effets, les sous-titres et l’export. | Trois plans assemblés, voix non coupée, effets synchronisés, sous-titres lisibles, MP4 H.264/AAC de 15 s. Si la narration dépasse, ajuster le texte ou le nombre de plans avant l’export. |
| 4. Vertical et HD | Commencer par 360 × 640, puis tester 1280 × 720 et 720 × 1280. Adapter ensemble capacités, validation, cadrage, worker et contrôle de sortie. Garder les séquences longues sous forme de plans courts. | Trois rendus consécutifs par format respectent les mêmes seuils. Ne publier que les formats validés. |
| 5. Agent MCP | Ajouter un skill de production utilisant les outils existants : diagnostic, liste des modèles, prévisualisation, validation humaine, génération séquentielle, montage et contrôle. Tester depuis l’agent local d’OpenTV, sans publier un nouveau point d’accès MCP. | Après un échec au deuxième plan, reprendre à celui-ci sans régénérer le premier ni changer de fournisseur. |

**Budget de départ :** conserver le worker actuel à 2 vCPU, 3 Gio de RAM, 512 Mio de `/tmp` en mémoire et une tâche. Pour la voix, tester 1 vCPU et 1 Gio en séquence, pas en parallèle. Ne pas ajouter de broker ni de nouvelle base de données pour ce pilote mono-utilisateur.

**Avant la HD :** le worker du pilote écrit les 120 PNG avant l’encodage. En RGBA brut, 120 × 1280 × 720 × 4 représentent environ 422 Mio, hors MP4 et autres temporaires ; la taille réelle des PNG varie. La phase 5 remplace cette accumulation par un flux de PNG vers FFmpeg. Mesurer le pic de `/tmp`, qui consomme aussi de la RAM, sans augmenter les limites. Le 720p représente quatre fois plus de pixels que le 360p. Pour tester 4 vCPU, modifier aussi les deux limites de threads Blender dans `worker.py` et `render.py` ; relever seulement `cpus` dans Compose ne suffit pas.

**Points de code :** [capacités](../shared/local-agent-models.ts), [catalogue](../server/providers/codex-media.ts), [contrat serveur](../server/providers/astra-scene.ts), [worker](../renderer/astra-scene/worker.py), [rendu](../renderer/astra-scene/render.py), [montage](../server/media/ffmpeg.ts), [MCP](../server/mcp/tools.ts). Garder le contrat actuel pour les clients existants, versionner toute extension du protocole et refuser les options inconnues. Aucun script généré ne doit être exécuté. Tester hors ligne les entrées invalides, les limites, l’annulation, les sorties et l’absence de repli payant ; compléter les [tests simulés](../tests/astra-scene.test.ts) par un vrai rendu de la [scène de référence](../renderer/astra-scene/fixture.json) dans l’image du worker.

## 5. Retour arrière

Annuler la tâche active, retirer seulement `astra-scene` des profils Dokploy, redéployer et vérifier que le renderer est arrêté. Si Dokploy l’a laissé tourner, arrêter uniquement le conteneur identifié avec `docker stop "$RENDER"`. Si l’application elle-même régresse, redéployer la révision et la configuration précédentes. Ne pas supprimer les volumes ni restaurer une sauvegarde par-dessus des projets récents. Vérifier la santé d’OpenTV, l’ouverture d’un ancien projet, la lecture de ses médias et la protection HTTPS avec authentification.
