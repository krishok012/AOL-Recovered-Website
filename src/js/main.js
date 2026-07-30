/**
 * main.js — Shared utilities
 * Art of Living Submission Portal
 * Developed by A.N.M. Adib Hasan — LOOPLN
 */

'use strict';

/* ── Footer year ── */
const yearEl = document.getElementById('footerYear');
if (yearEl) yearEl.textContent = new Date().getFullYear();

/* ── Nav scroll shadow ── */
const mainNav = document.getElementById('mainNav');
if (mainNav) {
  window.addEventListener('scroll', () => {
    mainNav.classList.toggle('scrolled', window.scrollY > 10);
  }, { passive: true });
}

/* ── Scroll reveal animation ── */
const revealElements = document.querySelectorAll('.reveal');
if (revealElements.length) {
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });

  revealElements.forEach(el => revealObserver.observe(el));
}

/* ── Homepage "How It Works" grid styles (injected via JS to keep HTML clean) ── */
(function injectHowGridStyles() {
  if (!document.querySelector('.how-grid')) return;
  const style = document.createElement('style');
  style.textContent = `
    .how-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 24px;
    }
    .how-card {
      background: var(--white);
      border: 1px solid var(--border);
      border-radius: var(--radius-xl);
      padding: 36px 28px;
      box-shadow: var(--shadow-card);
      position: relative;
      overflow: hidden;
      transition: transform var(--transition), box-shadow var(--transition);
    }
    .how-card:hover {
      transform: translateY(-4px);
      box-shadow: var(--shadow-md);
    }
    .how-num {
      font-family: var(--font-display);
      font-size: 52px;
      font-weight: 700;
      color: rgba(52,71,170,0.07);
      line-height: 1;
      position: absolute;
      top: 20px;
      right: 20px;
    }
    .how-icon {
      width: 54px;
      height: 54px;
      background: rgba(52,71,170,0.08);
      border-radius: var(--radius-md);
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--primary);
      margin-bottom: 20px;
    }
    .how-title {
      font-size: 18px;
      font-weight: 700;
      color: var(--text-heading);
      letter-spacing: -0.01em;
      margin-bottom: 10px;
    }
    .how-desc {
      font-size: 14.5px;
      color: var(--text-muted);
      line-height: 1.65;
    }
    .section-heading {
      font-family: var(--font-display);
      font-size: clamp(26px, 4vw, 38px);
      font-weight: 700;
      color: var(--text-heading);
      letter-spacing: -0.02em;
      line-height: 1.2;
    }
    .submit-tag {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: rgba(52,71,170,0.08);
      border: 1px solid rgba(52,71,170,0.15);
      color: var(--primary);
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      padding: 5px 14px;
      border-radius: 999px;
    }
    @media (max-width: 768px) {
      .how-grid { grid-template-columns: 1fr; gap: 16px; }
    }
    @media (min-width: 769px) and (max-width: 900px) {
      .how-grid { grid-template-columns: repeat(2, 1fr); }
    }
  `;
  document.head.appendChild(style);
})();
