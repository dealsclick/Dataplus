(() => {
  const root = document.querySelector("[data-v3-checkout]");
  const confirmationRoot = document.querySelector("[data-v3-confirmation]");
  const CART_KEY = "buysupply-v3-cart";
  const ACCOUNT_KEY = "buysupply-v3-checkout-account";
  const DRAFT_KEY = "buysupply-v3-checkout-draft";
  const LAST_ORDER_KEY = "buysupply-v3-last-order";
  const TAX_RATE = 0.08875;

  const readJson = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(key) || "null") || fallback; }
    catch { return fallback; }
  };

  const writeJson = (key, value) => localStorage.setItem(key, JSON.stringify(value));
  const money = (value) => (window.BuySupplyV3Catalog?.formatMoney || ((amount) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount)))(value);
  const escapeHtml = (value = "") => String(value).replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character]);
  const iconRefresh = () => window.lucide?.createIcons?.();

  function catalogProduct(id) {
    return window.BuySupplyV3Catalog?.findProduct?.(id) || { id, name: id, brand: "BuySupply", price: 0, image: "logo.svg" };
  }

  function readCart() {
    const stored = readJson(CART_KEY, []);
    return stored.map(({ id, qty }) => ({ ...catalogProduct(id), qty: Math.max(1, Number(qty) || 1) }));
  }

  function seedDemoCart() {
    if (!new URLSearchParams(location.search).has("demo") || readCart().length) return;
    writeJson(CART_KEY, [{ id: "BUS103645TRV", qty: 2 }, { id: "BUSB3224574GEC", qty: 1 }]);
  }

  function taxSelection(form) {
    const purchaser = form.elements.purchaserType?.value;
    const choice = purchaser === "business" ? form.elements.taxChoice?.value : "taxable";
    if (choice === "upload") return { label: "Pending certificate review", message: "Applicable sales tax is included until BuySupply approves the exemption." };
    if (choice === "later") return { label: "Documents required", message: "Applicable sales tax is included until exemption documents are approved." };
    return { label: "Taxable", message: "Applicable sales tax is included." };
  }

  function initCheckout() {
    if (!root) return;
    seedDemoCart();
    const form = root.querySelector("[data-checkout-form]");
    const steps = [...root.querySelectorAll("[data-step]")];
    const progress = [...root.querySelectorAll("[data-progress]")];
    const nextButton = root.querySelector("[data-next]");
    const backButton = root.querySelector("[data-back]");
    const placeButton = root.querySelector("[data-place-order]");
    const alert = root.querySelector("[data-form-alert]");
    const businessPanel = root.querySelector("[data-business-panel]");
    const certificatePanel = root.querySelector("[data-certificate-panel]");
    const billingPanel = root.querySelector("[data-billing-panel]");
    const nameRow = root.querySelector("[data-name-row]");
    const accountStatus = root.querySelector("[data-account-status]");
    const calculateShippingButton = root.querySelector("[data-calculate-shipping]");
    const shippingStatus = root.querySelector("[data-shipping-status]");
    const shippingResults = root.querySelector("[data-shipping-results]");
    const shippingRates = root.querySelector("[data-shipping-rates]");
    const shippingMeta = root.querySelector("[data-shipping-meta]");
    const savedAccount = readJson(ACCOUNT_KEY, null);
    const savedDraft = readJson(DRAFT_KEY, {});
    let currentStep = 1;
    let authMode = new URLSearchParams(location.search).get("mode") === "register" ? "register" : "signin";
    let cart = readCart();
    let shippingQuote = savedDraft.shippingQuote?.selectedRate ? savedDraft.shippingQuote : null;

    const field = (name) => form.elements.namedItem(name);
    const value = (name) => field(name)?.value?.trim?.() || "";

    function showAlert(message) {
      alert.textContent = message;
      alert.hidden = false;
      alert.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    function clearAlert() {
      alert.hidden = true;
      alert.textContent = "";
      form.querySelectorAll('[aria-invalid="true"]').forEach((element) => element.removeAttribute("aria-invalid"));
    }

    function invalidate(name) {
      const element = field(name);
      element?.setAttribute("aria-invalid", "true");
      return false;
    }

    function setAuthMode(mode) {
      authMode = mode;
      root.querySelectorAll("[data-auth-mode]").forEach((button) => button.setAttribute("aria-selected", String(button.dataset.authMode === mode)));
      nameRow.hidden = mode !== "register";
      field("password").autocomplete = mode === "register" ? "new-password" : "current-password";
    }

    function syncConditionalPanels() {
      const isBusiness = field("purchaserType")?.value === "business";
      businessPanel.hidden = !isBusiness;
      certificatePanel.hidden = !isBusiness || field("taxChoice")?.value !== "upload";
      billingPanel.hidden = field("sameAddress")?.checked !== false;
      renderSummary();
    }

    function shippingFingerprint() {
      return JSON.stringify({
        line1: value("shippingStreet"),
        city: value("shippingCity"),
        state: value("shippingState"),
        postalCode: value("shippingZip"),
        residential: Boolean(field("residential")?.checked),
        items: cart.map((item) => ({ sku: item.id, qty: item.qty }))
      });
    }

    function setShippingStatus(message, state = "") {
      shippingStatus.textContent = message;
      if (state) shippingStatus.dataset.state = state;
      else shippingStatus.removeAttribute("data-state");
    }

    function shippingRateLabel(rate) {
      const carrier = rate.provider || "Carrier";
      return `${carrier} ${rate.serviceName || rate.serviceCode || "service"}`.trim();
    }

    function renderShippingRates() {
      const rates = shippingQuote?.rates || [];
      const selectedId = shippingQuote?.selectedRate?.id || "";
      if (!rates.length) {
        shippingResults.hidden = true;
        shippingRates.innerHTML = '<legend>Select a shipping service</legend>';
        shippingMeta.textContent = "";
        renderSummary();
        return;
      }
      shippingRates.innerHTML = `<legend>Select a shipping service</legend>${rates.map((rate) => {
        const details = [];
        if (rate.deliveryDate) details.push(`Estimated delivery ${rate.deliveryDate}`);
        else if (Number.isFinite(rate.transitDays)) details.push(`${rate.transitDays} business day${rate.transitDays === 1 ? "" : "s"}`);
        if (rate.guaranteed) details.push("Guaranteed service");
        return `<label class="v3-rate-card">
          <input type="radio" name="shippingRate" value="${escapeHtml(rate.id)}" ${rate.id === selectedId ? "checked" : ""}>
          <span class="v3-rate-copy"><strong>${escapeHtml(shippingRateLabel(rate))}</strong><small>${escapeHtml(details.join(" | ") || "Carrier estimate")}</small></span>
          <span class="v3-rate-price">${money(rate.amountCents / 100)}</span>
        </label>`;
      }).join("")}`;
      const expiration = shippingQuote.expiresAt ? new Date(shippingQuote.expiresAt) : null;
      shippingMeta.textContent = expiration && !Number.isNaN(expiration.getTime())
        ? `Quote expires ${expiration.toLocaleString()}. Recalculate after expiration or when the address or cart changes.`
        : "Recalculate when the address or cart changes.";
      shippingResults.hidden = false;
      renderSummary();
    }

    function clearShippingQuote(message = "Address or cart details changed. Calculate rates again.") {
      if (!shippingQuote) return;
      shippingQuote = null;
      renderShippingRates();
      setShippingStatus(message);
    }

    async function calculateShippingRates() {
      clearAlert();
      for (const name of ["shippingStreet", "shippingCity", "shippingState", "shippingZip"]) {
        if (!value(name)) { invalidate(name); showAlert("Complete the shipping address before calculating rates."); return; }
      }
      calculateShippingButton.disabled = true;
      setShippingStatus("Contacting enabled carriers...", "loading");
      shippingResults.hidden = true;
      try {
        const response = await fetch("/api/bs/shipping/rates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            to: {
              line1: value("shippingStreet"),
              city: value("shippingCity"),
              state: value("shippingState"),
              postalCode: value("shippingZip"),
              country: "US"
            },
            items: cart.map((item) => ({ sku: item.id, qty: item.qty })),
            residential: Boolean(field("residential")?.checked)
          })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "Shipping rates are unavailable right now.");
        const rates = Array.isArray(payload.rates) ? payload.rates : [];
        if (!rates.length) throw new Error("No eligible shipping rates were returned for this shipment.");
        shippingQuote = {
          quoteId: payload.quoteId || "",
          expiresAt: payload.expiresAt || "",
          estimateOnly: Boolean(payload.estimateOnly),
          eligibleForCheckout: payload.eligibleForCheckout !== false,
          rates,
          selectedRate: rates.length === 1 ? rates[0] : null,
          fingerprint: shippingFingerprint()
        };
        renderShippingRates();
        setShippingStatus(rates.length === 1 ? "One shipping option found and selected." : `${rates.length} shipping options found. Select one to continue.`, "success");
      } catch (error) {
        shippingQuote = null;
        renderShippingRates();
        setShippingStatus(error.message || "Shipping rates are unavailable right now.", "error");
      } finally {
        calculateShippingButton.disabled = false;
      }
    }

    function summaryAmounts() {
      const subtotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
      const shipping = Number(shippingQuote?.selectedRate?.amountCents || 0) / 100;
      const tax = subtotal * TAX_RATE;
      return { subtotal, shipping, tax, total: subtotal + shipping + tax };
    }

    function renderSummary() {
      const itemsRoot = root.querySelector("[data-summary-items]");
      const amounts = summaryAmounts();
      itemsRoot.innerHTML = cart.length ? cart.map((item) => `
        <div class="v3-summary-item">
          <img src="${escapeHtml(item.image || "logo.svg")}" alt="">
          <span><strong>${escapeHtml(item.name)}</strong><small>${item.qty} × ${money(item.price)}</small></span>
          <b>${money(item.price * item.qty)}</b>
        </div>`).join("") : `<div class="v3-summary-empty"><strong>Your cart is empty.</strong><a href="cart.html">Return to cart</a></div>`;
      root.querySelector("[data-summary-subtotal]").textContent = money(amounts.subtotal);
      root.querySelector("[data-summary-shipping]").textContent = shippingQuote?.selectedRate ? money(amounts.shipping) : "Calculate";
      root.querySelector("[data-summary-tax]").textContent = money(amounts.tax);
      root.querySelector("[data-summary-total]").textContent = money(amounts.total);
      const status = taxSelection(form);
      root.querySelector("[data-tax-status]").textContent = `Tax status: ${status.label}`;
      root.querySelector("[data-tax-message]").textContent = status.message;
      const count = cart.reduce((sum, item) => sum + item.qty, 0);
      document.querySelectorAll(".cart-count").forEach((element) => { element.textContent = count; });
      nextButton.disabled = cart.length === 0;
    }

    function validateStep() {
      clearAlert();
      if (currentStep === 1) {
        if (authMode === "register" && !value("fullName")) { invalidate("fullName"); showAlert("Enter your full name to create the account."); return false; }
        if (!value("email") || !field("email").checkValidity()) { invalidate("email"); showAlert("Enter a valid email address."); return false; }
        if (!value("password")) { invalidate("password"); showAlert("Enter a password."); return false; }
        const account = { fullName: value("fullName") || savedAccount?.fullName || "Account customer", email: value("email"), mode: authMode };
        writeJson(ACCOUNT_KEY, account);
        accountStatus.textContent = `Signed in as ${account.email}`;
        return true;
      }

      if (currentStep === 2) {
        const purchaser = field("purchaserType")?.value;
        if (!purchaser) { showAlert("Choose whether this is an individual or business purchase."); return false; }
        if (purchaser === "business") {
          if (!value("company")) { invalidate("company"); showAlert("Enter the legal business or organization name."); return false; }
          if (!value("businessPhone")) { invalidate("businessPhone"); showAlert("Enter a business phone number."); return false; }
          if (field("taxChoice")?.value === "upload") {
            for (const name of ["certificateType", "certificateState", "certificateNumber"]) {
              if (!value(name)) { invalidate(name); showAlert("Complete every certificate field before continuing."); return false; }
            }
            if (!field("certificateFile")?.files?.length) { invalidate("certificateFile"); showAlert("Choose a certificate file to submit for review."); return false; }
          }
        }
        return true;
      }

      if (currentStep === 3) {
        for (const name of ["shippingStreet", "shippingCity", "shippingState", "shippingZip", "deliveryPhone"]) {
          if (!value(name)) { invalidate(name); showAlert("Complete every required shipping field."); return false; }
        }
        if (!field("sameAddress").checked) {
          for (const name of ["billingStreet", "billingCity", "billingState", "billingZip"]) {
            if (!value(name)) { invalidate(name); showAlert("Complete every required billing field."); return false; }
          }
        }
        if (!shippingQuote?.selectedRate || shippingQuote.fingerprint !== shippingFingerprint()) {
          showAlert("Calculate shipping and select a carrier service before continuing.");
          return false;
        }
        if (shippingQuote.eligibleForCheckout === false) {
          showAlert("This shipping estimate is not eligible for checkout. Enter the full address and recalculate.");
          return false;
        }
        if (shippingQuote.expiresAt && new Date(shippingQuote.expiresAt).getTime() <= Date.now()) {
          clearShippingQuote("The shipping quote expired. Calculate rates again.");
          showAlert("The shipping quote expired. Calculate rates again.");
          return false;
        }
      }
      return true;
    }

    function saveDraft() {
      const purchaserType = field("purchaserType")?.value || "";
      const taxChoice = purchaserType === "business" ? field("taxChoice")?.value : "taxable";
      const draft = {
        purchaserType,
        company: value("company"),
        businessPhone: value("businessPhone"),
        ein: value("ein"),
        taxChoice,
        certificateType: value("certificateType"),
        certificateState: value("certificateState"),
        certificateNumber: value("certificateNumber"),
        certificateFileName: field("certificateFile")?.files?.[0]?.name || savedDraft.certificateFileName || "",
        shippingStreet: value("shippingStreet"),
        shippingCity: value("shippingCity"),
        shippingState: value("shippingState"),
        shippingZip: value("shippingZip"),
        deliveryPhone: value("deliveryPhone"),
        sameAddress: field("sameAddress").checked,
        billingStreet: value("billingStreet"),
        billingCity: value("billingCity"),
        billingState: value("billingState"),
        billingZip: value("billingZip"),
        residential: Boolean(field("residential")?.checked),
        shippingQuote,
        payment: field("payment")?.value || "card"
      };
      writeJson(DRAFT_KEY, draft);
      return draft;
    }

    function renderReview() {
      const account = readJson(ACCOUNT_KEY, {});
      const draft = saveDraft();
      const status = taxSelection(form);
      const purchaserLabel = draft.purchaserType === "business" ? `Business or organization: ${draft.company}` : "Individual purchase";
      const billing = draft.sameAddress ? "Same as shipping" : `${draft.billingStreet}, ${draft.billingCity}, ${draft.billingState} ${draft.billingZip}`;
      const selectedShipping = draft.shippingQuote?.selectedRate;
      const shippingLabel = selectedShipping ? `${shippingRateLabel(selectedShipping)} at ${money(selectedShipping.amountCents / 100)}` : "Shipping option required";
      root.querySelector("[data-review-grid]").innerHTML = `
        <article class="v3-review-card"><h3>Account</h3><p><strong>${escapeHtml(account.fullName || "Account customer")}</strong></p><p>${escapeHtml(account.email || "")}</p></article>
        <article class="v3-review-card"><h3>Purchaser and tax</h3><p><strong>${escapeHtml(purchaserLabel)}</strong></p><p>${escapeHtml(status.label)}. ${escapeHtml(status.message)}</p></article>
        <article class="v3-review-card"><h3>Delivery</h3><p><strong>${escapeHtml(draft.shippingStreet)}</strong></p><p>${escapeHtml(`${draft.shippingCity}, ${draft.shippingState} ${draft.shippingZip}`)}</p><p>${escapeHtml(draft.deliveryPhone)}</p><p><strong>${escapeHtml(shippingLabel)}</strong></p></article>
        <article class="v3-review-card"><h3>Billing and payment</h3><p><strong>${escapeHtml(billing)}</strong></p><p>${draft.payment === "terms" ? "Net terms request" : "Credit or purchasing card"}</p></article>`;
    }

    function setStep(step) {
      currentStep = step;
      steps.forEach((section) => { section.hidden = Number(section.dataset.step) !== step; });
      progress.forEach((item) => {
        const number = Number(item.dataset.progress);
        item.classList.toggle("is-current", number === step);
        item.classList.toggle("is-complete", number < step);
      });
      backButton.hidden = step === 1;
      nextButton.hidden = step === 4;
      placeButton.hidden = step !== 4;
      if (step === 4) renderReview();
      clearAlert();
      root.querySelector(".v3-checkout-card").scrollIntoView({ behavior: "smooth", block: "start" });
      iconRefresh();
    }

    if (savedAccount) {
      field("fullName").value = savedAccount.fullName || "";
      field("email").value = savedAccount.email || "";
      accountStatus.textContent = `Account found: ${savedAccount.email}`;
    }

    const draftFields = ["purchaserType", "company", "businessPhone", "ein", "taxChoice", "certificateType", "certificateState", "certificateNumber", "shippingStreet", "shippingCity", "shippingState", "shippingZip", "deliveryPhone", "billingStreet", "billingCity", "billingState", "billingZip", "payment"];
    draftFields.forEach((name) => {
      const element = field(name);
      const saved = savedDraft[name];
      if (!element || saved === undefined || saved === "") return;
      if (element instanceof RadioNodeList) element.value = saved;
      else if (element.type === "radio") form.querySelector(`[name="${name}"][value="${CSS.escape(saved)}"]`)?.click();
      else element.value = saved;
    });
    if (typeof savedDraft.sameAddress === "boolean") field("sameAddress").checked = savedDraft.sameAddress;
    if (typeof savedDraft.residential === "boolean") field("residential").checked = savedDraft.residential;

    setAuthMode(authMode);
    syncConditionalPanels();
    renderShippingRates();
    if (shippingQuote?.selectedRate) setShippingStatus(`Selected ${shippingRateLabel(shippingQuote.selectedRate)}.`, "success");
    renderSummary();
    if (!cart.length) showAlert("Your cart is empty. Return to the cart before checking out.");

    root.addEventListener("click", (event) => {
      const modeButton = event.target.closest("[data-auth-mode]");
      if (modeButton) setAuthMode(modeButton.dataset.authMode);
    });

    form.addEventListener("change", (event) => {
      if (["purchaserType", "taxChoice", "sameAddress"].includes(event.target.name)) syncConditionalPanels();
      if (["shippingStreet", "shippingCity", "shippingState", "shippingZip", "residential"].includes(event.target.name)) {
        if (shippingQuote && shippingQuote.fingerprint !== shippingFingerprint()) clearShippingQuote();
      }
      if (event.target.name === "shippingRate" && shippingQuote) {
        shippingQuote.selectedRate = shippingQuote.rates.find((rate) => rate.id === event.target.value) || null;
        setShippingStatus(shippingQuote.selectedRate ? `Selected ${shippingRateLabel(shippingQuote.selectedRate)}.` : "Select a shipping option.", shippingQuote.selectedRate ? "success" : "");
        renderSummary();
      }
    });

    calculateShippingButton.addEventListener("click", calculateShippingRates);

    nextButton.addEventListener("click", () => {
      if (!validateStep()) return;
      saveDraft();
      setStep(Math.min(4, currentStep + 1));
    });

    backButton.addEventListener("click", () => setStep(Math.max(1, currentStep - 1)));

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      clearAlert();
      if (!field("confirmOrder").checked) { showAlert("Confirm the order information before placing the order."); return; }
      const account = readJson(ACCOUNT_KEY, {});
      const draft = saveDraft();
      const amounts = summaryAmounts();
      const status = taxSelection(form);
      const order = {
        id: `BS-${Date.now().toString().slice(-7)}`,
        placedAt: new Date().toISOString(),
        account,
        draft,
        items: cart,
        amounts,
        taxStatus: status.label,
        taxMessage: status.message
      };
      writeJson(LAST_ORDER_KEY, order);
      localStorage.removeItem(CART_KEY);
      localStorage.removeItem(DRAFT_KEY);
      location.href = "order-confirmation.html";
    });

    iconRefresh();
  }

  function initConfirmation() {
    if (!confirmationRoot) return;
    const order = readJson(LAST_ORDER_KEY, null);
    if (!order) {
      confirmationRoot.innerHTML = `<div class="v3-confirmation-card"><h1>No recent order found</h1><p>Start from the cart to test the V3 checkout flow.</p><a class="button primary" href="cart.html">View cart</a></div>`;
      return;
    }
    const itemCount = order.items.reduce((sum, item) => sum + item.qty, 0);
    const shippingRate = order.draft.shippingQuote?.selectedRate;
    const shippingDescription = shippingRate ? `${shippingRate.provider || "Carrier"} ${shippingRate.serviceName || shippingRate.serviceCode || "service"}` : "Not selected";
    confirmationRoot.innerHTML = `
      <div class="v3-confirmation-card">
        <span class="v3-confirmation-icon"><i data-lucide="check"></i></span>
        <p class="eyebrow">Order received</p>
        <h1>Thank you for your order.</h1>
        <p>A confirmation has been saved to this V3 checkout prototype.</p>
        <div class="v3-confirmation-grid">
          <div><span>Order number</span><strong>${escapeHtml(order.id)}</strong></div>
          <div><span>Order total</span><strong>${money(order.amounts.total)}</strong></div>
          <div><span>Tax status</span><strong>${escapeHtml(order.taxStatus)}</strong></div>
          <div><span>Items</span><strong>${itemCount}</strong></div>
          <div><span>Delivery</span><strong>${escapeHtml(`${order.draft.shippingCity}, ${order.draft.shippingState} ${order.draft.shippingZip}`)}</strong></div>
          <div><span>Shipping service</span><strong>${escapeHtml(shippingDescription)}</strong></div>
          <div><span>Confirmation email</span><strong>${escapeHtml(order.account.email)}</strong></div>
        </div>
        <div class="v3-tax-status"><i data-lucide="receipt-text"></i><span><strong>Tax status: ${escapeHtml(order.taxStatus)}</strong><small>${escapeHtml(order.taxMessage)}</small></span></div>
        <div class="v3-confirmation-actions"><a class="button primary" href="index.html">Continue shopping</a><a class="button outline" href="checkout.html?demo=1">Restart checkout demo</a></div>
      </div>`;
    iconRefresh();
  }

  initCheckout();
  initConfirmation();
})();
