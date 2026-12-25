// Generated from api/VerdantConstants.vdef by verdant-gen. Do not modify: edit the definition
// and rebuild.
//
// The constants and enums the core shares with its hosts.

export interface Constants {
  /** Why packed parameters were not read. */
  readonly DecodeError: {
    readonly None: 0;
    /** fewer numbers than the layout needs */
    readonly Short: 1;
    /** packed for another set of parameters (the field hash differs) */
    readonly Hash: 2;
    /** packed with another number of fields */
    readonly Count: 3;
    /** a value out of its range */
    readonly Value: 4;
    /** a per-order override of a field that doesn't exist */
    readonly Field: 5;
  };
  /** Floats per organ row: a BladeOrganSet's organs, and VerdantFormAxisPlace's rows. */
  readonly ORGAN_STRIDE: 44;
  /** Floats per frond row: a FrondOrganSet's organs. */
  readonly FROND_STRIDE: 40;
  /** Floats per placed frond (VerdantFormCrownPlace). */
  readonly CROWN_PLACE_STRIDE: 20;
  /** An InstanceSet.timeline code's decoded time for code 0: there from before the year. */
  readonly TIME_ALWAYS: -2;
  /** An InstanceSet.timeline code's decoded time for code 255: not decided (never, this year). */
  readonly TIME_NEVER: 3;
  /** A fall or death time that never comes (fruit that never falls). */
  readonly YEARS_NEVER: 1000000000;
  /** The bytes in each part of an output block but its last (VerdantOutputPart): a block
   * longer than this comes in parts, to be joined in the host's own memory. */
  readonly PART_BYTES: 16777216;
}

/** Why packed parameters were not read. */
export type DecodeError = Constants['DecodeError'][keyof Constants['DecodeError']];

declare global {
  var VerdantConstants: Constants;
}
