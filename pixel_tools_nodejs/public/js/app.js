function humanSize(bytes) {
  if (!bytes) return "";
  const units = ["B", "KB", "MB"];
  let i = 0;
  while (bytes > 1024 && i < units.length - 1) {
    bytes /= 1024;
    i++;
  }
  return `${bytes.toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

document.querySelectorAll(".tool-form").forEach((form) => {
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const resultBox = document.getElementById("resultBox");
    const btn = form.querySelector("button");
    const oldText = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Processing...";
    resultBox.innerHTML = "<h3>Processing your image...</h3><p>Please wait a moment.</p>";

    try {
      const fd = new FormData(form);
      const res = await fetch(form.dataset.endpoint, {
        method: "POST",
        body: fd
      });
      const data = await res.json();

      if (!res.ok || data.error) {
        throw new Error(data.error || "Tool failed.");
      }

      resultBox.innerHTML = `
        <h3>Done ✅</h3>
        <p>${data.savedPercent !== undefined ? `Saved: <strong>${data.savedPercent}%</strong><br>` : ""}
        Output size: <strong>${humanSize(data.outputSize)}</strong></p>
        <img src="${data.downloadUrl}" alt="Processed image preview">
        <a class="btn" href="${data.downloadUrl}" download>Download Image</a>
      `;
    } catch (err) {
      resultBox.innerHTML = `<h3>Error</h3><p>${err.message}</p>`;
    } finally {
      btn.disabled = false;
      btn.textContent = oldText;
    }
  });
});
