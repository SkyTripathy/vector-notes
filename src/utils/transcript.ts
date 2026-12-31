export function cleanVoiceTranscript(rawText: string): string {
  if (!rawText) return '';
  let text = rawText.trim();

  // Drop common Whisper silence/pause hallucinations when they make up the whole clip
  const normalizedLower = text.toLowerCase().replace(/[.!?,]/g, '').trim();
  const hallucinations = new Set([
    'thank you',
    'thanks',
    'thank you for watching',
    'thanks for watching',
    'please subscribe',
    'subscribe',
    'bye',
    'you',
    'subtitle by',
    'subtitles by',
    'amaraorg',
  ]);
  if (
    hallucinations.has(normalizedLower) ||
    /subtitles by|thank you for watching|thanks for watching/i.test(text)
  ) {
    return '';
  }

  // Strip filler sounds / hesitation pauses (um, uh, hmm, er, ah)
  text = text.replace(/\b(u+m+|u+h+|h+m+|e+r+m*|a+h+)\b[,.]?\s*/gi, '');
  // Collapse pause ellipses and repeated spaces
  text = text.replace(/\.{3,}/g, ' ').replace(/\s{2,}/g, ' ');
  // Clean stray spaces before punctuation & stray leading commas/dots
  text = text.replace(/\s+([,.!?;:])/g, '$1').replace(/^[,.;:\s]+/, '').trim();
  // Collapse double punctuation created by removing filler words
  text = text.replace(/([,.!?;:])\1+/g, '$1').replace(/,\s*\./g, '.');

  if (text.length > 0 && /^[a-z]/.test(text)) {
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }
  return text.trim();
}
