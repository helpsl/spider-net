// Ported from BezierPrimitive.cs in the XNA Game Studio 4.0 sample "Primitives3D".
// Microsoft XNA Community Game Platform
// Copyright (C) Microsoft Corporation. All rights reserved.
// This file is a derivative of that sample and is licensed under the
// Microsoft Permissive License (Ms-PL); see LICENSES/Ms-PL.txt.

import { type ReadonlyVec3, vec3 } from 'gl-matrix';
import GeometricPrimitive from './GeometricPrimitive';

/// <summary>
/// Performs a cubic bezier interpolation between four scalar control
/// points, returning the value at the specified time (t ranges 0 to 1).
/// </summary>
function BezierInterpolate(p1: number, p2: number, p3: number, p4: number, t: number)
{
  return p1 * (1 - t) * (1 - t) * (1 - t) +
    p2 * 3 * t * (1 - t) * (1 - t) +
    p3 * 3 * t * t * (1 - t) +
    p4 * t * t * t;
}


/// <summary>
/// Performs a cubic bezier interpolation between four Vector3 control
/// points, returning the value at the specified time (t ranges 0 to 1).
/// </summary>
function BezierInterpolate3(p1: ReadonlyVec3, p2: ReadonlyVec3, p3: ReadonlyVec3, p4: ReadonlyVec3, t: number): vec3
{
  return [
    BezierInterpolate(p1[0], p2[0], p3[0], p4[0], t),
    BezierInterpolate(p1[1], p2[1], p3[1], p4[1], t),
    BezierInterpolate(p1[2], p2[2], p3[2], p4[2], t),
  ];
}


/// <summary>
/// Computes the tangent of a cubic bezier curve at the specified time,
/// when given four scalar control points.
/// </summary>
function BezierTangent(p1: number, p2: number, p3: number, p4: number, t: number)
{
  return p1 * (-1 + 2 * t - t * t) +
    p2 * (1 - 4 * t + 3 * t * t) +
    p3 * (2 * t - 3 * t * t) +
    p4 * (t * t);
}


/// <summary>
/// Computes the tangent of a cubic bezier curve at the specified time,
/// when given four Vector3 control points. This is used for calculating
/// normals (by crossing the horizontal and vertical tangent vectors).
/// </summary>
function BezierTangent3(p1: ReadonlyVec3, p2: ReadonlyVec3, p3: ReadonlyVec3, p4: ReadonlyVec3, t: number)
{
  const result: vec3 = [
    BezierTangent(p1[0], p2[0], p3[0], p4[0], t),
    BezierTangent(p1[1], p2[1], p3[1], p4[1], t),
    BezierTangent(p1[2], p2[2], p3[2], p4[2], t),
  ];
  vec3.normalize(result, result);
  return result;
}

export type BezierPatch = [
  vec3, vec3, vec3, vec3,
  vec3, vec3, vec3, vec3,
  vec3, vec3, vec3, vec3,
  vec3, vec3, vec3, vec3,
];

/// <summary>
/// Base class for primitives that are made out of cubic bezier patches
/// (a type of curved surface). This is used by the TeapotPrimitive.
/// </summary>
export default class BezierPrimitive extends GeometricPrimitive<'pos' | 'nrm'> {
  constructor() {
    super('TRIANGLES', {
      pos: { size: 3, type: 'FLOAT' },
      nrm: { size: 3, type: 'FLOAT' }
    });
  }

  /// <summary>
  /// Creates indices for a patch that is tessellated at the specified level.
  /// </summary>
  CreatePatchIndices(tessellation: number, isMirrored: boolean) {
    const stride = tessellation + 1;

    for (let i = 0; i < tessellation; i++) {
      for (let j = 0; j < tessellation; j++) {
        // Make a list of six index values (two triangles).
        const indices = [
          i * stride + j + 1,
          (i + 1) * stride + j + 1,
          i * stride + j,

          (i + 1) * stride + j + 1,
          (i + 1) * stride + j,
          i * stride + j,
        ];

        // If this patch is mirrored, reverse the
        // indices to keep the correct winding order.
        if (isMirrored)
          indices.reverse();

        // Create the indices.
        for (const index of indices)
          this.AddIndex(this.CurrentVertex + index);
      }
    }
  }

  /// <summary>
  /// Creates vertices for a patch that is tessellated at the specified level.
  /// </summary>
  CreatePatchVertices(patch: BezierPatch, tessellation: number, isMirrored: [boolean, boolean, boolean]) {
    for (let i = 0; i <= tessellation; i++) {
      const ti = i / tessellation;

      for (let j = 0; j <= tessellation; j++) {
        const tj = j / tessellation;

        // Perform four horizontal bezier interpolations
        // between the control points of this patch.
        const p1 = BezierInterpolate3(patch[0], patch[1], patch[2], patch[3], ti);
        const p2 = BezierInterpolate3(patch[4], patch[5], patch[6], patch[7], ti);
        const p3 = BezierInterpolate3(patch[8], patch[9], patch[10], patch[11], ti);
        const p4 = BezierInterpolate3(patch[12], patch[13], patch[14], patch[15], ti);

        // Perform a vertical interpolation between the results of the
        // previous horizontal interpolations, to compute the position.
        const position = BezierInterpolate3(p1, p2, p3, p4, tj);

        // Perform another four bezier interpolations between the control
        // points, but this time vertically rather than horizontally.
        const q1 = BezierInterpolate3(patch[0], patch[4], patch[8], patch[12], tj);
        const q2 = BezierInterpolate3(patch[1], patch[5], patch[9], patch[13], tj);
        const q3 = BezierInterpolate3(patch[2], patch[6], patch[10], patch[14], tj);
        const q4 = BezierInterpolate3(patch[3], patch[7], patch[11], patch[15], tj);

        // Compute vertical and horizontal tangent vectors.
        const tangentA = BezierTangent3(p1, p2, p3, p4, tj);
        const tangentB = BezierTangent3(q1, q2, q3, q4, ti);

        // Cross the two tangent vectors to compute the normal.
        const normal: vec3 = [0, 0, 0];
        vec3.cross(normal, tangentA, tangentB);

        if (vec3.length(normal) > 0.0001) {
          vec3.normalize(normal, normal);

          // If this patch is mirrored, we must invert the normal.
          if (isMirrored[0]) normal[0] = -normal[0];
          if (isMirrored[1]) normal[1] = -normal[1];
          if (isMirrored[2]) normal[2] = -normal[2];
        }
        else {
          // In a tidy and well constructed bezier patch, the preceding
          // normal computation will always work. But the classic teapot
          // model is not tidy or well constructed! At the top and bottom
          // of the teapot, it contains degenerate geometry where a patch
          // has several control points in the same place, which causes
          // the tangent computation to fail and produce a zero normal.
          // We 'fix' these cases by just hard-coding a normal that points
          // either straight up or straight down, depending on whether we
          // are on the top or bottom of the teapot. This is not a robust
          // solution for all possible degenerate bezier patches, but hey,
          // it's good enough to make the teapot work correctly!

          if (position[1] > 0)
            vec3.set(normal, 0, 1, 0);
          else
            vec3.set(normal, 0, -1, 0);
        }

        // Create the vertex.
        this.AddVertex({ pos: position, nrm: normal });
      }
    }
  }
}
