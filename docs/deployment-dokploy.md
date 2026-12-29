# Déploiement OpenTV sur VPS avec Dokploy

## Architecture

```text
Utilisateur
    │ HTTPS + Basic Auth
    ▼
Traefik Dokploy
    │ réseau externe dokploy-network
    ▼
OpenTV :41730
    ├── /data/projects  → volume opentv-projects
    ├── /data/config    → volume opentv-config
    └── /data/runtime   → volume opentv-runtime
```

Le port `41730` n'est publié que sur `127.0.0.1` du VPS : il reste inaccessible depuis Internet, mais permet un tunnel SSH. Traefik fournit aussi l'accès public via HTTPS, le certificat Let's Encrypt et la Basic Auth. Le mode hosted mono-utilisateur est activé uniquement par `docker-compose.vps.yml`.

## Préparation Dokploy

1. Créer une application **Docker Compose** depuis le dépôt GitHub.
2. Sélectionner la branche `main`.
3. Dans **Compose Path**, indiquer `/docker-compose.vps.yml` (comme pour MilBee).
4. Vérifier que l'application rejoint le réseau externe `dokploy-network`.
5. Ajouter les variables d'environnement dans Dokploy, sans les committer.
6. Déployer l'application.

Le VPS Dokploy doit fournir :

- Docker et Docker Compose ;
- le réseau externe overlay `dokploy-network` ;
- le réseau externe dédié `opentv-bifrost`, partagé uniquement entre OpenTV et Bifrost pour le TTS ;
- Traefik avec les entrypoints `web` et `websecure` ;
- le resolver TLS `letsencrypt` ;
- le middleware de redirection `redirect-to-https@file`.

Ces conventions correspondent à l'installation Dokploy existante du VPS.

## Variables minimales

```env
OPENTV_DOMAIN=studio.example.com
OPENTV_PUBLIC_ORIGIN=https://studio.example.com
OPENTV_BASIC_AUTH_USERS=opentv:$$2y$$05$$...
OPENTV_TELEMETRY=0
```

`OPENTV_DOMAIN` et `OPENTV_PUBLIC_ORIGIN` doivent correspondre au même domaine et au même schéma HTTPS.

### Générer l'utilisateur Basic Auth

Compose interprète `$` comme une variable. Il faut donc doubler chaque `$` du hash bcrypt :

```bash
htpasswd -nB opentv | sed 's/\$/\$\$/g'
```

Copier la ligne complète produite dans `OPENTV_BASIC_AUTH_USERS` dans Dokploy. Ne pas mettre le mot de passe en clair dans Git.

Ajouter ensuite les identifiants des fournisseurs réellement utilisés, par exemple :

```env
ATLASCLOUD_API_KEY=...
FAL_API_KEY=...
WAVESPEED_API_KEY=...
OPENAI_COMPATIBLE_BASE_URL=...
OPENAI_COMPATIBLE_API_KEY=...
```

## Volumes persistants

Ne pas monter un dossier de projet depuis le checkout Git. Les volumes suivants doivent rester attachés au service :

- `opentv-config` : configuration persistante ;
- `opentv-projects` : projets, médias et exports ;
- `opentv-runtime` : cache et fichiers runtime sous `~/.opentv`, ainsi que l'authentification Codex CLI (`/data/runtime/.codex`).

Une nouvelle image peut être reconstruite sans perdre les projets ni la session Codex.

## Codex CLI sur le VPS

L'image OpenTV inclut Codex CLI. Si Codex n'est pas encore connecté, essayer d'abord la connexion par code d'appareil depuis le VPS :

```bash
docker ps --filter label=com.docker.compose.service=opentv
# Remplacer <conteneur> par le nom affiché
docker exec -it <conteneur> codex login --device-auth
```

Suivre l'URL et le code affichés dans un navigateur, puis vérifier l'état :

```bash
docker exec <conteneur> codex login status
```

Le nom du conteneur peut varier : le retrouver avec `docker ps`. La session est conservée dans le volume `opentv-runtime` et reste disponible après recréation du conteneur. Codex tourne dans le conteneur, sous l'utilisateur `opentv`, et travaille avec les projets accessibles à OpenTV ; il ne s'agit pas d'un LLM fournisseur à ajouter dans `OPENTV_BASIC_AUTH_USERS`.

### Connexion navigateur sans code d'appareil

