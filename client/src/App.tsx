import { useEffect } from 'react';
import { preloadAssets } from './assets.ts';
import { installAudioDirector } from './audio/director.ts';
import { installAudioUnlock } from './audio/sfx.ts';
import { startNetwork } from './net/socket.ts';
import { installPresence } from './presence.ts';
import { GameCanvas } from './scene/Scene.tsx';
import { useGame } from './store.ts';
import { ChatDock } from './ui/ChatDock.tsx';
import { GameUI, RulesDialog } from './ui/Game.tsx';
import { GameOver, SrPlayers, Toasts, TopBar } from './ui/Hud.tsx';
import { Home, LoadingScreen, Lobby } from './ui/Screens.tsx';
import { SettingsDialog } from './ui/Settings.tsx';
import { CrtCursor } from './ui/common.tsx';

export function App() {
  const assetsReady = useGame((s) => s.assetsReady);
  const view = useGame((s) => s.view);

  useEffect(() => {
    installAudioUnlock();
    installAudioDirector();
    startNetwork();
    installPresence();
    preloadAssets((done, total) => useGame.setState({ progress: done / total }))
      .then(() => useGame.setState({ assetsReady: true }))
      .catch((e: unknown) => useGame.getState().toast(e instanceof Error ? e.message : String(e), 'error'));
  }, []);

  return (
    <>
      {assetsReady && (
        <div className="canvas-wrap">
          <GameCanvas />
        </div>
      )}
      {!assetsReady ? (
        <LoadingScreen />
      ) : !view ? (
        <Home />
      ) : view.phase === 'lobby' ? (
        <>
          <TopBar />
          <Lobby />
          <ChatDock />
        </>
      ) : (
        <>
          <GameUI />
          <SrPlayers />
          <GameOver />
        </>
      )}
      <Toasts />
      <SettingsDialog />
      <RulesDialog />
      {/* velo CRT sopra tutto: righe, vignettatura, grana, sfarfallio (solo CSS, non intercetta i click) */}
      <span className="app-version" aria-label={`Versione ${__APP_VERSION__}`}>{__APP_VERSION__}</span>
      <CrtCursor />
      <div className="crt" aria-hidden="true" />
    </>
  );
}
