// Ported from SpherePrimitive.cs in the XNA Game Studio 4.0 sample "Primitives3D".
// Microsoft XNA Community Game Platform
// Copyright (C) Microsoft Corporation. All rights reserved.
// This file is a derivative of that sample and is licensed under the
// Microsoft Permissive License (Ms-PL); see LICENSES/Ms-PL.txt.

import { vec3 } from 'gl-matrix';
import GeometricPrimitive from './GeometricPrimitive';

/// <summary>
/// Constructs a new sphere primitive,
/// with the specified size and tessellation level.
/// </summary>
export default function SpherePrimitive(diameter = 1.0, tessellation = 32) {
  if (tessellation < 3)
    throw RangeError("SpherePrimitive: tessellation");

  const prim = new GeometricPrimitive<'pos' | 'nrm'>('TRIANGLES', {
    pos: { size: 3, type: 'FLOAT' },
    nrm: { size: 3, type: 'FLOAT' },
  });

  const verticalSegments = tessellation;
  const horizontalSegments = tessellation * 2;

  const radius = diameter / 2;

  // Start with a single vertex at the bottom of the sphere.
  prim.AddVertex({ pos: [0, -radius, 0], nrm: [0, -1, 0] });

  // Create rings of vertices at progressively higher latitudes.
  for (let i = 0; i < verticalSegments - 1; i++) {
    const latitude = ((i + 1) * Math.PI / verticalSegments) - (Math.PI / 2.0);

    const dy = Math.sin(latitude);
    const dxz = Math.cos(latitude);

    // Create a single ring of vertices at this latitude.
    for (let j = 0; j < horizontalSegments; j++) {
      const longitude = j * (Math.PI * 2.0) / horizontalSegments;

      const dx = Math.cos(longitude) * dxz;
      const dz = Math.sin(longitude) * dxz;

      const nrm: vec3 = [dx, dy, dz];
      const pos: vec3 = [...nrm];
      vec3.scale(pos, pos, radius);

      prim.AddVertex({ pos, nrm });
    }
  }

  // Finish with a single vertex at the top of the sphere.
  prim.AddVertex({ pos: [0, radius, 0], nrm: [0, 1, 0] });

  // Create a fan connecting the bottom vertex to the bottom latitude ring.
  for (let i = 0; i < horizontalSegments; i++) {
    prim.AddIndex(1 + i);
    prim.AddIndex(1 + (i + 1) % horizontalSegments);
    prim.AddIndex(0);
  }

  // Fill the sphere body with triangles joining each pair of latitude rings.
  for (let i = 0; i < verticalSegments - 2; i++) {
    for (let j = 0; j < horizontalSegments; j++) {
      const nextI = i + 1;
      const nextJ = (j + 1) % horizontalSegments;
      prim.AddIndex(1 + nextI * horizontalSegments + j);
      prim.AddIndex(1 + nextI * horizontalSegments + nextJ);
      prim.AddIndex(1 + i * horizontalSegments + nextJ);

      prim.AddIndex(1 + nextI * horizontalSegments + j);
      prim.AddIndex(1 + i * horizontalSegments + nextJ);
      prim.AddIndex(1 + i * horizontalSegments + j);
    }
  }

  // Create a fan connecting the top vertex to the top latitude ring.
  for (let i = 0; i < horizontalSegments; i++) {
    prim.AddIndex(prim.CurrentVertex - 2 - i);
    prim.AddIndex(prim.CurrentVertex - 2 - (i + 1) % horizontalSegments);
    prim.AddIndex(prim.CurrentVertex - 1);
  }

  return prim.InitializePrimitive();
}
