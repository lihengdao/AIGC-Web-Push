export type Caption = { startSec: number; endSec: number; text: string };
export type Marker = { atSec: number; text: string; holdSec?: number };
export type Card = { text: string; subtitle?: string; seconds: number };

export type WrapConfig = {
  fps: number;
  width: number;
  height: number;
  video: string;
  videoDurationSec: number;
  narration?: string;
  music?: string;
  musicVolume?: number;
  title?: Card;
  endCard?: Card;
  captions?: Caption[];
  markers?: Marker[];
};
