// Generated from api/VerdantConstants.vdef by verdant-gen. Do not modify: edit the definition
// and rebuild.
//
// The constants and enums the core shares with its hosts.
#pragma once

/** Why packed parameters were not read. */
typedef enum VerdantDecodeError {
  VerdantDecodeErrorNone = 0,
  /** fewer numbers than the layout needs */
  VerdantDecodeErrorShort = 1,
  /** packed for another set of parameters (the field hash differs) */
  VerdantDecodeErrorHash = 2,
  /** packed with another number of fields */
  VerdantDecodeErrorCount = 3,
  /** a value out of its range */
  VerdantDecodeErrorValue = 4,
  /** a per-order override of a field that doesn't exist */
  VerdantDecodeErrorField = 5
} VerdantDecodeError;

/** Floats per organ row: a BladeOrganSet's organs, and VerdantFormAxisPlace's rows. */
#define VERDANT_ORGAN_STRIDE 44

/** Floats per frond row: a FrondOrganSet's organs. */
#define VERDANT_FROND_STRIDE 40

/** Floats per placed frond (VerdantFormCrownPlace). */
#define VERDANT_CROWN_PLACE_STRIDE 20

/** An InstanceSet.timeline code's decoded time for code 0: there from before the year. */
#define VERDANT_TIME_ALWAYS (-2.0)

/** An InstanceSet.timeline code's decoded time for code 255: not decided (never, this year). */
#define VERDANT_TIME_NEVER (3.0)

/** A fall or death time that never comes (fruit that never falls). */
#define VERDANT_YEARS_NEVER (1000000000.0)

/** The bytes in each part of an output block but its last (VerdantOutputPart): a block
 * longer than this comes in parts, to be joined in the host's own memory. */
#define VERDANT_PART_BYTES 16777216
