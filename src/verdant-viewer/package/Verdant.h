// Generated from api/Verdant.vdef by verdant-gen. Do not modify: edit the definition
// and rebuild.
//
// Verdant's interface: the functions a host calls and the events it hears while a plant
// grows. The C library declares them (Verdant.h), the WebAssembly module exports them, and
// the package's JavaScript calls them the same way, in this thread (VerdantModule.mjs) or
// in a worker (VerdantWorker.mjs, through VerdantClient.mjs): each function is a worker
// message of the same name and arguments, each event a message sent while it runs.
//
// Parameters go in as JSON holding what differs from the defaults (PlantParams.d.ts); a
// result comes back as one block (PlantOutput.vdef). Units: parameters carry theirs in
// their names; output is in metres and radians, in the plant's own frame, +Y up.
//
// Not thread-safe: one caller at a time per library instance.
#pragma once

#include <stdint.h>

#include "VerdantConstants.h"
#include "VerdantOutput.h"

/* Bumped whenever a message or the output layout changes incompatibly. (API_VERSION in TypeScript and JavaScript.) */
#define VERDANT_API_VERSION 46

#ifdef __cplusplus
extern "C" {
#endif

/* Memory the host writes inputs into (in WebAssembly, the module's linear memory). */
void* VerdantAlloc(uint32_t bytes);
void VerdantFree(void* memory);
/* Why the last call that failed did: *length bytes of UTF-8, not zero-terminated; none after a
 * call that didn't. */
const char* VerdantError(uint32_t* length);
/* Frees the last call's output. */
void VerdantOutputFree(void);
/* The last call's output block in parts: part index's *bytes, null past the last. Each but the last
 * holds VERDANT_PART_BYTES; a block in more than one is read once joined. */
const uint8_t* VerdantOutputPart(uint32_t index, uint32_t* bytes);

/* A pass of the build as it starts: its name, and the fraction of the build done. */
typedef void (*VerdantProgressCallback)(void* user, const char* pass, uint32_t passLength, double fraction);
/* A twig-cluster pool baked (habit.clusterMaxSizeRatio): give it to AdoptPool in a later
 * library or worker, so it doesn't regrow the pool's reference tree. A pool serves every seed
 * and season with the same other settings, and ages within one step. */
typedef void (*VerdantClusterPoolCallback)(void* user, uint64_t key, const uint8_t* pool, uint32_t poolLength);
/* What the host hears while a function runs: a native library calls these (each may be
 * null, and user is passed back). The WebAssembly module imports them instead, as env.VerdantOn<Event> with the same arguments but user. */
void VerdantSetEvents(VerdantProgressCallback onProgress, VerdantClusterPoolCallback onClusterPool, void* user);

/* Grows a plant. playback false leaves out what growth playback alone needs: instances gone
 * by the plant's age (with InstanceSet.life and anchorTube), sets left empty, and the tubes'
 * growth stream with the tubes shed by then. Templates named in knownTemplates are left out
 * of the result (the caller holds them: every plant with the same shape refers to the same
 * id). Each argument changes PlantOutput.key but knownTemplates.
 * Returns a block whose root is a VerdantPlantResult, valid until the next call; null on an error (VerdantError says why).
 * Events: Progress, ClusterPool. */
const VerdantBlock* VerdantGenerate(const char* params, uint32_t paramsLength, int playback, const uint64_t* knownTemplates, uint32_t knownTemplatesCount);
/* PlantOutput.key of the plant Generate would grow from these parameters (with their host
 * options) and playback, without growing it, and the build's versions: a host may look in its
 * cache before it asks for the plant.
 * Returns a block whose root is a VerdantPlantCacheKey, valid until the next call; null on an error (VerdantError says why). */
const VerdantBlock* VerdantPlantKey(const char* params, uint32_t paramsLength, int playback);
/* The plant's materials, without growing it.
 * Returns a block whose root is a VerdantPlantMaterials, valid until the next call; null on an error (VerdantError says why). */
const VerdantBlock* VerdantMaterials(const char* params, uint32_t paramsLength);
/* The plant's vigor on its site, without growing it: what a world placing plants asks of
 * each candidate species at a spot.
 * Returns a block whose root is a VerdantSiteVigor, valid until the next call; null on an error (VerdantError says why). */
const VerdantBlock* VerdantSite(const char* params, uint32_t paramsLength);
/* Every parameter's default, as JSON.
 * Returns *length bytes of JSON, not zero-terminated, valid until the next call; null on an error (VerdantError says why). */
const char* VerdantDefaults(uint32_t* length);
/* Keeps a twig-cluster pool (ClusterPool) for later builds. False for a pool of another layout. */
int VerdantAdoptPool(uint64_t key, const uint8_t* pool, uint32_t poolLength);
/* Drops the kept pools. */
void VerdantClearPools(void);
/* A recorded organ set's form (RecordedOrganSet.form), to evaluate at any age: its
 * handle, or 0 for the bytes of another build. */
uint32_t VerdantFormLoad(const uint8_t* form, uint32_t formLength);
void VerdantFormFree(uint32_t handle);
/* Its mesh at ageFraction; absent for no such form.
 * Returns a block whose root is a VerdantMeshStream, valid until the next call; null when there is none or on an error (VerdantError says which). */
const VerdantBlock* VerdantFormEvaluate(uint32_t handle, double ageFraction);
/* If its leaves are on axes the organ shader can draw, their organ set; else absent.
 * Returns a block whose root is a VerdantBladeOrganSet, valid until the next call; null when there is none or on an error (VerdantError says which). */
const VerdantBlock* VerdantFormAxis(uint32_t handle);
/* The rows of those leaves living at ageFraction, ORGAN_STRIDE floats each.
 * Returns *count floats, valid until the next call; null on an error (VerdantError says why). */
const float* VerdantFormAxisPlace(uint32_t handle, double ageFraction, uint32_t* count);
/* If it is a crown of fronds the frond shader can draw, a frond set per group; else absent.
 * Returns a block whose root is a VerdantCrown, valid until the next call; null when there is none or on an error (VerdantError says which). */
const VerdantBlock* VerdantFormCrown(uint32_t handle);
/* A group's fronds placed at ageFraction, CROWN_PLACE_STRIDE floats each; absent for no
 * such form or group.
 * Returns *count floats, valid until the next call; null when there is none or on an error (VerdantError says which). */
const float* VerdantFormCrownPlace(uint32_t handle, uint32_t group, double ageFraction, uint32_t* count);

#ifdef __cplusplus
}
#endif
