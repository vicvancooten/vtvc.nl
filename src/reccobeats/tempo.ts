/**
 * What the site asks ReccoBeats: the tempo of one track, by its Spotify track ID. It needs no key.
 * Everything else in the answer is dropped.
 */
import { heedSlowDown } from '../signals/timetable.ts';

/** Beats per minute, folded into 70 to 140. Nothing when ReccoBeats doesn't know. */
export async function tempoOf(trackId: string): Promise<number | undefined> {
  const response = await fetch(`https://api.reccobeats.com/v1/audio-features?ids=${encodeURIComponent(trackId)}`, {
    signal: AbortSignal.timeout(10_000),
  });
  heedSlowDown(response);
  if (!response.ok) throw new Error(`ReccoBeats answered ${response.status}`);
  // For a track it doesn't know, the list is empty.
  const answer = (await response.json()) as { content?: { tempo?: unknown }[] } | null;
  const tempo = answer?.content?.[0]?.tempo;
  return typeof tempo === 'number' && tempo > 0 && Number.isFinite(tempo) ? folded(tempo) : undefined;
}

/** Halved or doubled until it is from 70 to 140, so that the bump stays on the beat of the music. */
function folded(tempo: number) {
  while (tempo < 70) tempo *= 2;
  while (tempo > 140) tempo /= 2;
  return tempo;
}
