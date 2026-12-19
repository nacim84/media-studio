# Utiliser ElevenLabs et Nebius via Bifrost

**Recherche effectuée le 20 décembre 2026.** Les capacités fournisseur indiquées ci-dessous suivent la documentation Bifrost consultée; le VPS OpenTV utilise actuellement l’image Bifrost `v2.7.0`.

## Conclusion

Bifrost est une bonne passerelle pour centraliser l’appel, mais **Nebius ne remplace pas ElevenLabs pour la synthèse vocale** : la documentation Bifrost liste Speech/TTS comme non pris en charge par l’API Nebius. En revanche, Bifrost dispose d’un fournisseur natif **ElevenLabs**, avec TTS via son endpoint compatible OpenAI `POST /v1/audio/speech`. OpenTV pourrait donc appeler Bifrost, qui transmettrait la génération à ElevenLabs. Cela remplace AtlasCloud comme *routeur/fournisseur intermédiaire*, pas le moteur ni la facturation ElevenLabs.

Bifrost peut aussi servir de passerelle Nebius pour les modèles texte/image compatibles, séparément du TTS ElevenLabs.

## Éléments vérifiés

- La page officielle Bifrost [ElevenLabs](https://docs.getbifrost.ai/providers/supported-providers/elevenlabs) décrit le TTS, le modèle, la voix et le format audio, et donne `/v1/audio/speech` comme endpoint gateway. Elle documente la configuration du fournisseur `elevenlabs` avec une clé `ELEVENLABS_API_KEY` dans Bifrost. La clé reste donc celle d’ElevenLabs, stockée dans Bifrost; il n’y a pas de clé Nebius qui donne accès à ElevenLabs.
- La page officielle Bifrost [Nebius](https://docs.getbifrost.ai/providers/supported-providers/nebius) déclare Chat, embeddings et génération d’images pris en charge, mais indique que Speech/TTS et la transcription ne sont pas offerts par l’API Nebius.
- La documentation [Nebius Token Factory](https://docs.tokenfactory.nebius.com/switch) confirme une API OpenAI-compatible à `https://api.tokenfactory.nebius.com/v1/`; la [liste des modalités](https://docs.tokenfactory.nebius.com/ai-models-inference/overview) décrit text, embeddings et vision, sans TTS.
- Le conteneur Bifrost déjà présent sur ce VPS est en version `v2.7.0`. L’[issue Bifrost #11052](https://github.com/maximhq/bifrost/issues/11052) signale pour les versions 2.7.0 et 2.8.0 que des paramètres ElevenLabs placés dans un objet `voice_settings` imbriqué peuvent être ignorés; la demande de contournement consiste à transmettre les paramètres concernés au niveau supérieur. L’appel TTS actuel d’OpenTV n’envoie pas cet objet ni ces paramètres avancés, donc cette anomalie ne bloque pas son appel minimal, mais elle compte si l’on ajoute des réglages de voix.

## Compatibilité OpenTV

OpenTV appelle un endpoint OpenAI-compatible pour le TTS (`server/providers/compatible.ts`, `generateCompatibleSpeech`) avec `POST {baseUrl}/audio/speech`, `model`, `input`, `voice` et `response_format`. Bifrost expose `/v1/audio/speech`; son format est compatible avec le payload utilisé par OpenTV (confirmé dans la documentation Bifrost et l’issue v2.7.0 citée plus haut).

L’adaptation OpenTV traite maintenant les IDs ElevenLabs de Bifrost comme modèles TTS, permet de saisir l’ID de voix librement et utilise la route compatible existante. Tests de non-régression : `tests/bifrost-compatible.test.ts`. L’intégration nécessite quand même le catalogue Bifrost, un virtual key, et une connectivité réseau Docker dédiée entre les conteneurs. Aucun appel TTS payant n’a été effectué pendant la recherche ni les tests.

## Sources internes consultées

- `server/providers/compatible.ts` : URL et payload utilisés par OpenTV pour le TTS compatible, et heuristique qui valide les modèles TTS.
- `docker ps` sur le VPS : image Bifrost `maximhq/bifrost:v2.7.0` (aucun secret ou contenu de configuration privée inclus dans cette note).
