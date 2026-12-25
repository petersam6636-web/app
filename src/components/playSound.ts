import {
  createAudioPlayer,
  setAudioModeAsync,
} from "expo-audio";

let audioUnlocked = false;

export async function unlockSound(): Promise<void> {
  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: false,
    });
    audioUnlocked = true;
  } catch (error) {
    console.error("Could not unlock sound:", error);
  }
}

async function playSound(source: number, volume: number): Promise<void> {
  try {
    if (!audioUnlocked) await unlockSound();

    const player = createAudioPlayer(source);
    player.volume = Math.min(volume, 1);
    player.play();
    player.addListener("playbackStatusUpdate", (status) => {
      if (status.didJustFinish) player.remove();
    });
  } catch (error) {
    console.error("Could not play sound:", error);
  }
}

export async function playSentSound(): Promise<void> {
  await playSound(require("@/assets/sounds/sent.wav"), 0.83);
}

export async function playReceivedSound(): Promise<void> {
  await playSound(require("@/assets/sounds/received.wav"), 0.95);
}
