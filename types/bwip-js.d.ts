declare module "bwip-js" {
  export interface ToCanvasOptions {
    bcid: string;
    text: string;
    scale?: number;
    height?: number;
    includetext?: boolean;
    textxalign?: "offleft" | "left" | "center" | "right" | "offright" | "justify";
    textsize?: number;
    [key: string]: any;
  }

  export function toCanvas(
    canvas: HTMLCanvasElement,
    options: ToCanvasOptions
  ): HTMLCanvasElement;

  const bwipjs: {
    toCanvas: typeof toCanvas;
    [key: string]: any;
  };
  export default bwipjs;
}
