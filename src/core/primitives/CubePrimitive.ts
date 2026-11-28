// Ported from CubePrimitive.cs in the XNA Game Studio 4.0 sample "Primitives3D".
// Microsoft XNA Community Game Platform
// Copyright (C) Microsoft Corporation. All rights reserved.
// This file is a derivative of that sample and is licensed under the
// Microsoft Permissive License (Ms-PL); see LICENSES/Ms-PL.txt.

// Geometric primitive class for drawing cubes.
import { type ReadonlyVec3, vec3 } from 'gl-matrix';
import GeometricPrimitive from './GeometricPrimitive';

/// <summary>
/// Constructs a new cube primitive, with the specified size.
/// </summary>
export default function CubePrimitive(size = 1.0) {
  const prim = new GeometricPrimitive<'pos' | 'nrm'>('TRIANGLES', {
    pos: { size: 3, type: 'FLOAT' },
    nrm: { size: 3, type: 'FLOAT'}
  });

  // A cube has six faces, each one pointing in a different direction.
  const normals: ReadonlyVec3[] = [
    [0, 0, 1],
    [0, 0, -1],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
  ];

  // Create each face in turn.
  for (const normal of normals) {
    // Get two vectors perpendicular to the face normal and to each other.
    const side1: ReadonlyVec3 = vec3.fromValues(normal[1], normal[2], normal[0]);
    const side2: ReadonlyVec3 = vec3.cross(vec3.create(), normal, side1);

    // Six indices (two triangles) per face.
    prim.AddIndex(prim.CurrentVertex + 3);
    prim.AddIndex(prim.CurrentVertex + 2);
    prim.AddIndex(prim.CurrentVertex + 0);

    prim.AddIndex(prim.CurrentVertex + 2);
    prim.AddIndex(prim.CurrentVertex + 1);
    prim.AddIndex(prim.CurrentVertex + 0);

    // Four vertices per face.
    const pos: vec3 = [0, 0, 0];
    vec3.subtract(pos, normal, side1);
    vec3.subtract(pos, pos, side2);
    vec3.scale(pos, pos, size / 2.0);
    prim.AddVertex({ pos, nrm: normal });
    vec3.subtract(pos, normal, side1);
    vec3.add(pos, pos, side2);
    vec3.scale(pos, pos, size / 2.0);
    prim.AddVertex({ pos, nrm: normal });
    vec3.add(pos, normal, side1);
    vec3.add(pos, pos, side2);
    vec3.scale(pos, pos, size / 2.0);
    prim.AddVertex({ pos, nrm: normal });
    vec3.add(pos, normal, side1);
    vec3.subtract(pos, pos, side2);
    vec3.scale(pos, pos, size / 2.0);
    prim.AddVertex({ pos, nrm: normal });
  }

  return prim.InitializePrimitive();
}
