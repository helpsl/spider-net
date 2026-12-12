import type { MeshStream, PlantOutput } from "./package/Verdant";

/**
 * A recorded organ set (Verdant's RecordedOrganSet: leaves on axes, a
 * crown's fronds, flower and fruit stalks) as it stands at the plant's age:
 * its mesh, which only Verdant's module can work out (VerdantWorker does,
 * as each plant is grown).
 */
export interface RecordedMesh {
  material: 'leaves' | 'reproductive';
  mesh: MeshStream;
}

/** A plant with its recorded organ sets' meshes. */
export type PlantWithRecorded = PlantOutput & { recordedMeshes?: RecordedMesh[] };
