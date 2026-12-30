/**
 * The four studio modes. Each mode has one job: a single, clear input and output.
 * Nothing here calls a model; see dispatch.ts for routing.
 */
export const MODES = ["create", "transform", "animate", "enhance"] as const;
export type Mode = (typeof MODES)[number];

export const MODE_INFO: Readonly<Record<Mode, { label: string; summary: string; output: "picture" | "video" }>> = {
  create: { label: "Text to picture", summary: "Describe a picture and generate it.", output: "picture" },
  transform: { label: "Picture to picture", summary: "Restyle or change your picture with a prompt.", output: "picture" },
  animate: { label: "Picture to video", summary: "Bring a picture to life as a short video.", output: "video" },
  enhance: { label: "Enhance", summary: "Increase the resolution of your picture.", output: "picture" },
};
