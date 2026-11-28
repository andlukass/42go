import type { ReactNode } from "react";
import wordmark from "./wordmark.svg";

const googlePlayUrl = "https://play.google.com/store/apps";
const appStoreUrl = "https://apps.apple.com/";
const githubUrl = "https://github.com/andlukass/42go";

const googlePlayIcon = (
  <svg aria-hidden="true" className="size-6 shrink-0" viewBox="0 0 24 24" fill="currentColor">
    <path d="M3 3.6v16.8l9-8.4-9-8.4Zm1.3-1.1 9.1 8.5 3.2-3-11-6.1a1.1 1.1 0 0 0-1.3.6Zm0 19a1.1 1.1 0 0 0 1.3.6l11-6.1-3.2-3-9.1 8.5ZM18 8.8 14.5 12 18 15.2l3.3-1.8a1.6 1.6 0 0 0 0-2.8Z" />
  </svg>
);

const appleIcon = (
  <svg aria-hidden="true" className="size-6 shrink-0" viewBox="0 0 24 24" fill="currentColor">
    <path d="M16.6 1.3a5.4 5.4 0 0 1-1.1 3.8 4.3 4.3 0 0 1-3.4 1.6 4.9 4.9 0 0 1 1.2-3.6 5.2 5.2 0 0 1 3.3-1.8ZM20.8 8.5a5.2 5.2 0 0 0-2.5 4.4 5 5 0 0 0 3 4.5 13 13 0 0 1-1.5 3.1c-.9 1.3-1.8 2.5-3.2 2.5s-1.8-.8-3.5-.8-2.2.8-3.5.8-2.4-1.3-3.3-2.6C4.4 17.8 3 13 4.9 9.7a5.1 5.1 0 0 1 4.4-2.6c1.3 0 2.6.9 3.4.9.8 0 2.4-1.1 4-1a5 5 0 0 1 4.1 1.5Z" />
  </svg>
);

const githubIcon = (
  <svg aria-hidden="true" className="size-7" viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 .7a11.3 11.3 0 0 0-3.57 22.02c.56.1.77-.24.77-.54v-2.1c-3.15.68-3.82-1.33-3.82-1.33-.51-1.31-1.25-1.66-1.25-1.66-1.03-.7.08-.69.08-.69 1.14.08 1.74 1.17 1.74 1.17 1.01 1.74 2.66 1.24 3.31.95.1-.74.4-1.24.72-1.52-2.52-.29-5.17-1.26-5.17-5.59 0-1.24.44-2.25 1.16-3.04-.11-.29-.5-1.44.11-3 0 0 .95-.3 3.11 1.16a10.83 10.83 0 0 1 5.66 0c2.16-1.46 3.1-1.16 3.1-1.16.62 1.56.23 2.71.12 3 .72.79 1.16 1.8 1.16 3.04 0 4.34-2.65 5.3-5.18 5.58.41.35.77 1.04.77 2.1v3.09c0 .3.2.65.78.54A11.3 11.3 0 0 0 12 .7Z" />
  </svg>
);

function StoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="flex min-h-[60px] items-center justify-center gap-4 rounded-full bg-white px-5 py-3 text-center text-lg font-semibold text-(color:--brand-ink) hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
    >
      {children}
    </a>
  );
}

export function App() {
  return (
    <div className="flex min-h-dvh flex-col bg-(--brand-night) px-7 pt-4 pb-3 text-white">
      <main className="flex flex-1 flex-col items-center justify-center gap-12 py-12">
        <h1 className="w-4/5 max-w-[260px]">
          <img src={wordmark} alt="42go" width="260" height="128" className="h-auto w-full" />
        </h1>
        <nav aria-label="Download 42go" className="grid w-full max-w-[360px] gap-3">
          <StoreLink href={googlePlayUrl}>{googlePlayIcon} Get it on Google Play</StoreLink>
          <StoreLink href={appStoreUrl}>{appleIcon} Download on the App Store</StoreLink>
        </nav>
      </main>
      <footer className="flex justify-center">
        <a
          href={githubUrl}
          aria-label="Open project on GitHub"
          className="grid size-12 place-items-center rounded-full hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-4"
        >
          {githubIcon}
        </a>
      </footer>
    </div>
  );
}
