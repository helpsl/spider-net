
const GamePad = {
  GetState(index = 0): Gamepad | null {
    return navigator.getGamepads().at(index) ?? null;
  }
}
export default GamePad;