// STUB — replaced by the audio module (G1). Silent implementation of the contract.
import type { AudioApi, AudioEvent, LoopHandle } from '../contracts';

export function createAudio(): AudioApi {
  const events: AudioEvent[] = [];
  const handle: LoopHandle = { setVolume() {}, setRate() {}, stop() {} };
  let unlocked = false;
  return {
    async unlock() { unlocked = true; },
    get unlocked() { return unlocked; },
    playMusic() {}, stopMusic() {}, setTension() {}, duck() {}, sfx() {},
    loop: () => handle,
    scream() {}, setVolumes() {}, suspend() {}, resume() {},
    events,
  };
}
