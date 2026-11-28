import type KeyboardState from "../types/KeyboardState";

/** Keys currently held. */
let held: KeyboardState = {};
/** Keys that went down since the last GetState, so taps shorter than an update still register. */
let pressedSincePoll: KeyboardState = {};

const Keyboard = {
  ClearState() {
    held = {};
    pressedSincePoll = {};
  },
  SetState(key: string, value: boolean) {
    held[key] = value;
    if (value)
      pressedSincePoll[key] = true;
  },
  /**
   * A snapshot of which keys are down, by KeyboardEvent.code. A key tapped
   * and released since the previous call counts as down for this one.
   */
  GetState(index?: number): KeyboardState {
    if (index)
      throw new Error("Keyboard::GetState is unable to support multiple keyboard devices");
    const state = { ...held, ...pressedSincePoll };
    pressedSincePoll = {};
    return state;
  }
}

export default Keyboard;
