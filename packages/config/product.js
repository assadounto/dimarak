// Old bookmarks and GitHub callbacks used hash routes on the root dashboard.
const publicSections = new Set(["#features", "#questions", "#preview", "#top"]);
if (location.pathname === "/" && location.hash && !publicSections.has(location.hash)) {
  location.replace("/dashboard" + location.search + location.hash);
} else {
  const steps = Array.from(document.querySelectorAll(".track button"));
  function select(index) {
    document.querySelectorAll(".tour-step").forEach((item,i)=>item.setAttribute("aria-pressed",String(i===index)));
    document.getElementById("status").textContent = steps[index].dataset.status;
    steps.forEach((button, i) => {
      document.getElementById("view-" + i).setAttribute("aria-hidden", String(i !== index));
      button.setAttribute("aria-pressed", String(i === index));
      document.getElementById("step-" + i).hidden = i !== index;
    });
  }
  if (document.querySelector(".tour")) select(0);
  steps.forEach((button, i) => button.addEventListener("click", () => select(i)));
  document.querySelectorAll("#try, [data-step]").forEach(link => link.addEventListener("click", event => {
    event.preventDefault();
    const index = Number(link.dataset.step || 0);
    select(index);
    steps[index].focus({ preventScroll: true });
    document.getElementById("preview").scrollIntoView({ block: "center" });
  }));
}
document.querySelectorAll(".copy-code").forEach(button => {
  button.addEventListener("click",async () => {
    try {
      await navigator.clipboard.writeText(button.nextElementSibling.textContent);
      button.textContent = "Copied";
    } catch {
      button.textContent = "Select and copy the example below";
    }
  });
});
const menu = document.querySelector(".menu");
const toggle = menu.querySelector("summary");
function closeMenu() {
  menu.open = false;
}
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && menu.open) {
    closeMenu();
    toggle.focus();
  }
});
document.addEventListener("click", event => {
  if (!menu.contains(event.target) || event.target.closest("a")) closeMenu();
});
document.addEventListener("focusin", event => {
  if (menu.open && !menu.contains(event.target)) closeMenu();
});
matchMedia("(max-width: 1120px)").addEventListener("change", closeMenu);
window.addEventListener("pageshow", closeMenu);
