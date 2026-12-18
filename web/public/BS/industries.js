const industriesContactForm = document.querySelector("[data-industries-contact-form]");

industriesContactForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!industriesContactForm.reportValidity()) return;

  const status = industriesContactForm.querySelector(".industries-form-status");
  status.hidden = false;
  status.textContent = "Thanks,your request is ready for the BuySupply sourcing team. A specialist will follow up using the contact information provided.";
  industriesContactForm.reset();
  status.focus();
});

window.addEventListener("DOMContentLoaded", () => {
  if (window.lucide) window.lucide.createIcons();
});
