declare module "nspell" {
  import type { Dictionary } from "dictionary-en";

  export interface NSpell {
    correct(word: string): boolean;
    suggest(word: string): string[];
    add(word: string, model?: string): NSpell;
  }

  export default function nspell(dictionary: Dictionary): NSpell;
}
