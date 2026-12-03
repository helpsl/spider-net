import type { ShipState } from "../ShipModel";
import type { mat4 } from "gl-matrix";
import type BasicEffect from "../../core/BasicEffect";
import type InputState from "../../core/InputState";
import type { NetworkGamer } from "../../core/NetworkSession";
import type NetworkSession from "../../core/NetworkSession";
import type { OnScreenButton } from "../../core/OnScreenControls";
import type PacketReader from "../../core/PacketReader";
import type PacketWriter from "../../core/PacketWriter";
import type PrimitiveMesh from "../../core/PrimitiveMesh";
import type SpriteBatch from "../../core/SpriteBatch";
import type SpriteFont from "../../core/SpriteFont";
import type Color from "../../types/Color";
import type HudMarkers from "../HudMarkers";
import type TargetingSystem from "../TargetingSystem";
import type { Contact } from "../TargetingSystem";
import type Ship from "../Ship";
import type { ShipInput } from "../Ship";

/** What there is to do, besides flying about. The host's choice applies to everyone in a session. */
export const enum ModeId {
  Free = 0,
  Race = 1,
  Dogfight = 2,
  Landing = 3,
}
export const ModeCount = 4;
export const ModeNames = ['Free flight', 'Ring race', 'Dogfight', 'Landing'];

/** What the game gives a mode to work with. */
export interface ModeContext {
  readonly gl: WebGL2RenderingContext;
  readonly Ship: Ship;
  readonly Effect: BasicEffect;
  readonly Meshes: { Torus: PrimitiveMesh, Cube: PrimitiveMesh, Sphere: PrimitiveMesh, Cylinder: PrimitiveMesh };
  readonly View: mat4;
  readonly Projection: mat4;
  readonly ViewProjection: mat4;
  readonly SpriteBatch: SpriteBatch;
  readonly Font: SpriteFont;
  readonly Markers: HudMarkers;
  readonly ScreenWidth: number;
  readonly ScreenHeight: number;
  readonly Session: NetworkSession | null;
  /** Shared by everyone in a session (from its id), so courses and pads match: 'solo' when alone. */
  readonly Seed: string;
  /** Whether the player is using a touch screen (no keys to hold). */
  readonly IsTouch: boolean;
  readonly Targeting: TargetingSystem;
  /** This player's gamer id ('me' when alone). */
  readonly MyId: string;
  /** The other players' ships, as contacts. */
  PlayerContacts(): Contact[];
  /** Draws a mesh at `world` (world positions, doubles) with the effect: lit, or glowing (emissive) in `color`. */
  DrawMesh(mesh: PrimitiveMesh, world: mat4, color: Color, emissive: boolean): void;
  DrawText(text: string, position: [number, number], scale: number, color?: Color): void;
  /** Draws a ship model at `world` (world positions, doubles), its hull painted `paint`. */
  /** Draws a ship at `world` (world positions, doubles) in `paint`; `state` for its lights (throttle and landed; cruising if not given). */
  DrawShip(world: mat4, paint: Color, state?: Omit<ShipState, 'time'>): void;
  /** Sends a mode message to everyone else in the session, reliably and in order. */
  Send(write: (writer: PacketWriter) => void, recipient?: NetworkGamer): void;
  /** Back to the start (this player's place in the session). */
  ResetShip(): void;
}

/**
 * One kind of gameplay. The game flies the ship and draws the world; a mode
 * adds its own objects, rules, HUD and network messages on top.
 */
export interface GameMode {
  readonly Id: ModeId;
  /** Controls help, for keyboards. */
  readonly HelpText: string;
  /** May change the controls before the ship flies (e.g. out of fuel). */
  FilterInput?(ctx: ModeContext, input: ShipInput): ShipInput;
  /** After the ship has flown this update. */
  Update(ctx: ModeContext, input: InputState, deltaTime: number): void;
  /** Solid 3D objects, with the depth test on. */
  Draw3D(ctx: ModeContext): void;
  /** HUD, inside the game's SpriteBatch.Begin/End. */
  DrawHud(ctx: ModeContext): void;
  /** Extra on-screen buttons. */
  Buttons(ctx: ModeContext, shortcutHint: (key: string) => string): OnScreenButton[];
  /** A mode message from another player (written with ctx.Send). */
  OnMessage(ctx: ModeContext, reader: PacketReader, sender: NetworkGamer): void;
  /** The player pressed reset (R). */
  OnReset?(ctx: ModeContext): void;
  /** Someone joined: tell them what they need to know (e.g. scores). */
  OnGamerJoined?(ctx: ModeContext, gamer: NetworkGamer): void;
  /** More things to target besides other players (e.g. drones). */
  ExtraContacts?(ctx: ModeContext): Contact[];
  /** Ships not to draw, by gamer id (MyId for ours): e.g. destroyed, waiting to respawn. */
  IsShipHidden?(id: string): boolean;
}