Si OpenAI refuse le code malgré l'option activée dans ChatGPT, utiliser `codex login` avec un relais SSH. Le navigateur répond sur `127.0.0.1:1455` **sur le poste local** ; le relais transmet cette réponse au même port **dans le conteneur**. Aucun port Docker ou Traefik n'est à publier.

Depuis le poste local, avec `socat`, un accès SSH par clé au VPS et `nsenter` et `nc` sur le VPS :

```bash
(
  set -e
  VPS=root@ADRESSE_DU_VPS
  CONTENEUR=NOM_DU_CONTENEUR_OPENTV
  PID=$(ssh "$VPS" "docker inspect -f '{{.State.Pid}}' '$CONTENEUR'")
  [[ "$PID" =~ ^[1-9][0-9]*$ ]]

  socat TCP4-LISTEN:1455,bind=127.0.0.1,reuseaddr,fork \
    "EXEC:ssh -oBatchMode=yes -oStrictHostKeyChecking=yes $VPS nsenter -t $PID -n nc 127.0.0.1 1455,nofork" &
  RELAIS=$!
  trap 'kill "$RELAIS" 2>/dev/null || true' EXIT

  ssh -tt "$VPS" "docker exec -it -e BROWSER=true '$CONTENEUR' codex login"
)
```

Le port local `1455` doit être libre. Ouvrir le lien affiché par Codex dans le navigateur **de ce poste**, se connecter avec son compte ChatGPT et laisser le terminal ouvert jusqu'à la confirmation. Le relais s'arrête à la fin de la commande. Vérifier ensuite avec `docker exec <conteneur> codex login status` sur le VPS : le résultat attendu est `Logged in using ChatGPT`.

Pour utiliser l’agent Codex intégré, sélectionner **Paramètres → Local Agents → Codex → Use in this project**.

### Générer une image dans OpenTV

L’image Docker fournit Codex CLI et FFmpeg (utilisé pour vérifier le PNG). Après connexion de Codex CLI 0.179.0 ou plus récent avec ChatGPT, actualiser la liste des modèles d’OpenTV. Sur le canevas, ajouter ou sélectionner un nœud **Image**, saisir une description et choisir **Codex Image** dans le sélecteur de modèles. Lancer le nœud : l’image est enregistrée dans les médias du projet. Aucune clé API ni aucun fournisseur OpenTV payant ne sont utilisés par ce modèle ; la génération dépend de l’accès et des limites du compte ChatGPT connecté sur le VPS.

**Codex Image** accepte uniquement le texte ; les images de référence, l’upscale et la génération de vidéo ne sont pas pris en charge. Les dimensions sont des indications à Codex, pas une garantie. L’éditeur d’OpenTV peut ensuite assembler les images en MP4 sans fournisseur vidéo.

### Monter une vidéo avec Codex / Astra dans OpenTV

Dans un nœud **Vidéo**, choisir le mode **First Frame** et connecter une image PNG, JPEG ou WebP, ou choisir **Video Edit** et connecter un clip MP4, MOV ou WebM. Sélectionner **Codex / Astra Local Video** dans le sélecteur. Saisir par exemple « Zoom avant lent sur l’image, fondu au noir à la fin », choisir 5 secondes et 16:9, puis lancer le nœud. Le MP4 H.264 muet est enregistré dans les médias du projet. Les sorties sont limitées à 720p, à 1–10 secondes et aux formats 16:9, 9:16 et 1:1. Pour un clip, la durée de sortie ne peut pas dépasser la durée source.

Le modèle `codex:video` utilise le même Codex CLI 0.179.0+ connecté à ChatGPT sur le serveur, et nécessite FFmpeg et ffprobe. Seuls le prompt et les paramètres du montage sont envoyés à GPT‑6.3 Astra ; les fichiers et leurs chemins ne le sont pas. OpenTV rend localement un plan limité au cadrage, zoom sur image, coupe et fondus. Il ne génère ni nouvelle scène, ni animation du sujet, ni audio. Aucun repli vers AtlasCloud ou un autre fournisseur vidéo : si Astra n’est pas accessible au compte ou rejette le montage demandé, le nœud échoue sans le remplacer par un autre modèle.

### Créer une scène 3D animée à partir de texte avec Astra / Blender

