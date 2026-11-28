// Ported from TorusPrimitive.cs in the XNA Game Studio 4.0 sample "Primitives3D".
// Microsoft XNA Community Game Platform
// Copyright (C) Microsoft Corporation. All rights reserved.
// This file is a derivative of that sample and is licensed under the
// Microsoft Permissive License (Ms-PL); see LICENSES/Ms-PL.txt.

import { mat4, vec3, vec4 } from 'gl-matrix';
import GeometricPrimitive from './GeometricPrimitive';

/// <summary>
/// Constructs a new torus primitive,
/// with the specified size and tessellation level.
/// </summary>
export default function TorusPrimitive(diameter = 1.0, thickness = 0.333, tessellation = 64) {
  if (tessellation < 3)
    throw RangeError("TorusPrimitive: tessellation");

  const prim = new GeometricPrimitive<'pos' | 'nrm'>('TRIANGLES', {
    pos: { size: 3, type: 'FLOAT' },
    nrm: { size: 3, type: 'FLOAT' },
  });

  // First we loop around the main ring of the torus.
  for (let i = 0; i < tessellation; i++) {
    const outerAngle = i * (Math.PI * 2.0) / tessellation;

    // Create a transform matrix that will align geometry to
    // slice perpendicularly though the current ring position.
    const transform = mat4.create();
    mat4.rotateY(transform, transform, outerAngle);
    mat4.translate(transform, transform, [diameter / 2, 0, 0]);

    // Now we loop along the other axis, around the side of the tube.
    for (let j = 0; j < tessellation; j++) {
      const innerAngle = (j * (Math.PI * 2.0)) / tessellation;

      const dx = Math.cos(innerAngle);
      const dy = Math.sin(innerAngle);

      // Create a vertex.
      const normal = vec3.fromValues(dx, dy, 0);
      const position = vec3.clone(normal);
      vec3.scale(position, position, thickness / 2.0);

      vec3.transformMat4(position, position, transform);
      const normalW = vec4.fromValues(normal[0], normal[1], normal[2], 0);
      vec4.transformMat4(normalW, normalW, transform);
      vec3.set(normal, normalW[0], normalW[1], normal[2]);

      prim.AddVertex({ pos: position, nrm: normal });

      // And create indices for two triangles.
      const nextI = (i + 1) % tessellation;
      const nextJ = (j + 1) % tessellation;

      prim.AddIndex(nextI * tessellation + j);
      prim.AddIndex(nextI * tessellation + nextJ);
      prim.AddIndex(i * tessellation + nextJ);

      prim.AddIndex(nextI * tessellation + j);
      prim.AddIndex(i * tessellation + nextJ);
      prim.AddIndex(i * tessellation + j);
    }
  }

  return prim.InitializePrimitive();
}
