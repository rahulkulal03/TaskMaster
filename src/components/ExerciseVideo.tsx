import React, { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  getCachedVideoBlob,
  isSafeVideoUrl,
  subscribeVideoCacheChanges,
} from '../utils/exerciseVideoCache';
import { isCrossOriginUrl, resolveApiUrl } from '../utils/apiUrl';

interface ExerciseVideoProps extends React.VideoHTMLAttributes<HTMLVideoElement> {
  src: string;
  /** Bypass the scroll queue and load immediately (used inside preview/guide modals). */
  priority?: boolean;
}

// Lightweight concurrency gate so at most 6 uncached videos start buffering at once.
// Keeps scrolling smooth while pre-warming upcoming cards just before they enter view.
const MAX_CONCURRENT_LOADS = 6;
let activeLoads = 0;
const loadWaiters: Array<() => void> = [];

function acquireLoadSlot(): Promise<() => void> {
  return new Promise((resolve) => {
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      activeLoads = Math.max(0, activeLoads - 1);
      const next = loadWaiters.shift();
      if (next) next();
    };

    const start = () => {
      activeLoads += 1;
      // Safety release so a slow or aborted video can never stall the queue
      const safetyTimer = window.setTimeout(release, 3500);
      resolve(() => {
        window.clearTimeout(safetyTimer);
        release();
      });
    };

    if (activeLoads < MAX_CONCURRENT_LOADS) {
      start();
    } else {
      loadWaiters.push(start);
    }
  });
}

/**
 * Flicker-free exercise video player:
 * - Resolves local in-app offline storage (Cache API) once per src and never
 *   revokes or remounts an already-playing video during scroll or batch downloads.
 * - Shows a minimal theme-matched spinner until the first frame is ready.
 * - Uses viewport-aware preloading + a 6-stream concurrency gate (modals pass `priority`).
 * - Pauses off-screen to free decoders and resumes instantly without remounting.
 */
