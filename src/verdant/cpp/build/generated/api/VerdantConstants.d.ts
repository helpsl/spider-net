// Verdant's cpp/build/generated/api/VerdantConstants.d.ts, copied from Verdant 40a33e7 (feature/cmake-native-build) by scripts/update-verdant.ts (generated with its patches).
// Don't edit this file: change Verdant, then rerun the script. Copied 2026-12-04.
// GENERATED from cpp/include/VerdantConstants.hpp by cpp/tools/GenerateConstants.mjs.

export interface Constants {
  /** An op on the tape. A value is one op and what follows it: Number its number; String its offset and length in the characters; Array its element count, then the elements; Object its key count, then each key (a String's operands) and value; Numbers a count, then plain numbers (a number[]); Buffer a buffer's index; Concat a count of values, joined as JavaScript's String() writes them. */
  readonly TapeOp: {
    readonly Null: 0;
    readonly False: 1;
    readonly True: 2;
    readonly Undefined: 3;
    readonly Number: 4;
    readonly String: 5;
    readonly Array: 6;
    readonly Object: 7;
    readonly Numbers: 8;
    readonly Buffer: 9;
    readonly Concat: 10;
  };
  /** A tape buffer's element type. */
  readonly BufferType: {
    readonly F32: 0;
    readonly U8: 1;
    readonly U16: 2;
    readonly I16: 3;
    readonly U32: 4;
    readonly I8: 5;
    readonly F64: 6;
  };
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
  /** Floats per organ row: a BladeOrganSet's organs, and vd_form_axis_place's rows. */
  readonly ORGAN_STRIDE: 44;
  /** Floats per frond row: a FrondOrganSet's organs. */
  readonly FROND_STRIDE: 40;
  /** Floats per placed frond (vd_form_crown_place). */
  readonly CROWN_PLACE_STRIDE: 20;
  /** An InstanceSet.timeline code's decoded time for code 0: there from before the year. */
  readonly TIME_ALWAYS: -2;
  /** An InstanceSet.timeline code's decoded time for code 255: not decided (never, this year). */
  readonly TIME_NEVER: 3;
  /** A fall or death time that never comes (fruit that never falls). */
  readonly YEARS_NEVER: 1000000000;
}

/** An op on the tape. A value is one op and what follows it: Number its number; String its offset and length in the characters; Array its element count, then the elements; Object its key count, then each key (a String's operands) and value; Numbers a count, then plain numbers (a number[]); Buffer a buffer's index; Concat a count of values, joined as JavaScript's String() writes them. */
export type TapeOp = Constants['TapeOp'][keyof Constants['TapeOp']];

/** A tape buffer's element type. */
export type BufferType = Constants['BufferType'][keyof Constants['BufferType']];

/** Why packed parameters were not read. */
export type DecodeError = Constants['DecodeError'][keyof Constants['DecodeError']];

declare global {
  var VerdantConstants: Constants;
}
