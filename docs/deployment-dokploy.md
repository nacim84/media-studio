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

**Aperçu PNG puis animation sans second appel à Astra** : mettre à jour ensemble OpenTV et `astra-scene-renderer` (un ancien worker ne propose pas l’aperçu). Conserver le même profil et les mêmes volumes.

1. Choisir **Image → Texte vers image → Codex / Astra Blender Image** (`codex:astra-image`). Décrire la scène et le mouvement souhaité, sans médias en entrée. Lancer uniquement ce nœud : Astra prépare la scène et Blender rend la première image en PNG 640 × 360, 16:9.
2. Examiner l’aperçu. Le PNG original embarque les données 3D et les mouvements, pas le texte de la demande. Les personnes recevant le PNG peuvent en extraire la scène. Un recadrage, une conversion ou la suppression des métadonnées peut empêcher sa réutilisation.
3. Relier la sortie au port **Première image** d’un nœud **Vidéo → Codex / Astra Blender Scene** en mode **Image vers vidéo**, sans autre média ni audio. Lancer **uniquement la vidéo** : Blender revalide et rend la scène enregistrée, sans consigne supplémentaire ni nouvelle génération Astra. Le MP4 dure 5 s à 24 i/s. Une image ordinaire, altérée ou sans mouvement exploitable est refusée, sans repli. La session Codex du serveur doit rester connectée.

**Vidéo directe sans aperçu.** Avec Codex CLI connecté à ChatGPT dans **OpenTV** (une connexion effectuée dans un conteneur de recette ne suffit pas), choisir un nœud **Vidéo → Texte vers vidéo → Codex / Astra Blender Scene** (`codex:astra-scene`). Déconnecter les médias, désactiver l’audio et lancer un seul clip en **5 s, 360p, 16:9**. Exemple : « Plan fixe sur une fleur de corail dont les pétales oscillent légèrement dans la brise, sous une lumière douce ». Suivre la progression du nœud et vérifier le MP4 dans les médias du projet.

Astra dispose de 10 minutes pour transformer le prompt en données de scène bornées (géométrie, matériaux, éclairage, caméra et transformations animées). Si ce délai expire, le rendu Blender ne démarre pas. Aucun Python ou autre code généré n’est exécuté. Blender rend sur CPU, à raison d’un clip à la fois, avec un plafond de 25 minutes pour le rendu. Le résultat est une animation 3D procédurale, pas une garantie de photoréalisme. Ce mode utilise l’abonnement ChatGPT du serveur, sans clé API ni repli vers AtlasCloud. Pour le retirer, retirer `astra-scene` des profils dans Dokploy et arrêter le seul conteneur `astra-scene-renderer` s’il tourne encore. Conserver les volumes des projets OpenTV.

### Appels MCP longs depuis MilBee

Sur le MCP HTTP autonome (`/mcp`), `opentv_run_node` accepte `returnJob: true` et renvoie un `jobId` à la mise en file, avant le rendu. Lire l’état de ce même identifiant avec `opentv_get_job`, sans relancer le nœud. Sans `returnJob`, le lancement reste synchrone. Les jobs partagent les limites, l’accès par projet et l’annulation de la file HTTP d’OpenTV. Après mise à jour, les clients qui vérifient les versions exactes des schémas doivent redécouvrir les outils avant d’activer ce parcours.

### Images Codex et montage MP4 depuis le terminal

Installer [`opentv-codex-media`](../integrations/codex/opentv-codex-media/SKILL.md) dans `$CODEX_HOME/skills/opentv-codex-media/SKILL.md`, dans le conteneur et sous l'utilisateur `opentv`. Ce dossier est conservé dans `opentv-runtime`.

Le skill est visible dans Codex, mais lors du test sur Dokploy, la session intégrée d'OpenTV en mode **Full** n'a pas réussi à appeler `image_gen`. Le parcours vérifié utilise `codex exec` dans le conteneur, avec la connexion ChatGPT et le skill `$imagegen`, puis FFmpeg local et l'import des fichiers dans le projet. Cela ne change pas les fournisseurs des nœuds Image et Vidéo et ne produit pas de vidéo générative.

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