Dans Dokploy, activer le profil Compose `astra-scene` pour `docker-compose.vps.yml` sur le déploiement OpenTV x86-64 (`COMPOSE_PROFILES=astra-scene` dans **Environment** ; conserver le reste de la configuration). Déployer et vérifier que `opentv` est sain et que `astra-scene-renderer` tourne **sans réseau, sans port ni domaine public**. Ne rattacher le renderer à aucun réseau Dokploy. Le seul volume commun est la file `astra_scene_queue` ; ni les médias du projet ni le magasin Codex ne sont montés dans le renderer.

**Réglages de rendu.** Mettre à jour ensemble OpenTV et `astra-scene-renderer`, sans changer le profil ni les volumes. Le worker annonce `renderVersion: 2` dans `worker.json`. Les anciens workers gardent les réglages du pilote ; OpenTV refuse les réglages étendus avant la planification si le worker n’est pas à jour.

| Format | 360p (par défaut) | 720p |
|---|---|---|
| 16:9 (par défaut) | 640 × 360 | 1280 × 720 |
| 9:16 | 360 × 640 | 720 × 1280 |
| 1:1 | 360 × 360 | 720 × 720 |

**Aperçu PNG puis animation sans second appel à Astra** :

1. Choisir **Image → Texte vers image → Codex / Astra Blender Image** (`codex:astra-image`). Choisir le format final et commencer en 360p, sans médias en entrée. Décrire le mouvement du sujet ou un travelling rectiligne vers une position finale avec une cible fixe. Par exemple : « Plan vertical sur un vase rouge immobile. La caméra avance lentement, en gardant le vase au centre du cadre. » Lancer uniquement ce nœud : Astra prépare la scène et Blender rend la première image en PNG.
2. Examiner l’aperçu. Le PNG original embarque les données 3D et les mouvements, pas le texte de la demande. Les personnes recevant le PNG peuvent en extraire la scène. Un recadrage, une conversion ou la suppression des métadonnées peut empêcher sa réutilisation.
3. Relier la sortie au port **Première image** d’un nœud **Vidéo → Codex / Astra Blender Scene** en mode **Image vers vidéo**, sans autre média ni audio. Choisir **le même rapport largeur/hauteur que le PNG**. La résolution peut changer et les mouvements sont répartis sur la durée choisie : **3 à 10 secondes entières** (5 par défaut), à 24 i/s. Lancer **uniquement la vidéo** : Blender revalide et rend la scène enregistrée, sans consigne supplémentaire ni nouvelle génération Astra. Une image ordinaire, altérée ou sans mouvement exploitable est refusée, sans repli. La session Codex du serveur doit rester connectée.

**Vidéo directe sans aperçu.** Avec Codex CLI connecté à ChatGPT dans **OpenTV** (une connexion effectuée dans un conteneur de recette ne suffit pas), choisir un nœud **Vidéo → Texte vers vidéo → Codex / Astra Blender Scene** (`codex:astra-scene`). Déconnecter les médias, désactiver l’audio et lancer un seul clip en **5 s, 360p, 16:9**. Exemple : « Plan fixe sur une fleur de corail dont les pétales oscillent légèrement dans la brise, sous une lumière douce ». Suivre la progression du nœud et vérifier le MP4 dans les médias du projet.

Astra dispose de 10 minutes pour transformer le prompt en données de scène bornées (géométrie, matériaux, éclairage, caméra et transformations animées). Si ce délai expire, le rendu Blender ne démarre pas. Aucun Python ou autre code généré n’est exécuté. Blender rend sur CPU, à raison d’un clip à la fois, avec un plafond de 25 minutes pour le rendu. Les images sont envoyées à FFmpeg au fil du rendu puis supprimées du répertoire temporaire. Le 720p quadruple le nombre de pixels ; commencer par 3 s et surveiller la mémoire et le temps de rendu avant d’allonger les plans. Un plan complexe ou long peut atteindre le plafond, sans réduction automatique de la qualité. Le résultat est une animation 3D procédurale, pas une garantie de photoréalisme. Ce mode utilise l’abonnement ChatGPT du serveur, sans clé API ni repli vers AtlasCloud. Pour le retirer, retirer `astra-scene` des profils dans Dokploy et arrêter le seul conteneur `astra-scene-renderer` s’il tourne encore. Conserver les volumes des projets OpenTV.

### Appels MCP longs depuis MilBee

