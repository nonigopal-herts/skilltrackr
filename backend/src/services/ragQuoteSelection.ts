/** Conservative, deterministic post-validation quote refinement.
 * This measures lexical alignment, not semantic entailment or truth.
 */
import { RAG_POLICY, validateRagOutput } from './ragGrounding';
import type { RagAnswer, ReadyContext } from './ragGrounding';

const stop = new Set(('a an the and or of to in on at by for from with as is are was were be been being it its they them their this that these those who which what how can could may might should would will must do does did have has had i we you your our he she his her than then there here very more most much many some such just also about into over under').split(' '));
const negators = new Set(['no','not','never','without','cannot','neither','nor']);
const normalize = (value: string) => value.trim().replace(/\s+/gu, ' ');

function terms(value: string): Set<string> {
  const words = value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(words.filter(word => (word.length > 1 || /^\p{N}+$/u.test(word)) && !stop.has(word)).map(word => {
    // Minimal English plural normalization, not a general language stemmer.
    if (word.length > 5 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
    if (word.length > 4 && word.endsWith('s') && !/(ss|us|is)$/u.test(word)) return word.slice(0, -1);
    return word;
  }));
}

function overlap(target: Set<string>, candidate: Set<string>) {
  let matches = 0;
  for (const word of target) if (candidate.has(word)) matches++;
  return matches;
}

/** All sentence-like spans and adjacent pairs within the existing
 * quote budget; no arbitrary truncation, quote synthesis or new source.
 */
export function supportingQuoteCandidates(excerpt: string): string[] {
  const source = normalize(excerpt);
  const sentences = source.split(/(?<=[.!?])\s+/u);
  const choices = new Set<string>();
  for (let i = 0; i < sentences.length; i++) {
    const candidates = [sentences[i]];
    if (i + 1 < sentences.length) candidates.push(sentences[i] + ' ' + sentences[i + 1]);
    for (const candidate of candidates) {
      if (candidate.length >= RAG_POLICY.minQuoteChars &&
          candidate.length <= RAG_POLICY.maxQuoteChars && source.includes(candidate)) {
        choices.add(candidate);
      }
    }
  }
  return [...choices];
}

export function selectSupportingQuote(claim: string, original: string, excerpt: string): string {
  // This is called only after strict structural validation. Defensively keep
  // an invalid original unchanged, so this helper cannot repair a fabricated quote.
  const source = normalize(excerpt);
  const old = normalize(original);
  if (old.length < RAG_POLICY.minQuoteChars || old.length > RAG_POLICY.maxQuoteChars ||
      !source.includes(old)) return original;
  const target = terms(claim);
  if (target.size < 3) return original;
  const oldWords = terms(old);
  const oldMatches = overlap(target, oldWords);
  const oldAlignment = 2 * oldMatches / (target.size + oldWords.size);
  const claimNegated = [...target].some(word => negators.has(word));
  const numbers = [...target].filter(word => /^\p{N}+$/u.test(word));
  let best: {quote: string; matches: number; alignment: number} | undefined;

  for (const quote of supportingQuoteCandidates(source)) {
    const words = terms(quote);
    const matches = overlap(target, words);
    // Keep the original on weak signal or ties. Do not claim this threshold
    // is calibrated. Conservatively skip explicit polarity/numeric mismatches.
    if (matches < oldMatches + 2 || matches / target.size < 0.35 ||
        [...words].some(word => negators.has(word)) !== claimNegated ||
        numbers.some(word => !words.has(word))) continue;
    // Harmonic mean of lexical coverage and precision discourages long
    // passages that add many unrelated words for one extra matching token.
    const alignment = 2 * matches / (target.size + words.size);
    if (alignment <= oldAlignment) continue;
    if (!best || alignment > best.alignment ||
        (alignment === best.alignment && (matches > best.matches ||
          (matches === best.matches && quote.length < best.quote.length)))) {
      best = {quote, matches, alignment};
    }
  }
  return best?.quote ?? original;
}

/** The original draft must be validated first. Revalidate the result against
 * the same context; never change claim text, citation ID or answer status.
 */
export function refineValidatedQuotes(answer: RagAnswer, context: ReadyContext): RagAnswer {
  if (answer.status !== 'answered') return answer;
  const quotes = answer.claims.map(claim => {
    const source = answer.citations.find(c => c.id === claim.citation_id);
    const quote = source ? selectSupportingQuote(claim.text, claim.quote, source.excerpt) : claim.quote;
    return {text: claim.text, evidence_id: claim.citation_id, quote};
  });
  if (quotes.every((claim, i) => claim.quote === answer.claims[i].quote)) return answer;
  return validateRagOutput(JSON.stringify({status:'answered',claims:quotes}), context);
}
