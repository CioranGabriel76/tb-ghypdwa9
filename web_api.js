/* NexusTips · varianta web (telefon, tabletă, browser).
   Face în browser ce face, în aplicația de calculator, clasa Api din AgentAIPariuri.py: vorbește direct cu serverul
   Supabase (aceleași tabele și funcții, aceleași drepturi). Setările de administrator și sarcinile programate
   rămân doar în aplicația de calculator. Configurația (adresa serverului, cheia publică) vine din config.js. */
(function () {
  "use strict";
  const C = window.TBN_WEB || {};
  const VERDICTE_FINALE = ["bun", "rau", "anulat"];
  const FARA_ADMIN = "Setările de administrare sunt doar în aplicația de calculator (versiunea de administrator).";

  /* ---------------- mesajele serverului, pe românește (ca în server_agentai.py) */
  const MESAJE = {
    "invalid login credentials": "Email sau parolă greșită.",
    "email not confirmed": "Contul nu e confirmat. Verifică emailul sau cere administratorului să dezactiveze confirmarea.",
    "user already registered": "Există deja un cont cu acest email. Folosește „Intră în cont”.",
    "database error saving new user": "Codul de invitație nu e valid: a expirat, a fost folosit deja sau e pentru altă adresă de email.",
    "password should be at least": "Parola e prea scurtă (minim 8 caractere).",
    "unable to validate email address": "Adresa de email nu e validă.",
    "email rate limit exceeded": "Prea multe emailuri trimise. Încearcă peste o oră.",
    "for security purposes": "Așteaptă un minut și încearcă din nou.",
    "new password should be different": "Parola nouă trebuie să fie diferită de cea veche.",
    "jwt expired": "Sesiunea a expirat. Intră din nou în cont.",
    "invalid refresh token": "Sesiunea a expirat. Intră din nou în cont.",
    "refresh token not found": "Sesiunea a expirat. Intră din nou în cont.",
    "row-level security": "Nu ai drept pentru această operație.",
    "acord_lipsa": "Trebuie să accepți Termenii și Nota de informare.",
    "super_dreamer_premium": "Biletele Super Dreamer sunt incluse în contul Premium.",
    "numar_invalid": "Numărul de meciuri trebuie să fie 3, 5, 7, 9, 12, 15 sau 20.",
    "mod_necunoscut": "Tip de bilet necunoscut.",
    "limita_free": "Ai folosit deja biletul gratuit de azi. Revino mâine sau treci la contul Standard pentru bilete nelimitate.",
    "interzis": "Nu ai drept pentru această operație.",
    "token has expired or is invalid": "Codul din email e greșit sau a expirat. Cere un cod nou.",
    "otp_expired": "Codul din email e greșit sau a expirat. Cere un cod nou.",
    "telegram_inactiv": "Legătura cu Telegram nu e pornită încă. Revino puțin mai târziu.",
  };
  const traduce = t => { const l = String(t || "").toLowerCase(); for (const k in MESAJE) if (l.includes(k)) return MESAJE[k]; return t || "Eroare necunoscută de la server."; };
  class Eroare extends Error { constructor(m, cod) { super(m); this.cod = cod || 0; } }

  async function cerere(metoda, cale, corp, token, antet, brut) {
    const h = {apikey: C.cheie};
    if (token) h.Authorization = "Bearer " + token;
    else if (String(C.cheie || "").startsWith("eyJ")) h.Authorization = "Bearer " + C.cheie;
    let body;
    if (corp !== undefined) { body = JSON.stringify(corp); h["Content-Type"] = "application/json"; }
    Object.assign(h, antet || {});
    let r;
    try { r = await fetch(C.url + cale, {method: metoda, headers: h, body}); }
    catch (e) { throw new Eroare("Nu mă pot conecta la server. Verifică internetul."); }
    if (!r.ok) {
      const text = await r.text(); let msg = text;
      try { const j = JSON.parse(text); msg = j.msg || j.message || j.error_description || j.error || text; } catch (e) { /* text simplu */ }
      throw new Eroare(traduce(String(msg)), r.status);
    }
    if (brut) return r.blob();
    const text = await r.text();
    return text ? JSON.parse(text) : null;
  }

  /* ---------------- sesiunea: „Ține-mă minte” = sesiunea rămâne în browser (localStorage), altfel doar în fila curentă */
  const K_SES = "tbn_sesiune", K_TINE = "tbn_tine", K_EMAIL = "tbn_email", K_DELOG = "tbn_delogare";
  let SES = null, PROFIL = null;
  const citesteSes = () => { try { return JSON.parse(sessionStorage.getItem(K_SES) || localStorage.getItem(K_SES) || "null"); } catch (e) { return null; } };
  function scrieSes() {
    const s = SES ? JSON.stringify(SES) : null;
    if (s) sessionStorage.setItem(K_SES, s); else sessionStorage.removeItem(K_SES);
    // cu Face ID / amprentă (cheia PRF), sesiunea nu mai stă în telefon: la fiecare deschidere se confirmă cu fața sau degetul
    if (s && localStorage.getItem(K_TINE) === "1" && !(citesteBio() || {}).ct) localStorage.setItem(K_SES, s);
  }

  /* ---------------- Face ID / Touch ID / amprentă (WebAuthn, cheie de acces pe dispozitiv)
     „prf”: emailul și parola stau criptate (AES-GCM) cu o cheie pe care telefonul o dă doar după confirmarea biometrică;
     „poarta”: telefoanele fără extensia PRF: confirmarea biometrică deschide sesiunea memorată. */
  const K_BIO = "tbn_bio", K_BIO_REFUZ = "tbn_bio_refuz";
  function citesteBio() { try { return JSON.parse(localStorage.getItem(K_BIO) || "null"); } catch (e) { return null; } }
  const b64 = u8 => btoa(String.fromCharCode(...new Uint8Array(u8))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const din64 = t => Uint8Array.from(atob(String(t).replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  const aleator = n => crypto.getRandomValues(new Uint8Array(n));
  async function bioDisponibil() {
    try { return !!(window.PublicKeyCredential && window.isSecureContext && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { return false; }
  }
  const cheieAes = prf => crypto.subtle.importKey("raw", prf, "AES-GCM", false, ["encrypt", "decrypt"]);
  function cerereBio(bio) {   // se cheamă fără niciun await înainte, în clipa atingerii (altfel telefonul refuză)
    return navigator.credentials.get({publicKey: {challenge: aleator(32), rpId: location.hostname, userVerification: "required", timeout: 60000,
      allowCredentials: [{type: "public-key", id: din64(bio.id)}], extensions: bio.salt ? {prf: {eval: {first: din64(bio.salt)}}} : {}}});
  }
  let OFERTA = null;          // emailul și parola, doar în memorie, până răspunzi la întrebarea „Intri cu Face ID data viitoare?”
  async function activeazaBio(email, parola) {
    const salt = aleator(32);
    const cred = await navigator.credentials.create({publicKey: {challenge: aleator(32), rp: {name: "NexusTips", id: location.hostname},
      user: {id: aleator(16), name: email, displayName: email}, pubKeyCredParams: [{type: "public-key", alg: -7}, {type: "public-key", alg: -257}],
      authenticatorSelection: {authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred"}, timeout: 60000,
      extensions: {prf: {eval: {first: salt}}}}});
    const bio = {id: b64(cred.rawId), email, mod: "poarta"};
    const ext = (cred.getClientExtensionResults && cred.getClientExtensionResults().prf) || {};
    let prf = ext.results && ext.results.first;
    if (!prf && ext.enabled) {   // unele telefoane dau cheia abia la prima folosire
      try { const a = await cerereBio(Object.assign({}, bio, {salt: b64(salt)})); prf = ((a.getClientExtensionResults().prf || {}).results || {}).first; } catch (e) { /* rămâne „poarta” */ }
    }
    if (prf) {
      const iv = aleator(12), ct = await crypto.subtle.encrypt({name: "AES-GCM", iv}, await cheieAes(prf), new TextEncoder().encode(JSON.stringify({email, parola})));
      Object.assign(bio, {mod: "prf", salt: b64(salt), iv: b64(iv), ct: b64(ct)});
    }
    localStorage.setItem(K_BIO, JSON.stringify(bio));
    localStorage.setItem(K_TINE, "1"); localStorage.setItem(K_EMAIL, email);
    if (bio.mod === "prf") localStorage.removeItem(K_SES); else scrieSes();
    localStorage.removeItem(K_BIO_REFUZ);
    return bio.mod;
  }
  function stergeBio() { localStorage.removeItem(K_BIO); }
  function normalizeaza(j) {
    if (!j || !j.access_token) throw new Eroare("Contul a fost creat, dar trebuie confirmat pe email înainte de prima intrare.");
    j.expires_at = j.expires_at || Math.floor(Date.now() / 1000) + (+j.expires_in || 3600);
    return j;
  }
  async function token() {
    if (!SES) SES = citesteSes();
    if (!SES) throw new Eroare("Sesiunea a expirat. Intră din nou în cont.", 401);
    if ((SES.expires_at || 0) - 90 < Date.now() / 1000) {
      try { SES = normalizeaza(await cerere("POST", "/auth/v1/token?grant_type=refresh_token", {refresh_token: SES.refresh_token})); }
      catch (e) { SES = null; scrieSes(); throw new Eroare("Sesiunea a expirat. Intră din nou în cont.", 401); }
      scrieSes();
    }
    return SES.access_token;
  }
  const uid = () => SES.user.id;
  const select = async (tabel, q = "select=*") => (await cerere("GET", `/rest/v1/${tabel}?${q}`, undefined, await token())) || [];
  const rpc = async (f, a = {}) => cerere("POST", `/rest/v1/rpc/${f}`, a, await token());
  const insereaza = async (tabel, randuri, conflict, intoarce = true) => {
    const prefer = [intoarce ? "return=representation" : "return=minimal"]; if (conflict) prefer.push("resolution=merge-duplicates");
    return cerere("POST", `/rest/v1/${tabel}${conflict ? "?on_conflict=" + conflict : ""}`, randuri, await token(), {Prefer: prefer.join(",")});
  };
  const actualizeaza = async (tabel, filtru, valori) => cerere("PATCH", `/rest/v1/${tabel}?${filtru}`, valori, await token(), {Prefer: "return=representation"});
  const sterge = async (tabel, filtru) => cerere("DELETE", `/rest/v1/${tabel}?${filtru}`, undefined, await token(), {Prefer: "return=representation"});
  async function profil() { const r = await select("profiluri", `select=*&id=eq.${uid()}`); return r[0] || null; }
  async function cereCont() { if (!SES) SES = citesteSes(); if (!SES) throw new Eroare("Sesiunea a expirat. Intră din nou în cont.", 401); if (!PROFIL) PROFIL = await profil(); return PROFIL; }
  const tip = () => { const p = PROFIL || {}; return p.rol === "admin" ? "premium" : (p.tip || "free"); };

  async function infoAplicatie() {
    try { const r = await cerere("GET", "/rest/v1/aplicatie?select=*&id=eq.1"); return (r && r[0]) || {}; } catch (e) { return {}; }
  }
  async function dupaLogin(d) {
    SES = normalizeaza(d); scrieSes();
    const p = await profil();
    if (!p) { SES = null; scrieSes(); throw new Eroare("Contul nu are profil pe server. Contactează administratorul."); }
    if (p.activ === false) { SES = null; scrieSes(); throw new Eroare("Contul a fost dezactivat. Contactează administratorul."); }
    PROFIL = p;
    return {profil: p};
  }

  /* ---------------- rezultatele meciurilor (ca verdict_din_meci / evalueaza_selectie) */
  function evalueaza(cod, g, o, pauza) {
    const t = g + o;
    if (["1", "X", "2"].includes(cod)) return {"1": g > o, X: g === o, "2": o > g}[cod];
    if (["PSF1", "PSFX", "PSF2"].includes(cod)) { if ({PSF1: g > o, PSFX: g === o, PSF2: o > g}[cod]) return true; if (!pauza) return null; const [pg, po] = pauza; return {PSF1: pg > po || g > o, PSFX: pg === po || g === o, PSF2: po > pg || o > g}[cod]; }
    if (cod === "GG") return g > 0 && o > 0;
    if (cod === "GG3+") return g > 0 && o > 0 && t >= 3;
    if (["1X", "X2", "12"].includes(cod)) return {"1X": g >= o, X2: o >= g, "12": g !== o}[cod];
    if (cod === "P15") return t >= 2; if (cod === "S35") return t <= 3; if (cod === "P25") return t >= 3; if (cod === "S25") return t <= 2;
    if (String(cod).startsWith("INT:")) { const [a, b] = cod.slice(4).split("-").map(Number); return a <= t && t <= b; }
    return null;
  }
  function verdictDinMeci(cod, m) {
    if (m.stare === "anulat") return "anulat";
    if (m.stare !== "terminat" || m.final_g == null) return "in_curs";
    const v = evalueaza(cod, +m.final_g, +m.final_o, m.pauza_g != null ? [+m.pauza_g, +m.pauza_o] : null);
    return v == null ? "in_curs" : (v ? "bun" : "rau");
  }
  function stareBilet(sel) {
    const v = sel.map(s => s.verdict || "in_curs");
    if (v.includes("rau")) return "pierdut";
    if (v.length && v.every(x => x === "bun" || x === "anulat")) return v.includes("bun") ? "castigat" : "anulat";
    return "in_curs";
  }
  const ziIso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const azi = () => ziIso(new Date());
  const ziMinus = n => { const d = new Date(); d.setDate(d.getDate() - n); return ziIso(d); };
  const r2 = x => Math.round(x * 100) / 100;
  /* 4.3.1: sume ca în România sau ca în engleză („1.000,50”, „1000,50”, „1 000,50”, „1000.50”, „1.000”);
     aceleași reguli ca numar_ro() din aplicația de calculator */
  const nr = (x, ce = "Suma") => {
    let s = String(x ?? "").trim().replace(/[\u00a0 ]/g, "").replace(/lei$/i, "");
    if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
    else if (/^[+-]?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
    if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s)) throw new Eroare(`${ce} nu e un număr valid (ex. 1.000,50 sau 1000,50).`);
    return parseFloat(s);
  };
  const mizaValida = (x, ce = "Miza") => { const v = r2(nr(x, ce)); if (!(v > 0 && v <= 1e6)) throw new Eroare(`${ce} trebuie să fie mai mare decât 0.`); return v; };
  const dmy = iso => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
  const RANG = {zilei: 0, pronostic: 1, cupe: 2};
  const sorteazaBilete = l => l.sort((a, b) => (b.zi_raport || "").localeCompare(a.zi_raport || "") || (RANG[a.categorie] ?? 9) - (RANG[b.categorie] ?? 9) || (a.ordine || 0) - (b.ordine || 0));

  /* ---------------- ferestre: se deschid în clipa apăsării (altfel telefonul le blochează) */
  function fereastraGoala() { try { return window.open("", "_blank"); } catch (e) { return null; } }
  function duLa(w, url) { if (w && !w.closed) w.location.href = url; else window.location.href = url; }

  /* ================================================================== metodele cerute de interfață */
  const M = {};

  M.stare_initiala = async () => {
    const info = await infoAplicatie(), bio = citesteBio();
    const tine = localStorage.getItem(K_TINE) === "1" && (localStorage.getItem(K_SES) || (bio && bio.ct));
    return {versiune: (C.versiune || "") + " web", server_configurat: !!(C.url && C.cheie), contact: C.contact || "",
      pagina_bilet: info.pagina_bilet || "", versiune_termeni: C.versiune_termeni, actualizare: null, motor: false,
      delogare_minute: +(localStorage.getItem(K_DELOG) ?? 15), login_salvat: tine ? (localStorage.getItem(K_EMAIL) || "") : ""};
  };
  M.seteaza_delogare = async minute => {
    const m = parseInt(minute, 10);
    if (![15, 30, 60, 0].includes(m)) throw new Eroare("Valoare nepermisă pentru delogarea automată.");
    localStorage.setItem(K_DELOG, String(m)); return {delogare_minute: m};
  };
  M.actualizeaza_acum = async () => { throw new Eroare("Varianta web e mereu la zi: reîncarcă pagina."); };
  M.progres_actualizare = async () => ({gata: false, procent: 0, eroare: null});

  M.login = async (email, parola, tineMinte) => {
    email = String(email).trim();
    const r = await dupaLogin(await cerere("POST", "/auth/v1/token?grant_type=password", {email, password: parola}));
    if (tineMinte) {
      localStorage.setItem(K_TINE, "1"); localStorage.setItem(K_EMAIL, email);
      // seiful de parole al telefonului (Google Password Manager; pe iPhone, iCloud Keychain se oferă singur la formular)
      try { if (window.PasswordCredential) navigator.credentials.store(new PasswordCredential({id: email, password: parola, name: email})); } catch (e) { /* */ }
      const bio = citesteBio();
      if (bio && bio.email !== email) stergeBio();
      if ((!bio || bio.email !== email) && localStorage.getItem(K_BIO_REFUZ) !== email && await bioDisponibil()) {
        OFERTA = {email, parola};
        setTimeout(() => window.dispatchEvent(new CustomEvent("tbn-oferta-bio")), 900);
      }
    } else { [K_TINE, K_EMAIL, K_SES].forEach(k => localStorage.removeItem(k)); stergeBio(); }
    scrieSes();
    return r;
  };
  M.login_salvat = async () => {
    const bio = citesteBio();
    if (bio) {
      let a;
      try { a = await cerereBio(bio); }
      catch (e) { throw new Eroare(e && e.name === "NotAllowedError" ? "Confirmarea cu Face ID / amprenta a fost anulată. Încearcă din nou sau scrie parola." : "Face ID / amprenta nu a mers pe acest telefon. Scrie parola."); }
      if (bio.mod === "prf") {
        const prf = ((a.getClientExtensionResults().prf || {}).results || {}).first;
        if (!prf) throw new Eroare("Telefonul nu a dat cheia de deblocare. Scrie parola.");
        let d;
        try { d = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name: "AES-GCM", iv: din64(bio.iv)}, await cheieAes(prf), din64(bio.ct)))); }
        catch (e) { stergeBio(); throw new Eroare("Datele memorate nu s-au putut deschide. Scrie parola o dată."); }
        try { return await dupaLogin(await cerere("POST", "/auth/v1/token?grant_type=password", {email: d.email, password: d.parola})); }
        catch (e) { if (e.cod === 400) { stergeBio(); throw new Eroare("Parola s-a schimbat între timp. Scrie parola nouă o dată; apoi poți reactiva Face ID / amprenta."); } throw e; }
      }
    }
    let s = null; try { s = JSON.parse(localStorage.getItem(K_SES) || "null"); } catch (e) { /* */ }
    if (!s || !s.refresh_token) throw new Eroare("Nu există date memorate. Scrie parola.");
    try { return await dupaLogin(await cerere("POST", "/auth/v1/token?grant_type=refresh_token", {refresh_token: s.refresh_token})); }
    catch (e) { [K_SES].forEach(k => localStorage.removeItem(k)); throw new Eroare("Sesiunea memorată a expirat. Scrie parola o dată."); }
  };
  M.uita_login = async () => {
    let s = null; try { s = JSON.parse(localStorage.getItem(K_SES) || "null"); } catch (e) { /* */ }
    [K_TINE, K_EMAIL, K_SES, K_BIO_REFUZ].forEach(k => localStorage.removeItem(k)); stergeBio();
    if (s && s.access_token) { try { await cerere("POST", "/auth/v1/logout?scope=local", {}, s.access_token); } catch (e) { /* */ } }
    return {};
  };
  /* Face ID / amprentă: folosite de web_login.js */
  M.bio_stare = async () => { const b = citesteBio(); return {disponibil: await bioDisponibil(), activ: !!b, mod: b ? b.mod : "", email: b ? b.email : "", oferta: !!OFERTA}; };
  M.bio_activeaza = async parola => {   // din întrebarea de după login (parola e în memorie) sau din Preferințe (parola scrisă acum)
    let email, p;
    if (OFERTA && parola == null) { email = OFERTA.email; p = OFERTA.parola; }
    else {
      await cereCont(); email = SES.user.email; p = String(parola || "");
      await cerere("POST", "/auth/v1/token?grant_type=password", {email, password: p});   // verificăm parola înainte s-o memorăm
    }
    OFERTA = null;
    let mod;
    try { mod = await activeazaBio(email, p); }
    catch (e) { throw new Eroare(e && e.name === "NotAllowedError" ? "Activarea a fost anulată." : "Telefonul nu a permis Face ID / amprenta pentru această pagină."); }
    return {mod, mesaj: "Gata: data viitoare intri cu Face ID / amprenta."};
  };
  M.bio_refuza = async () => { if (OFERTA) localStorage.setItem(K_BIO_REFUZ, OFERTA.email); OFERTA = null; return {}; };
  M.bio_dezactiveaza = async () => {
    const b = citesteBio(); stergeBio();
    if (b && b.mod === "prf" && SES && localStorage.getItem(K_TINE) === "1") scrieSes();
    return {mesaj: "Intrarea cu Face ID / amprenta a fost oprită pe acest telefon."};
  };
  M.inregistrare = async (cod, nume, email, parola, acord, marketing) => {
    if (String(parola || "").length < 8) throw new Eroare("Parola trebuie să aibă cel puțin 8 caractere.");
    if (!acord) throw new Eroare("Trebuie să confirmi că ai cel puțin 18 ani și că accepți Termenii și Nota de informare.");
    const data = {cod_invitatie: String(cod).trim().toUpperCase(), nume: String(nume).trim(), acord_marketing: !!marketing, acord_termeni: C.versiune_termeni};
    const j = await cerere("POST", "/auth/v1/signup", {email: String(email).trim(), password: parola, data});
    if (j && !j.access_token && j.id) throw new Eroare("Contul a fost creat. Confirmă adresa din emailul primit, apoi intră în cont.");
    return dupaLogin(j);
  };
  M.recuperare_parola = async email => {
    await cerere("POST", "/auth/v1/recover", {email: String(email).trim()});
    return {mesaj: "Dacă adresa are cont, primește un email cu un cod de resetare. Scrie-l mai jos."};
  };
  /* Codul din email merge o singură dată. Dacă a trecut, dar parola nouă e refuzată (de ex. e aceeași cu cea veche),
     păstrăm în memorie sesiunea dată de cod: omul alege altă parolă fără să ceară alt cod. */
  let RECUPERARE = null;
  M.recuperare_confirma = async (email, cod, parolaNoua) => {
    if (String(parolaNoua || "").length < 8) throw new Eroare("Parola trebuie să aibă cel puțin 8 caractere.");
    const cheie = String(email).trim().toLowerCase() + "|" + String(cod).trim();
    let tok;
    if (RECUPERARE && RECUPERARE.cheie === cheie && RECUPERARE.expira > Date.now() / 1000 + 30) tok = RECUPERARE.token;
    else {
      const d = normalizeaza(await cerere("POST", "/auth/v1/verify", {type: "recovery", email: String(email).trim(), token: String(cod).trim()}));
      tok = d.access_token; RECUPERARE = {cheie, token: tok, expira: d.expires_at};
    }
    try { await cerere("PUT", "/auth/v1/user", {password: parolaNoua}, tok); }
    catch (e) {
      if (/diferită de cea veche/.test(e.message)) throw new Eroare("Parola nouă trebuie să fie diferită de cea veche. Alege alta și apasă din nou: codul din email rămâne bun.", e.cod);
      throw e;
    }
    RECUPERARE = null;
    return dupaLogin(await cerere("POST", "/auth/v1/token?grant_type=password", {email: String(email).trim(), password: parolaNoua}));
  };
  M.schimba_parola = async parolaNoua => {
    if (String(parolaNoua || "").length < 8) throw new Eroare("Parola trebuie să aibă cel puțin 8 caractere.");
    await cerere("PUT", "/auth/v1/user", {password: parolaNoua}, await token());
    const b = citesteBio(); if (b && b.mod === "prf") stergeBio();   // parola memorată pentru Face ID nu mai e bună
    return {mesaj: "Parola a fost schimbată." + (b && b.mod === "prf" ? " Intrarea cu Face ID / amprenta se reactivează la următoarea intrare cu parola." : "")};
  };
  M.logout = async () => {
    // cu „Ține-mă minte”, sesiunea memorată rămâne (ca parola memorată din aplicația de calculator); altfel se închide pe server
    if (SES && localStorage.getItem(K_TINE) !== "1") { try { await cerere("POST", "/auth/v1/logout?scope=local", {}, SES.access_token); } catch (e) { /* */ } }
    SES = null; PROFIL = null; sessionStorage.removeItem(K_SES);
    return {};
  };
  M.accepta_termeni = async () => { await cereCont(); await rpc("accepta_termeni", {versiune: C.versiune_termeni}); PROFIL = await profil(); return {profil: PROFIL}; };
  M.sterge_contul_meu = async () => {
    await cereCont(); await rpc("sterge_contul_meu");
    SES = null; PROFIL = null; sessionStorage.removeItem(K_SES); [K_TINE, K_EMAIL, K_SES, K_BIO, K_BIO_REFUZ].forEach(k => localStorage.removeItem(k));
    return {mesaj: "Contul și datele tale au fost șterse."};
  };
  M.seteaza_notificari = async activ => { await cereCont(); await rpc("seteaza_notificari", {valoare: !!activ}); PROFIL = await profil(); return {profil: PROFIL, mesaj: "Salvat."}; };
  M.seteaza_marketing = async activ => { await cereCont(); await rpc("seteaza_marketing", {valoare: !!activ}); PROFIL = await profil(); return {profil: PROFIL}; };
  M.ligi_preferinte = async () => {
    await cereCont();
    const disp = (await rpc("ligi_disponibile")) || [];
    const cunoscute = [["Premier League", "campionat"], ["LaLiga", "campionat"], ["Bundesliga", "campionat"], ["Serie A", "campionat"], ["Ligue 1", "campionat"],
      ["Championship", "campionat"], ["Superliga României", "campionat"], ["Eredivisie", "campionat"], ["Liga Portugal", "campionat"], ["Pro League Belgia", "campionat"],
      ["Süper Lig", "campionat"], ["Premiership Scoția", "campionat"], ["Champions League", "cupe"], ["Europa League", "cupe"], ["Conference League", "cupe"], ["Cupa României", "cupe"]];
    const vazute = new Set(disp.map(d => d.competitie));
    cunoscute.forEach(([c, s]) => { if (!vazute.has(c)) disp.push({competitie: c, sursa: s}); });
    return {ligi: disp, alese: PROFIL.ligi_preferate || [],
      sporturi: [{cod: "fotbal", nume: "Fotbal", ic: "⚽", activ: true}, {cod: "baschet", nume: "Baschet · NBA și Euroliga", ic: "🏀", activ: false},
        {cod: "handbal", nume: "Handbal", ic: "🤾", activ: false}, {cod: "tenis", nume: "Tenis", ic: "🎾", activ: false}],
      sporturi_alese: PROFIL.sporturi_preferate || ["fotbal"]};
  };
  M.seteaza_ligi_preferate = async (ligi, sporturi) => {
    await cereCont();
    await rpc("seteaza_ligi_preferate", {ligi: (ligi || []).map(x => String(x).slice(0, 80)).slice(0, 40)});
    if (sporturi != null) await rpc("seteaza_sporturi_preferate", {sporturi: sporturi.map(x => String(x).slice(0, 20)).slice(0, 10)});
    PROFIL = await profil();
    return {profil: PROFIL, mesaj: "Preferințele au fost salvate."};
  };

  /* ---------------- Telegram (doar partea clientului) */
  M.telegram_contul_meu = async () => { await cereCont(); return (await rpc("telegram_contul_meu")) || {}; };
  M.telegram_conecteaza = async () => {
    const w = fereastraGoala();
    try {
      await cereCont(); const r = await rpc("cod_telegram"); const url = `https://t.me/${r.bot}?start=${r.cod}`;
      duLa(w, url);
      return {url, mesaj: "S-a deschis Telegram: apasă Start în conversația cu botul (codul e valabil 10 minute)."};
    } catch (e) { if (w) w.close(); throw e; }
  };
  M.telegram_deconecteaza = async () => { await cereCont(); await rpc("deconecteaza_telegram"); return {mesaj: "Te-ai deconectat de la Telegram."}; };
  M.deschide_legal = async () => { window.open("legal.html", "_blank"); return {}; };

  /* ---------------- bilete și rezultate */
  M.bilete = async (zile = 21) => {
    await cereCont();
    const lista = await select("bilete", `select=*&zi_raport=gte.${ziMinus(parseInt(zile, 10) || 21)}&order=zi_raport.desc,categorie.asc,ordine.asc`);
    return {bilete: sorteazaBilete(lista), profil: PROFIL};
  };
  M.actualizeaza_rezultate = async () => {
    await cereCont();
    return {mesaj: "Am adus ultimele scoruri de pe server. Pe telefon, rezultatele se actualizează singure, la fiecare 30 de minute.", noi: 0};
  };
  M.ligi_generator = async () => {
    await cereCont();
    const folosit = tip() === "free" ? !!(await rpc("generare_free_folosita")) : false;
    return {ligi: (await rpc("ligi_generator")) || [], tip: tip(), folosit_azi: folosit};
  };
  const paramGen = (mod, ligi, piete, perioada, exclus) => ({p_mod: String(mod), p_ligi: (ligi || []).map(String), p_piete: (piete || []).map(String),
    p_perioada: String(perioada), p_exclus: (exclus || []).map(x => parseInt(x, 10))});
  M.numar_potrivite = async (mod, ligi, piete, perioada, exclus) => { await cereCont(); return {n: await rpc("numar_meciuri_potrivite", paramGen(mod, ligi, piete, perioada, exclus))}; };
  M.genereaza_bilet = async (mod, n, ligi, piete, perioada, exclus, varianta) => {
    await cereCont();
    const p = Object.assign(paramGen(mod, ligi, piete, perioada, exclus), {p_n: parseInt(n, 10), p_varianta: parseInt(varianta || 0, 10)});
    return {bilet: (await rpc("genereaza_bilet", p)) || {nGenerat: 0, selectii: []}};
  };
  M.bilete_mele = async () => {
    await cereCont();
    const lista = await select("bilete_utilizator", "select=*&order=creat.desc&limit=100");
    const deschise = lista.filter(b => !b.inchis);
    const ids = [...new Set(deschise.flatMap(b => b.selectii.filter(s => !VERDICTE_FINALE.includes(s.verdict)).map(s => s.id)))].sort((a, b) => a - b);
    const meciuri = {};
    for (let i = 0; i < ids.length; i += 200) for (const m of (await rpc("rezultate_meciuri", {ids: ids.slice(i, i + 200)})) || []) meciuri[m.id] = m;
    for (const b of deschise) {
      let schimbat = false;
      for (const s of b.selectii) {
        const m = meciuri[s.id]; if (!m || VERDICTE_FINALE.includes(s.verdict)) continue;
        const v = verdictDinMeci(s.cod, m), scor = m.scor || (m.stare === "live" ? "live" : "");
        if (v !== (s.verdict || "in_curs") || scor !== (s.scor || "")) { s.verdict = v; s.scor = scor; schimbat = true; }
      }
      if (schimbat) {
        b.stare = stareBilet(b.selectii); b.inchis = b.selectii.every(s => VERDICTE_FINALE.includes(s.verdict));
        try { await actualizeaza("bilete_utilizator", `id=eq.${b.id}`, {selectii: b.selectii, stare: b.stare, inchis: b.inchis}); } catch (e) { /* se reîncearcă data viitoare */ }
      }
    }
    return {bilete: lista};
  };
  M.salveaza_bilet_meu = async bilet => {
    await cereCont();
    const mod = (bilet || {}).mod;
    if (!["prudent", "echilibrat", "visator", "superdreamer", "strategie"].includes(mod)) throw new Eroare("Tip de bilet necunoscut.");
    if (mod === "strategie" && !(await rpc("strategie_permis"))) throw new Eroare("„Din zona mea de confort” nu e disponibilă pentru contul tău.");
    if (mod === "superdreamer" && tip() !== "premium") throw new Eroare("Biletele Super Dreamer sunt incluse în contul Premium.");
    const chei = ["id", "competitie", "ora", "gazde", "oaspeti", "cod", "piata", "sansa", "cota", "cota_est", "sursa_cota", "motiv"];
    const selectii = (bilet.selectii || []).slice(0, 20).map(x => { const o = {}; chei.forEach(k => { o[k] = x[k] === undefined ? null : x[k]; }); o.verdict = "in_curs"; return o; });
    if (!selectii.length) throw new Eroare("Biletul nu are meciuri.");
    const sansa = Math.round(selectii.reduce((p, x) => p * (parseFloat(x.sansa) || 0), 1) * 1e6) / 1e6;
    const r = {titlu: String(bilet.titlu || "Biletul meu").slice(0, 120), mod, ligi: (bilet.ligi || []).map(x => String(x).slice(0, 80)).slice(0, 30), sansa, selectii};
    return {bilet: (await insereaza("bilete_utilizator", [r]))[0], mesaj: "Selecția a fost salvată: o găsești în „Biletele mele”, cu verificarea după meciuri."};
  };
  M.sterge_bilet_meu = async id => { await cereCont(); await sterge("bilete_utilizator", `id=eq.${parseInt(id, 10)}`); return {}; };

  M.rapoarte = async () => {
    await cereCont();
    const rap = await select("rapoarte", "select=*&order=zi.desc,tip.asc&limit=40");
    let statistici = {};
    if (rap.length) {
      try {
        const min = rap.map(r => r.zi).sort()[0];
        const bilete = await select("bilete", `select=zi_raport,stare,selectii&zi_raport=gte.${min}`);
        const zile = {};
        for (const b of bilete) {
          const sel = b.selectii || [];
          const z = zile[b.zi_raport] || (zile[b.zi_raport] = {pron: {}, bilete: 0, bc: 0, bp: 0, fin: 0});
          z.bilete++; z.fin += sel.length && sel.every(x => VERDICTE_FINALE.includes(x.verdict)) ? 1 : 0;
          z.bc += b.stare === "castigat" ? 1 : 0; z.bp += b.stare === "pierdut" ? 1 : 0;
          sel.forEach(x => { z.pron[`${x.id}|${x.cod}`] = x.verdict || "in_curs"; });
        }
        for (const [zi, z] of Object.entries(zile)) {
          const v = Object.values(z.pron), mc = v.filter(x => x === "bun").length, mp = v.filter(x => x === "rau").length;
          statistici[zi] = {meciuri: v.length, castigate: mc, pierdute: mp, bilete: z.bilete, bilete_castigate: z.bc, bilete_pierdute: z.bp,
            finalizate: z.fin, active: z.bilete - z.fin, procent: mc + mp ? Math.round(1000 * mc / (mc + mp)) / 10 : null};
        }
      } catch (e) { statistici = {}; }
    }
    return {rapoarte: rap, statistici};
  };
  M.deschide_verificare = async (mod = "propunere", zi = "", id = "") => {
    if (!["propunere", "mele"].includes(mod)) throw new Eroare("Tip de verificare necunoscut.");
    window.open(`verificare.html?mod=${encodeURIComponent(mod)}&zi=${encodeURIComponent(String(zi || "").slice(0, 10))}&id=${encodeURIComponent(String(id || "").slice(0, 40))}`, "_blank");
    return {};
  };
  M.inchide_verificare = async () => ({inchise: 0});
  M.verificare_bilete = async (mod, zi, id) => {
    await cereCont();
    mod = mod || "propunere";
    const d = new Date(), acum = `azi la ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    let lista, titlu;
    if (mod === "mele") {
      lista = await select("bilete_utilizator", `select=*&id=eq.${parseInt(id, 10)}`);
      lista.forEach(b => { b.categorie = "mele"; b.titlu = b.titlu || `Selecția mea · ${(b.selectii || []).length} meciuri`; });
      const zb = lista.length ? String(lista[0].creat || "").slice(0, 10) : "";
      titlu = zb ? `Selecția mea din ${dmy(zb)}` : "Selecția mea";
    } else {
      zi = String(zi || azi()).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(zi)) throw new Eroare("Zi necunoscută.");
      lista = sorteazaBilete(await select("bilete", `select=*&zi_raport=eq.${zi}&order=ordine.asc`));
      lista.forEach(b => { if (b.categorie === "cupe" && !String(b.titlu || "").startsWith("Cupe")) b.titlu = `Cupe · ${b.titlu}`; });
      const ZILE = ["duminică", "luni", "marți", "miercuri", "joi", "vineri", "sâmbătă"];
      titlu = `Propunerea din ${ZILE[new Date(zi + "T12:00:00").getDay()]}, ${dmy(zi)}`;
    }
    for (const b of lista) {
      const cote = (b.selectii || []).map(x => parseFloat(x.cota || x.cota_est || 0));
      b.cota_totala = cote.length && cote.every(Boolean) ? r2(cote.reduce((p, c) => p * c, 1)) : null;
      if (b.sansa != null) b.sansa = parseFloat(b.sansa);
    }
    const ligi = [];
    lista.forEach(b => (b.selectii || []).forEach(x => { if (x.competitie && !ligi.includes(x.competitie)) ligi.push(x.competitie); }));
    return {titlu, descriere: ligi.slice(0, 8).join(" · "), actualizat: acum, bilete: lista};
  };
  M.performanta = async (zile = 30) => { await cereCont(); return {perf: await rpc("performanta", {zile: parseInt(zile, 10) || 0})}; };

  /* ---------------- zona mea de confort, bugete */
  M.strategie_acces = async () => { await cereCont(); const app = await infoAplicatie(); return {permis: !!(await rpc("strategie_permis")), dezvoltare: app.strategie_dezvoltare !== false}; };
  M.strategia = async (n = 8, bilete = 1, sursa = "combinat", valoare = false) => {
    await cereCont(); if (!["combinat", "personal", "global"].includes(sursa)) sursa = "combinat";
    return {strategie: (await rpc("strategia_mea", {p_n: parseInt(n, 10), p_bilete: parseInt(bilete, 10), p_sursa: sursa, p_valoare: !!valoare})) || {}};
  };
  M.strategie_buget = async () => { await cereCont(); return {sb: (await rpc("strategie_buget")) || {}}; };
  M.strategie_joaca = async (bilet, miza) => {
    await cereCont();
    if (bilet && typeof bilet === "object") bilet = (await M.salveaza_bilet_meu(Object.assign({}, bilet, {mod: "strategie"}))).bilet.id;
    const v = mizaValida(miza);
    const d = (await rpc("strategie_joaca", {p_bilet: parseInt(bilet, 10), p_miza: v})) || {};
    const lei = String(d.miza ?? v).replace(/\.?0+$/, "");
    return Object.assign({mesaj: `Biletul a fost jucat din bugetul virtual al strategiei: ${lei} lei. Îl urmărești mai jos, la „Biletele strategiei”.`, id: bilet}, d);
  };
  M.strategie_reincarca = async () => { await cereCont(); return Object.assign({mesaj: "Bugetul virtual al strategiei a fost reîncărcat cu 100 lei."}, (await rpc("strategie_reincarca")) || {}); };
  M.buget_acces = async () => { await cereCont(); const app = await infoAplicatie(); return {permis: !!(await rpc("buget_permis")), dezvoltare: app.buget_dezvoltare !== false}; };
  M.buget = async luni => { await cereCont(); return {buget: (await rpc("bugetul_meu", luni ? {p_luni: String(luni).slice(0, 10)} : {})) || {}}; };
  M.buget_raport = async luni => { await cereCont(); return (await rpc("buget_rapoarte_lista", luni ? {p_luni: String(luni).slice(0, 10)} : {})) || {}; };
  M.buget_seteaza = async (mod, stil) => {
    await cereCont();
    const r = (await rpc("buget_seteaza", {p_mod: String(mod), p_stil: String(stil)})) || {};
    const z = String(r.de_la || ""), zi = z.length >= 10 ? `${z.slice(8, 10)}.${z.slice(5, 7)}` : "";
    return Object.assign({mesaj: r.imediat ? "Stilul se aplică din săptămâna aceasta (încă nu se pusese nicio miză)." : `Stilul a fost salvat și se aplică de luni, ${zi}.`}, r);
  };
  M.buget_reincarca = async () => { await cereCont(); return Object.assign({mesaj: "Contul virtual a fost reîncărcat cu 100 lei."}, (await rpc("buget_reincarca")) || {}); };
  M.buget_tips = async () => { await cereCont(); return {tbn: (await rpc("bugetul_tips")) || {}}; };
  M.buget_tips_zile = async () => { await cereCont(); return {zile: (await rpc("buget_tips_zile")) || {}}; };
  M.semafor = async () => { await cereCont(); return {repere: (await rpc("semafor_repere")) || {}}; };
  M.buget_suma_reala = async (id, suma) => {
    await cereCont();
    const v = suma == null || suma === "" ? null : r2(nr(suma, "Suma încasată")); if (v != null && v < 0) throw new Eroare("Suma încasată nu poate fi negativă.");
    await rpc("buget_suma_reala", {p_id: parseInt(id, 10), p_suma: v});
    return {mesaj: v != null ? "Suma încasată a fost salvată." : "Revine la suma calculată de aplicație."};
  };
  M.deschide_ghid = async (nume = "buget_virtual") => {
    const ok = ["buget_virtual", "pronosticuri", "verificare", "performanta", "selectia_proprie", "bilant", "strategie", "preferinte"];
    if (!ok.includes(String(nume))) throw new Eroare("Ghid necunoscut.");
    window.open(`ghid_${nume}.pdf`, "_blank"); return {};
  };

  /* ---------------- Banii mei → Bani reali */
  M.bilant_acces = async () => { await cereCont(); const app = await infoAplicatie(); return {permis: !!(await rpc("bilant_permis")), dezvoltare: app.bilant_dezvoltare !== false}; };
  M.bilant_mize = async () => {
    await cereCont();
    const rows = await select("bilant_pariuri", "select=id,sursa,bilet_id,miza,cota,casa,nota,castig_manual");
    const mize = {}; rows.forEach(r => { mize[`${r.sursa}:${r.bilet_id}`] = r; }); return {mize};
  };
  M.bilant_joaca = async (sursa, biletId, miza, cota, casa = "", nota = "", castigManual = null) => {
    await cereCont();
    if (!["bilet", "mele"].includes(sursa)) throw new Eroare("Bilet necunoscut.");
    miza = mizaValida(miza, "Suma investită"); cota = Math.round(nr(cota, "Cota") * 1000) / 1000;
    if (!(miza > 0 && miza <= 1e6)) throw new Eroare("Suma investită trebuie să fie mai mare decât 0.");
    if (!(cota >= 1 && cota <= 1e5)) throw new Eroare("Cota trebuie să fie cel puțin 1,00.");
    let cm = null;
    if (castigManual != null && castigManual !== "") { cm = r2(nr(castigManual, "Câștigul")); if (cm < 0) throw new Eroare("Câștigul nu poate fi negativ."); }
    await insereaza("bilant_pariuri", [{utilizator: uid(), sursa, bilet_id: parseInt(biletId, 10), miza, cota, casa: String(casa || "").slice(0, 60) || null,
      nota: String(nota || "").slice(0, 300) || null, castig_manual: cm}], "utilizator,sursa,bilet_id", false);
    return {mesaj: "Biletul a fost trecut în Banii mei → Bani reali."};
  };
  M.bilant_sterge = async (sursa, biletId) => {
    await cereCont();
    if (!["bilet", "mele"].includes(sursa)) throw new Eroare("Bilet necunoscut.");
    await sterge("bilant_pariuri", `sursa=eq.${sursa}&bilet_id=eq.${parseInt(biletId, 10)}`);
    return {mesaj: "Biletul a fost scos din Banii mei → Bani reali."};
  };
  M.seteaza_buget = async valoare => {
    await cereCont();
    if (valoare == null || valoare === "" || valoare === 0 || valoare === "0") { await sterge("bilant_buget", `utilizator=eq.${uid()}`); return {mesaj: "Bugetul lunar a fost scos."}; }
    const v = r2(nr(valoare, "Bugetul")); if (!(v > 0)) throw new Eroare("Bugetul trebuie să fie mai mare decât 0.");
    await insereaza("bilant_buget", [{utilizator: uid(), buget_lunar: v, actualizat: new Date().toISOString()}], "utilizator", false);
    return {mesaj: `Bugetul lunar: ${v.toLocaleString("ro-RO", {minimumFractionDigits: 2, maximumFractionDigits: 2})} lei.`};
  };
  M.bilant = async (zile = 0) => {
    await cereCont();
    const rows = await select("bilant_pariuri", "select=*&order=jucat_la.desc");
    const bug = await select("bilant_buget", "select=buget_lunar");
    const bilete = {};
    for (const [sursa, tabel] of [["bilet", "bilete"], ["mele", "bilete_utilizator"]]) {
      const ids = [...new Set(rows.filter(r => r.sursa === sursa).map(r => r.bilet_id))].sort((a, b) => a - b);
      for (let i = 0; i < ids.length; i += 150) for (const b of await select(tabel, `select=*&id=in.(${ids.slice(i, i + 150).join(",")})`)) bilete[`${sursa}:${b.id}`] = b;
    }
    const lista = rows.map(r => {
      const b = bilete[`${r.sursa}:${r.bilet_id}`], sel = (b || {}).selectii || [], stare = (b || {}).stare || "in_curs";
      const miza = parseFloat(r.miza), cota = parseFloat(r.cota);
      let ret;
      if (r.castig_manual != null) ret = parseFloat(r.castig_manual);
      else if (stare === "castigat") { let f = 1; sel.forEach(x => { const c = parseFloat(x.cota || x.cota_est || 0); if (x.verdict === "anulat" && c > 1) f /= c; }); ret = r2(miza * cota * f); }
      else if (stare === "pierdut") ret = 0;
      else if (stare === "anulat") ret = miza;
      else ret = null;
      let titlu, zi;
      if (!b) { titlu = "Bilet indisponibil"; zi = ""; }
      else if (r.sursa === "mele") { titlu = b.titlu || `Selecția mea · ${sel.length} meciuri`; zi = String(b.creat || "").slice(0, 10); }
      else { titlu = (b.categorie === "cupe" ? "Cupe · " : "") + String(b.titlu || ""); zi = b.zi_raport || ""; }
      return {sursa: r.sursa, bilet_id: r.bilet_id, titlu, zi, stare, mod: (b || {}).mod, categorie: (b || {}).categorie || "mele",
        meciuri: sel.length, jucate: sel.filter(x => VERDICTE_FINALE.includes(x.verdict)).length, miza, cota, casa: r.casa || "", nota: r.nota || "",
        manual: r.castig_manual != null, returnat: ret, profit: ret == null ? null : r2(ret - miza), jucat_la: r.jucat_la};
    });
    const luna = azi().slice(0, 7), lunaLui = s => ziIso(new Date(s)).slice(0, 7);
    const filtrata = parseInt(zile, 10) > 0 ? lista.filter(x => new Date(x.jucat_la) >= new Date(Date.now() - parseInt(zile, 10) * 864e5)) : lista;
    return {lista: filtrata, buget: bug.length ? parseFloat(bug[0].buget_lunar) : null,
      cheltuit_luna: r2(rows.filter(r => lunaLui(r.jucat_la) === luna).reduce((s, r) => s + parseFloat(r.miza), 0)),
      profit_luna: r2(lista.filter(x => x.profit != null && lunaLui(x.jucat_la) === luna).reduce((s, x) => s + x.profit, 0))};
  };

  /* ---------------- fișiere, QR, printare */
  M.deschide_pdf = async cale => {
    const w = fereastraGoala();
    try {
      await cereCont();
      const blob = await cerere("GET", `/storage/v1/object/authenticated/rapoarte/${String(cale).split("/").map(encodeURIComponent).join("/")}`, undefined, await token(), null, true);
      duLa(w, URL.createObjectURL(new Blob([blob], {type: "application/pdf"})));
      return {};
    } catch (e) { if (w) w.close(); throw e; }
  };
  M.qr_svg = async text => {
    if (typeof window.qrcode !== "function") throw new Eroare("Codul QR nu a putut fi generat.");
    const q = window.qrcode(0, "M"); q.addData(String(text || "").slice(0, 2300), "Byte"); q.make();
    return {svg: q.createSvgTag(4, 16)};
  };
  M.printeaza = async html => {
    const w = fereastraGoala();
    if (!w) throw new Eroare("Browserul a blocat fereastra de printare. Permite ferestrele noi pentru această pagină.");
    w.document.open(); w.document.write(html); w.document.close();
    return {};
  };

  /* ---------------- ce rămâne doar în aplicația de calculator */
  ["sistem", "sistem_seteaza", "footballdata_stare", "footballdata_salveaza", "buget_tips_reincarca", "salveaza_strategie_acces", "salveaza_buget_acces",
    "salveaza_bilant_acces", "telegram_stare", "telegram_salveaza", "telegram_verifica", "telegram_test", "telegram_sincronizeaza", "telegram_publica_acum",
    "test_notificare", "sterge_client", "info_versiuni", "publica_versiune", "clienti", "modifica_client", "invitatii", "creeaza_invitatie", "revoca_invitatie",
    "text_invitatie", "trimite_invitatie", "setari", "salveaza_email", "salveaza_aplicatie", "cote_setari", "salveaza_cote", "programare",
    "activeaza_programare", "opreste_programare", "deschide_folder", "ruleaza", "jurnal", "opreste"].forEach(m => { M[m] = async () => { throw new Eroare(FARA_ADMIN); }; });

  /* fiecare metodă întoarce {ok: true, ...} sau {ok: false, eroare, cod}, ca în aplicația de calculator */
  const API = {};
  for (const [nume, fn] of Object.entries(M)) {
    API[nume] = (...a) => {
      let p;
      try { p = fn(...a); } catch (e) { p = Promise.reject(e); }
      return Promise.resolve(p).then(r => Object.assign({ok: true}, r && typeof r === "object" && !Array.isArray(r) ? r : {date: r}),
        e => { if (e && e.cod === 401) { SES = null; PROFIL = null; } return {ok: false, eroare: (e && e.message) || "Eroare necunoscută.", cod: (e && e.cod) || 0}; });
    };
  }
  window.WEB_API = new Proxy(API, {get: (t, k) => t[k] || (async () => ({ok: false, eroare: "Funcția nu există în varianta web."}))});
  window.WEB_API_INTERN = {evalueaza, verdictDinMeci, stareBilet};  // pentru testele automate
})();