Sur le MCP HTTP autonome (`/mcp`), `opentv_run_node` accepte `returnJob: true` et renvoie un `jobId` à la mise en file, avant le rendu. Lire l’état de ce même identifiant avec `opentv_get_job`, sans relancer le nœud. Sans `returnJob`, le lancement reste synchrone. Les jobs partagent les limites, l’accès par projet et l’annulation de la file HTTP d’OpenTV. Après mise à jour, les clients qui vérifient les versions exactes des schémas doivent redécouvrir les outils avant d’activer ce parcours.

### Images Codex et montage MP4 depuis le terminal

Installer [`opentv-codex-media`](../integrations/codex/opentv-codex-media/SKILL.md) dans `$CODEX_HOME/skills/opentv-codex-media/SKILL.md`, dans le conteneur et sous l'utilisateur `opentv`. Ce dossier est conservé dans `opentv-runtime`.

Le skill est visible dans Codex, mais lors du test sur Dokploy, la session intégrée d'OpenTV en mode **Full** n'a pas réussi à appeler `image_gen`. Le parcours vérifié utilise `codex exec` dans le conteneur, avec la connexion ChatGPT et le skill `$imagegen`, puis FFmpeg local et l'import des fichiers dans le projet. Cela ne change pas les fournisseurs des nœuds Image et Vidéo et ne produit pas de vidéo générative.

## Voix française locale avec Piper (optionnel)

Sur le VPS x86-64, ajouter `piper` aux profils Dokploy, par exemple `COMPOSE_PROFILES=astra-scene,piper` si Blender est déjà actif. Redéployer avec les mêmes volumes. Le build télécharge les dépendances, le modèle et sa configuration en vérifiant leurs empreintes SHA-256. Ensuite `opentv-piper` ne rejoint que le réseau Docker interne `piper-private`, partagé avec OpenTV. Aucun domaine, port publié, volume de projet ou secret à ajouter. Si le proxy HTTP de Node est activé, ajouter `opentv-piper` à ses exclusions `NO_PROXY` (ou `no_proxy` si défini) en conservant les autres entrées.

1. Dans **Paramètres → Fournisseurs**, créer un fournisseur **OpenAI-Compatible** nommé `Piper` avec l’adresse `http://opentv-piper:8000/v1`. Laisser la clé API vide. Ne pas modifier le fournisseur Bifrost. Actualiser le catalogue après le démarrage du service.
2. Dans un nœud **Audio → Texte vers parole**, sélectionner **Piper · SIWIS (fr-FR)** (`local:piper`), voix `siwis`. Utiliser du texte brut, 320 caractères maximum par prise. Aucun balisage phonétique. Lancer ce nœud seul, de préférence hors rendu Blender.
3. Le WAV mono PCM 16 bits, 22 050 Hz, est enregistré dans le projet par OpenTV. Pour le montage, utiliser cet audio comme voix off. Une seule synthèse à la fois (1 vCPU, 1 Gio). Une annulation côté OpenTV peut laisser le calcul local finir ; le service interrompt un calcul bloqué après 90 s. En cas d’indisponibilité, ne pas remplacer automatiquement ce modèle par un fournisseur externe.

Pour le désactiver : désactiver le fournisseur dans OpenTV, retirer uniquement `piper` de la liste des profils et redéployer. Arrêter le seul conteneur `opentv-piper` s’il tourne encore. Les WAV déjà enregistrés restent dans les projets.

