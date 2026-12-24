// Old bookmarks and GitHub callbacks used hash routes on the root dashboard.
const publicSections = new Set(["#features", "#questions", "#preview", "#top"]);
if (location.hash && !publicSections.has(location.hash)) {
  location.replace("/dashboard" + location.search + location.hash);
} else {
  const steps = Array.from(document.querySelectorAll(".track button"));
  function select(index) {
    document.getElementById("status").textContent = steps[index].dataset.status;
    steps.forEach((button, i) => {
      document.getElementById("view-" + i).setAttribute("aria-hidden", String(i !== index));
      button.setAttribute("aria-pressed", String(i === index));
      document.getElementById("step-" + i).hidden = i !== index;
    });
  }
  steps.forEach((button, i) => button.addEventListener("click", () => select(i)));
  document.querySelectorAll("#try, [data-step]").forEach(link => link.addEventListener("click", event => {
    event.preventDefault();
    const index = Number(link.dataset.step || 0);
    select(index);
    steps[index].focus({ preventScroll: true });
    document.getElementById("preview").scrollIntoView({ block: "center" });
  }));
}
