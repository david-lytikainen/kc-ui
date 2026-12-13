declare module "bootstrap/js/dist/modal" {
  export default class BootstrapModal {
    constructor(element: Element, options?: { backdrop?: boolean | "static"; keyboard?: boolean });
    show(): void;
    hide(): void;
    dispose(): void;
  }
}
