(() => {
  const form = document.querySelector("#ai-contact-form");
  if (!form) return;

  const review = document.querySelector("#ai-contact-review");
  const success = document.querySelector("#ai-contact-success");
  const reviewList = review?.querySelector("[data-contact-review-list]");
  const finalConfirm = review?.querySelector("[data-contact-final-confirm]");
  const submitButton = review?.querySelector("[data-contact-submit]");
  const status = document.querySelector("[data-contact-status]");
  const requestField = form.elements.namedItem("request_details");
  const count = form.querySelector("[data-contact-count]");

  const labelMap = {
    full_name: "Full name",
    company: "Company",
    email: "Work email",
    phone: "Phone",
    industry: "Industry",
    preferred_contact: "Preferred contact",
    request_details: "Request",
  };

  const readPayload = () => {
    const data = new FormData(form);
    return {
      full_name: String(data.get("full_name") || "").trim(),
      company: String(data.get("company") || "").trim(),
      email: String(data.get("email") || "").trim(),
      phone: String(data.get("phone") || "").trim(),
      industry: String(data.get("industry") || "").trim(),
      preferred_contact: String(data.get("preferred_contact") || "email"),
      request_details: String(data.get("request_details") || "").trim(),
      contact_consent: data.get("contact_consent") === "true",
      source: "ai-information-page",
    };
  };

  const getCookie = (name) => document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);

  const fillPayload = (input) => {
    Object.entries(input || {}).forEach(([key, value]) => {
      const control = form.elements.namedItem(key);
      if (!control || value === undefined || value === null) return;
      if (control instanceof HTMLInputElement && control.type === "checkbox") {
        control.checked = value === true;
      } else {
        control.value = String(value);
      }
    });
    if (count && requestField) count.textContent = String(requestField.value.length);
  };

  const validateToolInput = (input) => {
    if (!input || typeof input !== "object" || Array.isArray(input)) return false;
    const requiredText = ["full_name", "company", "email", "request_details"];
    if (requiredText.some((key) => typeof input[key] !== "string" || !input[key].trim())) return false;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) return false;
    if (input.contact_consent !== true) return false;
    return true;
  };

  const buildReview = () => {
    if (!form.reportValidity()) return null;
    const payload = readPayload();
    if (!payload.contact_consent) return null;
    if (reviewList) {
      reviewList.replaceChildren();
      Object.entries(labelMap).forEach(([key, label]) => {
        const row = document.createElement("div");
        const term = document.createElement("dt");
        const description = document.createElement("dd");
        term.textContent = label;
        description.textContent = payload[key] || "Not provided";
        row.append(term, description);
        reviewList.append(row);
      });
    }
    finalConfirm.checked = false;
    submitButton.disabled = true;
    form.hidden = true;
    success.hidden = true;
    review.hidden = false;
    status.textContent = "Review ready. Nothing has been sent yet.";
    review.scrollIntoView({ behavior: "smooth", block: "center" });
    return payload;
  };

  const submitRequest = async () => {
    if (!finalConfirm.checked) return;
    const payload = readPayload();
    submitButton.disabled = true;
    submitButton.setAttribute("aria-busy", "true");
    status.textContent = "Sending your request…";
    try {
      let result;
      if (form.dataset.liveSubmit === "true") {
        const csrfToken = getCookie("csrftoken");
        const response = await fetch(form.dataset.apiEndpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            ...(csrfToken ? { "X-CSRFToken": decodeURIComponent(csrfToken) } : {}),
          },
          credentials: "same-origin",
          body: JSON.stringify(payload),
        });
        if (!response.ok) throw new Error("The request could not be submitted.");
        result = await response.json();
      } else {
        const suffix = `${Date.now()}`.slice(-6);
        result = { request_id: `BS-CONTACT-DEMO-${suffix}`, status: "received" };
      }
      review.hidden = true;
      success.hidden = false;
      success.querySelector("[data-contact-reference]").textContent = result.request_id;
      status.textContent = form.dataset.liveSubmit === "true"
        ? "Request submitted successfully."
        : "Prototype complete. The production Django endpoint will create the live request.";
      success.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (error) {
      submitButton.disabled = false;
      status.textContent = error instanceof Error ? error.message : "The request could not be submitted.";
    } finally {
      submitButton.removeAttribute("aria-busy");
    }
  };

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    buildReview();
  });
  requestField?.addEventListener("input", () => { if (count) count.textContent = String(requestField.value.length); });
  finalConfirm?.addEventListener("change", () => { submitButton.disabled = !finalConfirm.checked; });
  review?.querySelector("[data-contact-edit]")?.addEventListener("click", () => {
    review.hidden = true;
    form.hidden = false;
    status.textContent = "Edit the request, then review it again.";
    form.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  submitButton?.addEventListener("click", submitRequest);
  success?.querySelector("[data-contact-new]")?.addEventListener("click", () => {
    form.reset();
    if (count) count.textContent = "0";
    success.hidden = true;
    form.hidden = false;
    status.textContent = "";
  });

  const registry = document.modelContext;
  if (typeof registry?.registerTool === "function") {
    const lifecycle = new AbortController();
    try {
      Promise.resolve(registry.registerTool({
        name: "prepare_buysupply_contact_request",
        description: "Fill a BuySupply contact request and open a human-visible review step. This tool does not send the request.",
        inputSchema: {
          type: "object",
          properties: {
            full_name: { type: "string", minLength: 1, maxLength: 120 },
            company: { type: "string", minLength: 1, maxLength: 160 },
            email: { type: "string", format: "email", maxLength: 254 },
            phone: { type: "string", maxLength: 40 },
            industry: { type: "string", maxLength: 120 },
            preferred_contact: { type: "string", enum: ["email", "phone", "either"] },
            request_details: { type: "string", minLength: 1, maxLength: 3000 },
            contact_consent: { type: "boolean", const: true },
          },
          required: ["full_name", "company", "email", "request_details", "contact_consent"],
          additionalProperties: false,
        },
        execute(input) {
          if (!validateToolInput(input)) {
            return { status: "validation_required", message: "Provide valid required fields and explicit contact consent." };
          }
          fillPayload(input);
          const payload = buildReview();
          if (!payload) return { status: "validation_required", message: "Complete the required fields and contact consent." };
          return { status: "review_required", message: "The request is prepared. The user must review and approve it before sending.", request: payload };
        },
      }, { signal: lifecycle.signal })).catch(() => {});
      window.addEventListener("pagehide", () => lifecycle.abort(), { once: true });
    } catch (_) {
      // The standard form remains available when WebMCP registration is unsupported.
    }
  }
})();
