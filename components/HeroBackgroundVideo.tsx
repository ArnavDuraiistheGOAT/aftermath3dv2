"use client";

import { useEffect, useState } from "react";

// Drop licensed storm footage at /public/videos/hero-storm.mp4 (and optionally hero-damage.mp4).
// Remote Pexels/Wikimedia MP4 URLs can be supplied via env vars; any source that fails is skipped,
// and the poster + CSS rain layer keep the hero cinematic even with zero video.
const SOURCES = [
  "/videos/hero-storm.mp4",
  process.env.NEXT_PUBLIC_HERO_VIDEO_1 ?? "",
  process.env.NEXT_PUBLIC_HERO_VIDEO_2 ?? "",
].filter(Boolean);

const POSTER =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='1600' height='900'><defs><radialGradient id='g' cx='50%' cy='30%' r='80%'><stop offset='0' stop-color='#1b2a3d'/><stop offset='0.6' stop-color='#0b1220'/><stop offset='1' stop-color='#060913'/></radialGradient></defs><rect width='1600' height='900' fill='url(#g)'/></svg>`,
  );

export default function HeroBackgroundVideo() {
  const [failed, setFailed] = useState<Set<number>>(new Set());
  const [active, setActive] = useState(0);
  const live = SOURCES.map((_, i) => i).filter((i) => !failed.has(i));

  // crossfade between available clips every 9 s
  useEffect(() => {
    if (live.length < 2) return;
    const t = setInterval(() => setActive((a) => live[(live.indexOf(a) + 1) % live.length] ?? live[0]), 9000);
    return () => clearInterval(t);
  }, [live.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="fixed inset-0 -z-10 overflow-hidden bg-void" aria-hidden>
      <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url("${POSTER}")` }} />
      {SOURCES.map((src, i) =>
        failed.has(i) ? null : (
          <video
            key={src}
            className="absolute inset-0 h-full w-full object-cover transition-opacity duration-[2000ms]"
            style={{ opacity: active === i ? 1 : 0 }}
            autoPlay muted loop playsInline preload="auto" poster={POSTER}
            onError={() => setFailed((f) => new Set(f).add(i))}
          >
            <source src={src} type="video/mp4" />
          </video>
        ),
      )}
      <div className="rain-layer absolute inset-0 opacity-40 mix-blend-screen" />
      {/* isolation effect: dim + blur the footage so foreground glass cards pop */}
      <div className="absolute inset-0 bg-[#060913]/80 backdrop-blur-[3px]" />
      <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at 50% 40%, transparent 0%, rgba(6,9,19,.55) 55%, #060913 100%)" }} />
    </div>
  );
}
