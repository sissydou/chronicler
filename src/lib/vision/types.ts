import type { TurnAttachment } from "../orchestrator/types";

/** What came of describing a picture for the story. */
export type DescribeUi =
  | { ok: true; attachment: TurnAttachment; thumb: string; warning?: string }
  | { ok: false; error: string };
