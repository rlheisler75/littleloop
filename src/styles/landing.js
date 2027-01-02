// Shared styles for the public marketing pages (home page, /daycares).
export const LANDING_CSS = `
        @import url('https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700&family=Nunito:wght@400;500;600;700;800&display=swap');

        * { box-sizing: border-box; margin: 0; padding: 0; }

        :root {
          /* Names kept from the old palette so inline styles pick up the new colors. */
          --sage: #FF6B57;        /* coral, primary */
          --sage-light: #FF8E7D;
          --sage-pale: #FFE4DE;
          --cream: #FFFBF3;       /* warm white */
          --cream-dark: #FFF1DC;  /* soft peach */
          --bark: #2B2D6B;        /* deep indigo */
          --bark-light: #4A4E8F;
          --sky: #4CB5F5;
          --gold: #FFC23C;        /* sunshine */
          --mint: #2FC79B;
          --grape: #8B6CF6;
          --lilac: #F1ECFF;
          --text: #22244D;
          --muted: #686B90;
        }

        .ll-landing {
          font-family: 'Nunito', sans-serif;
          background: var(--cream);
          color: var(--text);
          overflow-x: hidden;
        }
        .ll-landing h1, .ll-landing h2, .ll-landing h3 { font-family: 'Fredoka', sans-serif; }

        /* NAV */
        .ll-nav {
          position: fixed; top: 0; left: 0; right: 0; z-index: 100;
          padding: 20px 48px;
          display: flex; align-items: center; justify-content: space-between;
          transition: all .3s ease;
        }
        .ll-nav.scrolled {
          background: rgba(255,251,243,.92);
          backdrop-filter: blur(16px);
          box-shadow: 0 4px 24px rgba(43,45,107,.06);
          padding: 14px 48px;
        }
        .ll-nav-brand { display: flex; flex-direction: column; line-height: 1; padding: 4px 0; }
        .ll-nav-logo { font-family: 'Fredoka', sans-serif; font-size: 26px; font-weight: 600; color: var(--bark); letter-spacing: -.3px; display: flex; align-items: center; gap: 8px; }
        .ll-nav-sub { font-size: 9px; letter-spacing: .12em; text-transform: uppercase; color: var(--muted); margin-top: 4px; padding-left: 38px; }
        .ll-nav-links { display: flex; align-items: center; gap: 30px; }
        .ll-nav-links a { font-size: 15px; font-weight: 700; color: var(--bark-light); text-decoration: none; transition: color .2s; cursor: pointer; }
        .ll-nav-links a:hover { color: var(--sage); }
        .ll-nav-cta { font-family: 'Fredoka', sans-serif; background: var(--sage); color: #fff; padding: 10px 24px; border-radius: 100px; font-size: 16px; font-weight: 500; border: none; cursor: pointer; transition: all .2s; box-shadow: 0 4px 0 #E04E3A; }
        .ll-nav-right { display: flex; align-items: center; gap: 14px; }
        .ll-nav-signin { display: none; font-size: 15px; font-weight: 700; color: var(--bark-light); cursor: pointer; text-decoration: none; padding: 8px 4px; }
        .ll-nav-cta:hover { transform: translateY(-2px); box-shadow: 0 6px 0 #E04E3A; }

        /* HERO */
        .ll-hero {
          min-height: 100vh;
          display: grid; grid-template-columns: 1.05fr 1fr;
          padding: 110px 48px 60px;
          gap: 56px; align-items: center;
          position: relative; overflow: hidden;
          background:
            radial-gradient(circle at 88% 18%, rgba(255,194,60,.28) 0, transparent 32%),
            radial-gradient(circle at 8% 92%, rgba(76,181,245,.20) 0, transparent 30%),
            radial-gradient(circle at 60% 100%, rgba(47,199,155,.14) 0, transparent 28%),
            var(--cream);
        }
        .ll-shape { position: absolute; pointer-events: none; z-index: 0; }
        .ll-shape.s1 { top: 120px; left: 46%; width: 22px; height: 22px; border-radius: 50%; background: var(--gold); animation: bob 6s ease-in-out infinite; }
        .ll-shape.s2 { top: 70%; left: 3%; width: 16px; height: 16px; border-radius: 4px; background: var(--grape); animation: bob 7s ease-in-out infinite reverse; }
        .ll-shape.s3 { bottom: 12%; left: 44%; width: 28px; height: 28px; border-radius: 50%; border: 5px solid var(--mint); animation: bob 5s ease-in-out infinite; }
        .ll-shape.s4 { top: 22%; right: 4%; font-size: 30px; color: var(--sky); animation: spin 14s linear infinite; }
        .ll-shape.s5 { top: 16%; left: 2%; font-size: 26px; color: var(--sage); animation: bob 8s ease-in-out infinite; }
        @keyframes bob { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-14px)} }
        @keyframes spin { to { transform: rotate(360deg); } }
        .ll-hero > div:not(.ll-shape) { position: relative; z-index: 1; }

        .ll-hero-eyebrow {
          display: inline-flex; align-items: center; gap: 8px;
          background: #fff; border: 2px solid var(--sage-pale);
          padding: 7px 16px; border-radius: 100px; margin-bottom: 26px;
          font-size: 13px; font-weight: 800; color: var(--sage);
          box-shadow: 0 4px 14px rgba(255,107,87,.12);
        }
        .ll-hero-eyebrow span { width: 8px; height: 8px; background: var(--mint); border-radius: 50%; animation: pulse 2s infinite; }
        @keyframes pulse { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:.5;transform:scale(1.35)} }
        .ll-hero-title {
          font-family: 'Fredoka', sans-serif;
          font-size: clamp(42px, 5.2vw, 70px);
          font-weight: 600; line-height: 1.06;
          color: var(--bark);
          margin-bottom: 24px;
        }
        .ll-hero-title em {
          font-style: normal; color: var(--sage); white-space: nowrap;
          background: linear-gradient(transparent 68%, rgba(255,194,60,.55) 68%, rgba(255,194,60,.55) 90%, transparent 90%);
        }
        .ll-hero-desc {
          font-size: 18px; line-height: 1.7; color: var(--muted);
          max-width: 500px; margin-bottom: 36px;
        }
        .ll-hero-desc strong { color: var(--bark); }
        .ll-hero-actions { display: flex; gap: 14px; flex-wrap: wrap; }
        .ll-btn-primary {
          font-family: 'Fredoka', sans-serif;
          background: var(--sage); color: #fff;
          padding: 15px 30px; border-radius: 100px;
          font-size: 17px; font-weight: 500; border: none; cursor: pointer;
          transition: all .2s; display: inline-flex; align-items: center; gap: 8px;
          box-shadow: 0 5px 0 #E04E3A;
        }
        .ll-btn-primary:hover { transform: translateY(-2px); box-shadow: 0 7px 0 #E04E3A, 0 14px 28px rgba(255,107,87,.25); }
        .ll-btn-primary:active { transform: translateY(3px); box-shadow: 0 2px 0 #E04E3A; }
        .ll-btn-secondary {
          font-family: 'Fredoka', sans-serif;
          background: #fff; color: var(--bark);
          padding: 15px 30px; border-radius: 100px;
          font-size: 17px; font-weight: 500;
          border: 2px solid #E4E1F5; cursor: pointer;
          transition: all .2s; box-shadow: 0 5px 0 #E4E1F5;
        }
        .ll-btn-secondary:hover { transform: translateY(-2px); border-color: var(--sky); box-shadow: 0 7px 0 #CDE9FB; }
        .ll-hero-chips { display: flex; gap: 10px; margin-top: 30px; flex-wrap: wrap; }
        .ll-hero-chips span { font-size: 13px; font-weight: 800; padding: 6px 12px; border-radius: 100px; }
        .ll-hero-chips span:nth-child(1) { background: #DDF7EE; color: #138A68; }
        .ll-hero-chips span:nth-child(2) { background: #DDF0FD; color: #1C7DBF; }
        .ll-hero-chips span:nth-child(3) { background: #FFF1CC; color: #A9740A; }

        /* Hero visual */
        .ll-hero-visual { position: relative; display: flex; justify-content: center; align-items: center; }
        .ll-hero-frame {
          position: relative; width: 100%; max-width: 500px; padding: 14px;
          background: #fff; border-radius: 32px; transform: rotate(1.5deg);
          box-shadow: 0 30px 70px rgba(43,45,107,.16);
        }
        .ll-hero-frame::before {
          content: ''; position: absolute; top: -18px; right: -18px; width: 120px; height: 120px;
          background: var(--gold); border-radius: 40% 60% 55% 45%; z-index: -1;
        }
        .ll-hero-frame::after {
          content: ''; position: absolute; bottom: -22px; left: -22px; width: 150px; height: 150px;
          background: var(--sky); opacity: .85; border-radius: 55% 45% 40% 60%; z-index: -1;
        }
        .ll-hero-frame img { display: block; width: 100%; border-radius: 22px; }
        .ll-floating-stat {
          position: absolute; background: #fff; border-radius: 18px;
          padding: 12px 16px; box-shadow: 0 12px 30px rgba(43,45,107,.14);
          display: flex; align-items: center; gap: 10px; white-space: nowrap;
        }
        .ll-floating-stat .stat-icon { font-size: 18px; width: 36px; height: 36px; border-radius: 12px; display: flex; align-items: center; justify-content: center; }
        .ll-floating-stat .stat-text { font-size: 12px; color: var(--muted); }
        .ll-floating-stat .stat-val { font-family: 'Fredoka', sans-serif; font-size: 15px; font-weight: 600; color: var(--bark); }
        @keyframes float1 { 0%,100%{transform:translateY(0) rotate(-2deg)} 50%{transform:translateY(-8px) rotate(-2deg)} }
        @keyframes float2 { 0%,100%{transform:translateY(0) rotate(-3.5deg)} 50%{transform:translateY(6px) rotate(-3.5deg)} }

        /* WAVES between sections */
        .ll-wave { display: block; width: 100%; height: 60px; margin-bottom: -1px; }

        /* SCROLL ANIMATIONS */
        .hidden { opacity: 0; transform: translateY(32px); transition: opacity .7s ease, transform .7s ease; }
        .revealed { opacity: 1; transform: translateY(0); }

        /* SECTION SHARED */
        .ll-section { padding: 90px 48px; }
        .ll-section-label {
          display: inline-block; font-size: 13px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase;
          color: var(--sage); background: var(--sage-pale); padding: 5px 14px; border-radius: 100px; margin-bottom: 18px;
        }
        .ll-section-title {
          font-family: 'Fredoka', sans-serif; font-size: clamp(32px, 4vw, 50px);
          font-weight: 600; line-height: 1.1;
          color: var(--bark); margin-bottom: 18px;
        }
        .ll-section-title em { font-style: normal; color: var(--sage); }
        .ll-section-desc { font-size: 17px; line-height: 1.7; color: var(--muted); max-width: 540px; }

        /* Colorful icon tiles (shared) */
        .ll-tile { width: 48px; height: 48px; border-radius: 16px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-size: 22px; }
        .ll-c0 { background: #FFE4DE; } .ll-c1 { background: #DDF0FD; } .ll-c2 { background: #DDF7EE; } .ll-c3 { background: #FFF1CC; } .ll-c4 { background: #ECE6FF; }

        /* GPS SECTION: night sky */
        .ll-gps { background: var(--bark); position: relative; overflow: hidden; }
        .ll-gps::before {
          content: ''; position: absolute; inset: 0; pointer-events: none; opacity: .5;
          background-image: radial-gradient(rgba(255,255,255,.18) 1.2px, transparent 1.2px);
          background-size: 28px 28px;
        }
        .ll-gps > * { position: relative; }
        .ll-gps .ll-section-label { background: rgba(255,194,60,.18); color: var(--gold); }
        .ll-gps .ll-section-title { color: #fff; }
        .ll-gps .ll-section-title em { color: var(--gold); }
        .ll-gps .ll-section-desc { color: rgba(255,255,255,.72); }
        .ll-gps-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 64px; align-items: center; }
        .ll-gps-feature-title { font-family: 'Fredoka', sans-serif; font-size: 18px; font-weight: 600; color: #fff; margin-bottom: 4px; }
        .ll-gps-feature-desc { font-size: 15px; line-height: 1.6; color: rgba(255,255,255,.68); }

        /* SITTER SECTION: lilac */
        .ll-sitter { background: var(--lilac); }
        .ll-sitter .ll-section-label { background: #E2D9FF; color: var(--grape); }
        .ll-sitter .ll-section-title em { color: var(--grape); }
        .ll-sitter-grid {
          display: grid; grid-template-columns: 1fr 1fr;
          gap: 56px; align-items: center; margin-top: 56px;
        }
        .ll-features { display: flex; flex-direction: column; gap: 16px; }
        .ll-feature { display: flex; gap: 16px; align-items: flex-start; background: #fff; padding: 18px; border-radius: 22px; box-shadow: 0 6px 20px rgba(139,108,246,.08); }
        .ll-feature-title { font-family: 'Fredoka', sans-serif; font-size: 18px; font-weight: 600; color: var(--bark); margin-bottom: 4px; }
        .ll-feature-desc { font-size: 14.5px; line-height: 1.6; color: var(--muted); }
        .ll-shot { width: 100%; border-radius: 24px; border: 8px solid #fff; box-shadow: 0 24px 60px rgba(43,45,107,.16); display: block; }

        /* Pricing */
        .ll-pricing { margin-top: 26px; background: #fff; border-radius: 26px; padding: 24px; box-shadow: 0 10px 30px rgba(139,108,246,.12); }
        .ll-pricing-label { font-size: 13px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--grape); margin-bottom: 18px; }
        .ll-plans { display: flex; gap: 12px; margin-bottom: 18px; }
        .ll-plan { flex: 1; padding: 18px 12px 14px; border-radius: 18px; text-align: center; border: 2px solid #ECE8F8; position: relative; }
        .ll-plan.free { border-color: var(--mint); background: #F0FBF7; }
        .ll-plan-name { font-size: 13px; font-weight: 800; color: var(--muted); text-transform: uppercase; letter-spacing: .05em; margin-bottom: 4px; }
        .ll-plan-price { font-family: 'Fredoka', sans-serif; font-size: 32px; font-weight: 600; color: var(--bark); line-height: 1.1; }
        .ll-plan-price span { font-size: 15px; font-weight: 500; color: var(--muted); }
        .ll-plan-note { font-size: 12.5px; color: var(--muted); margin-top: 6px; line-height: 1.4; }
        .ll-plan-tag { position: absolute; top: -11px; left: 50%; transform: translateX(-50%); background: var(--mint); color: #fff; font-size: 11px; font-weight: 800; padding: 3px 10px; border-radius: 100px; white-space: nowrap; }
        .ll-pricing-note { font-size: 13px; color: var(--muted); text-align: center; margin-top: 12px; }

        /* DAYCARE SECTION */
        .ll-daycare { background: #E8F8F1; }
        .ll-daycare .ll-section-label { background: #C9F0E0; color: #158A68; }
        .ll-daycare .ll-section-title em { color: #158A68; }
        .ll-daycare .ll-feature { box-shadow: 0 6px 20px rgba(47,199,155,.10); }
        .ll-daycare-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-top: 48px; }
        .ll-daycare-cta { display: flex; gap: 14px; flex-wrap: wrap; align-items: center; margin-top: 32px; }
        .ll-daycare-cta span { font-size: 14px; color: var(--muted); }

        /* PRICING SECTION */
        .ll-watch { background: var(--cream); text-align: center; padding-bottom: 30px; }
        .ll-watch .ll-section-desc { margin: 0 auto 28px; }
        .ll-video { position: relative; max-width: 960px; margin: 0 auto; border-radius: 24px; overflow: hidden; background: #FDE9DF; box-shadow: 0 24px 60px rgba(43,45,107,.18); }
        .ll-video.tall { max-width: 340px; }
        .ll-video video { display: block; width: 100%; height: auto; }
        .ll-video-play { position: absolute; inset: 0; width: 100%; border: none; cursor: pointer; background: rgba(43,45,107,.12); display: flex; align-items: center; justify-content: center; }
        .ll-video-play svg { box-sizing: content-box; padding: 24px; border-radius: 50%; background: var(--terracotta, #E8553F); box-shadow: 0 10px 30px rgba(43,45,107,.35); transition: transform .2s ease; }
        .ll-video-play:hover svg { transform: scale(1.07); }
        .ll-video-play:focus-visible { outline: 4px solid #2B2D6B; outline-offset: -6px; }
        .ll-watch-links { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 20px; margin-top: 24px; font-size: 15px; color: var(--muted); }
        .ll-watch-links a { color: var(--bark); font-weight: 800; }
        .ll-price { background: var(--cream); }
        .ll-price-toggle { display: inline-flex; padding: 5px; border-radius: 100px; background: #fff; box-shadow: 0 6px 20px rgba(43,45,107,.08); margin: 28px 0 30px; }
        .ll-price-toggle button { border: none; cursor: pointer; padding: 10px 22px; border-radius: 100px; font-family: 'Fredoka', sans-serif; font-size: 16px; font-weight: 600; background: transparent; color: var(--muted); }
        .ll-price-toggle button.on { background: var(--bark); color: #fff; }
        .ll-price .ll-pricing { max-width: 880px; margin: 0 auto; }
        .ll-plans.wide { flex-wrap: wrap; }
        .ll-plans.wide .ll-plan { min-width: 150px; }
        .ll-price-perks { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px 22px; margin-top: 18px; font-size: 14px; color: var(--muted); }
        .ll-how-sub { font-family: 'Fredoka', sans-serif; font-size: 20px; font-weight: 600; color: var(--bark); text-align: center; margin: 44px 0 0; }

        /* FAMILY SECTION */
        .ll-family { background: var(--cream-dark); }
        .ll-family .ll-section-label { background: #DDF0FD; color: #1C7DBF; }
        .ll-family .ll-section-title em { color: #1C7DBF; }
        .ll-family-grid {
          display: grid; grid-template-columns: 1fr 1fr;
          gap: 56px; align-items: center; margin-top: 56px;
        }
        .ll-family-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
        .ll-family-card {
          background: #fff; border-radius: 24px; padding: 24px;
          box-shadow: 0 6px 20px rgba(43,45,107,.06); transition: transform .25s, box-shadow .25s;
        }
        .ll-family-card:hover { transform: translateY(-4px) rotate(-.5deg); box-shadow: 0 14px 36px rgba(43,45,107,.1); }
        .ll-family-card:nth-child(1) { background: linear-gradient(135deg, var(--sky), #3A8FE0); color: #fff; }
        .ll-family-card-icon { width: 48px; height: 48px; border-radius: 16px; display: flex; align-items: center; justify-content: center; font-size: 24px; margin-bottom: 14px; }
        .ll-family-card:nth-child(1) .ll-family-card-icon { background: rgba(255,255,255,.25); }
        .ll-family-card:nth-child(2) .ll-family-card-icon { background: #DDF7EE; }
        .ll-family-card:nth-child(3) .ll-family-card-icon { background: #FFF1CC; }
        .ll-family-card:nth-child(4) .ll-family-card-icon { background: #FFE4DE; }
        .ll-family-card-title { font-family: 'Fredoka', sans-serif; font-size: 18px; font-weight: 600; color: var(--bark); margin-bottom: 6px; }
        .ll-family-card-desc { font-size: 14px; line-height: 1.6; color: var(--muted); }
        .ll-family-card:nth-child(1) .ll-family-card-title { color: #fff; }
        .ll-family-card:nth-child(1) .ll-family-card-desc { color: rgba(255,255,255,.9); }
        .ll-step-row { display: flex; gap: 16px; margin-bottom: 20px; align-items: flex-start; }
        .ll-step-dot { font-family: 'Fredoka', sans-serif; width: 40px; height: 40px; flex-shrink: 0; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 600; color: #fff; font-size: 17px; }

        /* HOW IT WORKS */
        .ll-how { background: var(--cream); }
        .ll-how-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 28px; margin-top: 56px; }
        .ll-step { position: relative; padding: 30px; background: #fff; border-radius: 28px; box-shadow: 0 8px 26px rgba(43,45,107,.07); border-top: 6px solid var(--sage); }
        .ll-step:nth-child(2) { border-top-color: var(--sky); }
        .ll-step:nth-child(3) { border-top-color: var(--mint); }
        .ll-step-num { font-family: 'Fredoka', sans-serif; font-size: 56px; font-weight: 600; color: #F1EEF9; line-height: 1; position: absolute; top: 16px; right: 22px; }
        .ll-step-icon { font-size: 30px; margin-bottom: 14px; position: relative; }
        .ll-step-title { font-family: 'Fredoka', sans-serif; font-size: 20px; font-weight: 600; color: var(--bark); margin-bottom: 8px; position: relative; }
        .ll-step-desc { font-size: 15px; line-height: 1.6; color: var(--muted); position: relative; }

        /* CTA BAND */
        .ll-cta-band {
          background: linear-gradient(135deg, var(--sage) 0%, #FF8E5E 100%); padding: 84px 48px; text-align: center;
          position: relative; overflow: hidden;
        }
        .ll-cta-band::before, .ll-cta-band::after { content: ''; position: absolute; border-radius: 50%; pointer-events: none; }
        .ll-cta-band::before { width: 260px; height: 260px; background: rgba(255,194,60,.35); top: -90px; left: -60px; }
        .ll-cta-band::after { width: 200px; height: 200px; background: rgba(255,255,255,.14); bottom: -80px; right: 6%; }
        .ll-cta-band > * { position: relative; }
        .ll-cta-band-title { font-family: 'Fredoka', sans-serif; font-size: clamp(30px, 4vw, 50px); font-weight: 600; color: #fff; margin-bottom: 14px; }
        .ll-cta-band-desc { font-size: 17px; color: rgba(255,255,255,.92); margin-bottom: 34px; }
        .ll-cta-band-actions { display: flex; gap: 14px; justify-content: center; flex-wrap: wrap; }
        .ll-btn-white { font-family: 'Fredoka', sans-serif; background: #fff; color: var(--sage); padding: 15px 30px; border-radius: 100px; font-size: 17px; font-weight: 500; border: none; cursor: pointer; transition: all .2s; box-shadow: 0 5px 0 rgba(0,0,0,.12); }
        .ll-btn-white:hover { transform: translateY(-2px); }
        .ll-btn-outline-white { font-family: 'Fredoka', sans-serif; background: transparent; color: #fff; padding: 15px 30px; border-radius: 100px; font-size: 17px; font-weight: 500; border: 2px solid rgba(255,255,255,.75); cursor: pointer; transition: all .2s; }
        .ll-btn-outline-white:hover { border-color: #fff; background: rgba(255,255,255,.12); }

        /* FOOTER */
        .ll-footer {
          background: var(--bark); color: rgba(255,255,255,.6);
          padding: 44px 48px; display: flex; align-items: center; justify-content: space-between;
          flex-wrap: wrap; gap: 20px;
        }
        .ll-footer .ll-nav-logo { color: #fff; font-size: 22px; }
        .ll-footer-brand .ll-nav-sub { color: rgba(255,255,255,.45); }
        .ll-footer-links { display: flex; gap: 24px; }
        .ll-footer-links a { font-size: 14px; font-weight: 700; color: rgba(255,255,255,.7); text-decoration: none; cursor: pointer; transition: color .2s; }
        .ll-footer-links a:hover { color: var(--gold); }
        .ll-footer-copy { font-size: 12px; color: rgba(255,255,255,.45); display: flex; flex-direction: column; gap: 8px; }
        .ll-footer-company { display: inline-flex; align-items: center; gap: 8px; color: rgba(255,255,255,.7); font-weight: 700; text-decoration: none; transition: color .2s; }
        .ll-footer-company:hover { color: #fff; }
        .ll-footer-company img { display: block; }

        @media (max-width: 900px) {
          .ll-hero { grid-template-columns: 1fr; padding: 96px 20px 56px; min-height: auto; gap: 40px; }
          .ll-floating-stat { display: none; }
          .ll-shape.s1, .ll-shape.s3, .ll-shape.s5 { display: none; }
          .ll-section { padding: 64px 20px; }
          .ll-nav, .ll-nav.scrolled { padding: 14px 20px; }
          .ll-nav-links { display: none; }
          .ll-nav-signin { display: inline-block; white-space: nowrap; font-size: 14px; }
          .ll-nav-right { gap: 10px; }
          .ll-nav-cta { white-space: nowrap; padding: 9px 16px; font-size: 15px; }
          .ll-nav-sub { display: none; }
          .ll-nav-lang { display: none; }
          .ll-hero-lang { display: flex !important; }
          .ll-sitter-grid, .ll-family-grid, .ll-how-grid, .ll-gps-grid { grid-template-columns: 1fr; gap: 36px; }
          .ll-family-cards { grid-template-columns: 1fr; }
          .ll-daycare-grid { grid-template-columns: 1fr; }
          .ll-plans.wide .ll-plan { min-width: calc(50% - 6px); }
          .ll-footer { flex-direction: column; padding: 32px 20px; text-align: center; }
          .ll-footer-links { flex-wrap: wrap; justify-content: center; }
          .ll-footer-copy { align-items: center; }
          .ll-cta-band { padding: 64px 20px; }
          .ll-hero-title em { white-space: normal; }
          .ll-hero-frame { transform: none; }
        }
`;
