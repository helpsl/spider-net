// Ported from CylinderPrimitive.cs in the XNA Game Studio 4.0 sample "Primitives3D".
// Microsoft XNA Community Game Platform
// Copyright (C) Microsoft Corporation. All rights reserved.
// This file is a derivative of that sample and is licensed under the
// Microsoft Permissive License (Ms-PL); see LICENSES/Ms-PL.txt.

/// <summary>
/// Geometric primitive class for drawing cylinders.
/// </summary>
import { type ReadonlyVec3, vec3 } from 'gl-matrix';
import GeometricPrimitive from './GeometricPrimitive';

/// <summary>
/// Helper method computes a point on a circle.
/// </summary>
function GetCircleVector(i: number, tessellation: number): vec3 {
  const angle = i * (Math.PI * 2.0) / tessellation;
  const dx = Math.cos(angle);
  const dz = Math.sin(angle);
  return [dx, 0, dz];
}

const Vector3: { [key: string]: ReadonlyVec3; } = {
  Up: [0, 1, 0],
  Down: [0, -1, 0],
}

/// <summary>
/// Constructs a new cylinder primitive,
/// with the specified size and tessellation level.
/// </summary>
export default function CylinderPrimitive(height = 1.0, diameter = 1.0, tessellation = 32) {

  if (tessellation < 3)
    throw new RangeError("CylinderPrimitive: tessellation");

  const prim = new GeometricPrimitive<'pos' | 'nrm'>('TRIANGLES', {
    pos: { size: 3, type: 'FLOAT' },
    nrm: { size: 3, type: 'FLOAT' }
  });

  height /= 2;

  const radius = diameter / 2;

  // Create a ring of triangles around the outside of the cylinder.
  for (let i = 0; i < tessellation; i++) {
    const normal = GetCircleVector(i, tessellation);
    const pos = vec3.scale(vec3.create(), normal, radius);
    const tmp: vec3 = [0, 0, 0];
    vec3.scaleAndAdd(tmp, pos, Vector3.Up, height);
    prim.AddVertex({ pos: tmp, nrm: normal });
    vec3.scaleAndAdd(tmp, pos, Vector3.Down, height);
    prim.AddVertex({ pos: tmp, nrm: normal });

    // Counter-clockwise (WebGPU's default front face); XNA's original is clockwise.
    prim.AddIndex(i * 2);
    prim.AddIndex((i * 2 + 2) % (tessellation * 2));
    prim.AddIndex(i * 2 + 1);

    prim.AddIndex(i * 2 + 1);
    prim.AddIndex((i * 2 + 2) % (tessellation * 2));
    prim.AddIndex((i * 2 + 3) % (tessellation * 2));
  }

  /// <summary>
  /// Helper method creates a triangle fan to close the ends of the cylinder.
  /// </summary>
  const CreateCap = (height: number, normal: ReadonlyVec3) => {
    // Create cap indices, counter-clockwise seen from outside (the original's
    // clockwise order, mirrored).
    for (let i = 0; i < tessellation - 2; i++) {
      if (normal[1] < 0) {
        prim.AddIndex(prim.CurrentVertex);
        prim.AddIndex(prim.CurrentVertex + (i + 1) % tessellation);
        prim.AddIndex(prim.CurrentVertex + (i + 2) % tessellation);
      }
      else {
        prim.AddIndex(prim.CurrentVertex);
        prim.AddIndex(prim.CurrentVertex + (i + 2) % tessellation);
        prim.AddIndex(prim.CurrentVertex + (i + 1) % tessellation);
      }
    }

    // Create cap vertices.
    for (let i = 0; i < tessellation; i++) {
      const pos = GetCircleVector(i, tessellation);
      vec3.scale(pos, pos, radius);
      vec3.scaleAndAdd(pos, pos, normal, height);
      prim.AddVertex({ pos, nrm: normal });
    }
  };

  // Create flat triangle fan caps to seal the top and bottom.
  CreateCap(height, Vector3.Up);
  CreateCap(height, Vector3.Down);

  return prim.InitializePrimitive();
}
