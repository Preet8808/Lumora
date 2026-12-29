import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import Link from "next/link";
import {
  Sparkles,
  ArrowRight,
  Inbox,
  Search,
  Play,
  ExternalLink,
  type LucideIcon,
} from "lucide-react";

interface Feature {
  icon: LucideIcon;
  title: string;
  description: string;
  tab: string;
  tile: string;
}

const FEATURES: Feature[] = [
  {
    icon: Inbox,
    title: "Instant Quick Save",
    description:
      "Paste any URL. Auto-extracts titles, thumbnails, reading durations, stars, and tags with zero friction.",
    tab: "bg-blue",
    tile: "bg-blue",
  },
  {
    icon: Play,
    title: "Progress Tracking",
    description:
      "Track watching and reading completion with visual scrubber bars so you can pick up exactly where you left off.",
    tab: "bg-orange",
    tile: "bg-success",
  },
  {
    icon: Search,
    title: "Global ⌘K Search",
    description:
      "Full-text search across titles, descriptions, notes, tags, domains, and collections with instant keyboard navigation.",
    tab: "bg-pink",
    tile: "bg-pink",
  },
];

export default async function HomePage() {
  const session = await getSession();
  if (session) {
    redirect("/dashboard");
  }

  return (
    <div className="flex min-h-screen flex-col bg-bg text-ink">
      {/* Top Nav */}
      <header className="mx-auto w-full max-w-6xl px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control border-2 border-[#111] bg-accent text-lg font-extrabold text-[#111] shadow-brutal-xs">
              L
            </div>
            <div>
              <span className="block text-base font-extrabold leading-tight tracking-tight text-ink">
                Lumora
              </span>
              <span className="block text-[11px] font-semibold leading-tight text-muted">
                Save it for Later
              </span>
            </div>
          </div>

          <Link href="/login" className="btn-primary h-10 px-3.5 text-xs sm:px-4">
            <span>Open Lumora</span>
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={3} />
          </Link>
        </div>
      </header>

      {/* Hero + Features */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-12 pt-4 sm:px-6 sm:pt-6 md:pb-16">
        <section aria-labelledby="landing-hero" className="relative pt-4">
          {/* Folder-tab accent peeking above the bordered hero card */}
          <span
            aria-hidden="true"
            className="absolute left-6 top-0 z-0 h-10 w-28 rounded-t-[10px] border-2 border-border bg-orange sm:left-10 sm:w-36"
          />

          <div className="brutal-card relative z-10 p-5 sm:p-8 md:p-11">
            <div className="inline-flex max-w-full items-center gap-2 rounded-full border-2 border-border bg-surface px-2.5 py-1.5 text-[11px] font-extrabold text-ink shadow-brutal-xs sm:text-xs">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border border-[#111] bg-accent">
                <Sparkles className="h-3 w-3 text-[#111]" strokeWidth={3} />
              </span>
              <span>A personal second-brain inbox for the internet</span>
            </div>

            <h1
              id="landing-hero"
              className="mt-5 text-balance text-[32px] font-extrabold leading-[1.04] tracking-[-0.04em] text-ink sm:text-5xl lg:text-[60px]"
            >
              <span className="block">Save anything.</span>
              <span className="block">Organize automatically.</span>
              <span className="mt-2 inline-block max-w-full rounded-card border-2 border-border bg-accent px-3 py-1 text-[#111] shadow-brutal sm:mt-3 sm:px-4">
                Find it when you need it.
              </span>
            </h1>

            <p className="mt-5 max-w-2xl text-sm font-medium leading-relaxed text-muted sm:text-base">
              Stop losing useful YouTube videos, GitHub repos, technical articles, and Reddit
              discussions across infinite tabs. Lumora extracts rich metadata and gives them a
              home you&apos;ll actually return to.
            </p>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link href="/login" className="btn-primary h-12 w-full px-6 text-sm sm:w-auto">
                <span>Launch Workspace</span>
                <ArrowRight className="h-4 w-4" strokeWidth={3} />
              </Link>
              <a
                href="https://github.com"
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary h-12 w-full px-5 text-sm sm:w-auto"
              >
                <span>Read Architecture</span>
                <ExternalLink className="h-3.5 w-3.5" strokeWidth={2.75} />
              </a>
            </div>
          </div>
        </section>

        {/* Feature folder cards */}
        <section aria-label="Features" className="mt-8 grid grid-cols-1 gap-x-5 gap-y-7 md:grid-cols-3">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <article key={feature.title} className="group relative pt-3">
                <span
                  aria-hidden="true"
                  className={`absolute left-5 top-0 h-8 w-[38%] max-w-[110px] rounded-t-[10px] border-2 border-border transition-transform duration-150 ease-out group-hover:-translate-y-0.5 ${feature.tab}`}
                />
                <div className="brutal-card lift relative z-10 h-full p-5">
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-tile border-2 border-[#111] text-[#111] ${feature.tile}`}
                  >
                    <Icon className="h-5 w-5" strokeWidth={2.75} />
                  </span>
                  <h2 className="mt-4 text-base font-extrabold tracking-tight text-ink">
                    {feature.title}
                  </h2>
                  <p className="mt-1.5 text-xs font-medium leading-relaxed text-muted sm:text-[13px]">
                    {feature.description}
                  </p>
                </div>
              </article>
            );
          })}
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t-2 border-border">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-1.5 px-4 py-6 text-center text-xs font-semibold text-muted sm:flex-row sm:px-6 sm:text-left">
          <p>Lumora — The modern second-brain inbox for the internet.</p>
          <Link
            href="/login"
            className="rounded-[8px] px-1.5 py-0.5 font-extrabold text-ink underline decoration-2 underline-offset-4 hover:bg-surface-2"
          >
            Open the app
          </Link>
        </div>
      </footer>
    </div>
  );
}
