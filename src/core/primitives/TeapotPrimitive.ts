// Ported from TeapotPrimitive.cs in the XNA Game Studio 4.0 sample "Primitives3D".
// Microsoft XNA Community Game Platform
// Copyright (C) Microsoft Corporation. All rights reserved.
// This file is a derivative of that sample and is licensed under the
// Microsoft Permissive License (Ms-PL); see LICENSES/Ms-PL.txt.

import { type ReadonlyVec3, vec3 } from 'gl-matrix';
import BezierPrimitive, { type BezierPatch } from './BezierPrimitive';

/// <summary>
/// The teapot model consists of 10 bezier patches. Each patch has 16 control
/// points, plus a flag indicating whether it should be mirrored in the Z axis
/// as well as in X (all of the teapot is symmetrical from left to right, but
/// only some parts are symmetrical from front to back). The control points
/// are stored as integer indices into the TeapotControlPoints array.
/// </summary>
class TeapotPatch {
  readonly Indices: [
    number, number, number, number,
    number, number, number, number,
    number, number, number, number,
    number, number, number, number,
  ];
  readonly MirrorZ: boolean;

  constructor(mirrorZ: boolean, indices: TeapotPatch['Indices']) {
    this.Indices = indices;
    this.MirrorZ = mirrorZ;
  }
}

function hasNegativeSign(x: number) {
  return x < 0 || Object.is(x, -0);
}

/// <summary>
/// Geometric primitive class for drawing teapots.
/// 
/// This teapot model was created by Martin Newell and Jim Blinn in 1975.
/// It consists of ten cubic bezier patches, a type of curved surface which
/// can be tessellated to create triangles at various levels of detail. The
/// use of curved surfaces allows a smoothly curved, visually interesting,
/// and instantly recognizable shape to be specified by a tiny amount of
/// data, which made the teapot a popular test data set for computer graphics
/// researchers. It has been used in so many papers and demos that many
/// graphics programmers have come to think of it as a standard geometric
/// primitive, right up there with cubes and spheres!
/// </summary>
export default function TeapotPrimitive(size = 1, tessellation = 12) {
  const prim = new BezierPrimitive();

  if (tessellation < 1)
    throw new RangeError("tessellation");

  /// Tessellates the specified bezier patch.
  const TessellatePatch = (patch: TeapotPatch, tessellation: number, scale: ReadonlyVec3) => {
    // Look up the 16 control points for this patch.
    const controlPoints: BezierPatch = [
      [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0],
      [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0],
      [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0],
      [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0],
    ];

    for (let i = 0; i < 16; i++) {
      const index = patch.Indices[i];
      vec3.multiply(controlPoints[i], TeapotControlPoints[index], scale);
    }

    // Is this patch being mirrored?
    const flipX = hasNegativeSign(scale[0]) ? 1 : 0;
    const flipY = hasNegativeSign(scale[1]) ? 1 : 0;
    const flipZ = hasNegativeSign(scale[2]) ? 1 : 0;
    const flippedComponents = flipX + flipY + flipZ;

    // Create the index and vertex data.
    prim.CreatePatchIndices(tessellation, flippedComponents === 1 || flippedComponents === 3);
    prim.CreatePatchVertices(controlPoints, tessellation, [
      flippedComponents !== 0  && (flippedComponents === 3 || (flippedComponents === 1 && !!flipX) || !(flippedComponents === 2 ? 1 : 0 * flipX)),
      flippedComponents !== 0  && (flippedComponents === 3 || (flippedComponents === 1 && !!flipY) || !(flippedComponents === 2 ? 1 : 0 * flipY)),
      flippedComponents !== 0  && (flippedComponents === 3 || (flippedComponents === 1 && !!flipZ) || !(flippedComponents === 2 ? 1 : 0 * flipZ)),
    ]);
  };

  for (const patch of TeapotPatches) {
    // Because the teapot is symmetrical from left to right, we only store
    // data for one side, then tessellate each patch twice, mirroring in X.
    TessellatePatch(patch, tessellation, [size, size, size]);
    TessellatePatch(patch, tessellation, [-size, size, size]);

    if (patch.MirrorZ) {
      // Some parts of the teapot (the body, lid, and rim, but not the
      // handle or spout) are also symmetrical from front to back, so
      // we tessellate them four times, mirroring in Z as well as X.
      TessellatePatch(patch, tessellation, [size, size, -size]);
      TessellatePatch(patch, tessellation, [-size, size, -size]);
    }
  }

  return prim.InitializePrimitive();
}

/// <summary>
/// Static data array defines the bezier patches that make up the teapot.
/// </summary>
const TeapotPatches = [
  // Rim.
  new TeapotPatch(true, [
    102, 103, 104, 105, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15
  ]),

  // Body.
  new TeapotPatch(true, [
    12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27
  ]),

  new TeapotPatch(true, [
    24, 25, 26, 27, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40
  ]),

  // Lid.
  new TeapotPatch(true, [
    96, 96, 96, 96, 97, 98, 99, 100, 101, 101, 101, 101, 0, 1, 2, 3
  ]),

  new TeapotPatch(true, [
    0, 1, 2, 3, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117
  ]),

  // Handle.
  new TeapotPatch(false, [
    41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56
  ]),

  new TeapotPatch(false, [
    53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 28, 65, 66, 67
  ]),

  // Spout.
  new TeapotPatch(false, [
    68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83
  ]),

  new TeapotPatch(false, [
    80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95
  ]),

  // Bottom.
  new TeapotPatch(true, [
    118, 118, 118, 118, 124, 122, 119, 121,
    123, 126, 125, 120, 40, 39, 38, 37
  ]),
];


