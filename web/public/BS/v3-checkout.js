(() => {
  const root = document.querySelector("[data-v3-checkout]");
  const confirmationRoot = document.querySelector("[data-v3-confirmation]");
  const CART_KEY = "buysupply-v3-cart";
  const customer = window.BuySupplyCustomer;
  const params = new URLSearchParams(location.search);
  const LAST_ORDER_KEY = "bs-v3-confirmation";
  // Retire the old shared prototype draft, including its optional certificate metadata.
  for (const key of ["buysupply-v3-checkout-account", "buysupply-v3-checkout-draft", "buysupply-v3-last-order"]) localStorage.removeItem(key);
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

  function seedDemoCart(force = false) {
    if ((!force && !params.has("demo")) || readCart().length) return;
    writeJson(CART_KEY, [{ id: "BUS103645TRV", qty: 2 }, { id: "BUSB3224574GEC", qty: 1 }]);
  }

  function taxSelection(form) {
    const purchaser = form.elements.purchaserType?.value;
    const choice = purchaser === "business" ? form.elements.taxChoice?.value : "taxable";
    if (choice === "upload") return { label: "Pending certificate review", message: "Applicable sales tax is included until BuySupply approves the exemption." };
    if (choice === "later") return { label: "Documents required", message: "Applicable sales tax is included until exemption documents are approved." };
    return { label: "Taxable", message: "Applicable sales tax is included." };
  }

  // Only the scenario key survives review. The inputs have no form names and
  // never participate in account, shipping, order or browser storage payloads.
  function demoCardEntry(panel) {
    const samples = [
      { key: "test_visa", name: "Visa", number: "4242 4242 4242 4242" },
      { key: "test_mastercard", name: "Mastercard", number: "5555 5555 5555 4444" },
      { key: "test_decline", name: "Declined Visa", number: "4000 0000 0000 0002" }
    ];
    const number = panel.querySelector("[data-card-number]");
    const expiry = panel.querySelector("[data-card-expiry]");
    const cvv = panel.querySelector("[data-card-cvv]");
    const entry = panel.querySelector("[data-card-entry]");
    const ready = panel.querySelector("[data-card-ready]");
    const error = panel.querySelector("#card-error");
    const examples = panel.querySelector("details");
    const digits = text => text.replace(/\D/g, "");
    let selected = null;

    function clear() {
      error.hidden = true;
      for (const input of [number, expiry, cvv]) {
        input.removeAttribute("aria-invalid");
        input.value = "";
      }
      examples.open = false;
    }
    function reset() {
      clear();
      selected = null;
      ready.hidden = true;
      entry.hidden = false;
    }
    function warn(input, message) {
      input.setAttribute("aria-invalid", "true");
      error.textContent = message;
      error.hidden = false;
      input.focus({ preventScroll: true });
      input.scrollIntoView({ block: "center" });
      return false;
    }
    panel.addEventListener("input", ({ target }) => {
      error.hidden = true;
      target.removeAttribute("aria-invalid");
      const raw = digits(target.value);
      if (target === number) {
        if (!samples.some(sample => digits(sample.number).startsWith(raw))) {
          clear();
          examples.open = true;
          return warn(number, "Use one of the test numbers below.");
        }
        number.value = raw.replace(/(\d{4})(?=\d)/g, "$1 ");
      } else if (target === expiry) {
        const date = raw.length === 6 && raw.slice(2, 4) === "20" ? raw.slice(0, 2) + raw.slice(4) : raw;
        expiry.value = date.replace(/^(\d{2})(\d+)/, "$1/$2");
      } else if (target === cvv) cvv.value = raw.slice(0, 3);
    });
    for (const sample of samples) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = sample.name + " · " + sample.number;
      button.onclick = () => {
        clear();
        number.value = sample.number;
        expiry.value = "12/" + String(new Date().getFullYear() + 3).slice(-2);
        cvv.value = "123";
        number.focus();
      };
      panel.querySelector("[data-test-examples]").append(button);
    }
    panel.querySelector("[data-change-card]").onclick = () => { reset(); number.focus(); };
    window.addEventListener("pagehide", reset);
    function validate() {
      if (selected) return true;
      const sample = samples.find(item => digits(item.number) === digits(number.value));
      if (!sample) {
        examples.open = true;
        return warn(number, "Enter a complete test card number or choose one below.");
      }
      const match = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(expiry.value);
      if (!match || new Date(2000 + Number(match[2]), Number(match[1]), 1) <= new Date()) {
        return warn(expiry, "Enter a valid, unexpired date in MM/YY format.");
      }
      if (!/^\d{3}$/.test(cvv.value)) return warn(cvv, "Enter a 3-digit test CVV.");
      selected = sample.key;
      clear();
      entry.hidden = true;
      ready.hidden = false;
      ready.querySelector("strong").textContent = sample.name + " ending in " + sample.number.slice(-4) + " (test)";
      return true;
    }
    return { reset, validate, key: () => selected, label: () => ready.querySelector("strong").textContent };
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
    const savedPanel = root.querySelector("[data-saved]");
    const editor = root.querySelector("[data-address-editor]");
    const moreRates = root.querySelector("[data-more-rates]");
    const remember = root.querySelector("[data-remember]");
    const logout = root.querySelector("[data-sign-out]");
    const heading = root.querySelector("h1");
    const intro = root.querySelector("[data-intro]");
    const cardPanel = root.querySelector("[data-card-panel]");
    const card = demoCardEntry(cardPanel);
    const paymentError = root.querySelector("[data-payment-error]");
    cardPanel.addEventListener("input", () => { paymentError.hidden = true; });
    cardPanel.querySelector("[data-test-examples]").addEventListener("click", () => { paymentError.hidden = true; });
    let profileMode = params.has("account") || params.get("mode") === "profile" || !readCart().length;
    let account = null;
    let preview = false;
    let compact = false;
    let editing = false;
    let busy = false;
    let currentStep = 1;
    let authMode = params.get("mode") === "register" ? "register" : "signin";
    let cart = readCart();
    let shippingQuote = null;
    let quoteRequest = 0;
    let requestId;
    let expanded = false;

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
      root.querySelector("[data-password-help]").textContent = mode === "register"
        ? "Choose a demo password with at least 8 characters. Do not reuse a real password."
        : "Use your saved demo password or try a sample customer below.";
      nextButton.textContent = mode === "register" ? "Create account" : "Sign in";
      clearAlert();
      field("password").autocomplete = mode === "register" ? "new-password" : "current-password";
    }

    function syncConditionalPanels() {
      const isBusiness = field("purchaserType")?.value === "business";
      businessPanel.hidden = !isBusiness;
      certificatePanel.hidden = !isBusiness || field("taxChoice")?.value !== "upload" || hasPendingCertificate();
      billingPanel.hidden = field("sameAddress")?.checked !== false;
      const payment = field("payment");
      if (!isBusiness) payment.value = "card";
      payment.hidden = !isBusiness;
      root.querySelector("#payment-heading span").textContent = isBusiness ? "Payment" : "Credit card";
      root.querySelector("[data-terms-payment]").hidden = payment.value !== "terms";
      cardPanel.hidden = profileMode || payment.value !== "card";
      if (cardPanel.hidden) card.reset();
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

    function paymentLabel() {
      if (field("payment").value === "terms") return "Net terms requested";
      return card.label();
    }

    function shippingRateLabel(rate) {
      const carrier = rate.provider || "Carrier";
      const service = (rate.serviceName || rate.serviceCode || "service").replace(/\s*\(Tender to UPS only\)$/i, "");
      return service.toLowerCase().startsWith(carrier.toLowerCase()) ? service : carrier + " " + service;
    }

    function deliveryText(rate) {
      if (rate.deliveryDate) {
        const date = String(rate.deliveryDate).match(/^\d{4}-\d{2}-\d{2}/)?.[0];
        if (date) return "Est. " + new Date(date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
        return "Est. " + rate.deliveryDate;
      }
      if (Number.isFinite(rate.transitDays)) return rate.transitDays + " business day" + (rate.transitDays === 1 ? "" : "s");
      return "";
    }

    function renderShippingRates() {
      const rates = shippingQuote?.rates || [];
      const selectedId = shippingQuote?.selectedRate?.id || "";
      moreRates.hidden = rates.length <= 3;
      moreRates.setAttribute("aria-expanded", String(expanded));
      moreRates.textContent = expanded ? "Show fewer services" : "View all " + rates.length + " services by carrier";
      if (!rates.length) {
        shippingResults.hidden = true;
        shippingRates.innerHTML = "<legend>Choose a delivery service</legend>";
        shippingMeta.textContent = "";
        renderSummary();
        return;
      }
      function option(rate) {
        const details = [rate === rates[0] ? "Lowest price" : "", deliveryText(rate), rate.guaranteed ? "Guaranteed" : ""].filter(Boolean);
        return '<label class="v3-rate-card"><input type="radio" name="shippingRate" value="' + escapeHtml(rate.id) + '"' +
          (rate.id === selectedId ? " checked" : "") + '><span class="v3-rate-copy"><strong>' + escapeHtml(shippingRateLabel(rate)) + '</strong>' +
          (details.length ? '<small>' + escapeHtml(details.join(" · ")) + '</small>' : "") +
          '</span><span class="v3-rate-price">' + money(rate.amountCents / 100) + '</span></label>';
      }
      let html = '<legend class="v3-sr-only">Choose a delivery service</legend>';
      if (expanded) {
        const groups = new Map();
        for (const rate of rates) {
          if (!groups.has(rate.provider)) groups.set(rate.provider, []);
          groups.get(rate.provider).push(rate);
        }
        for (const [provider, entries] of groups) {
          html += '<div class="v3-carrier-group">' + escapeHtml(provider) + '</div>' + entries.map(option).join("");
        }
      } else {
        const shortlist = rates.slice(0, 3);
        if (selectedId && !shortlist.includes(shippingQuote.selectedRate)) shortlist[2] = shippingQuote.selectedRate;
        html += shortlist.map(option).join("");
      }
      shippingRates.innerHTML = html;
      const expiration = shippingQuote.expiresAt ? new Date(shippingQuote.expiresAt) : null;
      shippingMeta.textContent = expiration && !Number.isNaN(expiration.getTime())
        ? "Rates valid until " + expiration.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
      shippingMeta.hidden = !shippingMeta.textContent;
      shippingResults.hidden = false;
      renderSummary();
    }

    function clearShippingQuote(message = "Address or cart details changed. Calculate rates again.") {
      quoteRequest++;
      calculateShippingButton.hidden = false;
      calculateShippingButton.disabled = false;
      shippingQuote = null;
      renderShippingRates();
      setShippingStatus(message);
    }

    async function calculateShippingRates() {
      clearAlert();
      for (const name of ["shippingStreet", "shippingCity", "shippingState", "shippingZip"]) {
        if (!value(name)) { invalidate(name); showAlert("Complete the shipping address before calculating rates."); return; }
      }
      const request = ++quoteRequest;
      const fingerprint = shippingFingerprint();
      shippingQuote = null;
      renderSummary();
      calculateShippingButton.disabled = true;
      calculateShippingButton.hidden = true;
      setShippingStatus("Finding shipping options...", "loading");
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
        if (request !== quoteRequest || fingerprint !== shippingFingerprint()) return;
        const rates = (payload.rates || []).filter(rate => Number.isSafeInteger(rate.amountCents) && rate.amountCents >= 0)
          .sort((a, b) => a.amountCents - b.amountCents);
        expanded = false;
        if (!rates.length) throw new Error("No eligible shipping rates were returned for this shipment.");
        shippingQuote = {
          quoteId: payload.quoteId || "",
          expiresAt: payload.expiresAt || "",
          estimateOnly: Boolean(payload.estimateOnly),
          eligibleForCheckout: payload.eligibleForCheckout !== false,
          rates,
          selectedRate: rates[0],
          fingerprint
        };
        renderShippingRates();
        setShippingStatus("");
      } catch (error) {
        if (request !== quoteRequest) return;
        shippingQuote = null;
        renderShippingRates();
        setShippingStatus(error.message || "Shipping rates are unavailable right now.", "error");
      } finally {
        if (request === quoteRequest) {
          calculateShippingButton.disabled = false;
          calculateShippingButton.hidden = Boolean(shippingQuote?.eligibleForCheckout);
        }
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
      root.querySelector("[data-summary-shipping]").textContent = shippingQuote?.selectedRate ? money(amounts.shipping) : "At checkout";
      root.querySelector("[data-summary-tax]").textContent = money(amounts.tax);
      root.querySelector("[data-summary-total]").textContent = money(amounts.total);
      root.querySelector("[data-mobile-total]").textContent = money(amounts.total);
      const count = cart.reduce((sum, item) => sum + item.qty, 0);
      document.querySelectorAll(".cart-count").forEach((element) => { element.textContent = count; });
      nextButton.disabled = busy;
    }

    function hasPendingCertificate() {
      const saved = account?.profile;
      return saved?.taxChoice === "upload" && saved.company === value("company");
    }

    function validateStep() {
      clearAlert();
      if (currentStep === 1) {
        if (authMode === "register" && !value("fullName")) { invalidate("fullName"); showAlert("Enter your full name."); return false; }
        if (!value("email") || !field("email").checkValidity()) { invalidate("email"); showAlert("Enter a valid email address."); return false; }
        if (!value("password")) { invalidate("password"); showAlert("Enter a password."); return false; }
        return true;
      }

      if (currentStep === 2) {
        const purchaser = field("purchaserType")?.value;
        if (!value("contactName")) { invalidate("contactName"); showAlert("Enter your full name."); return false; }
        if (!purchaser) { showAlert("Choose whether this is an individual or business purchase."); return false; }
        if (purchaser === "business") {
          if (!value("company")) { invalidate("company"); showAlert("Enter the legal business or organization name."); return false; }
          if (!value("businessPhone")) { invalidate("businessPhone"); showAlert("Enter a business phone number."); return false; }
          if (field("taxChoice")?.value === "upload" && !hasPendingCertificate()) {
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
        for (const zip of field("sameAddress").checked ? ["shippingZip"] : ["shippingZip", "billingZip"]) {
          if (!/^\d{5}(-\d{4})?$/.test(value(zip))) { invalidate(zip); showAlert("Enter a valid ZIP code."); return false; }
        }
        if (profileMode) return true;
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
        if (field("payment").value === "card") return card.validate();
      }
      return true;
    }

    function details() {
      const purchaserType = field("purchaserType")?.value || "";
      const taxChoice = purchaserType === "business" ? field("taxChoice")?.value : "taxable";
      const draft = {
        purchaserType,
        company: value("company"),
        businessPhone: value("businessPhone"),
        taxChoice,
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
        payment: field("payment")?.value || "card"
      };
      return draft;
    }

    function renderReview() {
      const draft = details();
      const status = taxSelection(form);
      const purchaserLabel = draft.purchaserType === "business" ? `Business or organization: ${draft.company}` : "Individual purchase";
      const billing = draft.sameAddress ? "Same as shipping" : `${draft.billingStreet}, ${draft.billingCity}, ${draft.billingState} ${draft.billingZip}`;
      const selectedShipping = shippingQuote?.selectedRate;
      const shippingLabel = selectedShipping ? `${shippingRateLabel(selectedShipping)} at ${money(selectedShipping.amountCents / 100)}` : "Shipping option required";
      root.querySelector("[data-review-grid]").innerHTML = `
        <article class="v3-review-card"><h3>Account</h3><p><strong>${escapeHtml(value("contactName"))}</strong></p><p>${escapeHtml(account.email || "")}</p></article>
        <article class="v3-review-card"><h3>Purchaser and tax</h3><p><strong>${escapeHtml(purchaserLabel)}</strong></p><p>${escapeHtml(status.label)}. ${escapeHtml(status.message)}</p></article>
        <article class="v3-review-card"><h3>Delivery</h3><p><strong>${escapeHtml(draft.shippingStreet)}</strong></p><p>${escapeHtml(`${draft.shippingCity}, ${draft.shippingState} ${draft.shippingZip}`)}</p><p>${escapeHtml(draft.deliveryPhone)}</p><p><strong>${escapeHtml(shippingLabel)}</strong></p></article>
        <article class="v3-review-card"><h3>Billing and payment</h3><p><strong>${escapeHtml(billing)}</strong></p><p>${escapeHtml(paymentLabel())}</p></article>`;
    }

    function showSavedDetails() {
      const draft = details();
      const bill = draft.sameAddress ? "Same as shipping" : address("billing");
      function address(type) {
        return [draft[type + "Street"], draft[type + "City"], draft[type + "State"] + " " + draft[type + "Zip"]].join(", ");
      }
      function row(label, title, description, action = "") {
        return '<div class="v3-saved-row"><strong>' + label + '</strong><div><b>' + escapeHtml(title) +
          '</b><small>' + escapeHtml(description) + '</small></div>' +
          (action ? '<button class="v3-text-action" type="button" data-edit="' + action + '" aria-label="Edit ' + label.toLowerCase() + '">Edit</button>' : "") + '</div>';
      }
      const purchaser = draft.purchaserType === "business" ? draft.company + " · " + value("contactName") : value("contactName");
      savedPanel.innerHTML = row("Purchaser", purchaser, account.email + " · " + taxSelection(form).label, "purchaser")
        + row("Ship to", address("shipping"), draft.deliveryPhone + (draft.residential ? " · Residential" : ""), "delivery")
        + row("Bill to", bill, profileMode ? (draft.payment === "terms" ? "Request net terms" : "Credit card") : "", "billing");
      if (profileMode) {
        savedPanel.insertAdjacentHTML("beforeend", '<a class="button primary" href="' + (cart.length ? "checkout.html" : "index.html") + '">' +
          (cart.length ? "Continue to checkout" : "Continue shopping") + '</a>');
      }
    }

    function showOrders() {
      let panel = root.querySelector("[data-my-orders]");
      if (!panel) {
        panel = document.createElement("section");
        panel.dataset.myOrders = "";
        form.after(panel);
      }
      panel.hidden = !profileMode || !account?.orders?.length;
      if (panel.hidden) return;
      panel.innerHTML = "<h2>Demo orders</h2>" + account.orders.map(order => {
        const status = order.status === "approved" ? "Approved" : account.status === "approved" ? "Awaiting order approval" : "Awaiting account approval";
        return '<div><b>' + escapeHtml(order.id) + '</b><span>' + status + '</span><b>' + money(order.totalCents / 100) + '</b></div>';
      }).join("");
    }

    function setStep(step, scroll = true) {
      currentStep = step;
      const summary = step === 3 && compact;
      const overview = summary && profileMode;
      root.classList.toggle("v3-short", summary);
      root.classList.toggle("v3-profile", profileMode);
      form.hidden = false;
      steps.forEach(section => { section.hidden = Number(section.dataset.step) !== step; });
      root.querySelector(".v3-progress").hidden = profileMode || compact || editing || step === 1 || Boolean(account?.profile);
      progress.forEach(item => {
        const number = Number(item.dataset.progress);
        item.classList.toggle("is-current", number === step);
        item.classList.toggle("is-complete", number < step);
      });
      heading.textContent = profileMode ? "My account" : step === 4 ? "Review order" : "Checkout";
      intro.textContent = step === 1 ? "Use sample information only. This is a BuySupply demo."
        : preview ? "Sample customer. Changes last for this checkout only."
        : account.status === "pending" ? "You can submit an order now. We’ll review your account first, then your order."
        : profileMode ? "Manage your saved checkout details." : "";
      intro.hidden = !intro.textContent;
      accountStatus.hidden = !account || (!profileMode && (preview || account.status === "approved"));
      accountStatus.textContent = !account ? "" : preview ? "Sample account" :
        account.status === "approved" ? "Account approved" : "Pending approval";
      logout.hidden = !account;
      logout.textContent = preview ? "Exit sample" : "Sign out";
      savedPanel.hidden = !summary;
      editor.hidden = summary;
      root.querySelector(".v3-payment-choices").hidden = overview || (profileMode && value("purchaserType") !== "business");
      paymentError.hidden = true;
      root.querySelector("[data-shipping-calculator]").hidden = profileMode;
      root.querySelector("#step-delivery-title").textContent = overview ? "Saved checkout details" : summary ? "Your details" : "Delivery and payment";
      if (summary) showSavedDetails();
      showOrders();
      remember.hidden = step !== 3 || profileMode || preview || (compact && !editing);
      backButton.hidden = step === 1 || overview || (step === 2 && !editing);
      backButton.textContent = step === 2 ? "Cancel" : step === 3 && summary ? "Return to cart" : "Back";
      nextButton.hidden = step === 4 || overview;
      if (step === 1) setAuthMode(authMode);
      else nextButton.textContent = step === 2 ? "Continue" : profileMode ? "Save details" : "Review order";
      placeButton.hidden = step !== 4;
      root.querySelector(".v3-checkout-actions").hidden = overview;
      root.querySelector("[data-toggle-summary]").setAttribute("aria-expanded", String(step === 4));
      if (step === 4) {
        root.querySelector(".v3-confirm-row").after(paymentError);
        requestId = crypto.randomUUID();
        field("confirmOrder").checked = false;
        placeButton.textContent = field("payment").value === "card"
          ? "Pay " + money(summaryAmounts().total) + " (demo)" : "Submit demo order";
        renderReview();
      }
      syncConditionalPanels();
      clearAlert();
      if (scroll) root.scrollIntoView({ block: "start" });
      iconRefresh();
    }

    function loadAccount(record) {
      account = record;
      card.reset();
      field("ein").value = "";
      field("certificateFile").value = "";
      field("certificateNumber").value = "";
      editing = false;
      field("password").value = "";
      field("contactName").value = account.fullName;
      const profile = account.profile;
      const names = ["purchaserType", "company", "businessPhone", "taxChoice", "shippingStreet", "shippingCity", "shippingState",
        "shippingZip", "deliveryPhone", "sameAddress", "billingStreet", "billingCity", "billingState", "billingZip", "payment", "residential"];
      for (const name of names) {
        const control = field(name);
        const saved = profile?.[name];
        if (control.type === "checkbox") control.checked = saved ?? (name === "sameAddress");
        else control.value = saved || (name === "taxChoice" ? "taxable" : name === "payment" ? "card" : "");
      }
      field("remember").checked = !profile;
      compact = Boolean(profile);
      setStep(compact ? 3 : 2, false);
      if (compact && !profileMode) calculateShippingRates();
    }

    function sample() {
      if (account) return;
      preview = true;
      seedDemoCart(true);
      cart = readCart();
      profileMode = false;
      window.scrollTo(0, 0);
      loadAccount({
        fullName: "Alex Morgan", email: "alex@example.com", status: "approved", orders: [],
        profile: { purchaserType: "business", company: "Sample Industrial Supply", businessPhone: "212-555-0142",
          taxChoice: "taxable", shippingStreet: "350 Fifth Avenue", shippingCity: "New York", shippingState: "NY",
          shippingZip: "10118", deliveryPhone: "212-555-0142", sameAddress: true, residential: false, payment: "card" }
      });
    }

    const states = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR GU VI AS MP".split(" ");
    for (const name of ["shippingState", "billingState", "certificateState"]) {
      field(name).replaceChildren(new Option("Select", ""), ...states.map(state => new Option(state, state)));
    }

    async function run(action) {
      if (busy) return;
      busy = true;
      const controls = [...form.querySelectorAll("button"), logout];
      const disabled = controls.map(control => control.disabled);
      controls.forEach(control => { control.disabled = true; });
      try { await action(); }
      catch (error) { showAlert(error.message || "Please try again."); }
      finally {
        busy = false;
        controls.forEach((control, index) => { control.disabled = disabled[index]; });
        calculateShippingButton.disabled = false;
      }
    }

    async function proceed() {
      if (currentStep === 3 && !profileMode && cartChanged()) return showAlert("Your cart changed. Reload to review the latest items.");
      if (!validateStep()) return;
      if (currentStep === 1) {
        const result = await customer.request("/" + authMode, {
          email: value("email"), password: field("password").value,
          ...(authMode === "register" ? { fullName: value("fullName") } : {})
        });
        loadAccount(result);
        window.scrollTo(0, 0);
        return;
      }
      if (currentStep === 2) {
        if (!value("deliveryPhone")) field("deliveryPhone").value = value("businessPhone");
        compact = editing && Boolean(account.profile);
        setStep(3);
        if (compact && !profileMode && !shippingQuote) calculateShippingRates();
        return;
      }
      if (currentStep === 3) {
        if (!preview && (profileMode || (!remember.hidden && field("remember").checked))) {
          account = await customer.request("/profile", {
            id: account.id, revision: account.revision, fullName: value("contactName"), profile: details()
          }, "PUT");
          editing = false;
          compact = true;
          field("remember").checked = false;
        }
        if (profileMode) {
          compact = true;
          setStep(3);
          intro.textContent = preview ? "Sample details updated for this visit." : "Your checkout details have been saved.";
        } else setStep(4);
      }
    }

    root.addEventListener("click", event => {
      const modeButton = event.target.closest("[data-auth-mode]");
      if (modeButton) setAuthMode(modeButton.dataset.authMode);
      if (event.target.closest("[data-preview]")) sample();
      const action = event.target.closest("[data-edit]")?.dataset.edit;
      if (!action) return;
      editing = true;
      compact = false;
      setStep(action === "purchaser" ? 2 : 3);
      if (action === "billing") field("sameAddress").scrollIntoView({ block: "center" });
    });
    logout.onclick = () => preview ? location.replace("checkout.html?mode=signin") : customer.logout();
    root.querySelector("[data-toggle-summary]").onclick = event => {
      const button = event.currentTarget;
      button.setAttribute("aria-expanded", String(button.getAttribute("aria-expanded") !== "true"));
    };
    moreRates.onclick = () => {
      expanded = !expanded;
      renderShippingRates();
      shippingRates.querySelector("input:checked")?.focus({ preventScroll: true });
      shippingRates.scrollIntoView({ block: "start" });
    };

    form.addEventListener("input", event => {
      if (["shippingStreet", "shippingCity", "shippingState", "shippingZip", "residential"].includes(event.target.name)) clearShippingQuote();
      if (event.target.name === "company") syncConditionalPanels();
    });

    form.addEventListener("change", event => {
      if (["purchaserType", "taxChoice", "sameAddress"].includes(event.target.name)) syncConditionalPanels();
      if (["payment", "confirmOrder"].includes(event.target.name)) paymentError.hidden = true;
      if (event.target.name === "payment") {
        syncConditionalPanels();
        if (compact && !preview) remember.hidden = false;
      }
      if (event.target.name === "shippingRate" && shippingQuote) {
        shippingQuote.selectedRate = shippingQuote.rates.find(rate => rate.id === event.target.value) || null;
        renderSummary();
      }
    });

    calculateShippingButton.addEventListener("click", calculateShippingRates);
    nextButton.addEventListener("click", () => run(proceed));
    backButton.addEventListener("click", () => {
      if (currentStep === 4) return setStep(3);
      if (currentStep === 3) card.reset();
      if (currentStep === 2 && editing) {
        clearShippingQuote("");
        return loadAccount(account);
      }
      if (compact) { location.href = "cart.html"; return; }
      setStep(2);
    });

    function cartChanged() {
      return JSON.stringify(cart.map(({ id, qty }) => ({ id, qty }))) !== JSON.stringify(readCart().map(({ id, qty }) => ({ id, qty })));
    }

    form.addEventListener("submit", event => {
      event.preventDefault();
      if (currentStep !== 4) return run(proceed);
      run(async () => {
        clearAlert();
        if (!field("confirmOrder").checked) {
          field("confirmOrder").focus();
          paymentError.hidden = false;
          paymentError.textContent = "Please review and accept the checkout terms to continue.";
          paymentError.scrollIntoView({ block: "center" });
          return;
        }
        paymentError.hidden = true;
        if (cartChanged()) return showAlert("Your cart changed. Reload to review your updated items.");
        if (!shippingQuote?.selectedRate || shippingQuote.fingerprint !== shippingFingerprint() ||
            (shippingQuote.expiresAt && Date.parse(shippingQuote.expiresAt) <= Date.now())) {
          setStep(3);
          clearShippingQuote("Please refresh your shipping options.");
          return;
        }
        const totalCents = Math.round(summaryAmounts().total * 100);
        const shipping = shippingRateLabel(shippingQuote.selectedRate);
        const testPayment = field("payment").value === "card" ? card.key() : "terms";
        if (testPayment === "test_decline") {
          card.reset();
          setStep(3, false);
          cardPanel.querySelector("[data-card-number]").focus();
          paymentError.hidden = false;
          paymentError.textContent = "Test payment declined. Choose another card to continue. No order was placed.";
          cardPanel.after(paymentError);
          paymentError.scrollIntoView({ block: "center" });
          return;
        }
        let id = "Sample order";
        if (!preview) {
          account = await customer.request("/orders", {
            id: account.id, revision: account.revision, requestId, fullName: value("contactName"), profile: details(),
            testPayment, termsVersion: field("confirmOrder").value, termsAccepted: field("confirmOrder").checked,
            shipping, totalCents, items: cart.map(item => ({ sku: item.id, qty: item.qty }))
          });
          id = account.orders.find(order => order.requestId === requestId).id;
        }
        sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify({
          id, accountId: account.id, preview, totalCents, shipping, payment: paymentLabel(), count: cart.reduce((n, item) => n + item.qty, 0)
        }));
        writeJson(CART_KEY, []);
        location.href = "order-confirmation.html";
      });
    });

    form.addEventListener("keydown", event => {
      if (event.key === "Enter" && currentStep < 4 && event.target.tagName === "INPUT") {
        event.preventDefault();
        run(proceed);
      }
    });
    const start = () => {
      setStep(1, false);
      if (params.get("returning") === "1") sample();
    };
    customer.ready.then(result => result ? loadAccount(result) : start()).catch(error => {
      start();
      if (!preview) showAlert(error.message);
    });
  }

  async function initConfirmation() {
    if (!confirmationRoot) return;
    const order = JSON.parse(sessionStorage.getItem(LAST_ORDER_KEY) || "null");
    const account = await customer.ready.catch(() => null);
    const saved = account?.orders.find(entry => entry.id === order?.id);
    if (!order || (!order.preview && (!saved || account?.id !== order.accountId))) {
      confirmationRoot.innerHTML = '<div class="v3-confirmation-card"><h1>No recent order found</h1><a href="checkout.html?mode=profile">My account</a></div>';
      return;
    }
    const status = order.preview ? "Sample only. No request was submitted." : saved.status === "approved" ? "Your demo order is approved."
      : account.status === "pending" ? "We’ll review your account first, then your order." : "Your order is awaiting approval.";
    confirmationRoot.innerHTML = '<div class="v3-confirmation-card"><span class="v3-confirmation-icon"><i data-lucide="check"></i></span>' +
      '<p class="eyebrow">BuySupply demo</p><h1>' + (order.preview ? "Sample complete" : "Order submitted for review") + '</h1><p>' + status +
      ' No payment or shipment was created.</p><div class="v3-confirmation-grid"><div><span>Reference</span><strong>' + escapeHtml(order.id) +
      '</strong></div><div><span>Order total</span><strong>' + money(order.totalCents / 100) + '</strong></div><div><span>Items</span><strong>' +
      escapeHtml(order.count) + '</strong></div><div><span>Shipping</span><strong>' + escapeHtml(order.shipping) +
      '</strong></div><div><span>Payment</span><strong>' + escapeHtml(order.payment || "Demo") + '</strong></div></div><div class="v3-confirmation-actions"><a class="button primary" href="index.html">Continue shopping</a>' +
      '<a class="button outline" href="checkout.html?mode=profile">My account</a></div></div>';
    iconRefresh();
  }

  initCheckout();
  initConfirmation();
})();
