// The 67-second walkthrough on the homepage. Captions are part of the picture and there is no sound.
// Phones get the tall cut (phone-size screens); everything else gets the wide one. Nothing but the
// cover picture downloads until someone presses play.
import { useEffect, useRef, useState } from 'react';
import { useT } from '../lib/i18n';
import { track } from '@vercel/analytics';

export default function WalkthroughVideo() {
  const t = useT();
  const [tall, setTall] = useState(false);
  const [started, setStarted] = useState(false);
  const ref = useRef(null);

  // Picked once: turning the phone must not swap the video while it plays
  useEffect(() => { setTall(window.matchMedia('(max-width: 640px)').matches); }, []);

  const name = tall ? 'walkthrough-tall' : 'walkthrough';
  function play() {
    setStarted(true);
    ref.current?.play().catch(() => {});
    track('walkthrough_play', { cut: tall ? 'tall' : 'wide' });
  }
  return (
    <div className={`ll-video${tall ? ' tall' : ''}`}>
      <video key={name} ref={ref} src={`/video/${name}.mp4`} poster={`/video/${name}.jpg`} preload="none" playsInline muted controls={started}
        width={tall ? 1080 : 1920} height={tall ? 1920 : 1080} aria-label={t('Video: a walk through littleloop in about a minute')}/>
      {!started && (
        <button type="button" className="ll-video-play" onClick={play} aria-label={t('Play the video')}>
          <svg width="34" height="34" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="#fff"/></svg>
        </button>
      )}
    </div>
  );
}
