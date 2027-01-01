import type { MessageKey } from "../../../lib/i18n";

/** Ways to steer the story. Each is sent as an aside ((like this)): the model
 *  is told what to do next, and nobody in the story hears it. */
export const DIRECTIVES: { id: string; label: MessageKey; hint: MessageKey; text: string }[] = [
  { id: "plot", label: "chat.pushThePlot", hint: "play.dir.plot", text: "Move the story forward: bring in a development, decision or discovery that changes the situation. Don't wait for me to drive." },
  { id: "friction", label: "chat.addFriction", hint: "play.dir.friction", text: "Let there be real friction: characters may disagree, refuse or push back. Don't smooth things over or agree too quickly." },
  { id: "trouble", label: "chat.complication", hint: "play.dir.trouble", text: "Introduce a believable complication or obstacle that raises the stakes, consistent with what is already established." },
  { id: "slow", label: "chat.slowDown", hint: "play.dir.slow", text: "Slow the pace: linger on this moment, on sensory detail and the characters' inner reactions, before moving on." },
  { id: "skip", label: "chat.timeSkip", hint: "play.dir.skip", text: "Skip ahead a short while to the next meaningful moment, summarising what passes in a line or two." },
];

/** First words for a story nobody has started. */
export const OPENERS: MessageKey[] = ["play.open.enter", "play.open.who", "play.open.ask", "play.open.lately"];
