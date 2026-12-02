document.addEventListener("click", function (event) {
  const button = event.target.closest("button[data-mmm-reveal]");
  if (!button) return;
  const input = document.getElementById(button.dataset.mmmReveal);
  if (!input) return;
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  button.setAttribute("aria-pressed", String(show));
});
