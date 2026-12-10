/* ==========================================================================
   Ikigai Café — Holiday Edition Vanilla JavaScript
   1. Dismissible holiday announcement bar
   2. Mobile navigation toggle
   3. Smooth scrolling for anchor links
   4. Active nav link highlight while scrolling
   5. Gentle fade-in animation for menu cards (IntersectionObserver)
   6. Contact form handling (no reload, friendly holiday message)
   7. Lightweight falling-snow canvas (respects prefers-reduced-motion)
   8. Promo feature flag: show the MERRYIKIGAI discount only when it's switched on
   ========================================================================== */

/* ==================== 8. PROMO FEATURE FLAG ==================== */
// Asks /api/flags (Azure Function → Azure App Configuration) whether the
// MERRYIKIGAI discount is live. Anything other than a clear "true" keeps it hidden.
const applyPromoFlag = async () => {
  const root = document.documentElement;
  let promoOn = false;
  try {
    const res = await fetch("/api/flags", { cache: "no-store" });
    if (res.ok) {
      const flags = await res.json();
      promoOn = flags.merryIkigaiPromo === true;
    }
  } catch (err) {
    // Network or API problem: stay on the safe default (promo hidden).
  }
  root.dataset.promo = promoOn ? "on" : "off";
  root.dataset.promoChecked = "true"; // lets automated tests know the flag has been applied
};
applyPromoFlag();

