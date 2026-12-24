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
document.addEventListener("keydown",event => {
  const menu = document.querySelector(".menu[open]");
  if (event.key === "Escape" && menu) {
    menu.open=false;
    menu.querySelector("summary").focus();
  }
});
