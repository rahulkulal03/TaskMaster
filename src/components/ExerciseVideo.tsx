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

// Keep concurrency at 3 so HTTP/1.1 browsers (6 connections per origin) always keep
// at least 3 free connections for app API calls, auth, and smooth navigation.
const MAX_CONCURRENT_LOADS = 3;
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
      const safetyTimer = window.setTimeout(release, 2800);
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
 * Smooth, non-blocking exercise video player:
 * - Caps concurrent uncached video streams at 3 so the browser never stalls UI/API requests.
 * - Keeps active videos warm with zero flicker while in/near the viewport.
 * - Releases hardware video decoders & blob URLs only when scrolled far off-screen (>1000px)
 *   so large categories (77–99 exercises) never exhaust browser decoders or freeze the tab.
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
  const retryTimerRef = useRef<number | null>(null);
  const releaseSlotRef = useRef<(() => void) | null>(null);

  const activeBlobUrlRef = useRef<string | null>(null);
  const resolvedForSrcRef = useRef<string>('');
  const isReadyRef = useRef(false);

  const safeSrc = isSafeVideoUrl(src) ? resolveApiUrl(src) : '';

  const [isNearViewport, setIsNearViewport] = useState(
    () => priority || typeof IntersectionObserver === 'undefined'
  );
  const [isWithinKeepAliveRange, setIsWithinKeepAliveRange] = useState(
    () => priority || typeof IntersectionObserver === 'undefined'
  );
  const [resolvedSrc, setResolvedSrc] = useState<string>('');
  const [isReady, setIsReady] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [cacheVersion, setCacheVersion] = useState(0);

  const clearRetryTimer = () => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  };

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

  const unloadVideoElement = () => {
    clearRetryTimer();
    releaseSlot();
    const el = videoRef.current;
    if (el) {
      try {
        el.pause();
        el.removeAttribute('src');
        el.load();
      } catch {
        // ignore cleanup errors
      }
    }
    revokeActiveBlob();
    resolvedForSrcRef.current = '';
    isReadyRef.current = false;
    setIsReady(false);
    setResolvedSrc('');
  };

  useEffect(() => {
    return () => {
      unloadVideoElement();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return subscribeVideoCacheChanges(() => {
      if (!activeBlobUrlRef.current && !isReadyRef.current && isNearViewport) {
        setCacheVersion((v) => v + 1);
      }
    });
  }, [isNearViewport]);

  // Dual viewport observers: play/load near viewport, release decoder only when far away
  useEffect(() => {
    if (priority) {
      setIsNearViewport(true);
      setIsWithinKeepAliveRange(true);
      return;
    }

    const el = wrapperRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsNearViewport(true);
      setIsWithinKeepAliveRange(true);
      return;
    }

    const nearObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setIsNearViewport(entry.isIntersecting);
      },
      { rootMargin: '220px 0px', threshold: 0.01 }
    );

    const keepAliveObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setIsWithinKeepAliveRange(entry.isIntersecting);
      },
      { rootMargin: '950px 0px', threshold: 0.01 }
    );

    nearObserver.observe(el);
    keepAliveObserver.observe(el);
    return () => {
      nearObserver.disconnect();
      keepAliveObserver.disconnect();
    };
  }, [priority]);

  // Free video decoder & blob URL once scrolled far outside the keep-alive window
  useEffect(() => {
    if (!priority && !isWithinKeepAliveRange && resolvedForSrcRef.current) {
      unloadVideoElement();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isWithinKeepAliveRange, priority]);

  // Reset state when `safeSrc` changes
  useEffect(() => {
    if (resolvedForSrcRef.current !== safeSrc) {
      retryCountRef.current = 0;
      setRetryToken(0);
      unloadVideoElement();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [safeSrc]);

  // Resolve source once when approaching viewport
  useEffect(() => {
    if (!safeSrc) return;
    if (!priority && !isNearViewport && !resolvedForSrcRef.current) {
      return;
    }
    if (resolvedForSrcRef.current === safeSrc && retryToken === 0) {
      return;
    }

    let cancelled = false;

    void (async () => {
      const blob = await getCachedVideoBlob(safeSrc);
      if (cancelled) return;

      if (blob) {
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

  // Pause when slightly off-screen and resume smoothly when back in view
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
    if (retryCountRef.current >= 2) return;
    isReadyRef.current = false;
    setIsReady(false);
    retryCountRef.current += 1;
    clearRetryTimer();
    retryTimerRef.current = window.setTimeout(() => {
      retryTimerRef.current = null;
      setRetryToken((t) => t + 1);
    }, 800 * retryCountRef.current);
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
