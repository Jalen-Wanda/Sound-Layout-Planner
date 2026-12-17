import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import legacyMarkup from './legacy/legacy.html?raw';
import { bootPlanner } from './legacy/app';
import { VenueScene } from './components/VenueScene';

/**
 * The planner's existing specialist forms and calculation reports are mounted
 * as a compatibility surface while the venue scene is a fully React-owned feature.
 * This keeps the original workflow stable during the incremental UI migration.
 */
export default function App() {
  const [sceneHost, setSceneHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const host = document.getElementById('plan3d');
    if (host) setSceneHost(host);
  }, []);

  const startPlanner = useCallback(() => {
    bootPlanner();
  }, []);

  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: legacyMarkup }} />
      {sceneHost ? createPortal(<VenueScene onReady={startPlanner} />, sceneHost) : null}
    </>
  );
}
