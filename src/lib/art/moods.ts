// Which face a line calls for. A rule of thumb, not a model call: the sprite
// has to change the moment a line appears, and a wrong guess only costs a smile.

export const MOODS = ["calm", "smile", "wow", "sad", "angry", "shy"] as const;
export type Mood = (typeof MOODS)[number];

const CUES: Record<Exclude<Mood, "calm">, RegExp> = {
  shy: /脸红|脸上?发烫|耳[根朵尖]红|红了脸|害羞|别过脸|低下头.{0,6}(笑|小声)|小声(说|嘟囔)|blush|flush(es|ed)|shy|sheepish|bashful|looks? away|stammer/gi,
  angry: /怒|生气|皱(起|着|了)?眉|咬牙|瞪|冷冷|吼|摔(上|了|下)|拍(了)?桌|angr|furious|glare|scowl|frown|snap(s|ped)|slam|growl|hiss/gi,
  sad: /难过|眼眶|眼泪|落泪|哽咽|哭|叹(了)?(口)?气|沉默(了)?很久|苦笑|对不起|tear|sob|cries|cried|weep|sigh|sorrow|grief|voice (breaks|cracks)|sad(ly|ness)?\b/gi,
  wow: /惊讶|愣(住|了)|睁大|瞪大|吃(了一)?惊|倒吸|猛地|等等|什么？|怎么会|？！|！？|gasp|startl|surpris|eyes widen|wide-eyed|stunned|blinks?\b|wait[,—-]|what\?!|\?!|!\?/gi,
  smile: /笑|莞尔|弯起(嘴角|眼睛)|嘴角(上扬|一弯)|眨(了)?眨眼|smil|grin|laugh|chuckl|giggl|smirk|beam(s|ed|ing)|wink/gi,
};

/** "doesn't smile", "没有笑": the cue is there, the mood is not. */
const DENIED = /(没有?|不|别|从不|未)(再|曾|会|能)?(笑|哭|生气|难过|惊讶|害羞|脸红|皱眉)|(\b(no|not|never|without|hardly|barely)|n['’]t)\s+(\w+\s+)?(smil|grin|laugh|chuckl|cry|cri|sob|blush|angr|surpris|frown)\w*/gi;

export function moodOf(text: string): Mood {
  const t = text.replace(DENIED, " ").replace(/苦笑/g, "难过");
  let best: Mood = "calm";
  let bestAt = -1;
  let bestN = 0;
  for (const mood of Object.keys(CUES) as Exclude<Mood, "calm">[]) {
    const hits = [...t.matchAll(CUES[mood])];
    if (hits.length === 0) continue;
    const at = hits[hits.length - 1].index ?? 0;
    // More cues win; on a tie, the face the line ends on.
    if (hits.length > bestN || (hits.length === bestN && at > bestAt)) {
      best = mood;
      bestN = hits.length;
      bestAt = at;
    }
  }
  return best;
}
