// Hosted access uses the server's approved test addresses. Only the standalone
// preview offers a simulated inbox, which can never authenticate a saved user.
window.createBuySupplyAccess = function ({ form, customer, run, clearAlert, showAlert, loadAccount, openSample }) {
  const pane = form.querySelector(".v3-access");
  const el = selector => pane.querySelector(selector);
  const email = form.elements.email;
  const password = form.elements.password;
  const confirm = form.elements.confirmPassword;
  const pin = form.elements.emailPin;
  const fullName = form.elements.fullName;
  const heading = el("h2");
  const submit = el("[data-access-submit]");
  const inbox = el(".v3-inbox");
  const recipient = el("[data-recipient]");
  const link = el("[data-mail-link]");
  const resend = el("[data-resend]");
  const hosted = () => customer.emailTesting !== false;
  let incoming = /^#bs-(link|reset)=([a-f0-9]{64})$/.exec(location.hash);
  if (incoming) history.replaceState(null, "", location.pathname + location.search);
  const actions = {
    signin: ["Welcome back", "", "Sign in"],
    register: ["Create your account", "Start with your email address. Next, confirm a six-digit PIN in the demo inbox.", "Next"],
    pin: ["Sign in with a PIN", "Try a one-time PIN with a sample profile. Your saved account stays private.", "Send PIN"],
    link: ["Email a sign-in link", "Try a one-click sign-in with a sample profile. Your saved account stays private.", "Send sign-in link"],
    reset: ["Forgot your password?", "Preview a password reset. Your saved demo password will stay the same.", "Send reset link"]
  };
  const hints = {
    register: "Enter your approved test email. If you already have an account, the PIN will sign you in.",
    pin: "We'll send a six-digit PIN to your approved test email.",
    link: "We'll email a sign-in link to your approved test address.",
    reset: "Enter the approved email on your account to request a reset link."
  };
  let mode, step, message, signupToken, address, linkToken;
  let timer;

  async function signup(path, data) {
    const response = await fetch("/api/bs/account/" + path, {
      method: "POST", credentials: "same-origin", cache: "no-store",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(data)
    });
    const result = await response.json().catch(() => null);
    if (!result || !response.ok) throw new Error(result?.error || "Could not verify this email. Try again.");
    return result;
  }

  function render(next, focus = true) {
    clearInterval(timer);
    clearAlert();
    step = next;
    const start = step === "email";
    const signin = mode === "signin";
    const register = mode === "register";
    const code = mode === "pin" || register;
    const waiting = step === "inbox";
    const setup = step === "details";
    const done = step === "done";
    const receiving = step === "confirm";
    let [title, hint, label] = actions[mode];
    if (hosted() && hints[mode]) hint = hints[mode];
    if (waiting) {
      title = code ? "Enter your PIN" : "Check your email";
      hint = code ? "Use the latest PIN within 10 minutes." : "Open the one-time link in the demo inbox below.";
      if (hosted()) {
        hint = register
          ? "Approved test addresses receive a six-digit PIN. Enter it within 10 minutes to sign in or finish creating your account."
          : "If this address is approved and registered, check your inbox for a " +
            (code ? "six-digit PIN" : "one-time link") + ". It expires in " + (mode === "reset" ? "30" : "10") + " minutes.";
      }
      label = register ? "Verify PIN" : "Sign in with PIN";
    } else if (receiving) {
      title = "Confirm sign-in";
      hint = "Continue only if you requested this sign-in link.";
      label = "Sign in to BuySupply";
    } else if (setup) {
      title = register ? "Finish creating your account" : "Choose a new password";
      hint = register ? "Demo PIN confirmed." : "Practice with a sample password. Nothing will be saved.";
      if (hosted()) hint = register ? "Email verified." : "Your other sessions will be signed out.";
      label = register ? "Create account" : "Reset password";
    } else if (done) {
      title = "Password reset preview complete";
      hint = "Your saved password hasn't changed. Use it to sign in or try a sample profile.";
      if (hosted()) {
        title = "Password updated";
        hint = "Sign in with your new password to continue.";
      }
      label = "Back to sign in";
    }
    heading.textContent = title;
    el("[data-access-intro]").textContent = hint;
    el("[data-access-intro]").hidden = !hint;
    el(".v3-auth-tabs").hidden = !start || !(signin || register);
    el("[data-access-back]").hidden = done || (start && (signin || register));
    for (const button of pane.querySelectorAll(".v3-auth-tabs button")) {
      button.setAttribute("aria-pressed", String(button.dataset.authMode === mode));
    }
    recipient.hidden = !waiting && !setup && !receiving;
    el("[data-edit-email]").hidden = Boolean(linkToken);
    recipient.querySelector("strong").textContent = address || "";
    email.closest("label").hidden = !start;
    email.readOnly = !start;
    fullName.closest("label").hidden = !register || !setup;
    pin.closest("label").hidden = !waiting || !code;
    el("[data-password-row]").hidden = !signin && !setup;
    el('label[for="access-password"]').textContent = mode === "reset" ? "New password" : "Password";
    el('[data-password-row] [data-auth-mode="reset"]').hidden = !signin;
    el("[data-access-recovery]").hidden = !hosted() || !(start || waiting) || !code;
    el("[data-password-help]").hidden = !setup;
    password.autocomplete = signin ? "current-password" : "new-password";
    confirm.closest("label").hidden = mode !== "reset" || !setup;
    for (const input of pane.querySelectorAll("input")) {
      input.disabled = input.closest(".v3-field").hidden;
      input.required = !input.disabled;
    }
    inbox.hidden = hosted() || !waiting;
    resend.hidden = !waiting;
    el("[data-inbox-pin]").hidden = !code;
    link.hidden = code;
    link.textContent = mode === "reset" ? "Reset my password" : "Sign in to BuySupply";
    el("[data-message]").textContent = code ? (register ? "Your account verification PIN" : "Your one-time sign-in PIN")
      : mode === "reset" ? "Reset link valid for 30 minutes." : "Sign-in link valid for 10 minutes.";
    el("output").textContent = message?.pin || "";
    resend.textContent = code ? "Resend PIN" : "Resend link";
    if (hosted() && waiting) {
      const text = resend.textContent;
      const end = Date.now() + 30000;
      timer = setInterval(() => {
        const seconds = Math.ceil((end - Date.now()) / 1000);
        resend.textContent = seconds > 0 ? text + " in " + seconds + "s" : text;
        resend.disabled = seconds > 0;
        if (seconds <= 0) clearInterval(timer);
      }, 250);
    }
    submit.hidden = waiting && !code;
    submit.textContent = label;
    el("[data-other-access]").hidden = !(start && (signin || mode === "reset")) && !done;
    if (focus) {
      const target = waiting ? (code ? pin : heading) : setup ? (register ? fullName : password) : done ? heading : email;
      target.focus({ preventScroll: true });
      if (heading.getBoundingClientRect().top < 100 || target.getBoundingClientRect().bottom > innerHeight) {
        pane.scrollIntoView({ block: "start", behavior: "instant" });
      }
    }
  }

  function start(nextMode, focus = true) {
    mode = Object.hasOwn(actions, nextMode) ? nextMode : "signin";
    message = signupToken = address = linkToken = null;
    resend.disabled = false;
    password.value = confirm.value = pin.value = fullName.value = "";
    render("email", focus);
  }

  function invalid(input, text) {
    input.setAttribute("aria-invalid", "true");
    input.focus({ preventScroll: true });
    showAlert(text);
  }

  async function send() {
    const destination = step === "email" ? email.value.trim() : address;
    if (!destination || !email.checkValidity() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destination)) {
      return invalid(email, "Enter a valid email address.");
    }
    const result = mode === "register" || hosted() ? await signup(mode === "register" ? "signup-pin" : "email", {
      email: destination, purpose: mode, accountPage: new URLSearchParams(location.search).has("account") || document.querySelector(".v3-profile") !== null
    }) : null;
    address = destination;
    email.value = address;
    pin.value = "";
    message = {
      challenge: result?.challenge,
      pin: hosted() ? "" : result?.demoPin || (mode === "pin" ? String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000) : ""),
      expires: Date.now() + (mode === "reset" ? 30 : 10) * 60000, tries: 5
    };
    render("inbox");
  }

  function openLink() {
    if (hosted()) return;
    if (step !== "inbox" || !["reset", "link"].includes(mode)) return;
    if (!message || message.expires <= Date.now()) return showAlert("This link has expired. Request a new link.");
    message = null;
    if (mode === "reset") render("details");
    else openSample();
  }

  async function receive() {
    const [, purpose, token] = incoming;
    incoming = null;
    start(purpose, false);
    const info = await signup("inspect-link", { purpose, token });
    linkToken = token;
    address = email.value = info.email;
    render(purpose === "reset" ? "details" : "confirm");
  }

  function finishLogin(result) {
    clearInterval(timer);
    linkToken = message = null;
    pin.value = "";
    loadAccount(result);
    window.scrollTo(0, 0);
  }

  async function login(path, data) {
    finishLogin(await customer.request(path, data));
  }

  async function proceed() {
    clearAlert();
    if (step === "done") return start("signin");
    if (step === "confirm" && linkToken) return login("/email-link", { token: linkToken });
    if (step === "email" && mode !== "signin") return send();
    if (step === "inbox") {
      if (!["pin", "register"].includes(mode)) return;
      if (!message || message.expires <= Date.now() || !message.tries) return showAlert("Request a new PIN to continue.");
      if (!/^\d{6}$/.test(pin.value)) return invalid(pin, "Enter all six digits of your PIN.");
      if (mode === "register") {
        const result = await signup("verify-signup-pin", { email: address, challenge: message.challenge, pin: pin.value });
        if (result.account) {
          customer.current = result.account;
          customer.header();
          return finishLogin(result.account);
        }
        signupToken = result.signupToken;
      } else if (hosted()) {
        return login("/email-pin", { email: address, challenge: message.challenge, pin: pin.value });
      } else if (pin.value !== message.pin) {
        message.tries--;
        pin.select();
        return invalid(pin, message.tries ? "That PIN doesn't match. Check the latest demo email." : "Too many attempts. Request a new PIN.");
      }
      message = null;
      clearInterval(timer);
      resend.disabled = false;
      pin.value = "";
      el("output").textContent = "";
      if (mode === "pin") return openSample();
      return render("details");
    }
    if (mode === "signin" && !email.checkValidity()) return invalid(email, "Enter a valid email address.");
    if (mode === "register" && !fullName.value.trim()) return invalid(fullName, "Enter your full name.");
    if (!password.value.trim()) return invalid(password, "Enter a password.");
    if (mode !== "signin" && password.value.length < 8) return invalid(password, "Use at least 8 characters.");
    if (mode === "reset") {
      if (password.value !== confirm.value) return invalid(confirm, "The passwords must match.");
      if (hosted()) {
        await signup("reset", { token: linkToken, password: password.value });
        linkToken = null;
      }
      password.value = confirm.value = "";
      return render("done");
    }
    const register = mode === "register";
    const data = { email: register ? address : email.value.trim(), password: password.value };
    if (register) Object.assign(data, { fullName: fullName.value.trim(), signupToken });
    try {
      await login(register ? "/register" : "/signin", data);
    } catch (error) {
      if (register) start(/already registered/i.test(error.message) ? "signin" : "register");
      throw error;
    }
    signupToken = null;
  }

  pane.addEventListener("click", event => {
    const choice = event.target.closest("[data-auth-mode]");
    if (choice && mode !== choice.dataset.authMode) start(choice.dataset.authMode);
  });
  el("[data-access-back]").onclick = () => start("signin");
  el("[data-edit-email]").onclick = () => start(mode);
  resend.onclick = () => run(send);
  link.onclick = openLink;
  el("[data-fill-pin]").onclick = () => {
    clearAlert();
    pin.value = message?.pin || "";
    pin.focus();
  };
  pin.oninput = () => { pin.value = pin.value.replace(/\D/g, "").slice(0, 6); };
  submit.onclick = () => run(proceed);
  return { start, proceed, hasLink: () => Boolean(incoming) && hosted(), receive };
};
