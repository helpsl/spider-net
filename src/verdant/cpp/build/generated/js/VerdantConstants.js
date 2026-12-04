// Verdant's cpp/build/generated/js/VerdantConstants.js, copied from Verdant 40a33e7 (feature/cmake-native-build) by scripts/update-verdant.ts (generated with its patches).
// Don't edit this file: change Verdant, then rerun the script. Copied 2026-12-04.
// GENERATED from cpp/include/VerdantConstants.hpp by cpp/tools/GenerateConstants.mjs.
'use strict';

/** @type {any} */ (globalThis).VerdantConstants = Object.freeze({
  /** An op on the tape. A value is one op and what follows it: Number its number; String its offset and length in the characters; Array its element count, then the elements; Object its key count, then each key (a String's operands) and value; Numbers a count, then plain numbers (a number[]); Buffer a buffer's index; Concat a count of values, joined as JavaScript's String() writes them. */
  TapeOp: Object.freeze({
    Null: 0,
    False: 1,
    True: 2,
    Undefined: 3,
    Number: 4,
    String: 5,
    Array: 6,
    Object: 7,
    Numbers: 8,
    Buffer: 9,
    Concat: 10,
  }),
  /** A tape buffer's element type. */
  BufferType: Object.freeze({
    F32: 0,
    U8: 1,
    U16: 2,
    I16: 3,
    U32: 4,
    I8: 5,
    F64: 6,
  }),
  /** Why packed parameters were not read. */
  DecodeError: Object.freeze({
    None: 0,
    /** fewer numbers than the layout needs */
    Short: 1,
    /** packed for another set of parameters (the field hash differs) */
    Hash: 2,
    /** packed with another number of fields */
    Count: 3,
    /** a value out of its range */
    Value: 4,
    /** a per-order override of a field that doesn't exist */
    Field: 5,
  }),
  /** Floats per organ row: a BladeOrganSet's organs, and vd_form_axis_place's rows. */
  ORGAN_STRIDE: 44,
  /** Floats per frond row: a FrondOrganSet's organs. */
  FROND_STRIDE: 40,
  /** Floats per placed frond (vd_form_crown_place). */
  CROWN_PLACE_STRIDE: 20,
  /** An InstanceSet.timeline code's decoded time for code 0: there from before the year. */
  TIME_ALWAYS: -2,
  /** An InstanceSet.timeline code's decoded time for code 255: not decided (never, this year). */
  TIME_NEVER: 3,
  /** A fall or death time that never comes (fruit that never falls). */
  YEARS_NEVER: 1000000000,
});
