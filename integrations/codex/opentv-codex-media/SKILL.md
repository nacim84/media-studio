---
name: opentv-codex-media
description: Generate still images with Codex in an OpenTV project and optionally assemble them into a local MP4 without calling an OpenTV cloud media provider.
---

Work in the current OpenTV project and canvas. Use only its media assets and new files created for this request. If the project context is missing or the session is read-only, ask the user to open the project or switch out of Plan mode; keep the sandbox enabled.

1. **Generate.** Use the built-in `image_gen` tool as described by `$imagegen`. For a montage, reuse the user's existing project images where requested and generate only the missing stills. If the built-in tool is unavailable, stop and say so; do not fall back to an API key, an OpenTV cloud model, or a generated-image workflow node.
2. **Register.** Copy each selected image from `$CODEX_HOME/generated_images/` into a new filename under `assets/images/` in the project workspace. Register it with `opentv_import_asset` using `assetRelativePath`, not `sourcePath`, and use `createNode: true` for images the user asks to place on the canvas. Wait for successful registration before assembly.
3. **Assemble.** If the user asked for a video, call `opentv_stitch_video` with the ordered project-relative `clipPaths`. It accepts still images and uses three seconds per still by default. Keep the output silent unless the user supplies audio and asks to include it. For custom timings or fades, use FFmpeg locally in the project workspace to prepare the clips, then register those clips as project assets before stitching. Never run an OpenTV video generation node for this workflow.
4. **Verify.** Use `opentv_inspect_media` on the exported MP4 and check that it has a video stream and positive duration. Report the resulting project-relative asset paths. Describe the result as a montage, not AI-generated footage.
