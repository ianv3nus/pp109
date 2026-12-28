import type { DecodedAudioFile } from './AudioFileDecoder';

/** Reduce un archivo estéreo a un solo canal: mezcla L+R al 50 %, solo L o solo R. */
export function stereoToMono(decoded: DecodedAudioFile, mode: 'mono' | 'left' | 'right'): DecodedAudioFile {
  const [left, right = left] = decoded.channelData;
  const data =
    mode === 'left' ? left : mode === 'right' ? right : left.map((v, i) => (v + (right[i] ?? 0)) * 0.5);
  const tag = mode === 'mono' ? 'mono' : mode === 'left' ? 'L' : 'R';
  return { ...decoded, fileName: `${decoded.fileName} (${tag})`, numberOfChannels: 1, channelData: [data] };
}
