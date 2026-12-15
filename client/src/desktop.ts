/** L'app per Windows (Electron) espone questi comandi; nel browser non esistono. */
export interface DesktopBridge {
  quit(): void;
  setFullscreen(on: boolean): void;
  isFullscreen(): Promise<boolean>;
  onFullscreen(cb: (on: boolean) => void): () => void;
}

export const desktop: DesktopBridge | undefined = (window as unknown as { piattoleDesktop?: DesktopBridge }).piattoleDesktop;
