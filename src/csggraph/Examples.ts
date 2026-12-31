import type { CsgFile } from './Graph';

/** The parts to begin with. */
export const Examples: Record<string, CsgFile> = {
  'Bearing bracket': {
    library: {
      bolt_hole: {
        type: 'Fuse',
        shapes: [
          { type: 'MakeCylinder', radius: 4.5, height: 20, faceTags: { Lateral: 'bolt' }, transform: { translation: [0, 0, -4] } },
          { type: 'MakeCylinder', radius: 8, height: 10, faceTags: { Lateral: 'bolt' }, transform: { translation: [0, 0, 8] } },
        ],
      },
    },
    operation: {
      type: 'Cut',
      objects: [
        {
          type: 'Fillet', radius: 4, edgesBetween: ['deck', 'upright'],
          shape: {
            type: 'Fuse',
            shapes: [
              { type: 'Extrude', height: 12, profile: [[-65, -40, 14], [65, -40, 14], [65, 40, 14], [-65, 40, 14]], faceTags: { Top: 'deck' } },
              { type: 'Revolve', profile: [[0, 0, 0], [30, 0, 0], [30, 52, 3], [0, 52, 0]], faceTags: { Surface: 'upright' } },
            ],
          },
        },
        { type: 'Extrude', height: 8, profile: [[-56, 6], [56, 6], [56, 16], [28, 42], [-28, 42], [-56, 16]], transform: { translation: [0, 4, 0], rotation: { axis: [1, 0, 0], angleDegrees: 90 } } },
      ],
      tools: [
        { type: 'MakeCylinder', radius: 16, height: 60, faceTags: { Lateral: 'bore' }, transform: { translation: [0, 0, -4] } },
        { type: 'MakeCylinder', radius: 21, height: 20, faceTags: { Lateral: 'bore' }, transform: { translation: [0, 0, 38] } },
        ...[[-50, -26, 0], [50, -26, 0], [-50, 26, 0], [50, 26, 0]].map((translation) => ({ type: 'Instance', ref: 'bolt_hole', transform: { translation } })),
      ],
    },
  },
  'Pipe flange, with parameters': {
    parameters: { bore: 50, bolts: 8, bolt: 9 },
    operation: {
      type: 'Cut',
      objects: [
        { type: 'Revolve', profile: [['=bore / 2', 0, 1], ['=bore / 2 + 32', 0, 1], ['=bore / 2 + 32', 12, 2], ['=bore / 2 + 8', 12, 5], ['=bore / 2 + 5', 40, 1], ['=bore / 2', 40, 1]], faceTags: { Surface: 'flange' } },
      ],
      tools: [
        {
          type: 'CircularPattern', count: '=bolts', axisOrigin: [0, 0, 0], axisDirection: [0, 0, 1], angleDegrees: 360,
          shape: { type: 'MakeCylinder', radius: '=bolt / 2', height: 20, faceTags: { Lateral: 'bolt' }, transform: { translation: ['=bore / 2 + 21', 0, -4] } },
        },
      ],
    },
  },
  'Open box': {
    parameters: { width: 90, depth: 60, height: 32, wall: 2.5 },
    operation: {
      type: 'Fuse',
      shapes: [
        {
          type: 'MakeShell', thickness: '=-wall', facesToRemove: ['lid'],
          shape: { type: 'Extrude', height: '=height', faceTags: { Top: 'lid', Side: 'side' }, profile: [['=-width / 2', '=-depth / 2', 8], ['=width / 2', '=-depth / 2', 8], ['=width / 2', '=depth / 2', 8], ['=-width / 2', '=depth / 2', 8]] },
        },
        {
          type: 'LinearPattern', count: 2, stepOffset: ['=width - 26', 0, 0],
          shape: {
            type: 'Cut',
            objects: [{ type: 'MakeCylinder', radius: 5, height: '=height - 8', faceTags: { Lateral: 'post' }, transform: { translation: ['=13 - width / 2', 0, 1] } }],
            tools: [{ type: 'MakeCylinder', radius: 2, height: '=height', faceTags: { Lateral: 'thread' }, transform: { translation: ['=13 - width / 2', 0, 6] } }],
          },
        },
      ],
    },
  },
  'Handrail': {
    parameters: { length: 220, rise: 60, tube: 9 },
    library: {
      foot: {
        type: 'Cut',
        objects: [{ type: 'MakeCylinder', radius: 24, height: 6, faceTags: { Lateral: 'foot', TopCap: 'foot' } }],
        tools: [{
          type: 'CircularPattern', count: 3, axisOrigin: [0, 0, 0], axisDirection: [0, 0, 1], angleDegrees: 360,
          shape: { type: 'MakeCylinder', radius: 2.5, height: 12, faceTags: { Lateral: 'screw' }, transform: { translation: [17, 0, -3] } },
        }],
      },
    },
    operation: {
      type: 'Fuse',
      shapes: [
        { type: 'Sweep', radius: '=tube', bendRadius: 26, pathPoints: [[0, 0, 2], [0, 0, '=rise'], ['=length', 0, '=rise'], ['=length', 0, 2]] },
        { type: 'Instance', ref: 'foot' },
        { type: 'Instance', ref: 'foot', transform: { translation: ['=length', 0, 0], rotation: { axis: [0, 0, 1], angleDegrees: 180 } } },
      ],
    },
  },
};