/// <summary>
/// Static array defines the control point positions that make up the teapot.
/// </summary>
const TeapotControlPoints: ReadonlyVec3[] = [
  [0., 0.345, -0.05],
  [-0.028, 0.345, -0.05],
  [-0.05, 0.345, -0.028],
  [-0.05, 0.345, -0.],
  [0., 0.3028125, -0.334375],
  [-0.18725, 0.3028125, -0.334375],
  [-0.334375, 0.3028125, -0.18725],
  [-0.334375, 0.3028125, -0.],
  [0., 0.3028125, -0.359375],
  [-0.20125, 0.3028125, -0.359375],
  [-0.359375, 0.3028125, -0.20125],
  [-0.359375, 0.3028125, -0.],
  [0., 0.27, -0.375],
  [-0.21, 0.27, -0.375],
  [-0.375, 0.27, -0.21],
  [-0.375, 0.27, -0.],
  [0., 0.13875, -0.4375],
  [-0.245, 0.13875, -0.4375],
  [-0.4375, 0.13875, -0.245],
  [-0.4375, 0.13875, -0.],
  [0., 0.007499993, -0.5],
  [-0.28, 0.007499993, -0.5],
  [-0.5, 0.007499993, -0.28],
  [-0.5, 0.007499993, -0.],
  [0., -0.105, -0.5],
  [-0.28, -0.105, -0.5],
  [-0.5, -0.105, -0.28],
  [-0.5, -0.105, -0.],
  [0., -0.105, 0.5],
  [0., -0.2175, -0.5],
  [-0.28, -0.2175, -0.5],
  [-0.5, -0.2175, -0.28],
  [-0.5, -0.2175, -0.],
  [0., -0.27375, -0.375],
  [-0.21, -0.27375, -0.375],
  [-0.375, -0.27375, -0.21],
  [-0.375, -0.27375, -0.],
  [0., -0.2925, -0.375],
  [-0.21, -0.2925, -0.375],
  [-0.375, -0.2925, -0.21],
  [-0.375, -0.2925, -0.],
  [0., 0.17625, 0.4],
  [-0.075, 0.17625, 0.4],
  [-0.075, 0.2325, 0.375],
  [0., 0.2325, 0.375],
  [0., 0.17625, 0.575],
  [-0.075, 0.17625, 0.575],
  [-0.075, 0.2325, 0.625],
  [0., 0.2325, 0.625],
  [0., 0.17625, 0.675],
  [-0.075, 0.17625, 0.675],
  [-0.075, 0.2325, 0.75],
  [0., 0.2325, 0.75],
  [0., 0.12, 0.675],
  [-0.075, 0.12, 0.675],
  [-0.075, 0.12, 0.75],
  [0., 0.12, 0.75],
  [0., 0.06375, 0.675],
  [-0.075, 0.06375, 0.675],
  [-0.075, 0.007499993, 0.75],
  [0., 0.007499993, 0.75],
  [0., -0.04875001, 0.625],
  [-0.075, -0.04875001, 0.625],
  [-0.075, -0.09562501, 0.6625],
  [0., -0.09562501, 0.6625],
  [-0.075, -0.105, 0.5],
  [-0.075, -0.18, 0.475],
  [0., -0.18, 0.475],
  [0., 0.02624997, -0.425],
  [-0.165, 0.02624997, -0.425],
  [-0.165, -0.18, -0.425],
  [0., -0.18, -0.425],
  [0., 0.02624997, -0.65],
  [-0.165, 0.02624997, -0.65],
  [-0.165, -0.12375, -0.775],
  [0., -0.12375, -0.775],
  [0., 0.195, -0.575],
  [-0.0625, 0.195, -0.575],
  [-0.0625, 0.17625, -0.6],
  [0., 0.17625, -0.6],
  [0., 0.27, -0.675],
  [-0.0625, 0.27, -0.675],
  [-0.0625, 0.27, -0.825],
  [0., 0.27, -0.825],
  [0., 0.28875, -0.7],
  [-0.0625, 0.28875, -0.7],
  [-0.0625, 0.2934375, -0.88125],
  [0., 0.2934375, -0.88125],
  [0., 0.28875, -0.725],
  [-0.0375, 0.28875, -0.725],
  [-0.0375, 0.298125, -0.8625],
  [0., 0.298125, -0.8625],
  [0., 0.27, -0.7],
  [-0.0375, 0.27, -0.7],
  [-0.0375, 0.27, -0.8],
  [0., 0.27, -0.8],
  [0., 0.4575, -0.],
  [0., 0.4575, -0.2],
  [-0.1125, 0.4575, -0.2],
  [-0.2, 0.4575, -0.1125],
  [-0.2, 0.4575, -0.],
  [0., 0.3825, -0.],
  [0., 0.27, -0.35],
  [-0.196, 0.27, -0.35],
  [-0.35, 0.27, -0.196],
  [-0.35, 0.27, -0.],
  [0., 0.3075, -0.1],
  [-0.056, 0.3075, -0.1],
  [-0.1, 0.3075, -0.056],
  [-0.1, 0.3075, -0.],
  [0., 0.3075, -0.325],
  [-0.182, 0.3075, -0.325],
  [-0.325, 0.3075, -0.182],
  [-0.325, 0.3075, -0.],
  [0., 0.27, -0.325],
  [-0.182, 0.27, -0.325],
  [-0.325, 0.27, -0.182],
  [-0.325, 0.27, -0.],
  [0., -0.33, -0.],
  [-0.1995, -0.33, -0.35625],
  [0., -0.31125, -0.375],
  [0., -0.33, -0.35625],
  [-0.35625, -0.33, -0.1995],
  [-0.375, -0.31125, -0.],
  [-0.35625, -0.33, -0.],
  [-0.21, -0.31125, -0.375],
  [-0.375, -0.31125, -0.21],
];