document.addEventListener("DOMContentLoaded", () => {
  /* ==================== 1. DISMISSIBLE ANNOUNCEMENT BAR ==================== */
  const announcementBar = document.getElementById("holiday-announcement");
  const dismissBtn = document.getElementById("dismiss-announcement");

  if (announcementBar && dismissBtn) {
    dismissBtn.addEventListener("click", () => {
      announcementBar.classList.add("is-dismissed");
    });
  }

  /* ==================== 2. MOBILE NAV TOGGLE ==================== */
  const navToggle = document.querySelector(".nav-toggle");
  const siteNav = document.querySelector(".site-nav");
  const navLinks = Array.from(document.querySelectorAll(".nav-link"));

  const closeMobileMenu = () => {
    if (!navToggle || !siteNav) return;
    siteNav.classList.remove("is-open");
    navToggle.setAttribute("aria-expanded", "false");
  };

  if (navToggle && siteNav) {
    navToggle.addEventListener("click", () => {
      const isOpen = siteNav.classList.toggle("is-open");
      navToggle.setAttribute("aria-expanded", String(isOpen));
    });
  }

  /* ==================== 3. SMOOTH SCROLLING ==================== */
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const prefersReducedMotion = () => motionQuery.matches;
  const anchorLinks = document.querySelectorAll('a[href^="#"]');

  anchorLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      const targetId = link.getAttribute("href");
      if (!targetId || targetId === "#") return;

      const targetEl = document.querySelector(targetId);
      if (!targetEl) return;

      event.preventDefault();
      closeMobileMenu();

      targetEl.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "start",
      });
    });
  });

  /* ==================== 4. ACTIVE NAV LINK ON SCROLL ==================== */
  const sections = navLinks
    .map((link) => {
      const id = link.getAttribute("href");
      return id ? document.querySelector(id) : null;
    })
    .filter(Boolean);

  const setActiveNav = (activeId) => {
    navLinks.forEach((link) => {
      const isMatch = link.getAttribute("href") === `#${activeId}`;
      link.classList.toggle("is-active", isMatch);
      if (isMatch) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  };

  const updateActiveSection = () => {
    if (sections.length === 0) return;

    const header = document.querySelector(".site-header");
    const headerOffset = (header ? header.offsetHeight : 70) + 32;
    const scrollPos = window.scrollY + headerOffset;

    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
      setActiveNav(sections[sections.length - 1].id);
      return;
    }

    let currentSection = sections[0];
    for (const section of sections) {
      if (section.offsetTop <= scrollPos) {
        currentSection = section;
      }
    }

    setActiveNav(currentSection.id);
  };

  let scrollTicking = false;
  window.addEventListener(
    "scroll",
    () => {
      if (!scrollTicking) {
        window.requestAnimationFrame(() => {
          updateActiveSection();
          scrollTicking = false;
        });
        scrollTicking = true;
      }
    },
    { passive: true }
  );

  updateActiveSection();

  /* ==================== 5. MENU CARD FADE-IN ==================== */
  const menuCards = Array.from(document.querySelectorAll(".reveal-card"));

  if (menuCards.length > 0) {
    if (prefersReducedMotion() || !("IntersectionObserver" in window)) {
      menuCards.forEach((card) => card.classList.add("is-visible"));
    } else {
      menuCards.forEach((card) => card.classList.add("is-hidden"));

      const cardObserver = new IntersectionObserver(
        (entries, observer) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.remove("is-hidden");
              entry.target.classList.add("is-visible");
              observer.unobserve(entry.target);
            }
          });
        },
        {
          threshold: 0.14,
          rootMargin: "0px 0px -24px 0px",
        }
      );

      menuCards.forEach((card, index) => {
        card.style.transitionDelay = `${(index % 4) * 65}ms`;
        cardObserver.observe(card);
      });
    }
  }

  /* ==================== 6. CONTACT FORM HANDLING ==================== */
  const contactForm = document.getElementById("contact-form");
  const formStatus = document.getElementById("form-status");

  if (contactForm && formStatus) {
    contactForm.addEventListener("submit", (event) => {
      event.preventDefault();

      const nameInput = document.getElementById("contact-name");
      const emailInput = document.getElementById("contact-email");
      const messageInput = document.getElementById("contact-message");

      const nameValue = nameInput ? nameInput.value.trim() : "";
      const emailValue = emailInput ? emailInput.value.trim() : "";
      const messageValue = messageInput ? messageInput.value.trim() : "";
      const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue);

      formStatus.classList.remove("is-error", "is-success");

      if (!nameValue || !emailValid || !messageValue) {
        formStatus.textContent = "Please fill in your name, a valid email, and a message.";
        formStatus.classList.add("is-error");
        return;
      }

      formStatus.textContent = "Thanks! Happy holidays from all of us 🎅";
      formStatus.classList.add("is-success");
      contactForm.reset();
    });
  }

  /* ==================== 7. GENTLE FALLING SNOW CANVAS ==================== */
  const snowCanvas = document.getElementById("snow-canvas");
  if (snowCanvas && snowCanvas.getContext) {
    const ctx = snowCanvas.getContext("2d");
    let snowAnimationId = null;
    let flakes = [];

    const createFlakes = (width, height) => {
      const count = Math.min(48, Math.max(22, Math.floor(width / 32)));
      return Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        radius: 1.6 + Math.random() * 2.6,
        speedY: 0.45 + Math.random() * 0.75,
        speedX: (Math.random() - 0.5) * 0.45,
        opacity: 0.35 + Math.random() * 0.45,
      }));
    };

    const resizeCanvas = () => {
      snowCanvas.width = window.innerWidth;
      snowCanvas.height = window.innerHeight;
      flakes = createFlakes(snowCanvas.width, snowCanvas.height);
    };

    const stopSnow = () => {
      if (snowAnimationId !== null) {
        window.cancelAnimationFrame(snowAnimationId);
        snowAnimationId = null;
      }
      if (ctx) {
        ctx.clearRect(0, 0, snowCanvas.width, snowCanvas.height);
      }
    };

    const renderSnow = () => {
      if (prefersReducedMotion() || document.hidden) {
        snowAnimationId = null;
        return;
      }

      const { width, height } = snowCanvas;
      ctx.clearRect(0, 0, width, height);

      for (const flake of flakes) {
        flake.y += flake.speedY;
        flake.x += flake.speedX + Math.sin(flake.y * 0.015) * 0.2;

        if (flake.y > height + flake.radius) {
          flake.y = -flake.radius;
          flake.x = Math.random() * width;
        }
        if (flake.x > width + flake.radius) {
          flake.x = -flake.radius;
        } else if (flake.x < -flake.radius) {
          flake.x = width + flake.radius;
        }

        ctx.beginPath();
        ctx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 250, 240, ${flake.opacity})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(212, 164, 65, ${flake.opacity * 0.35})`;
        ctx.lineWidth = 0.6;
        ctx.stroke();
      }

      snowAnimationId = window.requestAnimationFrame(renderSnow);
    };

    const startSnow = () => {
      if (prefersReducedMotion() || document.hidden || snowAnimationId !== null) return;
      if (flakes.length === 0) resizeCanvas();
      snowAnimationId = window.requestAnimationFrame(renderSnow);
    };

    resizeCanvas();
    if (!prefersReducedMotion()) {
      startSnow();
    }

    window.addEventListener("resize", () => {
      if (!prefersReducedMotion()) {
        resizeCanvas();
      }
    });

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        if (snowAnimationId !== null) {
          window.cancelAnimationFrame(snowAnimationId);
          snowAnimationId = null;
        }
      } else {
        startSnow();
      }
    });

    motionQuery.addEventListener("change", (event) => {
      if (event.matches) {
        stopSnow();
      } else {
        resizeCanvas();
        startSnow();
      }
    });
  }
});