export function ExerciseVideo({
  src,
  priority = false,
  preload = 'auto',
  autoPlay = true,
  muted = true,
  loop = true,
  playsInline = true,
  className = '',
  ...rest
}: ExerciseVideoProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const retryCountRef = useRef(0);
  const releaseSlotRef = useRef<(() => void) | null>(null);

  // Track active blob URL across renders so scroll/cache notifications never revoke it mid-playback
  const activeBlobUrlRef = useRef<string | null>(null);
  const resolvedForSrcRef = useRef<string>('');
  const isReadyRef = useRef(false);

  const safeSrc = isSafeVideoUrl(src) ? resolveApiUrl(src) : '';

  const [isNearViewport, setIsNearViewport] = useState(
    () => priority || typeof IntersectionObserver === 'undefined'
  );
  const [resolvedSrc, setResolvedSrc] = useState<string>('');
  const [isReady, setIsReady] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [cacheVersion, setCacheVersion] = useState(0);

  const releaseSlot = () => {
    if (releaseSlotRef.current) {
      const fn = releaseSlotRef.current;
      releaseSlotRef.current = null;
      fn();
    }
  };

  const revokeActiveBlob = () => {
    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
      activeBlobUrlRef.current = null;
    }
  };

  // Cleanup only on unmount
  useEffect(() => {
    return () => {
      releaseSlot();
      revokeActiveBlob();
    };
  }, []);

  // Only care about cache changes if this video isn't already smoothly playing from a blob
  useEffect(() => {
    return subscribeVideoCacheChanges(() => {
      if (!activeBlobUrlRef.current && !isReadyRef.current) {
        setCacheVersion((v) => v + 1);
      }
    });
  }, []);

  // Track whether this video card is in or approaching the viewport
  useEffect(() => {
    if (priority) {
      setIsNearViewport(true);
      return;
    }

    const el = wrapperRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsNearViewport(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setIsNearViewport(entry.isIntersecting);
      },
      { rootMargin: '260px 0px', threshold: 0.01 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [priority]);

  // Reset state strictly when `safeSrc` actually changes
  useEffect(() => {
    if (resolvedForSrcRef.current !== safeSrc) {
      releaseSlot();
      revokeActiveBlob();
      resolvedForSrcRef.current = '';
      retryCountRef.current = 0;
      isReadyRef.current = false;
      setRetryToken(0);
      setIsReady(false);
      setResolvedSrc('');
    }
  }, [safeSrc]);

  // Resolve source once per safeSrc (never remounts when scrolling off/on screen or during downloads)
  useEffect(() => {
    if (!safeSrc) return;
    if (!priority && !isNearViewport && !resolvedForSrcRef.current) {
      return;
    }
    // Already resolved for this exact src and not retrying? Leave the playing <video> alone!
    if (resolvedForSrcRef.current === safeSrc && retryToken === 0) {
      return;
    }

    let cancelled = false;

    void (async () => {
      const blob = await getCachedVideoBlob(safeSrc);
      if (cancelled) return;

      if (blob) {
        // Double check we didn't already mount a blob for this src
        if (resolvedForSrcRef.current === safeSrc && activeBlobUrlRef.current && retryToken === 0) {
          return;
        }
        revokeActiveBlob();
        const objectUrl = URL.createObjectURL(blob);
        activeBlobUrlRef.current = objectUrl;
        resolvedForSrcRef.current = safeSrc;
        setResolvedSrc(objectUrl);
        return;
      }

      if (resolvedForSrcRef.current === safeSrc && retryToken === 0) {
        return;
      }

      if (priority) {
        resolvedForSrcRef.current = safeSrc;
        setResolvedSrc(safeSrc);
        return;
      }

      const release = await acquireLoadSlot();
      if (cancelled) {
        release();
        return;
      }
      releaseSlotRef.current = release;
      resolvedForSrcRef.current = safeSrc;
      setResolvedSrc(safeSrc);
    })();

    return () => {
      cancelled = true;
      releaseSlot();
    };
  }, [safeSrc, isNearViewport, priority, cacheVersion, retryToken]);

  // Pause off-screen and resume smoothly when scrolled back (never tears down the element)
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !resolvedSrc) return;
    el.muted = Boolean(muted);
    el.playsInline = Boolean(playsInline);

    if ((priority || isNearViewport) && autoPlay) {
      if (el.paused) {
        const playPromise = el.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            // Ignore browser autoplay policy rejections
          });
        }
      }
    } else if (!priority && !isNearViewport && !el.paused) {
      el.pause();
    }
  }, [resolvedSrc, isNearViewport, priority, autoPlay, muted, playsInline]);

  // Soft retry only if a visible video has literally zero buffered data after 12s
  useEffect(() => {
    if (!resolvedSrc || isReady || (!priority && !isNearViewport)) return;
    const stallTimer = window.setTimeout(() => {
      const el = videoRef.current;
      if (el && el.readyState === 0 && retryCountRef.current < 2) {
        retryCountRef.current += 1;
        setRetryToken((t) => t + 1);
      }
    }, 12000);
    return () => window.clearTimeout(stallTimer);
  }, [resolvedSrc, isReady, isNearViewport, priority, retryToken]);

  if (!safeSrc) return null;

  const handleReady = () => {
    releaseSlot();
    if (!isReadyRef.current) {
      isReadyRef.current = true;
      setIsReady(true);
    }
    if ((priority || isNearViewport) && autoPlay && videoRef.current && videoRef.current.paused) {
      videoRef.current.muted = Boolean(muted);
      videoRef.current.play().catch(() => {});
    }
  };

  const handleError = () => {
    releaseSlot();
    if (retryCountRef.current >= 3) return;
    isReadyRef.current = false;
    setIsReady(false);
    retryCountRef.current += 1;
    window.setTimeout(() => {
      setRetryToken((t) => t + 1);
    }, 650 * retryCountRef.current);
  };

  return (
    <div
      ref={wrapperRef}
      className="relative w-full h-full max-w-full max-h-full min-w-0 min-h-0 flex items-center justify-center bg-transparent rounded-[inherit] overflow-hidden isolate"
    >
      {!isReady && (
        <div
          className="absolute inset-0 flex items-center justify-center pointer-events-none"
          aria-hidden="true"
        >
          <Loader2 className="w-6 h-6 text-blue-400/80 animate-spin" />
        </div>
      )}
      {resolvedSrc && (
        <video
          ref={videoRef}
          key={`${resolvedSrc}:${retryToken}`}
          src={resolvedSrc}
          crossOrigin={
            !resolvedSrc.startsWith('blob:') && isCrossOriginUrl(resolvedSrc)
              ? 'anonymous'
              : undefined
          }
          preload={priority || isNearViewport ? preload : 'none'}
          autoPlay={autoPlay && (priority || isNearViewport)}
          muted={muted}
          loop={loop}
          playsInline={playsInline}
          disablePictureInPicture
          disableRemotePlayback
          onLoadedData={handleReady}
          onCanPlay={handleReady}
          onPlaying={handleReady}
          onError={handleError}
          className={`w-full h-full object-cover object-center rounded-[inherit] block transition-opacity duration-150 ${
            isReady ? 'opacity-100' : 'opacity-0'
          } ${className}`}
          {...rest}
        />
      )}
    </div>
  );
}
