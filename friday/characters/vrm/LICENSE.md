# FRIDAY's 3D character model (`friday.vrm`)

`friday.vrm` is pixiv Inc.'s VRM 1.0 sample model **VRM1_Constraint_Twist_Sample**
(© 2022 pixiv Inc.), taken from the [three-vrm](https://github.com/pixiv/three-vrm)
repository (`packages/three-vrm/examples/models/`).

The licence stored inside the model (VRM Public License 1.0, <https://vrm.dev/licenses/1.0/>) says:

| Field | Value |
| --- | --- |
| Avatar use | everyone |
| Commercial use | allowed (corporation) |
| Redistribution | allowed |
| Modification | allowed, and modified versions may be redistributed |
| Credit | not required |
| Antisocial or hateful use | not allowed |

Change made for FRIDAY: textures larger than 1024 px were downscaled to 1024 px (the
embedded thumbnail to 256 px) to save phone memory and APK size (10.8 MB to 6.5 MB). Meshes,
rig, expressions and spring bones are unchanged.

To use a different character, replace `friday.vrm` with any VRM 0.x or 1.0 model whose licence
allows redistribution (for example from VRoid Studio). The app reads the standard humanoid bones
and expression presets (happy, sad, surprised, relaxed, angry, blink, aa/ih/ou/ee/oh), so no code
change is needed.

`haris-kurti.vrm` is the same model with only its textures repainted for Haris (purple kurti with
silver embroidery, long sleeves, churidar pants, purple shoes, near-black hair, violet eyes) and
the clothing and hair shade colours adjusted. Modification and redistribution are allowed by the
licence above.
