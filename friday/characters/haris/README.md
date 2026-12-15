# Haris AI 3D models

One rigged `.glb` per outfit, made from the owner's own Haris AI artwork (`characters/haris/art/`).

How a model is made:
1. The outfit's cut-out picture is turned into a textured 3D mesh with Tripo H3.1 (through Weave).
2. `rig.py` (Blender 4+/`pip install bpy`) turns it to face the camera, scales her to 1.6 m with her feet at 0,
   and adds a simple body rig (root, hips, spine, chest, neck, head) with smooth height-based weights:
   `python3 rig.py tripo.glb casual.glb -90` (the last number turns the model so she faces +Z).
3. The app (`src/character/haris/GlbAvatar.ts`) animates those bones: breathing, sway, head motion, talking and
   listening beats, and gestures.

Outfit ids and the words that pick them are in `shared/character/outfits.ts`. A missing model is simply skipped:
asking for that outfit says it is not ready yet.
