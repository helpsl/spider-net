# Third-party credits

## 3D models

These models appear in this repository's history (they were removed from the
current tree) and are used under the
[Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/)
licence.

| File | Title | Author | Source |
| --- | --- | --- | --- |
| `public/spacefighter_cockpit_wasp_interdictor.glb` | Spacefighter Cockpit (Wasp Interdictor) | [Comrade1280](https://sketchfab.com/comrade1280) | [Sketchfab](https://sketchfab.com/3d-models/spacefighter-cockpit-wasp-interdictor-db4aa67fe1164ec088083d7dac2d273f) |
| `public/cockpit_seat_table_joystick.glb` | Cockpit_Seat_Table_Joystick | [aliza91](https://sketchfab.com/aliza91) | [Sketchfab](https://sketchfab.com/3d-models/cockpit-seat-table-joystick-1ebfb359b5c4454c893a33409622f0d0) |
| `public/cthulhu.glb` | Cthulhu | [TooManyDemons](https://sketchfab.com/toomanydemons) | [Sketchfab](https://sketchfab.com/3d-models/cthulhu-6d05f0957cfc4a3bba2aaa01d58acbd9) |

## Code

- The tank page (`src/tank-game.ts`, `src/tank.ts`) is a port of the XNA Game Studio 4.0 sample "Network Architecture:
  Peer-to-Peer" (`PeerToPeerGame.cs`, `Tank.cs`), and `public/Tank.png` and
  `public/Turret.png` are that sample's `Tank.tga` and `Turret.tga`.
  © Microsoft Corporation, under the Microsoft Permissive License; see
  [`LICENSES/Ms-PL.txt`](LICENSES/Ms-PL.txt).
- The 3D primitives (`src/core/primitives/`) and the demo on the primitives
  page (`src/primitives-game.ts`) are ports of the XNA Game Studio 4.0 sample
  "Primitives3D" (`GeometricPrimitive.cs`, `CubePrimitive.cs`,
  `SpherePrimitive.cs`, `CylinderPrimitive.cs`, `TorusPrimitive.cs`,
  `BezierPrimitive.cs`, `TeapotPrimitive.cs`, `Primitives3DGame.cs`),
  © Microsoft Corporation, under the Microsoft Permissive License; see
  [`LICENSES/Ms-PL.txt`](LICENSES/Ms-PL.txt).
- Earlier versions of `src/core/NetworkSession.ts` adapted the
  [WebRTC samples](https://github.com/webrtc/samples) (BSD 3-Clause,
  © The WebRTC project authors). The current version is a rewrite.
- Earlier versions of the terrain code (`packages/terrain`,
  `packages/renderer`) include code by Mikola Lysenko under the MIT licence;
  the notice is kept in those files.

- `src/basisu/basis_encoder.js` and `basis_encoder.wasm` are
  [Basis Universal](https://github.com/BinomialLLC/basis_universal)'s
  WebAssembly encoder and transcoder, unchanged (see `src/basisu/README.md`),
  © 2016–2026 Binomial LLC, under the Apache License 2.0; see
  [`LICENSES/Apache-2.0.txt`](LICENSES/Apache-2.0.txt) and its notice,
  [`src/basisu/NOTICE`](src/basisu/NOTICE). "Basis Universal" is a trademark
  of Binomial LLC.

## npm packages in the built site

The build writes `licenses.txt` beside the site with the licence of every npm
package whose code is bundled into its scripts (for example gl-matrix, MIT).
