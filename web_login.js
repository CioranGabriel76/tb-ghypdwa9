/* TipsByNexus web: intrarea cu Face ID / Touch ID / amprentă (partea vizibilă). Logica e în web_api.js (bio_*). */
(function () {
  "use strict";
  const API = () => window.WEB_API;
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), android = /Android/.test(ua);
  const NUME = ios ? "Face ID / Touch ID" : android ? "amprentă sau recunoaștere facială" : "Windows Hello / amprentă";
  const BUTON = ios ? "Intră cu Face ID" : android ? "Intră cu amprenta" : "Intră cu Windows Hello";

  const css = document.createElement("style");
  css.textContent = `
.bio-btn{width:100%;margin-top:10px;padding:12px;border-radius:12px;border:1.5px solid var(--verde);background:transparent;color:var(--verde);font-weight:700;font-size:15px;display:flex;align-items:center;justify-content:center;gap:8px;min-height:46px}
html[data-tema=noapte] .bio-btn{color:#5fd39a;border-color:#2f8f5f}
.bio-fundal{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:grid;place-items:center;padding:18px}
.bio-fer{width:min(420px,100%);background:var(--card);color:var(--text);border-radius:18px;padding:22px;box-shadow:0 20px 60px rgba(0,0,0,.4)}
.bio-fer .ic{font-size:34px}.bio-fer h3{margin:8px 0 6px;font-size:18px}.bio-fer p{color:var(--sub);font-size:14px;line-height:1.5;margin:0 0 14px}
.bio-fer input{width:100%;padding:12px;border-radius:10px;border:1px solid var(--linie);background:var(--bg);color:var(--text);font-size:16px;margin-bottom:12px}
.bio-fer .r{display:flex;gap:8px;flex-wrap:wrap}.bio-fer button{flex:1;min-height:46px;border-radius:12px;font-weight:700;font-size:14px;border:1px solid var(--linie);background:var(--bg);color:var(--text)}
.bio-fer button.da{background:var(--verde);border-color:var(--verde);color:#fff}
.bio-fer .m{font-size:13px;margin-top:10px;min-height:18px}.bio-fer .m.err{color:#e5484d}
.bio-card{background:var(--card);border:1px solid var(--linie);border-radius:14px;padding:14px 16px;margin:0 0 14px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.bio-card .t{flex:1 1 220px}.bio-card b{display:block;font-size:15px}.bio-card span{font-size:13px;color:var(--sub)}
.bio-card button{min-height:42px;padding:0 16px;border-radius:10px;font-weight:700;border:1px solid var(--linie);background:var(--bg);color:var(--text)}
.bio-card button.da{background:var(--verde);border-color:var(--verde);color:#fff}`;
  document.head.appendChild(css);

  function fereastra(html) {
    const f = document.createElement("div"); f.className = "bio-fundal"; f.innerHTML = `<div class="bio-fer">${html}</div>`;
    document.body.appendChild(f); return f;
  }

  /* 1. butonul de pe ecranul de intrare */
  async function butonLogin() {
    const form = document.getElementById("f-intra"); if (!form) return;
    let b = document.getElementById("bio-intra");
    const st = await API().bio_stare();
    if (!st.ok || !st.activ || !st.disponibil) { if (b) b.remove(); return; }
    if (!b) {
      b = document.createElement("button"); b.type = "button"; b.id = "bio-intra"; b.className = "bio-btn";
      b.innerHTML = `<span aria-hidden="true">🔐</span> ${BUTON}`;
      const intra = form.querySelector('button[type=submit], button:not([type])');
      (intra || form.lastElementChild).insertAdjacentElement("afterend", b);
      b.onclick = () => {
        // formularul aplicației folosește „parola memorată” când parola e goală și emailul e cel memorat
        document.getElementById("l-email").value = st.email; document.getElementById("l-parola").value = "";
        form.requestSubmit();
      };
    }
  }

  /* 2. întrebarea de după intrarea cu parola */
  window.addEventListener("tbn-oferta-bio", () => {
    const f = fereastra(`<div class="ic">🔐</div><h3>Intri mai repede data viitoare?</h3>
      <p>Folosește ${NUME} în loc de parolă. Parola rămâne pe acest telefon, criptată, și se deschide doar după ce confirmi cu fața sau degetul.</p>
      <div class="r"><button type="button" data-a="nu">Nu acum</button><button type="button" class="da" data-a="da">Activează</button></div><div class="m"></div>`);
    const m = f.querySelector(".m");
    f.querySelector("[data-a=nu]").onclick = () => { API().bio_refuza(); f.remove(); };
    f.querySelector("[data-a=da]").onclick = async () => {
      m.className = "m"; m.textContent = "Confirmă pe telefon…";
      const r = await API().bio_activeaza();
      if (!r.ok) { m.className = "m err"; m.textContent = r.eroare; return; }
      m.textContent = r.mesaj; setTimeout(() => f.remove(), 1400); cardPreferinte();
    };
  });

  /* 3. cardul din „Preferințele mele” */
  async function cardPreferinte() {
    const v = document.getElementById("v-cont"); if (!v || v.classList.contains("ascuns")) return;
    const st = await API().bio_stare(); if (!st.ok || !st.disponibil) return;
    let c = document.getElementById("bio-card");
    if (!c) { c = document.createElement("div"); c.id = "bio-card"; c.className = "bio-card"; const top = v.querySelector(".top"); (top || v.firstElementChild).insertAdjacentElement("afterend", c); }
    c.innerHTML = st.activ
      ? `<div class="t"><b>🔐 Intrare cu ${NUME}: pornită</b><span>Pe acest telefon intri fără parolă${st.mod === "poarta" ? " (deschide sesiunea memorată)" : ""}.</span></div><button type="button" data-a="stop">Oprește</button>`
      : `<div class="t"><b>🔐 Intrare cu ${NUME}</b><span>Intri fără să mai scrii parola, doar confirmând pe telefon.</span></div><button type="button" class="da" data-a="start">Activează</button>`;
    c.querySelector("[data-a]").onclick = async e => {
      if (e.target.dataset.a === "stop") { await API().bio_dezactiveaza(); return cardPreferinte(); }
      const f = fereastra(`<div class="ic">🔐</div><h3>Activează ${NUME}</h3><p>Scrie parola contului o dată, ca s-o putem păstra criptată pe acest telefon.</p>
        <input type="password" autocomplete="current-password" placeholder="Parola"><div class="r"><button type="button" data-a="nu">Renunță</button><button type="button" class="da" data-a="da">Activează</button></div><div class="m"></div>`);
      const m = f.querySelector(".m"), inp = f.querySelector("input"); inp.focus();
      f.querySelector("[data-a=nu]").onclick = () => f.remove();
      f.querySelector("[data-a=da]").onclick = async () => {
        m.className = "m"; m.textContent = "Confirmă pe telefon…";
        const r = await API().bio_activeaza(inp.value);
        if (!r.ok) { m.className = "m err"; m.textContent = r.eroare; return; }
        m.textContent = r.mesaj; setTimeout(() => f.remove(), 1200); cardPreferinte();
      };
    };
  }

  function porneste() {
    if (!window.WEB_API) return;
    butonLogin();
    const login = document.getElementById("login"), cont = document.getElementById("v-cont");
    if (login) new MutationObserver(() => { if (!login.classList.contains("ascuns")) butonLogin(); }).observe(login, {attributes: true, attributeFilter: ["class"]});
    if (cont) new MutationObserver(cardPreferinte).observe(cont, {attributes: true, attributeFilter: ["class"]});
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", porneste); else porneste();
})();
