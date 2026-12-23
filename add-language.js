(() => {
  const dialog = document.getElementById("add-dialog");
  const search = document.getElementById("search");

  document.getElementById("add-open").addEventListener("click", () => {
    search.value = "";
    search.dispatchEvent(new Event("input"));
    dialog.showModal();
    search.focus();
  });
  document.getElementById("add-close").addEventListener("click", () => dialog.close());
  // A click on the dimmed area outside the popup closes it.
  dialog.addEventListener("mousedown", (event) => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    const outside = event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
    if (outside) dialog.close();
  });
})();
