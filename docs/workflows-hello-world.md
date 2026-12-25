# Exemples « Hello world » des workflows multimédias

Petits essais pour comprendre les principaux parcours du canvas OpenTV, sans viser un résultat de production. Les exemples reprennent un même sujet — une publicité verticale pour un café — afin de montrer ce qui change d’un workflow à l’autre.

> Les consignes sont illustratives. Les modes, durées et options acceptés dépendent du modèle configuré. Fournis une image, une vidéo ou une piste audio de référence uniquement quand le mode le demande.

## Démarrer une création

### Création originale : brief → script / direction

**Entrée** : « Fais une publicité verticale de 6 secondes pour un café, chaleureuse et lumineuse. »

**Attendu** : une idée de scène, des plans et une accroche courte à réutiliser dans les nœuds de génération.

### Adapter un contenu : référence → analyse → nouveau script

**Entrée** : une courte vidéo de tasse de café, ou le texte « Un café réveille la ville ».

**Consigne** : « Analyse le contenu, puis propose une version originale pour une marque de café. »

**Attendu** : une version de script exploitable pour générer de nouveaux visuels et médias. L’adaptation peut partir d’un texte ou d’une référence disponible dans le projet.

## Générer un visuel

### Texte → image

**Nœud** : Image, mode `text-to-image`.

**Consigne** : « Une tasse de café fumante près d’une fenêtre, lumière douce du matin, photographie publicitaire, composition verticale. »

### Image → image (retouche)

**Entrée** : une image de tasse.

**Nœud** : Image, mode `image-to-image`.

**Consigne** : « Garde la même tasse et remplace l’arrière-plan par un petit café lumineux. »

### Agrandir une image

**Entrée** : l’image déjà générée.

**Nœud** : Image, mode `upscale`.

**Consigne** : « Améliore la netteté sans modifier la composition ni les couleurs. »

## Générer ou transformer une vidéo

### Texte → vidéo

**Nœud** : Vidéo, mode `text-to-video`.

**Consigne** : « Une tasse est posée sur une table de café ensoleillée ; la vapeur monte doucement. Plan vertical de 4 secondes. »

### Image → vidéo

**Entrée** : l’image de la tasse comme première image.

**Nœud** : Vidéo, mode `image-to-video`.

**Consigne** : « La caméra avance doucement vers la tasse et la vapeur monte. Mouvement naturel, 4 secondes. »

### Première et dernière images

**Entrées** : image de la tasse vide au début, image de la tasse remplie à la fin.

**Nœud** : Vidéo, mode `first-last-frame`.

**Consigne** : « Le café se verse progressivement dans la tasse ; termine exactement sur l’image finale. »

### Transformer une vidéo existante

**Entrée** : une courte vidéo de tasse de café.

**Nœud** : Vidéo, mode `video-to-video`.

**Consigne** : « Conserve le mouvement de caméra, mais transforme la scène en matinée ensoleillée dans un café. »

### Prolonger une vidéo

**Entrée** : un plan qui se termine sur la tasse posée sur la table.

**Nœud** : Vidéo, mode `video-extend`.

**Consigne** : « Prolonge le plan de 2 secondes ; la caméra se rapproche lentement de la tasse. »

### Synchroniser les lèvres

**Entrées** : une vidéo d’une personne qui parle et une piste audio disant « Le bon côté du matin. »

**Nœud** : Vidéo, mode `lipsync`.

**Attendu** : les mouvements des lèvres sont synchronisés avec la piste audio.

### Agrandir une vidéo

**Entrée** : la vidéo déjà générée.

**Nœud** : Vidéo, mode `upscale`.

**Consigne** : « Augmente la définition en conservant le cadrage et le mouvement. »

## Générer de l’audio

### Texte → voix / audio

**Nœud** : Audio.

**Texte** : « Commencez la journée du bon côté. »

**Consigne** : « Voix française, calme et souriante. »

Le nœud Audio accepte du texte et peut aussi prendre des références audio ou vidéo selon le mode et le modèle utilisés.

## Générer un décor 3D

### Brief → scène 3D → image de caméra

**Nœud** : Stage 3D.

**Consigne** : « Petit comptoir de café en bois, une tasse au premier plan, fenêtre ensoleillée en arrière-plan. »

**Attendu** : une vue de caméra exportée comme image, réutilisable comme visuel ou référence dans un autre nœud.

## Assembler le résultat

### Clips / images + audio → montage

**Entrées** : un ou plusieurs clips ou visuels et la voix générée ci-dessus.

**Nœud** : Editor.

**Action** : place les médias sur les pistes vidéo et audio, ajoute si besoin les sous-titres « Le bon côté du matin », puis exporte en vertical (9:16).

**Attendu** : une courte vidéo assemblée. Le ratio, la résolution et le nombre d’images par seconde sont réglables dans les paramètres de rendu.

## Limites de ces exemples

Ces exemples montrent les entrées, consignes et sorties attendues ; ils ne garantissent pas qu’un modèle donné accepte chaque mode ou chaque durée. Ils ne couvrent pas la publication sur les réseaux sociaux. Pour les contrats d’API et l’automatisation, voir le [contrat d’intégration OpenTV](./contrat-integration-opentv.md).

## Repères dans le code

Les ports et modes des nœuds sont définis dans [`shared/canvas-port-specs.ts`](../shared/canvas-port-specs.ts) ; leur exécution est prise en charge par [`server/workflows/executor.ts`](../server/workflows/executor.ts).
