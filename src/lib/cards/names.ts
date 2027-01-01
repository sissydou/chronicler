/** Puts the two names into text from a card, which writes {{char}} and {{user}}
 *  (or the older <BOT> and <USER>) in their place. */
export function fillNames(text: string, char: string, user: string): string {
  return fillBraces(text, char, user).replace(/<BOT>/gi, () => char).replace(/<USER>/gi, () => user);
}

/** The same for {{char}} and {{user}} only, where <user> can mean something
 *  else: in a prompt it marks the part about the player. */
export function fillBraces(text: string, char: string, user: string): string {
  return text.replace(/\{\{\s*char\s*\}\}/gi, () => char).replace(/\{\{\s*user\s*\}\}/gi, () => user);
}
