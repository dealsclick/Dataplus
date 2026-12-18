(function () {
  const form = document.querySelector("[data-price-comparison-form]");
  if (!form) return;

  const fileInput = form.querySelector("[data-price-file]");
  const fileName = form.querySelector("[data-price-file-name]");
  const urlList = form.querySelector("[data-product-url-list]");
  const urlButton = form.querySelector("[data-apply-product-urls]");
  const urlStatus = form.querySelector("[data-product-url-status]");
  const error = form.querySelector("[data-price-form-error]");
  const email = form.elements.email;
  const phone = form.elements.phone;
  const itemRows = [...form.querySelectorAll("[data-price-item]")];
  const addItemButton = form.querySelector("[data-add-price-item]");
  const itemCount = form.querySelector("[data-item-count]");
  const minimumItems = 5;
  const maximumItems = itemRows.length;

  function visibleItemCount() {
    return itemRows.filter((row) => !row.hidden).length;
  }

  function setVisibleItemCount(count, options = {}) {
    const nextCount = Math.max(minimumItems, Math.min(maximumItems, count));
    itemRows.forEach((row, index) => {
      const visible = index < nextCount;
      row.hidden = !visible;
      row.querySelectorAll("input").forEach((input) => {
        input.disabled = !visible;
        input.required = visible;
      });
    });
    if (itemCount) itemCount.textContent = `${nextCount} of ${maximumItems} items shown`;
    if (addItemButton) addItemButton.hidden = nextCount >= maximumItems;
    if (options.focus) itemRows[nextCount - 1]?.querySelector("input")?.focus();
  }

  function normalizeProductUrl(value) {
    let candidate = value.trim();
    if (/^www\./i.test(candidate)) candidate = `https://${candidate}`;
    try {
      const parsed = new URL(candidate);
      if (!/^https?:$/.test(parsed.protocol)) return null;
      return parsed.href;
    } catch {
      return null;
    }
  }

  function applyProductUrls() {
    const entries = urlList.value.split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
    const urls = entries.map(normalizeProductUrl);
    const invalidCount = urls.filter((value) => !value).length;

    if (!entries.length) {
      urlStatus.textContent = "Paste at least one product URL first.";
      urlStatus.className = "is-error";
      urlList.focus();
      return;
    }
    if (entries.length > 10) {
      urlStatus.textContent = "Add no more than 10 URLs. Put one product link on each line.";
      urlStatus.className = "is-error";
      return;
    }
    if (invalidCount) {
      urlStatus.textContent = `${invalidCount} ${invalidCount === 1 ? "link does" : "links do"} not look like a complete product URL.`;
      urlStatus.className = "is-error";
      return;
    }

    setVisibleItemCount(Math.max(visibleItemCount(), urls.length));
    urls.forEach((url, index) => {
      form.elements[`item${index + 1}`].value = url;
    });
    urlStatus.textContent = `${urls.length} product ${urls.length === 1 ? "link was" : "links were"} added below. Add the pack size and current price for each item.`;
    urlStatus.className = "is-success";
    form.elements.item1.focus();
  }

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let value = "";
    let quoted = false;

    for (let index = 0; index < text.length; index += 1) {
      const character = text[index];
      const next = text[index + 1];
      if (character === '"' && quoted && next === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') {
        quoted = !quoted;
      } else if (character === "," && !quoted) {
        row.push(value.trim());
        value = "";
      } else if ((character === "\n" || character === "\r") && !quoted) {
        if (character === "\r" && next === "\n") index += 1;
        row.push(value.trim());
        if (row.some(Boolean)) rows.push(row);
        row = [];
        value = "";
      } else {
        value += character;
      }
    }
    row.push(value.trim());
    if (row.some(Boolean)) rows.push(row);
    return rows;
  }

  function populateFromCsv(text) {
    const rows = parseCsv(text);
    if (rows.length < 2) return 0;
    const headers = rows[0].map((header) => header.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim());
    const findCell = (row, names) => {
      const index = headers.findIndex((header) => names.includes(header));
      return index >= 0 ? (row[index] || "").trim() : "";
    };
    const productRows = rows.slice(1).filter((row) => row.some((cell, index) => index > 0 && cell.trim())).slice(0, 10);

    setVisibleItemCount(Math.max(visibleItemCount(), productRows.length));
    productRows.forEach((row, index) => {
      const productUrl = findCell(row, ["product url", "url", "product link"]);
      const manufacturer = findCell(row, ["manufacturer", "brand"]);
      const partNumber = findCell(row, ["manufacturer part number or sku", "manufacturer part number", "mpn or sku", "part number", "mpn", "sku"]);
      const description = findCell(row, ["product description", "description", "product"]);
      const packSize = findCell(row, ["pack size", "package size", "pack"]);
      const unit = findCell(row, ["unit of measure", "uom", "unit"]);
      const price = findCell(row, ["current unit price", "current delivered price", "current price", "price"]).replace(/[$,]/g, "");
      const identifier = productUrl || [manufacturer, partNumber, description].filter(Boolean).join(" · ");

      form.elements[`item${index + 1}`].value = identifier;
      form.elements[`pack${index + 1}`].value = [packSize, unit].filter(Boolean).join(" ");
      form.elements[`price${index + 1}`].value = price;
    });
    return productRows.length;
  }

  function updateContactRequirements() {
    const preference = form.elements.contactPreference.value;
    email.required = preference === "email";
    phone.required = preference === "phone";
    email.closest("label")?.classList.toggle("is-required", email.required);
    phone.closest("label")?.classList.toggle("is-required", phone.required);
  }

  form.querySelectorAll('[name="contactPreference"]').forEach((input) => {
    input.addEventListener("change", updateContactRequirements);
  });

  urlButton?.addEventListener("click", applyProductUrls);

  addItemButton?.addEventListener("click", () => {
    setVisibleItemCount(visibleItemCount() + 1, { focus: true });
  });

  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) {
      fileName.textContent = "CSV, PDF, spreadsheet, or image · optional";
      return;
    }
    if (/\.csv$/i.test(file.name)) {
      const loaded = populateFromCsv(await file.text());
      fileName.textContent = loaded
        ? `${file.name} · ${loaded} ${loaded === 1 ? "item" : "items"} loaded below`
        : `${file.name} · attached; complete the item fields below`;
      return;
    }
    fileName.textContent = `${file.name} · ready to attach`;
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    updateContactRequirements();

    if (!form.checkValidity()) {
      error.hidden = false;
      error.textContent = `Complete all ${visibleItemCount()} visible product sources, pack sizes, current prices, your business details, and the contact method you selected.`;
      form.reportValidity();
      return;
    }

    error.hidden = true;
    const preference = form.elements.contactPreference.value;
    const destination = preference === "phone" ? form.elements.phone.value : form.elements.email.value;
    const submittedCount = visibleItemCount();
    const reference = `PRICE-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 9000) + 1000)}`;
    const section = document.querySelector(".price-challenge-form-section");

    section.innerHTML = `
      <div class="shell price-challenge-confirmation">
        <span><i data-lucide="circle-check-big"></i></span>
        <p class="eyebrow">Price challenge received</p>
        <h1>Your prices are going to a real BuySupply specialist.</h1>
        <p>Request <strong>${reference}</strong> includes ${submittedCount} products for a like-for-like delivered-price review. Our sales team will follow up by <strong>${preference === "phone" ? "phone" : "email"}</strong> at <strong>${destination}</strong>.</p>
        ${submittedCount < 10 ? "<p><strong>Comparison note:</strong> Add more eligible exact matches anytime for a broader savings comparison.</p>" : ""}
        <div><span><strong>${submittedCount}</strong><small>Items submitted</small></span><span><strong>1 business day</strong><small>Response target</small></span><span><strong>${preference === "phone" ? "Call" : "Email"}</strong><small>Follow-up choice</small></span></div>
        <nav><a class="button primary" href="buysupply-mockup.html">Continue shopping</a><a class="button outline" href="business-supply-price-comparison.html">Start another comparison</a></nav>
        <small>Mockup confirmation. Backend transmission and sales-team notification will be connected during implementation.</small>
      </div>`;
    window.scrollTo({ top: section.offsetTop - 24, behavior: "smooth" });
    window.lucide?.createIcons();
  });

  setVisibleItemCount(minimumItems);
  updateContactRequirements();
})();
