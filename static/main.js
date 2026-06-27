(function () {
  document.documentElement.classList.add("js");

  const revealItems = document.querySelectorAll("[data-reveal]");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  document.querySelectorAll(".mini-records, .record-list, .note-stack, .list").forEach((list) => {
    list.querySelectorAll(":scope > [data-reveal]").forEach((item, index) => {
      item.style.setProperty("--reveal-delay", `${index * 50}ms`);
    });
  });

  if (reduceMotion || !("IntersectionObserver" in window)) {
    revealItems.forEach((item) => item.classList.add("is-visible"));
  } else {
    const revealObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) {
            return;
          }

          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      {
        rootMargin: "0px 0px -8% 0px",
        threshold: 0.12,
      },
    );

    revealItems.forEach((item) => revealObserver.observe(item));
  }

  document.querySelectorAll("[data-soft-image] img").forEach((image) => {
    image.addEventListener("error", () => {
      const wrapper = image.closest("[data-soft-image]");
      if (wrapper) {
        wrapper.classList.add("image-missing");
      }
    });
  });

  document.querySelectorAll('a[href^="/"]').forEach((link) => {
    link.addEventListener("click", (event) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }

      const nextURL = new URL(link.href);
      if (nextURL.origin !== window.location.origin || nextURL.href === window.location.href) {
        return;
      }

      event.preventDefault();
      document.body.classList.add("is-leaving");
      window.setTimeout(() => {
        window.location.href = nextURL.href;
      }, 170);
    });
  });

  const filters = document.querySelectorAll("[data-type]");
  const cards = document.querySelectorAll("[data-note-type]");

  if (!filters.length || !cards.length) {
    return;
  }

  function applyFilter(type) {
    cards.forEach((card) => {
      const visible = type === "all" || card.dataset.noteType === type;
      if (visible) {
        card.hidden = false;
        requestAnimationFrame(() => {
          card.classList.remove("is-hiding");
        });
      } else {
        if (card.hidden) {
          return;
        }

        card.classList.add("is-hiding");

        const hideAfterTransition = (event) => {
          if (event.propertyName !== "opacity") {
            return;
          }
          card.removeEventListener("transitionend", hideAfterTransition);
          if (card.classList.contains("is-hiding")) {
            card.hidden = true;
          }
        };

        card.addEventListener("transitionend", hideAfterTransition);
        window.setTimeout(() => {
          card.removeEventListener("transitionend", hideAfterTransition);
          if (card.classList.contains("is-hiding")) {
            card.hidden = true;
          }
        }, 560);
      }
    });

    filters.forEach((button) => {
      button.classList.toggle("is-active", button.dataset.type === type);
    });

    const url = new URL(window.location.href);
    if (type === "all") {
      url.searchParams.delete("type");
    } else {
      url.searchParams.set("type", type);
    }
    window.history.replaceState({}, "", url);
  }

  filters.forEach((button) => {
    button.addEventListener("click", () => applyFilter(button.dataset.type));
  });

  const initial = new URLSearchParams(window.location.search).get("type") || "all";
  applyFilter(initial);
})();
