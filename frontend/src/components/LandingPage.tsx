'use client';

import { useRef, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Globe, Play, Instagram, Twitter, Layers } from 'lucide-react';

interface LandingPageProps {
    onStart: () => void;
    onStartLayerStudio: () => void;
}

export function LandingPage({ onStart, onStartLayerStudio }: LandingPageProps) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const fadeAnimRef = useRef<number | null>(null);

    const animateOpacity = useCallback(
        (from: number, to: number, duration: number, onDone?: () => void) => {
            if (fadeAnimRef.current) cancelAnimationFrame(fadeAnimRef.current);
            const video = videoRef.current;
            if (!video) return;

            const start = performance.now();
            const tick = (now: number) => {
                const t = Math.min((now - start) / duration, 1);
                video.style.opacity = String(from + (to - from) * t);
                if (t < 1) {
                    fadeAnimRef.current = requestAnimationFrame(tick);
                } else {
                    fadeAnimRef.current = null;
                    onDone?.();
                }
            };
            fadeAnimRef.current = requestAnimationFrame(tick);
        },
        []
    );

    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;

        video.style.opacity = '0';

        const onCanPlay = () => {
            video.play().catch(() => {});
            animateOpacity(0, 1, 500);
        };

        const onTimeUpdate = () => {
            if (video.duration && video.duration - video.currentTime <= 0.55) {
                const current = parseFloat(video.style.opacity || '1');
                if (current > 0.01) animateOpacity(current, 0, 500);
            }
        };

        const onEnded = () => {
            video.style.opacity = '0';
            setTimeout(() => {
                video.currentTime = 0;
                video.play().catch(() => {});
                animateOpacity(0, 1, 500);
            }, 100);
        };

        video.addEventListener('canplay', onCanPlay);
        video.addEventListener('timeupdate', onTimeUpdate);
        video.addEventListener('ended', onEnded);

        return () => {
            video.removeEventListener('canplay', onCanPlay);
            video.removeEventListener('timeupdate', onTimeUpdate);
            video.removeEventListener('ended', onEnded);
            if (fadeAnimRef.current) cancelAnimationFrame(fadeAnimRef.current);
        };
    }, [animateOpacity]);

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="bg-black"
        >
            <section className="min-h-screen relative flex flex-col overflow-hidden">
                {/* Background video */}
                <video
                    ref={videoRef}
                    src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260405_074625_a81f018a-956b-43fb-9aee-4d1508e30e6a.mp4"
                    className="absolute inset-0 w-full h-full object-cover object-bottom"
                    muted
                    autoPlay
                    playsInline
                    preload="auto"
                    style={{ opacity: 0 }}
                />

                {/* Navbar */}
                <nav className="relative z-20 px-6 py-6">
                    <div className="liquid-glass rounded-full max-w-5xl mx-auto px-6 py-3 flex items-center justify-between">
                        <div className="flex items-center">
                            <Globe className="w-6 h-6 text-white" />
                            <span
                                className="text-white font-semibold text-lg ml-2"
                                style={{ fontFamily: "'Instrument Serif', serif" }}
                            >
                                Poster Maker
                            </span>
                            <div className="hidden md:flex items-center gap-8 ml-8">
                                <a href="#" className="text-white/80 hover:text-white text-sm font-medium transition-colors">Features</a>
                                <a href="#" className="text-white/80 hover:text-white text-sm font-medium transition-colors">Pricing</a>
                                <a href="#" className="text-white/80 hover:text-white text-sm font-medium transition-colors">About</a>
                            </div>
                        </div>
                        <div className="flex items-center gap-3">
                            <button
                                onClick={onStartLayerStudio}
                                className="liquid-glass rounded-full px-5 py-2 text-white/70 text-sm font-medium hover:text-white hover:bg-white/5 transition-colors flex items-center gap-2"
                            >
                                <Layers className="w-4 h-4" />
                                Layer Studio
                            </button>
                            <button
                                onClick={onStart}
                                className="liquid-glass rounded-full px-6 py-2 text-white text-sm font-medium hover:bg-white/5 transition-colors"
                            >
                                Launch App
                            </button>
                        </div>
                    </div>
                </nav>

                {/* Hero content */}
                <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 py-12 text-center -translate-y-[10%]">
                    <h1
                        className="text-6xl md:text-7xl lg:text-8xl xl:text-9xl text-white tracking-tight mb-5 leading-none"
                        style={{ fontFamily: "'Instrument Serif', serif" }}
                    >
                        Poster <em className="italic">Maker</em>.
                    </h1>

                    {/* Tagline */}
                    <p
                        className="text-white/55 text-xl md:text-2xl max-w-xl leading-snug mb-10 tracking-tight"
                        style={{ fontFamily: "'Instrument Serif', serif" }}
                    >
                        From abstract to publication-ready figure—
                        architecture diagrams, visual schemas,
                        and scientific illustrations in seconds.
                    </p>

                    {/* Single CTA button */}
                    <motion.button
                        onClick={onStart}
                        whileHover={{ scale: 1.04 }}
                        whileTap={{ scale: 0.96 }}
                        className="liquid-glass rounded-full px-10 py-4 text-white text-base font-medium flex items-center gap-3 hover:bg-white/5 transition-colors"
                    >
                        <div className="bg-white rounded-full p-2 text-black">
                            <Play className="w-5 h-5 fill-black" />
                        </div>
                        Start Airstream
                    </motion.button>
                </div>

                {/* Social icons footer */}
                <div className="relative z-10 flex justify-center gap-4 pb-12">
                    <button className="liquid-glass rounded-full p-4 text-white/80 hover:text-white hover:bg-white/5 transition-all">
                        <Instagram className="w-5 h-5" />
                    </button>
                    <button className="liquid-glass rounded-full p-4 text-white/80 hover:text-white hover:bg-white/5 transition-all">
                        <Twitter className="w-5 h-5" />
                    </button>
                    <button className="liquid-glass rounded-full p-4 text-white/80 hover:text-white hover:bg-white/5 transition-all">
                        <Globe className="w-5 h-5" />
                    </button>
                </div>
            </section>
        </motion.div>
    );
}
