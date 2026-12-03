import { useState, useEffect, useRef } from 'react';
import {
  Search, Box, ShieldCheck, ClipboardList, BarChart3,
  Database, ArrowRight, CheckCircle2, FolderOpen, ChevronRight,
  Users, UserCheck, Eye, Sun, Moon, FileText, Lock, Menu, X,
  Smartphone, Download
} from 'lucide-react';

const ANDROID_APK_URL = 'https://expo.dev/accounts/wyuejinx/projects/docutrack-mobile/builds/df8ea25e-d6d6-4ecd-998c-a7730a000739';

const SAMPLE_RECORDS = [
  {
    pr: 'PR-2026-0142',
    po: 'PO-2026-0098',
    title: 'Procurement of Office Supplies & Bond Paper',
    unit: 'Registrar Office • Ready on Supply Desk',
    status: 'On Desk',
    inArchive: true,
    cab: 'TBL-01',
    shl: 'Supply Officer Desk',
    box: 'For Release Tray',
    summary: 'Ready on Supply Officer Desk • Available for Release',
  },
  {
    pr: 'PR-2026-0453',
    po: 'PO-2026-0581',
    title: 'ACER Laptops (8GB RAM / 256GB SSD) — 10 Units',
    unit: 'CICS Department • Active on Receiving Table',
    status: 'On Desk',
    inArchive: true,
    cab: 'TBL-02',
    shl: 'Receiving Table',
    box: 'Incoming PR / PO',
    summary: 'Logged on Receiving Table • Ready for Processing',
  },
  {
    pr: 'PR-2026-0219',
    po: 'PO-2026-0304',
    title: 'Printer Ink Cartridges & Maintenance Kit',
    unit: 'Guidance Office • Officially Released Log',
    status: 'Released',
    inArchive: false,
    cab: 'TBL-03',
    shl: 'For Release Counter',
    box: 'Accounting Office',
    summary: 'Received by Ms. Reyes (Accounting Office) • Logged in Audit Trail',
  },
];

