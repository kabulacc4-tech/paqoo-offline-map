import React from 'react';

interface SplashScreenProps {
  visible: boolean;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ visible }) => {
  return (
    <div
      aria-hidden={!visible}
      className={`fixed inset-0 z-[2000] flex flex-col items-center justify-between bg-slate-950 text-white px-6 py-12 transition-opacity duration-300 ${
        visible ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
    >
      <div className="h-6" />

      <div className="flex flex-col items-center text-center max-w-sm">
        <div className="w-20 h-20 rounded-2xl bg-teal-700 shadow-xl shadow-teal-950/50 border border-teal-500/30 flex items-center justify-center mb-6">
          <svg
            viewBox="0 0 64 64"
            className="w-12 h-12"
            aria-hidden="true"
          >
            <circle
              cx="32"
              cy="32"
              r="24"
              fill="none"
              stroke="#CCFBF1"
              strokeWidth="2.5"
              strokeOpacity="0.35"
            />
            <path d="M32 10 L40 32 L32 32 Z" fill="#99F6E4" />
            <path d="M32 10 L24 32 L32 32 Z" fill="#FFFFFF" />
            <path d="M32 54 L40 32 L32 32 Z" fill="#E2F5F2" />
            <path d="M32 54 L24 32 L32 32 Z" fill="#134E4A" />
            <circle
              cx="32"
              cy="32"
              r="5"
              fill="#2563EB"
              stroke="#FFFFFF"
              strokeWidth="2.5"
            />
          </svg>
        </div>

        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
          Paqoo Offline Map
        </h1>

        <p className="mt-2.5 text-sm text-teal-200/90 font-medium tracking-wide">
          Developed by Haseebullah Ahmad
        </p>

        <div className="mt-8 w-52 space-y-2">
          <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <div className="h-full w-full bg-teal-400 rounded-full origin-left animate-[splash-load_1s_cubic-bezier(0.16,1,0.3,1)_forwards]" />
          </div>
          <p className="text-xs text-slate-400">
            Loading offline map engine...
          </p>
        </div>
      </div>

      <p className="text-xs text-slate-500 font-medium">
        Offline Maps &amp; Live GPS Navigation
      </p>
    </div>
  );
};
