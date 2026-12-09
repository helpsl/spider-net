import type { ParamsPatch } from "./package/Verdant";
import acacia from "./plants/acacia.json";
import alder from "./plants/alder.json";
import aloe from "./plants/aloe.json";
import araucaria from "./plants/araucaria.json";
import aspen from "./plants/aspen.json";
import avocado from "./plants/avocado.json";
import bamboo from "./plants/bamboo.json";
import banyan from "./plants/banyan.json";
import baobab from "./plants/baobab.json";
import beech from "./plants/beech.json";
import birch from "./plants/birch.json";
import bush from "./plants/bush.json";
import cactus from "./plants/cactus.json";
import canopytree from "./plants/canopytree.json";
import cherry from "./plants/cherry.json";
import cocoa from "./plants/cocoa.json";
import corkoak from "./plants/corkoak.json";
import cypress from "./plants/cypress.json";
import datepalm from "./plants/datepalm.json";
import doumpalm from "./plants/doumpalm.json";
import dragon from "./plants/dragon.json";
import echeveria from "./plants/echeveria.json";
import elder from "./plants/elder.json";
import fern from "./plants/fern.json";
import fevertree from "./plants/fevertree.json";
import fig from "./plants/fig.json";
import gorse from "./plants/gorse.json";
import grass from "./plants/grass.json";
import greenalder from "./plants/greenalder.json";
import hazel from "./plants/hazel.json";
import holly from "./plants/holly.json";
import holmoak from "./plants/holmoak.json";
import hornbeam from "./plants/hornbeam.json";
import juniper from "./plants/juniper.json";
import kapok from "./plants/kapok.json";
import lentisk from "./plants/lentisk.json";
import lime from "./plants/lime.json";
import mango from "./plants/mango.json";
import maple from "./plants/maple.json";
import marula from "./plants/marula.json";
import mountainpine from "./plants/mountainpine.json";
import oak from "./plants/oak.json";
import olive from "./plants/olive.json";
import palm from "./plants/palm.json";
import pine from "./plants/pine.json";
import poplar from "./plants/poplar.json";
import rowan from "./plants/rowan.json";
import silverfir from "./plants/silverfir.json";
import spruce from "./plants/spruce.json";
import stonepine from "./plants/stonepine.json";
import tamarisk from "./plants/tamarisk.json";
import treefern from "./plants/treefern.json";
import tulip from "./plants/tulip.json";
import willow from "./plants/willow.json";

/**
 * The plants the site grows, each what differs from Verdant's defaults:
 * its repository's example presets of the release in package/ (Verdant's
 * package carries none), copied by scripts/update-verdant.ts. Each caller
 * puts its own settings on top (WithSettings).
 */
const plants = {
  acacia, alder, aloe, araucaria, aspen, avocado, bamboo, banyan, baobab, beech, birch,
  bush, cactus, canopytree, cherry, cocoa, corkoak, cypress, datepalm, doumpalm, dragon,
  echeveria, elder, fern, fevertree, fig, gorse, grass, greenalder, hazel, holly, holmoak, hornbeam,
  juniper, kapok, lentisk, lime, mango, maple, marula, mountainpine, oak, olive,
  palm, pine, poplar, rowan, silverfir, spruce, stonepine, tamarisk, treefern, tulip, willow,
};
export const Plants = plants as unknown as Record<PlantName, ParamsPatch>;

export type PlantName = keyof typeof plants;