export default function LandingPage({
  settings,
  darkMode,
  onToggleDarkMode,
  onOpenLogin,
  onOpenRegister,
  onSelectRoleLogin,
}) {
  const [sampleIdx, setSampleIdx] = useState(0);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const rootRef = useRef(null);

  const institutionName =
    settings?.institution_name || 'Zamboanga Peninsula Polytechnic State University';
  const officeName = settings?.office_name || 'ZPPSU Supply Section';
  const subtitle = settings?.system_subtitle || 'PR & PO Desk & Release Tracking System';
  const fiscalYear = settings?.fiscal_year || '2026';

  // Auto-cycle live preview showcase card every 4.2 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      setSampleIdx((prev) => (prev + 1) % SAMPLE_RECORDS.length);
    }, 4200);
    return () => clearInterval(timer);
  }, []);

  // Scroll-triggered reveal animations for sections and cards
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const targets = root.querySelectorAll('.reveal-item');
    if (!('IntersectionObserver' in window)) {
      targets.forEach((el) => el.classList.add('is-visible'));
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -30px 0px' }
    );

    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const activeSample = SAMPLE_RECORDS[sampleIdx];

  const handleMobileNavJump = (sectionId) => {
    setMobileNavOpen(false);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const el = document.getElementById(sectionId);
        if (!el) return;
        const headerEl = rootRef.current?.querySelector('header');
        const headerHeight = headerEl ? headerEl.getBoundingClientRect().height : 68;
        const targetTop = Math.max(0, el.getBoundingClientRect().top + window.scrollY - headerHeight - 8);
        window.scrollTo({ top: targetTop, behavior: 'smooth' });
      });
    });
  };

  return (
    <div
      ref={rootRef}
      className="min-h-screen w-full bg-stone-50 dark:bg-[#121010] text-slate-900 dark:text-stone-100 flex flex-col transition-colors"
    >
      {/* Sticky Single-Row Maroon & Gold Header */}
      <header className="sticky top-0 z-40 w-full bg-gradient-to-r from-[#4a0404] via-[#6b0808] to-[#4a0404] dark:from-[#260303] dark:via-[#3e0505] dark:to-[#260303] text-white border-b-4 border-amber-500 shadow-md backdrop-blur-xs">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-8 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-4">
          {/* Brand Identity */}
          <a href="#top" className="group flex items-center gap-2.5 sm:gap-3 min-w-0">
            <img
              src="/zppsu-logo.png"
              alt="ZPPSU Official Seal"
              className="w-9 h-9 sm:w-11 sm:h-11 object-contain drop-shadow shrink-0 transition-transform duration-300 group-hover:scale-105"
            />
            <div className="min-w-0">
              <div className="text-[8px] sm:text-[10px] font-bold uppercase tracking-tight sm:tracking-wider text-amber-300 leading-tight sm:leading-snug">
                {institutionName}
              </div>
              <div className="font-extrabold text-[13.5px] sm:text-lg leading-tight flex flex-wrap items-center gap-x-1.5 sm:gap-x-2 gap-y-0.5 mt-0.5 sm:mt-0">
                <span>{officeName}</span>
                <span className="inline-block text-[9.5px] sm:text-[11px] font-extrabold bg-amber-500 text-[#3b0202] px-1.5 sm:px-2 py-0.5 rounded shrink-0">
                  DocuTrack
                </span>
              </div>
            </div>
          </a>

          {/* Center Anchor Links */}
          <nav className="hidden lg:flex items-center gap-6 text-xs font-bold text-amber-100/90">
            <a href="#features" className="nav-link-smooth hover:text-amber-300">
              Features
            </a>
            <a href="#workflow" className="nav-link-smooth hover:text-amber-300">
              How It Works
            </a>
            <a href="#roles" className="nav-link-smooth hover:text-amber-300">
              User Roles
            </a>
          </nav>

          {/* Right Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <a
              href={ANDROID_APK_URL}
              target="_blank"
              rel="noreferrer"
              title="Download ZPPSU DocuTrack Android App (.apk)"
              aria-label="Download Android App"
              className="hover-btn inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 rounded-lg bg-[#380202] hover:bg-[#2a0101] text-amber-300 border border-amber-500/35 text-xs font-bold cursor-pointer"
            >
              <Smartphone size={15} />
              <span className="hidden md:inline">Android App</span>
            </a>
            <button
              type="button"
              onClick={onToggleDarkMode}
              title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label="Toggle theme"
              className="hover-btn p-2 rounded-lg bg-[#380202] hover:bg-[#2a0101] text-amber-300 border border-amber-500/35 cursor-pointer"
            >
              {darkMode ? <Sun size={15} /> : <Moon size={15} />}
            </button>
            <button
              type="button"
              onClick={onOpenRegister}
              className="hover-btn hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#380202] hover:bg-[#2a0101] text-amber-200 border border-amber-500/40 text-xs font-bold cursor-pointer"
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={onOpenLogin}
              className="group btn-shimmer hover-btn hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#3b0202] text-xs font-extrabold shadow-xs cursor-pointer"
            >
              <span>Sign In</span>
              <ArrowRight size={14} strokeWidth={2.5} className="transition-transform duration-300 group-hover:translate-x-1" />
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label="Toggle menu"
              className="lg:hidden inline-flex items-center justify-center p-2 rounded-lg bg-[#380202] hover:bg-[#2a0101] text-amber-300 border border-amber-500/40 cursor-pointer"
            >
              {mobileNavOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {/* Mobile Landing Hamburger Menu */}
        {mobileNavOpen && (
          <div className="lg:hidden utility-popover-enter max-w-7xl mx-auto px-3.5 pb-3.5 pt-2.5 border-t border-amber-500/30 bg-[#3d0303]/95 dark:bg-[#1e0202]/95 space-y-2.5">
            <div className="grid grid-cols-3 gap-1.5 text-center text-xs font-bold">
              <button
                type="button"
                onClick={() => handleMobileNavJump('features')}
                className="py-2.5 rounded-xl bg-[#2a0101]/70 border border-amber-500/25 text-amber-100 hover:bg-[#2a0101] hover:border-amber-400/50 cursor-pointer transition-colors"
              >
                Features
              </button>
              <button
                type="button"
                onClick={() => handleMobileNavJump('workflow')}
                className="py-2.5 rounded-xl bg-[#2a0101]/70 border border-amber-500/25 text-amber-100 hover:bg-[#2a0101] hover:border-amber-400/50 cursor-pointer transition-colors"
              >
                How It Works
              </button>
              <button
                type="button"
                onClick={() => handleMobileNavJump('roles')}
                className="py-2.5 rounded-xl bg-[#2a0101]/70 border border-amber-500/25 text-amber-100 hover:bg-[#2a0101] hover:border-amber-400/50 cursor-pointer transition-colors"
              >
                User Roles
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:hidden">
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  onOpenRegister();
                }}
                className="py-2.5 rounded-xl bg-[#2a0101] text-amber-200 border border-amber-500/40 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Users size={13} />
                <span>Create Account</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  onOpenLogin();
                }}
                className="py-2.5 rounded-xl bg-amber-500 text-[#3b0202] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
              >
                <span>Sign In</span>
                <ArrowRight size={13} strokeWidth={2.5} />
              </button>
            </div>
            <a
              href={ANDROID_APK_URL}
              target="_blank"
              rel="noreferrer"
              onClick={() => setMobileNavOpen(false)}
              className="w-full py-2.5 rounded-xl bg-emerald-600/90 hover:bg-emerald-600 text-white border border-emerald-400/40 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-xs sm:hidden"
            >
              <Smartphone size={14} />
              <span>Download Android App (.apk)</span>
            </a>
          </div>
        )}
      </header>

      {/* ========================================== */}
      {/* HERO SECTION                               */}
      {/* ========================================== */}
      <section
        id="top"
        className="relative overflow-hidden bg-gradient-to-br from-[#3b0202] via-[#5c0606] to-[#260101] dark:from-[#160303] dark:via-[#2c0505] dark:to-[#0f0c0c] text-white border-b-4 border-amber-500/80"
      >
        {/* Ambient Animated Background Orbs */}
        <div
          aria-hidden="true"
          className="landing-orb pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-amber-500/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          style={{ animationDelay: '2.5s' }}
          className="landing-orb pointer-events-none absolute -bottom-24 -left-24 w-80 h-80 rounded-full bg-red-600/25 blur-3xl"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-8 py-9 sm:py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-7 sm:gap-10 items-center">
          {/* Left Hero Copy (Staggered Entrance) */}
          <div className="lg:col-span-7 space-y-4 sm:space-y-6">
            <div
              style={{ animationDelay: '60ms' }}
              className="landing-fade-up inline-flex items-center gap-2 bg-amber-500/15 border border-amber-400/40 text-amber-200 px-3 py-1 sm:px-3.5 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-bold leading-snug max-w-full"
            >
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              <span>{subtitle} • FY {fiscalYear}</span>
            </div>

            <h1
              style={{ animationDelay: '160ms' }}
              className="landing-fade-up text-[27px] sm:text-5xl font-extrabold tracking-tight leading-[1.14] sm:leading-[1.12] text-white"
            >
              Locate Every Physical{' '}
              <span className="text-amber-400">PR &amp; PO Document</span>{' '}
              in Seconds.
            </h1>

            <p
              style={{ animationDelay: '260ms' }}
              className="landing-fade-up text-[13px] sm:text-base text-amber-100/85 leading-relaxed max-w-2xl"
            >
              Built for the <strong>{officeName}</strong>, DocuTrack tracks active Purchase Requests
              and Purchase Orders right where staff work — across{' '}
              <strong className="text-amber-300">Supply Tables, Desk Trays &amp; Open Racks</strong> —
              with official office release logs, borrow tracking,
              and complete audit trails.
            </p>

            <div
              style={{ animationDelay: '360ms' }}
              className="landing-fade-up grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 pt-1"
            >
              <button
                type="button"
                onClick={onOpenLogin}
                className="group btn-shimmer hover-btn w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-400 text-[#3b0202] px-5 sm:px-6 py-3 rounded-xl text-sm font-extrabold shadow-lg cursor-pointer"
              >
                <span>Open DocuTrack Portal</span>
                <ArrowRight size={16} strokeWidth={2.5} className="transition-transform duration-300 group-hover:translate-x-1" />
              </button>
              <button
                type="button"
                onClick={onOpenRegister}
                className="hover-btn w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-white/10 hover:bg-white/20 text-amber-100 border border-amber-400/40 hover:border-amber-300 px-5 py-2.5 sm:py-3 rounded-xl text-sm font-bold backdrop-blur-xs cursor-pointer"
              >
                Request Role Account
              </button>
              <a
                href={ANDROID_APK_URL}
                target="_blank"
                rel="noreferrer"
                className="hover-btn w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-emerald-600/90 hover:bg-emerald-500 text-white border border-emerald-300/40 px-5 py-2.5 sm:py-3 rounded-xl text-sm font-bold shadow-md backdrop-blur-xs cursor-pointer"
              >
                <Download size={15} />
                <span>Download Android App</span>
              </a>
            </div>

            {/* Quick Capability Strip */}
            <div
              style={{ animationDelay: '460ms' }}
              className="landing-fade-up grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 pt-3.5 sm:pt-4 border-t border-amber-500/25"
            >
              {[
                { label: 'Desk & Tray Tracking', value: 'Live Spots' },
                { label: 'Official Releases', value: 'Full History' },
                { label: 'Stakeholder Roles', value: '3 Access Tiers' },
                { label: 'Data Protection', value: 'Backup & Audit' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="bg-white/[0.06] sm:bg-transparent border border-amber-400/20 sm:border-0 rounded-xl sm:rounded-none px-3 py-2 sm:p-0"
                >
                  <div className="text-[13px] sm:text-base font-extrabold text-amber-300">{stat.value}</div>
                  <div className="text-[10.5px] sm:text-[11px] text-amber-100/75 font-medium">{stat.label}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Hero Floating & Live-Cycling Archive Coordinate Card */}
          <div style={{ animationDelay: '280ms' }} className="landing-fade-up lg:col-span-5">
            <div className="landing-float bg-white dark:bg-[#1c1919] text-slate-900 dark:text-stone-100 rounded-2xl border-2 border-amber-400/80 shadow-2xl overflow-hidden">
              {/* Mini Card Banner */}
              <div className="bg-gradient-to-r from-[#5c0606] to-[#7a0000] px-3.5 py-3 sm:px-5 sm:py-3.5 border-b-2 border-amber-500 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs font-bold text-amber-200 min-w-0">
                    <FolderOpen size={14} className="text-amber-400 shrink-0 sm:w-[15px] sm:h-[15px]" />
                    <span className="truncate">Live Desk &amp; Release Preview</span>
                  </div>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors shrink-0 whitespace-nowrap ${
                    activeSample.inArchive
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                      : 'bg-amber-500/25 text-amber-200 border-amber-400/50'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      activeSample.inArchive ? 'bg-emerald-400' : 'bg-amber-300 animate-pulse'
                    }`}
                  />
                  {activeSample.status}
                </span>
              </div>

              <div key={activeSample.pr} className="p-4 sm:p-5 space-y-3.5 sm:space-y-4 utility-popover-enter">
                {/* Sample PR/PO Record + Animated QR Scan Box */}
                <div className="flex items-start justify-between gap-2.5 sm:gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px] sm:text-xs font-extrabold text-[#7a0000] dark:text-amber-400 font-mono">
                      {activeSample.pr} • {activeSample.po}
                    </div>
                    <div className="text-[13.5px] sm:text-sm font-bold text-slate-900 dark:text-stone-100 leading-snug mt-0.5">
                      {activeSample.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-stone-400 mt-0.5">
                      {activeSample.unit}
                    </div>
                  </div>
                  <div className="p-2 sm:p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/40 text-[#7a0000] dark:text-amber-300 shrink-0">
                    <FileText className="w-6 h-6 sm:w-7 sm:h-7" />
                  </div>
                </div>

                {/* Desk & Tray Location Trail */}
                <div className="bg-amber-50/90 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-500/40 rounded-xl p-3 sm:p-3.5 space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#7a0000] dark:text-amber-300">
                    Current Desk / Release Spot
                  </div>
                  <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 font-mono text-[10.5px] sm:text-xs font-extrabold text-[#5c0606] dark:text-amber-200">
                    <span className="bg-white dark:bg-[#151212] border border-amber-300 dark:border-amber-500/50 px-1.5 sm:px-2 py-1 rounded-md">
                      {activeSample.cab}
                    </span>
                    <ChevronRight size={12} className="text-amber-600 dark:text-amber-400 shrink-0" />
                    <span className="bg-white dark:bg-[#151212] border border-amber-300 dark:border-amber-500/50 px-1.5 sm:px-2 py-1 rounded-md">
                      {activeSample.shl}
                    </span>
                    <ChevronRight size={12} className="text-amber-600 dark:text-amber-400 shrink-0" />
                    <span className="bg-[#7a0000] text-amber-300 px-1.5 sm:px-2 py-1 rounded-md shadow-2xs">
                      {activeSample.box}
                    </span>
                  </div>
                  <div className="text-[10.5px] sm:text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1 leading-snug">
                    <CheckCircle2 size={12} className="shrink-0" />
                    <span>{activeSample.summary}</span>
                  </div>
                </div>

                {/* Release & Audit Mini Highlights */}
                <div className="grid grid-cols-2 gap-2 sm:gap-2.5 text-[10.5px] sm:text-[11px]">
                  <div className="p-2.5 rounded-lg bg-stone-50 dark:bg-[#252020] border border-stone-200 dark:border-stone-700">
                    <div className="font-bold text-slate-800 dark:text-stone-100 flex items-center gap-1">
                      <ClipboardList size={12} className="text-[#7a0000] dark:text-amber-400 shrink-0" />
                      <span>Official Release Log</span>
                    </div>
                    <div className="text-slate-500 dark:text-stone-400 mt-0.5 leading-snug">
                      Record receiver &amp; office handoffs
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-stone-50 dark:bg-[#252020] border border-stone-200 dark:border-stone-700">
                    <div className="font-bold text-slate-800 dark:text-stone-100 flex items-center gap-1">
                      <ShieldCheck size={12} className="text-[#7a0000] dark:text-amber-400 shrink-0" />
                      <span>Full Audit Trail</span>
                    </div>
                    <div className="text-slate-500 dark:text-stone-400 mt-0.5 leading-snug">
                      Release, borrow &amp; desk move logs
                    </div>
                  </div>
                </div>

                {/* Interactive Slide Dots */}
                <div className="flex items-center justify-center gap-2 sm:gap-1.5 pt-1">
                  {SAMPLE_RECORDS.map((rec, i) => (
                    <button
                      key={rec.pr}
                      type="button"
                      onClick={() => setSampleIdx(i)}
                      aria-label={`Preview ${rec.pr}`}
                      className={`h-2 sm:h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                        i === sampleIdx
                          ? 'w-6 bg-[#7a0000] dark:bg-amber-400'
                          : 'w-2 bg-stone-300 dark:bg-stone-600 hover:bg-amber-400'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================== */}
      {/* CORE FEATURES SECTION                      */}
      {/* ========================================== */}
      <section id="features" className="scroll-mt-20 max-w-7xl mx-auto w-full px-4 sm:px-8 py-10 sm:py-16 space-y-6 sm:space-y-10">
        <div className="reveal-item text-center max-w-2xl mx-auto space-y-2">
          <div className="inline-block text-[10.5px] sm:text-[11px] font-extrabold uppercase tracking-widest text-[#7a0000] dark:text-amber-400 bg-amber-100 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/40 px-3 py-1 rounded-full">
            System Capabilities
          </div>
          <h2 className="text-xl sm:text-3xl font-extrabold text-slate-900 dark:text-stone-100 tracking-tight leading-tight">
            Everything Needed for Active PR &amp; PO Desk &amp; Release Control
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-stone-400 leading-relaxed">
            Designed around how the ZPPSU Supply Section actually works — tracking active papers on tables and every handoff or release.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3.5 sm:gap-5">
          {[
            {
              icon: Box,
              title: 'Table, Desk Tray & Open Rack Mapping',
              desc: 'Organize active PR/PO stacks by Supply Section tables, desk trays, counters, and open racks (TBL-01, RCK-01) — no rigid cabinets required.',
            },
            {
              icon: Search,
              title: 'Instant Multi-Field Document Search',
              desc: 'Locate any active or released document in seconds by PR Number, PO Number, Supplier, Particulars, End-User Unit, Receiver, or Receiving Office.',
            },
            {
              icon: ClipboardList,
              title: 'Official Release & Borrow Approvals',
              desc: 'Log official handoffs to Accounting, Budget, BAC, or End-Users (recording receiver & office) alongside returnable borrow approvals.',
            },
            {
              icon: BarChart3,
              title: 'Release Log, Borrow Oversight & Audit Trail',
              desc: 'Track every released document, flag overdue borrowed copies, monitor table capacity, and export timestamped CSV reports with one click.',
            },
            {
              icon: Database,
              title: '1-Click Database Backup & Restore',
              desc: 'Safeguard every table location, PR/PO record, release log, and audit history with downloadable JSON backup snapshots controlled by the Supply Head.',
            },
          ].map((feat, idx) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                style={{ transitionDelay: `${idx * 70}ms` }}
                className={`reveal-item h-full lg:col-span-2 ${idx === 3 ? 'lg:col-start-2' : ''}`}
              >
                <div className="hover-card group h-full bg-white dark:bg-[#1c1919] rounded-2xl border border-stone-200 dark:border-stone-700/80 border-t-[3px] border-t-[#7a0000] dark:border-t-amber-500 sm:border-t sm:border-t-stone-200 sm:dark:border-t-stone-700/80 p-4 sm:p-5 shadow-2xs hover:border-[#7a0000] dark:hover:border-amber-500/80 space-y-2.5 sm:space-y-3">
                  <div className="flex sm:block items-center gap-3 sm:space-y-3">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/40 text-[#7a0000] dark:text-amber-300 group-hover:bg-[#7a0000] group-hover:text-amber-300 group-hover:border-[#7a0000] flex items-center justify-center transition-all duration-300 group-hover:scale-110 group-hover:rotate-3">
                      <Icon size={19} className="sm:w-5 sm:h-5" />
                    </div>
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-stone-100 leading-snug group-hover:text-[#7a0000] dark:group-hover:text-amber-300 transition-colors duration-250">
                      {feat.title}
                    </h3>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-stone-400 leading-relaxed">
                    {feat.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ========================================== */}
      {/* HOW IT WORKS WORKFLOW SECTION              */}
      {/* ========================================== */}
      <section
        id="workflow"
        className="scroll-mt-20 w-full bg-white dark:bg-[#181515] border-y border-stone-200 dark:border-stone-800 py-10 sm:py-16"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-8 space-y-6 sm:space-y-10">
          <div className="reveal-item text-center max-w-2xl mx-auto space-y-2">
            <div className="inline-block text-[10.5px] sm:text-[11px] font-extrabold uppercase tracking-widest text-[#7a0000] dark:text-amber-400 bg-amber-100 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/40 px-3 py-1 rounded-full">
              Daily Office Workflow
            </div>
            <h2 className="text-xl sm:text-3xl font-extrabold text-slate-900 dark:text-stone-100 tracking-tight leading-tight">
              From Receiving Table to Verified Release
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5">
            {[
              {
                step: '01',
                icon: Box,
                title: 'Label Tables & Trays',
                desc: 'Set up Supply Section spots (Receiving Table, Officer Desk, For Release Tray, Open Racks) in one click.',
              },
              {
                step: '02',
                icon: FileText,
                title: 'Log Active PR & PO',
                desc: 'Encode PR/PO details, auto-calculate totals, and assign its current desk, tray, or open rack.',
              },
              {
                step: '03',
                icon: ClipboardList,
                title: 'Move Across Desks',
                desc: 'Update table or tray assignments as documents move from Receiving Table to Supply Officer Desk or For Release.',
              },
              {
                step: '04',
                icon: ShieldCheck,
                title: 'Release, Borrow & Audit',
                desc: 'Log official releases to Accounting, Budget, BAC, or End-Users — or returnable borrows — with a complete audit trail.',
              },
            ].map((item, idx) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  style={{ transitionDelay: `${idx * 90}ms` }}
                  className="reveal-item h-full"
                >
                  <div className="hover-card group relative h-full bg-stone-50 dark:bg-[#221d1d] hover:bg-white dark:hover:bg-[#282222] rounded-2xl border border-stone-200 dark:border-stone-700 border-t-[3px] border-t-amber-500 sm:border-t sm:border-t-stone-200 sm:dark:border-t-stone-700 hover:border-amber-400 dark:hover:border-amber-500/70 p-4 sm:p-5 space-y-2.5 sm:space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] sm:text-xs font-mono font-extrabold bg-[#7a0000] text-amber-300 group-hover:bg-amber-500 group-hover:text-[#3b0202] transition-colors duration-300 px-2.5 py-1 rounded-md">
                        STEP {item.step}
                      </span>
                      <Icon
                        size={18}
                        className="text-[#7a0000] dark:text-amber-400 transition-transform duration-300 group-hover:scale-115 group-hover:-rotate-6"
                      />
                    </div>
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-stone-100 group-hover:text-[#7a0000] dark:group-hover:text-amber-300 transition-colors duration-250">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-stone-400 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ========================================== */}
      {/* STAKEHOLDER USER ROLES SECTION             */}
      {/* ========================================== */}
      <section id="roles" className="scroll-mt-20 max-w-7xl mx-auto w-full px-4 sm:px-8 py-10 sm:py-16 space-y-6 sm:space-y-10">
        <div className="reveal-item text-center max-w-2xl mx-auto space-y-2">
          <div className="inline-block text-[10.5px] sm:text-[11px] font-extrabold uppercase tracking-widest text-[#7a0000] dark:text-amber-400 bg-amber-100 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/40 px-3 py-1 rounded-full">
            Role-Based Governance
          </div>
          <h2 className="text-xl sm:text-3xl font-extrabold text-slate-900 dark:text-stone-100 tracking-tight leading-tight">
            Tailored Access for Every Supply Section Stakeholder
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-stone-400 leading-relaxed">
            Every action is enforced on both the interface and backend API, with verified role approval by the Supply Head.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
          {[
            {
              role: 'Supply Head (System Admin)',
              email: 'admin@docutrack.local',
              badge: 'Full System Control',
              icon: Lock,
              highlight: true,
              perks: [
                'Manages user accounts, roles & approvals',
                'Runs 1-click database Backup & Restore',
                'Reviews Release Logs, Borrow Oversight & Audit Trail',
                'Supervises all Supply Tables, Trays & Open Racks',
                'Configures required PR/PO code & borrow rules',
              ],
            },
            {
              role: 'Supply Officer',
              email: 'officer@docutrack.local',
              badge: 'Records & Releases',
              icon: UserCheck,
              highlight: false,
              perks: [
                'Logs, updates & organizes active PR/PO records',
                'Approves relocations & new table/tray locations',
                'Issues official office releases & returnable borrows',
                'Logs returns & re-receipts back to Supply Desk',
                'Views Release Reports, Borrow Oversight & Audit Log',
              ],
            },
            {
              role: 'Supply Staff',
              email: 'staff@docutrack.local',
              badge: 'Search & Request',
              icon: Eye,
              highlight: false,
              perks: [
                'Searches active & released PR/PO documents quickly',
                'Views full PR/PO details & current table spot',
                'Inspects desk trays & open rack document lists',
                'Requests Official Release, Borrow, Relocation & Tables',
                'Tracks approval status in My Requests',
              ],
            },
          ].map((card, idx) => {
            const Icon = card.icon;
            return (
              <div
                key={card.role}
                style={{ transitionDelay: `${idx * 100}ms` }}
                className="reveal-item h-full"
              >
                <div
                  className={`hover-card h-full rounded-2xl p-5 sm:p-6 flex flex-col justify-between ${
                    card.highlight
                      ? 'bg-gradient-to-b from-[#5c0606] to-[#3b0202] text-white border-2 border-amber-400 shadow-xl'
                      : 'bg-white dark:bg-[#1c1919] text-slate-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700/80 border-t-[3px] border-t-[#7a0000] dark:border-t-amber-500 sm:border-t sm:border-t-stone-200 sm:dark:border-t-stone-700/80 hover:border-[#7a0000] dark:hover:border-amber-500/70 shadow-2xs'
                  }`}
                >
                  <div className="space-y-3.5 sm:space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={`p-2 sm:p-2.5 rounded-xl transition-transform duration-300 ${
                          card.highlight
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                            : 'bg-amber-50 dark:bg-amber-500/15 text-[#7a0000] dark:text-amber-300 border border-amber-300 dark:border-amber-500/40'
                        }`}
                      >
                        <Icon size={19} className="sm:w-5 sm:h-5" />
                      </div>
                      <span
                        className={`text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full ${
                          card.highlight
                            ? 'bg-amber-500 text-[#3b0202]'
                            : 'bg-stone-100 dark:bg-stone-800 text-[#7a0000] dark:text-amber-300'
                        }`}
                      >
                        {card.badge}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-extrabold">{card.role}</h3>
                    </div>

                    <ul className="space-y-2 text-xs">
                      {card.perks.map((perk) => (
                        <li key={perk} className="flex items-start gap-2">
                          <CheckCircle2
                            size={14}
                            className={`shrink-0 mt-0.5 ${
                              card.highlight ? 'text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          />
                          <span className={card.highlight ? 'text-amber-100/90' : 'text-slate-600 dark:text-stone-300'}>
                            {perk}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectRoleLogin(card.email)}
                    className={`group hover-btn mt-5 sm:mt-6 w-full py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
                      card.highlight
                        ? 'btn-shimmer bg-amber-500 hover:bg-amber-400 text-[#3b0202]'
                        : 'bg-[#7a0000] hover:bg-[#5c0606] text-amber-300'
                    }`}
                  >
                    <span>Sign In as {card.role.split(' (')[0]}</span>
                    <ArrowRight size={13} className="transition-transform duration-300 group-hover:translate-x-1" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ========================================== */}
      {/* CTA BANNER & INSTITUTIONAL FOOTER          */}
      {/* ========================================== */}
      <section className="max-w-7xl mx-auto w-full px-4 sm:px-8 pb-10 sm:pb-14">
        <div className="reveal-item bg-gradient-to-r from-[#4a0404] via-[#7a0000] to-[#4a0404] rounded-2xl border-2 border-amber-500/80 px-5 py-6 sm:px-10 sm:py-10 flex flex-col md:flex-row items-center justify-between gap-5 sm:gap-6 shadow-xl text-white">
          <div className="space-y-1.5 text-center md:text-left">
            <div className="text-[11px] sm:text-xs font-bold uppercase tracking-widest text-amber-300">
              {officeName}
            </div>
            <h2 className="text-lg sm:text-2xl font-extrabold leading-snug">
              Ready to Locate or Archive Procurement Records?
            </h2>
            <p className="text-xs sm:text-sm text-amber-100/80 leading-relaxed">
              Sign in with your verified ZPPSU Supply Section account or submit a role access request.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center justify-center gap-2.5 sm:gap-3 w-full md:w-auto shrink-0">
            <button
              type="button"
              onClick={onOpenLogin}
              className="group btn-shimmer hover-btn w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-400 text-[#3b0202] px-5 py-3 sm:py-2.5 rounded-xl text-xs sm:text-sm font-extrabold cursor-pointer"
            >
              <span>Sign In Now</span>
              <ArrowRight size={15} className="transition-transform duration-300 group-hover:translate-x-1" />
            </button>
            <button
              type="button"
              onClick={onOpenRegister}
              className="hover-btn w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-[#380202] hover:bg-[#2a0101] text-amber-200 border border-amber-400/40 hover:border-amber-300 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold cursor-pointer"
            >
              <Users size={14} /> Create Role Account
            </button>
          </div>
        </div>
      </section>

      <footer className="mt-auto bg-[#2a0101] dark:bg-[#0d0a0a] text-amber-100/80 border-t-4 border-amber-500 py-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-center sm:text-left">
          <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-2.5">
            <img src="/zppsu-logo.png" alt="ZPPSU Logo" className="w-8 h-8 object-contain shrink-0" />
            <div>
              <div className="font-bold text-white leading-snug">{institutionName}</div>
              <div className="text-[11px] text-amber-300/80 leading-snug mt-0.5 sm:mt-0">
                {officeName} • DocuTrack ({subtitle})
              </div>
            </div>
          </div>
          <div className="text-[11px] text-amber-100/60">
            © {fiscalYear} {officeName}. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}
