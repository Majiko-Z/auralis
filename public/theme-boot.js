(() => {
  try {
    const saved = window.localStorage.getItem("auralis.theme");
    const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = saved === "light" || saved === "dark" ? saved : systemDark ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.themeSource = saved || "system";
  } catch {
    document.documentElement.dataset.theme = "dark";
    document.documentElement.dataset.themeSource = "system";
  }
})();
