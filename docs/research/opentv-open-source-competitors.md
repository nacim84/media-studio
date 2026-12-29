# Alternatives open source à OpenTV / Higgsfield

**Vérifié le 29 décembre 2026.** Les nombres d'étoiles sont des instantanés observés sur GitHub ; ils évoluent en permanence. Les licences concernent le code du projet, pas nécessairement les modèles ou les services appelés.

## Référence

- [OpenTV](https://github.com/nexu-io/opentv) — environ **2,7 k étoiles**.
- Positionnement : canvas de production multimédia, nœuds image/vidéo/audio/script/director/editor/3D, storyboard, agents locaux/BYOA, MCP et montage.

## Les alternatives qui ont davantage d'étoiles qu'OpenTV

| Projet | Étoiles observées | Licence | Proximité | Ce qu'il apporte |
|---|---:|---|---|---|
| [ComfyUI](https://github.com/Comfy-Org/ComfyUI) | ~153 k | GPL-3.0 | Élevée techniquement, faible côté produit fini | Référence open source pour les graphes de nœuds. Gère des workflows image, vidéo, audio, 3D et texte, localement, avec API, templates et nœuds communautaires. C'est davantage un moteur de génération qu'un studio storyboard/production complet. |
| [AUTOMATIC1111 Stable Diffusion WebUI](https://github.com/AUTOMATIC1111/stable-diffusion-webui) | ~166 k | AGPL-3.0 | Faible à moyenne | Très populaire pour la génération d'images et son écosystème d'extensions. Moins comparable à OpenTV pour le storyboard, le montage et la production vidéo de bout en bout. |
| [InvokeAI](https://github.com/invoke-ai/InvokeAI) | ~29,5 k | Apache-2.0 | Moyenne à élevée | Workbench créatif avec canvas, projets, génération image/vidéo, galerie et éditeur de workflows par nœuds. Plus orienté image/compositing qu'OpenTV, même si la vidéo est désormais prise en charge. |
| [OpenFilm](https://github.com/openfilm/openfilm) | ~11,4 k | MIT | **Très élevée côté agent vidéo** | Agent vidéo open source qui travaille avec l'utilisateur sur le même film : recherche de médias, écriture des plans, montage, timeline, sous-titres, voix, musique et plusieurs éditeurs. Pas principalement un canvas de nœuds, mais c'est le concurrent le plus intéressant avec davantage d'étoiles. |

## Les concurrents les plus proches, mais moins étoilés qu'OpenTV

| Projet | Étoiles observées | Licence | Pourquoi il est intéressant |
|---|---:|---|---|
| [OpenDirector](https://github.com/ThinkFlowLab/OpenDirector) | ~1,3 k | Apache-2.0 | Agent IA pour passer du script au storyboard, générer/remplacer des plans, choisir les prises et monter sur une timeline. Très proche du parcours de production OpenTV. |
| [Kule / video-canvas](https://github.com/zaylora/video-canvas) | ~486 | MIT | Canvas infini pour transformer une idée ou un roman en personnages, scènes, storyboard, vidéo et voix. Très proche du concept Higgsfield Canvas. |
| [BeatDesign](https://github.com/BeatAPI/BeatDesign) | ~406 | Apache-2.0 | Se présente explicitement comme une alternative locale à Higgsfield : canvas image/vidéo, timeline, export et intégration MCP. |
| [AI Video Production Editor](https://github.com/LudwigKienle/ai-video-production-editor) | ~230 | GPL-3.0-or-later | Studio local de production : script → director → storyboard → tournage → montage → colorimétrie → export, avec pipelines de nœuds et agent. |
| [Fuobe](https://github.com/workingprototype/Fuobe) | ~288 | MIT | Studio créatif basé sur ComfyUI pour image, vidéo, 3D et audio, avec agent et workflows locaux/cloud. Très bon concurrent d'infrastructure, mais plus dépendant de ComfyUI. |
| [VideoSOS 2](https://github.com/timoncool/videosos) | ~1,4 k | MIT | Application desktop génération + montage : image, vidéo, lip-sync, musique, voix, effets sonores, timeline multipiste et MCP. Plus proche d'un NLE que d'un canvas node-based. |
| [DreamVerse Harness](https://github.com/fastvideo-project/dreamverse-harness) | ~125 | MIT | Filmmaking local sur GPU : l'agent écrit l'histoire, crée personnages/décors, rend les plans puis assemble la timeline. Projet plus expérimental et exigeant matériellement. |
| [Milimo Video](https://github.com/mainza-ai/milimovideo) | ~88 | Apache-2.0 | Studio local-first structuré autour de Story, Generate, Edit, Review, Library et Deliver, avec modèles locaux vidéo/image, agent et timeline. Très ambitieux, mais installation lourde. |

## Conclusion

### Les trois projets à examiner en premier

1. **OpenFilm** — meilleur concurrent direct si l'on privilégie l'agent, le montage collaboratif et le nombre d'étoiles.
2. **ComfyUI** — référence technique et écosystème le plus puissant pour les workflows de nœuds ; OpenTV peut être vu comme une couche produit plus orientée réalisation/storyboard au-dessus de ce type de moteur.
3. **OpenDirector** ou **BeatDesign** — les plus proches du parcours OpenTV/Higgsfield avec storyboard, agent, canvas et montage.

### Lecture stratégique pour OpenTV

- Les projets ayant le plus d'étoiles sont souvent des **moteurs ou interfaces de génération** (ComfyUI, A1111, InvokeAI), pas des studios de production complets.
- Les clones les plus proches d'Higgsfield sont encore jeunes et ont moins d'étoiles qu'OpenTV.
- La différenciation la plus nette d'OpenTV reste la combinaison **canvas multimédia + agents locaux/BYOA + MCP + 3D + audio + montage + workflows remixables**, plutôt qu'une simple interface de génération.
- Les étoiles ne suffisent pas à comparer la maturité : il faut vérifier l'activité récente, la facilité d'installation, les modèles réellement disponibles, les besoins GPU et les licences des modèles.
