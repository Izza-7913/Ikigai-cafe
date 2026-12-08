/* ==========================================================================
   Ikigai Café — Vanilla JavaScript
   1. Mobile navigation toggle
   2. Smooth scrolling for anchor links
   3. Active nav link highlight while scrolling
   4. Gentle fade-in animation for menu cards (IntersectionObserver)
   5. Contact form handling (no reload, friendly confirmation message)
   ========================================================================== */

document.addEventListener("DOMContentLoaded", () => {
  /* ==================== 1. MOBILE NAV TOGGLE ==================== */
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

  /* ==================== 2. SMOOTH SCROLLING ==================== */
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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
        behavior: prefersReducedMotion ? "auto" : "smooth",
        block: "start",
      });
    });
  });

  /* ==================== 3. ACTIVE NAV LINK ON SCROLL ==================== */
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

    // If scrolled to the very bottom, highlight the last section (Visit Us)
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

  /* ==================== 4. MENU CARD FADE-IN ==================== */
  const menuCards = Array.from(document.querySelectorAll(".reveal-card"));

  if (menuCards.length > 0) {
    if (prefersReducedMotion || !("IntersectionObserver" in window)) {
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
        card.style.transitionDelay = `${(index % 3) * 70}ms`;
        cardObserver.observe(card);
      });
    }
  }

  /* ==================== 5. CONTACT FORM HANDLING ==================== */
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

      formStatus.textContent = "Thanks! We'll get back to you 💕";
      formStatus.classList.add("is-success");
      contactForm.reset();
    });
  }
});
