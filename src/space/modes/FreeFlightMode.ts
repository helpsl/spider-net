import { ModeId, type GameMode } from "./GameMode";

/** Just flying: no rules. */
export default class FreeFlightMode implements GameMode {
  readonly Id = ModeId.Free;
  readonly HelpText = '';
  Update() {}
  Draw3D() {}
  DrawHud() {}
  Buttons() { return []; }
  OnMessage() {}
}