**Crédits et licences.** [Piper 1.9.3](https://github.com/OHF-Voice/piper1-gpl/tree/v1.9.3) (GPL-3.0-or-later), [modèle fr_FR-siwis-medium](https://huggingface.co/rhasspy/piper-voices/blob/b35e8d70c72a6e090b48d2886a80bce91d8a9593/fr/fr_FR/siwis/medium/MODEL_CARD) utilisé sans modification. Données d’apprentissage : Junichi Yamagishi, Pierre-Edouard Honnet, Philip Garner et Alexandros Lazaridis, [The SIWIS French Speech Synthesis Database, 2016](https://doi.org/10.7488/ds/1705), University of Edinburgh, 2017, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). La licence des données ne couvre pas à elle seule tous les droits sur la voix. Avant diffusion, vérifier les conditions de l’usage prévu et conserver les crédits applicables.

## Bruitages locaux et montage avec MCP

Dans un nœud **Audio → SFX**, choisir **Local SFX** (`local:sfx`). Saisir un seul mot : `souffle`, `impact` ou `clic`. Il s’agit de trois effets synthétisés, pas d’un modèle acceptant une description libre. Durées : 0,1 / 0,25 / 0,5 / 1 / 2 / 3 s. Un clic reste bref même dans un fichier long. La sortie WAV mono 16 bits à 44 100 Hz est enregistrée dans le projet. Aucun compte, profil Docker, Piper ni clé requis pour les bruitages.

Avec MCP, utiliser `opentv_add_node` puis `opentv_run_node` pour chaque prise. Exemple de paramètres pour un souffle :

```json
{
  "projectId": "ID_DU_PROJET", "type": "audio", "mode": "text-to-sfx",
  "model": "local:sfx", "providerId": "local-sfx", "audioTrackKind": "sfx",
  "prompt": "souffle", "durationSec": 1
}
```

Exemple pour `opentv_stitch_video` : remplacer les chemins par les `relativePath` réels du même projet. Utiliser `opentv_inspect_media` pour vérifier la durée des trois plans et de la voix avant l’export. Les deux effets sont placés aux changements de plan ; les sous-titres illustrent le minutage à ajuster à la narration réelle.

```json
{
  "projectId": "ID_DU_PROJET",
  "clipPaths": ["assets/videos/plan1.mp4", "assets/videos/plan2.mp4", "assets/videos/plan3.mp4"],
  "width": 640, "height": 360, "fps": 24, "keepClipAudio": false,
  "audioPaths": [
    { "path": "assets/audio/voix.wav", "role": "voiceover", "startSec": 0.25, "volume": 0.8 },
    { "path": "assets/audio/souffle.wav", "role": "sfx", "startSec": 4.5, "volume": 0.25 },
    { "path": "assets/audio/impact.wav", "role": "sfx", "startSec": 10, "volume": 0.18 }
  ],
  "protectVoiceover": true, "burnSubtitles": true,
  "subtitles": [
    { "startSec": 0.25, "endSec": 4.8, "text": "La sphère s’éveille." },
    { "startSec": 5, "endSec": 9.8, "text": "L’anneau accélère." },
    { "startSec": 10, "endSec": 14.8, "text": "Puis tout s’arrête." }
  ]
}
```

`protectVoiceover` vérifie les pistes marquées `voiceover` sans boucle. Si leur fin dépasse la durée de l’image, raccourcir la narration, avancer son départ ou ajouter un plan. Les bruitages restent coupés à la fin de la vidéo. `burnSubtitles` incruste les sous-titres (FFmpeg avec libass et police compatible sur Linux). Sans ces options, le comportement antérieur est conservé : audio coupé en fin de vidéo et sous-titres sélectionnables. Contrôler le MP4 final avec `opentv_inspect_media` : H.264, AAC et environ 15 s pour trois plans de 5 s.

## Piloter la production avec Astra Studio

Dans le projet OpenTV, utiliser un agent du canevas disposant des outils MCP `opentv_*`. Saisir **`/astra-studio` au début du message**, sans autre skill. Ce guide embarqué n’a pas besoin d’être installé depuis le Marketplace. Il s’applique au tour courant : répéter le préfixe pour valider ou reprendre. Le mode **Plan** reste en lecture seule et le mode **Canevas uniquement** ne lance pas de génération. Le guide ne change ni les droits de l’agent ni les confirmations de l’application.

Exemple en trois messages, à adapter après chaque réponse :

1. `/astra-studio Prépare un film de 15 s en trois plans de 5 s, en 16:9 et 360p. Une sphère orange traverse un anneau turquoise, rebondit puis s’immobilise. Propose une narration française Piper, deux bruitages locaux et des sous-titres. Présente le découpage sans rien générer.`
2. `/astra-studio J’autorise un seul aperçu Astra pour chacun des plans 01, 02 et 03. Montre-moi les trois PNG puis attends mon accord. Aucun autre fournisseur ni relance.`
3. Après examen sur le canevas : `/astra-studio Je valide les prises affichées des plans 01, 02 et 03. Anime ces PNG sans rappeler Astra, puis monte la voix et les effets validés avec les sous-titres incrustés. Arrête-toi au premier échec.`

Pour reprendre : `/astra-studio Le rendu du plan 02 a échoué. Vérifie les tâches et les prises, conserve le plan 01 et reprends uniquement l’animation 02 depuis son aperçu validé. Aucun nouvel appel Astra.` Si le PNG a changé ou si le résultat d’un lancement est incertain, l’agent doit demander confirmation plutôt que soumettre une nouvelle tâche.

Depuis un client MCP, lire d’abord `opentv://skills/astra-studio`, puis consulter `opentv_doctor` et `opentv_list_models`. Utiliser la connexion MCP existante, sans publier un port supplémentaire. En stdio autonome, la file `OPENTV_ASTRA_SCENE_QUEUE` doit être configurée dans l’environnement du processus MCP et accessible sur le même hôte que le worker. Un client stdio lancé sur un autre ordinateur ne pilote pas le VPS par défaut. La disponibilité du guide ne garantit pas celle des modèles.

La validation humaine et la reprise sont des consignes du [guide](../skills/opentv-astra-studio/SKILL.md), pas des verrous serveur ni une reprise automatique après incident. Conserver la conversation et les prises du projet. Les aperçus utilisent le quota ChatGPT ; l’agent de discussion peut aussi avoir sa propre facturation.

## ElevenLabs TTS via Bifrost

Le VPS peut router la synthèse ElevenLabs via le service Bifrost existant au lieu d'AtlasCloud. La clé ElevenLabs amont se configure dans Bifrost ; Nebius ne fournit pas de TTS. Le réseau dédié `opentv-bifrost` permet la communication entre les deux conteneurs sans rattacher OpenTV au réseau plus large `chat-pro-net`.

1. Créer une fois le réseau Docker privé sur le VPS : `docker network create opentv-bifrost`.
2. Dans le Compose Dokploy de Bifrost, rattacher le service `bifrost` au réseau externe `opentv-bifrost` (en conservant ses réseaux existants), puis redéployer Bifrost.
3. Dans Bifrost, configurer le provider ElevenLabs avec sa clé API amont, puis créer une clé virtuelle (`sk-bf-…`) autorisée à utiliser le modèle TTS ElevenLabs.
4. Dans OpenTV, ouvrir **Settings → Model Providers → Add provider** et configurer un fournisseur OpenAI-compatible :
   - Base URL : `http://bifrost:8080/v1`
   - API key : la clé virtuelle Bifrost (pas la clé API ElevenLabs amont)
5. Tester la connexion et actualiser les modèles. Choisir un modèle TTS ElevenLabs affiché et saisir un ID de voix autorisé par le compte ElevenLabs.

Le nom d'hôte `bifrost` est résolu sur le réseau Docker dédié. OpenTV envoie la requête TTS à `/v1/audio/speech` sur Bifrost ; seul Bifrost appelle ElevenLabs. Ne pas exposer le port `8080` sur Internet. AtlasCloud peut rester configuré pour les autres modèles média.

## Accès via tunnel SSH

Depuis l'ordinateur client, ouvrir le tunnel :

```bash
ssh -N -L 41730:127.0.0.1:41730 root@ADRESSE_DU_VPS
```

Garder cette commande ouverte puis visiter <http://localhost:41730>. L'origine locale est autorisée pour que l'interface et ses requêtes API fonctionnent. Le port du VPS étant lié à `127.0.0.1`, l'accès direct exige un accès SSH au VPS.

## Vérification après déploiement

Dans Dokploy :

1. attendre l'état `healthy` du conteneur ;
2. vérifier que le routeur HTTPS Traefik utilise le domaine attendu ;
3. ouvrir l'URL et valider la Basic Auth ;
4. créer un petit projet de test ;
5. vérifier qu'il reste présent après un redéploiement.

Test local de l'image :

```bash
docker build -t opentv:local -f Dockerfile .
docker run --rm -p 41891:41730 \
  -e OPENTV_HOST=0.0.0.0 \
  -e OPENTV_HOSTED_SINGLE_USER=1 \
  -e OPENTV_PUBLIC_ORIGIN=http://127.0.0.1:41891 \
  -e OPENTV_TELEMETRY=0 \
  -e OPENTV_SKIP_YTDLP_DOWNLOAD=1 \
  opentv:local
```

Healthcheck : `GET /api/health?media=0`.

## Sécurité

- conserver Basic Auth devant toute exposition publique ;
- le tunnel SSH accède directement au service et contourne Basic Auth : protéger les comptes et clés SSH autorisés ;
- ne jamais publier le port `41730` sur une interface réseau publique ;
- ne pas committer `.env`, les clés fournisseur ou les hashes non destinés au dépôt ;
- conserver les sauvegardes des trois volumes ;
- faire tourner les secrets si un fichier d'environnement est exposé.
