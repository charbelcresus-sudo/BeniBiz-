/**
 * BéniBiz - App.js
 * Version: 4.0 (Ajout: système vérification entrepreneur, panel admin temporaire)
 * Auteur: David Redd
 */

// ======================================
// 1. UTILITAIRES & VALIDATION
// ======================================
const Utils = {
  sanitize(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  },

  validateWhatsapp(whatsapp) {
    const re = /^\+229\d{8}$/;
    return re.test(whatsapp);
  },

  validateEmail(email) {
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(email);
  },

  readImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  },

  safeSet(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify(data));
      return true;
    } catch (e) {
      console.error('localStorage error:', e);
      return false;
    }
  },

  safeGet(key, defaultValue = []) {
    try {
      const data = localStorage.getItem(key);
      return data ? JSON.parse(data) : defaultValue;
    } catch (e) {
      console.error('localStorage parse error:', e);
      return defaultValue;
    }
  },

  // ✅ Compteur animé : fait défiler un chiffre de 0 à target
  countUp(element, target, duration = 1000) {
    if (!element) return;
    const start = 0;
    const startTime = performance.now();
    const update = (currentTime) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // Ease out cubic
      const ease = 1 - Math.pow(1 - progress, 3);
      element.textContent = Math.floor(ease * target);
      if (progress < 1) requestAnimationFrame(update);
      else element.textContent = target;
    };
    requestAnimationFrame(update);
  }
};

// ======================================
// 2. GESTION UTILISATEUR
// ======================================
const UserManager = {
  getCurrent() {
    return Utils.safeGet('entrepreneurConnecte', null);
  },

  logout() {
    localStorage.removeItem('entrepreneurConnecte');
    window.location.href = 'connexion.html';
  },

  hashPassword(password) {
    const salt = 'BeniBiz2024!';
    return btoa(password + salt);
  },

  checkUniqueEmail(email) {
    const entrepreneurs = Utils.safeGet('entrepreneurs');
    return !entrepreneurs.some(u => u.email.toLowerCase() === email.toLowerCase());
  },

  generateCode() {
    return Math.floor(100000 + Math.random() * 900000).toString();
  },

  storeVerifyCode(email, code) {
    const data = { code, timestamp: Date.now(), attempts: 0 };
    sessionStorage.setItem(`verify_${email.toLowerCase()}`, JSON.stringify(data));
  },

  verifyCode(email, inputCode) {
    const key = `verify_${email.toLowerCase()}`;
    const stored = sessionStorage.getItem(key);
    if (!stored) return { valid: false, reason: 'Code expiré ou non trouvé' };

    try {
      const data = JSON.parse(stored);
      if (Date.now() - data.timestamp > 5 * 60 * 1000) {
        sessionStorage.removeItem(key);
        return { valid: false, reason: 'Code expiré' };
      }
      if (data.attempts >= 3) {
        return { valid: false, reason: 'Trop d\'erreurs. Renvoyez' };
      }
      if (data.code === inputCode.trim()) {
        sessionStorage.removeItem(key);
        return { valid: true };
      } else {
        data.attempts++;
        sessionStorage.setItem(key, JSON.stringify(data));
        return { valid: false, reason: 'Code incorrect' };
      }
    } catch (e) {
      return { valid: false, reason: 'Erreur vérification' };
    }
  },

  register(data) {
    const entrepreneurs = Utils.safeGet('entrepreneurs');
    const hashedPwd = this.hashPassword(data.password);
    const user = {
      id: Date.now(),
      nom: data.nom,
      email: data.email,
      passwordHash: hashedPwd,
      statut: 'non_verifie', // ✅ Statut par défaut à l'inscription
      ...data
    };
    entrepreneurs.push(user);
    Utils.safeSet('entrepreneurs', entrepreneurs);
    Utils.safeSet('entrepreneurConnecte', user);
    return user;
  },

  // ✅ CORRECTION: fonction login ajoutée
  login(email, password) {
    const entrepreneurs = Utils.safeGet('entrepreneurs');
    const user = entrepreneurs.find(u => u.email.toLowerCase() === email.toLowerCase());
    if (!user) return { success: false, reason: 'Email non trouvé' };
    if (user.passwordHash !== this.hashPassword(password)) {
      return { success: false, reason: 'Mot de passe incorrect' };
    }
    Utils.safeSet('entrepreneurConnecte', user);
    return { success: true, user };
  }
};

// ======================================
// 3. VÉRIFICATION ENTREPRENEUR
// ======================================
const VerificationManager = {

  // Mot de passe admin temporaire (Phase 1 - local uniquement)
  ADMIN_PASSWORD: 'BeniBiz@Admin2026',

  submit(userId, data) {
    const entrepreneurs = Utils.safeGet('entrepreneurs');
    const idx = entrepreneurs.findIndex(u => u.id === userId);
    if (idx === -1) return false;
    entrepreneurs[idx].statut = 'en_attente';
    entrepreneurs[idx].verification = {
      ...data,
      dateSubmission: Date.now()
    };
    Utils.safeSet('entrepreneurs', entrepreneurs);
    Utils.safeSet('entrepreneurConnecte', entrepreneurs[idx]);
    return true;
  },

  approve(userId) {
    const entrepreneurs = Utils.safeGet('entrepreneurs');
    const idx = entrepreneurs.findIndex(u => u.id === userId);
    if (idx === -1) return false;
    entrepreneurs[idx].statut = 'approuve';
    entrepreneurs[idx].verification.dateDecision = Date.now();
    Utils.safeSet('entrepreneurs', entrepreneurs);
    return true;
  },

  reject(userId, motif) {
    const entrepreneurs = Utils.safeGet('entrepreneurs');
    const idx = entrepreneurs.findIndex(u => u.id === userId);
    if (idx === -1) return false;
    entrepreneurs[idx].statut = 'rejete';
    entrepreneurs[idx].verification.dateDecision = Date.now();
    entrepreneurs[idx].verification.motifRejet = motif;
    Utils.safeSet('entrepreneurs', entrepreneurs);
    return true;
  },

  getPending() {
    return Utils.safeGet('entrepreneurs').filter(u => u.statut === 'en_attente');
  },

  getAll() {
    return Utils.safeGet('entrepreneurs').filter(u => u.statut !== undefined);
  },

  checkAdmin(password) {
    return password === this.ADMIN_PASSWORD;
  }
};


if (document.getElementById('signup-phase')) {
  const message = document.getElementById('message-status');
  let resendCooldown = 0;

  // ✅ CORRECTION: showPhase gère maintenant display:none
  function showPhase(phaseId) {
    document.querySelectorAll('.phase').forEach(p => {
      p.classList.remove('active');
      p.style.display = 'none';
    });
    const target = document.getElementById(phaseId);
    target.style.display = 'block';
    target.classList.add('active');
  }

  document.getElementById('btn-signup').addEventListener('click', () => {
    const nom = Utils.sanitize(document.getElementById('nom').value);
    const prenom = Utils.sanitize(document.getElementById('prenom').value);
    const email = document.getElementById('email-signup').value.trim();
    const password = document.getElementById('password').value;
    const confirmPwd = document.getElementById('confirm-password').value;

    if (!nom || !prenom || !email || !password) {
      message.textContent = 'Remplissez tous les champs';
      message.className = 'erreur';
      return;
    }
    if (!Utils.validateEmail(email)) {
      message.textContent = 'Email invalide';
      message.className = 'erreur';
      return;
    }
    if (password.length < 6) {
      message.textContent = 'Mot de passe trop court (min 6)';
      message.className = 'erreur';
      return;
    }
    if (password !== confirmPwd) {
      message.textContent = 'Mots de passe différents';
      message.className = 'erreur';
      return;
    }
    if (!UserManager.checkUniqueEmail(email)) {
      message.textContent = 'Email déjà utilisé';
      message.className = 'erreur';
      return;
    }

    const code = UserManager.generateCode();
    UserManager.storeVerifyCode(email, code);
    console.log(`Code généré pour ${email}: ${code}`);

    document.getElementById('email-display').textContent = email;
    showPhase('verify-phase');
    message.textContent = 'Code envoyé ! Vérifiez votre email.';
    message.className = 'succes';

    resendCooldown = 60;
    const btnResend = document.getElementById('btn-resend');
    const progress = document.getElementById('progress-resend');
    btnResend.disabled = true;
    progress.style.display = 'block';
    const interval = setInterval(() => {
      resendCooldown--;
      btnResend.textContent = `Renvoyer (${resendCooldown}s)`;
      document.getElementById('progress-bar').style.width = `${((60 - resendCooldown) / 60) * 100}%`;
      if (resendCooldown <= 0) {
        clearInterval(interval);
        btnResend.disabled = false;
        btnResend.textContent = 'Renvoyer code';
        progress.style.display = 'none';
      }
    }, 1000);
  });

  document.getElementById('btn-verify').addEventListener('click', () => {
    const email = document.getElementById('email-signup').value.trim();
    const codeInput = document.getElementById('code-input');
    const verifyMsg = document.getElementById('verify-message');

    const result = UserManager.verifyCode(email, codeInput.value);
    if (result.valid) {
      sessionStorage.setItem('tempSignup', JSON.stringify({
        nom: `${document.getElementById('nom').value} ${document.getElementById('prenom').value}`,
        email,
        password: document.getElementById('password').value
      }));
      document.getElementById('email-business').value = email;
      document.getElementById('password-business').value = UserManager.hashPassword(document.getElementById('password').value);
      document.getElementById('nom-business').value = `${document.getElementById('nom').value} ${document.getElementById('prenom').value}`;
      showPhase('business-form');
      codeInput.value = '';
    } else {
      verifyMsg.textContent = result.reason;
      verifyMsg.style.display = 'block';
      codeInput.focus();
    }
  });

  document.getElementById('btn-resend').addEventListener('click', () => {
    const email = document.getElementById('email-signup').value.trim();
    const code = UserManager.generateCode();
    UserManager.storeVerifyCode(email, code);
    console.log(`Code renvoyé pour ${email}: ${code}`);
    document.getElementById('verify-message').style.display = 'none';
    message.textContent = 'Code renvoyé !';
    message.className = 'succes';
    resendCooldown = 60;
    const btnResend = document.getElementById('btn-resend');
    const progress = document.getElementById('progress-resend');
    btnResend.disabled = true;
    progress.style.display = 'block';
    const interval = setInterval(() => {
      resendCooldown--;
      btnResend.textContent = `Renvoyer (${resendCooldown}s)`;
      document.getElementById('progress-bar').style.width = `${((60 - resendCooldown) / 60) * 100}%`;
      if (resendCooldown <= 0) {
        clearInterval(interval);
        btnResend.disabled = false;
        btnResend.textContent = 'Renvoyer code';
        progress.style.display = 'none';
      }
    }, 1000);
  });

  document.getElementById('business-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const tempData = JSON.parse(sessionStorage.getItem('tempSignup') || '{}');
    const data = {
      nom: tempData.nom,
      email: tempData.email,
      password: tempData.password,
      entreprise: Utils.sanitize(document.getElementById('entreprise').value),
      whatsapp: document.getElementById('whatsapp').value,
      ville: document.getElementById('ville').value,
      categorie: document.getElementById('categorie').value,
      description: Utils.sanitize(document.getElementById('description').value)
    };

    const msg = document.getElementById('message-status');
    msg.style.display = 'block';

    if (!data.entreprise || !data.whatsapp || !data.ville || !data.categorie || !data.description) {
      msg.textContent = 'Remplissez tous les champs business';
      msg.className = 'erreur';
      return;
    }
    if (!Utils.validateWhatsapp(data.whatsapp)) {
      msg.textContent = 'WhatsApp invalide (format: +229 suivi 8 chiffres)';
      msg.className = 'erreur';
      return;
    }

    const success = UserManager.register(data);
    if (success) {
      msg.textContent = '✅ Inscription réussie ! Redirection dans 3s...';
      msg.className = 'succes';
      sessionStorage.removeItem('tempSignup');
      setTimeout(() => window.location.href = 'publier.html', 3000);
    } else {
      msg.textContent = '❌ Erreur enregistrement. Vérifiez console.';
      msg.className = 'erreur';
    }
  });
}

// ======================================
// 4. PRODUITS
// ======================================
const ProduitManager = {
  getAll() { return Utils.safeGet('produits'); },
  getByEntrepreneur(id) {
    return this.getAll().filter(p => p.idEntrepreneur === id);
  },
  save(produit) {
    let produits = this.getAll();
    const existant = produits.find(p => p.id === produit.id);
    if (existant) {
      const index = produits.indexOf(existant);
      produits[index] = produit;
    } else {
      produit.id = Date.now();
      produits.push(produit);
    }
    return Utils.safeSet('produits', produits);
  },
  delete(id) {
    let produits = this.getAll();
    produits = produits.filter(p => p.id !== id);
    return Utils.safeSet('produits', produits);
  }
};

if (document.getElementById('form-produit')) {
  // ✅ Protection + vérification statut
  const userCheck = UserManager.getCurrent();
  if (!userCheck) {
    window.location.href = 'connexion.html';
  } else if (!userCheck.statut || userCheck.statut === 'non_verifie') {
    window.location.href = 'verification.html';
  } else if (userCheck.statut === 'en_attente') {
    window.location.href = 'tableau-bord.html';
  } else if (userCheck.statut === 'rejete') {
    window.location.href = 'verification.html';
  }

  const form = document.getElementById('form-produit');
  const message = document.getElementById('message-status-produit');
  const photoInput = document.getElementById('photo');

  // --- Gestion multi-images ---
  let imagesBase64 = [];

  // Conteneur preview (déjà dans le HTML)
  const previewContainer = document.getElementById('preview-container');
  previewContainer.innerHTML = '<div class="preview-images" id="preview-images"></div>';
  const previewImages = document.getElementById('preview-images');

  function renderPreviews() {
    previewImages.innerHTML = imagesBase64.map((src, i) => `
      <div class="preview-image-item">
        <img src="${src}" alt="Photo ${i+1}">
        <button type="button" class="btn-remove-img" onclick="removeImage(${i})">✕</button>
      </div>
    `).join('');
  }

  window.removeImage = (index) => {
    imagesBase64.splice(index, 1);
    renderPreviews();
  };

  // Permettre sélection multiple
  photoInput.setAttribute('multiple', 'multiple');

  photoInput?.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files);
    for (const file of files) {
      if (file.size > 2 * 1024 * 1024) {
        message.textContent = `"${file.name}" trop lourde (max 2Mo)`;
        message.className = 'erreur';
        continue;
      }
      try {
        const base64 = await Utils.readImage(file);
        imagesBase64.push(base64);
      } catch (err) {
        message.textContent = 'Erreur lecture photo';
        message.className = 'erreur';
      }
    }
    renderPreviews();
    photoInput.value = ''; // reset pour permettre re-sélection
  });

  // ✅ Pré-remplir si mode édition (?edit=id)
  const urlParams = new URLSearchParams(window.location.search);
  const editId = urlParams.get('edit');
  let editingProduit = null;

  if (editId) {
    editingProduit = ProduitManager.getAll().find(p => p.id === parseInt(editId));
    if (editingProduit) {
      document.querySelector('h2').textContent = 'Modifier le produit';
      document.getElementById('nom-produit').value = editingProduit.nom;
      document.getElementById('prix').value = editingProduit.prix;
      document.getElementById('categorie-produit').value = editingProduit.categorie;
      document.getElementById('description-produit').value = editingProduit.description;
      document.getElementById('ville-produit').value = editingProduit.ville;
      document.getElementById('whatsapp').value = editingProduit.whatsapp;
      document.querySelector('#form-produit button[type="submit"]').textContent = '✏️ Modifier le produit';
      photoInput.removeAttribute('required');
      if (editingProduit.photos && editingProduit.photos.length > 0) {
        imagesBase64 = [...editingProduit.photos];
      } else if (editingProduit.photo) {
        imagesBase64 = [editingProduit.photo];
      }
      renderPreviews();
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = UserManager.getCurrent();
    if (!user) {
      message.textContent = 'Connectez-vous d\'abord';
      message.className = 'erreur';
      return;
    }

    if (!editingProduit && imagesBase64.length === 0) {
      message.textContent = 'Ajoutez au moins une photo du produit';
      message.className = 'erreur';
      return;
    }

    const finalPhotos = imagesBase64.length > 0
      ? imagesBase64
      : (editingProduit ? (editingProduit.photos || [editingProduit.photo]) : []);

    const data = {
      idEntrepreneur: user.id,
      nom: Utils.sanitize(document.getElementById('nom-produit').value),
      prix: parseFloat(document.getElementById('prix').value),
      categorie: document.getElementById('categorie-produit').value,
      description: Utils.sanitize(document.getElementById('description-produit').value),
      ville: document.getElementById('ville-produit').value,
      whatsapp: document.getElementById('whatsapp').value,
      photos: finalPhotos,
      photo: finalPhotos[0] || null, // rétrocompat
      vues: editingProduit ? editingProduit.vues : 0
    };

    if (editingProduit) data.id = editingProduit.id;

    if (data.prix <= 0) {
      message.textContent = 'Prix invalide';
      message.className = 'erreur';
      return;
    }
    if (!Utils.validateWhatsapp(data.whatsapp)) {
      message.textContent = 'WhatsApp invalide';
      message.className = 'erreur';
      return;
    }

    const success = ProduitManager.save(data);
    if (success) {
      form.reset();
      imagesBase64 = [];
      renderPreviews();
      if (editingProduit) {
        message.textContent = '✅ Produit modifié ! Redirection...';
        message.className = 'succes';
        setTimeout(() => window.location.href = 'tableau-bord.html', 1500);
      } else {
        message.className = 'succes';
        message.innerHTML = `
          ✅ Produit publié avec succès !<br><br>
          <button class="btn-autre-produit" onclick="resetFormProduit()">➕ Publier un autre produit</button>
          <a href="tableau-bord.html" class="btn" style="display:block;text-align:center;margin-top:0.8rem;">📋 Voir mon tableau de bord</a>
        `;
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  });

  window.resetFormProduit = () => {
    form.reset();
    imagesBase64 = [];
    renderPreviews();
    message.textContent = '';
    message.className = '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
}

if (document.getElementById('liste-produits')) {
  const rechercheInput = document.getElementById('recherche');
  let debounceTimer;

  function afficherProduits(produitsFiltres = null) {
    const liste = document.getElementById('liste-produits');
    const produits = produitsFiltres || ProduitManager.getAll();

  liste.innerHTML = produits.map(p => {
      const photos = p.photos && p.photos.length > 0 ? p.photos : (p.photo ? [p.photo] : []);
      const galerieHtml = photos.length > 0
        ? `<div class="galerie-produit" id="galerie-${p.id}">
            ${photos.map((src, i) => `<img src="${src}" alt="${Utils.sanitize(p.nom)}" class="${i===0?'active':''}">`).join('')}
            ${photos.length > 1 ? `<div class="galerie-nav">${photos.map((_, i) => `<button class="galerie-dot ${i===0?'active':''}" onclick="changerPhoto('${p.id}',${i})"></button>`).join('')}</div>` : ''}
          </div>`
        : '<div class="no-photo">📦</div>';
      return `
      <div class="carte-produit">
        ${galerieHtml}
        <div class="info-produit">
          <h3>${Utils.sanitize(p.nom)}</h3>
          <p class="prix">${p.prix} FCFA</p>
          <p class="categorie">${p.categorie} • ${p.ville}</p>
          <p>${Utils.sanitize(p.description)}</p>
          <p class="vendeur">👀 ${p.vues || 0} vues</p>
          <button class="btn-contact" onclick="contacter('${p.whatsapp}')">WhatsApp</button>
        </div>
      </div>
    `;
    }).join('');
  }

  afficherProduits();

  rechercheInput.addEventListener('input', (e) => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      const terme = e.target.value.toLowerCase();
      const filtres = ProduitManager.getAll().filter(p =>
        p.nom.toLowerCase().includes(terme) ||
        p.categorie.toLowerCase().includes(terme) ||
        p.ville.toLowerCase().includes(terme)
      );
      afficherProduits(filtres);
    }, 300);
  });

  document.getElementById('categorie-filtre')?.addEventListener('change', (e) => {
    const cat = e.target.value;
    const filtres = cat ? ProduitManager.getAll().filter(p => p.categorie === cat) : null;
    afficherProduits(filtres);
  });
}

if (document.getElementById('mes-produits')) {
  // FIX 4 : Protection - rediriger si non connecté
  const user = UserManager.getCurrent();
  if (!user) {
    window.location.href = 'connexion.html';
  } else {
    document.getElementById('nom-entrepreneur').textContent = user.nom;

    // ✅ Bannière statut vérification
    const statut = user.statut || 'non_verifie';
    const banniere = document.createElement('div');
    banniere.style.cssText = 'margin-bottom:1.5rem;padding:1rem 1.5rem;border-radius:8px;font-weight:bold;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;';

    if (statut === 'non_verifie') {
      banniere.style.background = '#fff3cd';
      banniere.style.borderLeft = '4px solid #FCD116';
      banniere.innerHTML = `<span>⚠️ Compte non vérifié — vous ne pouvez pas encore publier de produits.</span><a href="verification.html" class="btn" style="font-size:0.9rem;padding:0.5rem 1rem;">Vérifier mon identité</a>`;
    } else if (statut === 'en_attente') {
      banniere.style.background = '#d1ecf1';
      banniere.style.borderLeft = '4px solid #007bff';
      banniere.innerHTML = `<span>🕐 Dossier en cours de vérification — réponse sous 24-48h.</span>`;
    } else if (statut === 'rejete') {
      const motif = user.verification?.motifRejet || 'Documents insuffisants';
      banniere.style.background = '#f8d7da';
      banniere.style.borderLeft = '4px solid #E8112D';
      banniere.innerHTML = `<span>❌ Dossier rejeté : <em>${Utils.sanitize(motif)}</em></span><a href="verification.html" class="btn" style="font-size:0.9rem;padding:0.5rem 1rem;background:#E8112D;color:white;">Resoumettre</a>`;
    } else if (statut === 'approuve') {
      banniere.style.background = '#d4edda';
      banniere.style.borderLeft = '4px solid #008751';
      banniere.innerHTML = `<span>✅ Compte vérifié — vous pouvez publier librement.</span>`;
    }

    const mainContainer = document.querySelector('.container');
    const entete = document.querySelector('.entete-dashboard');
    mainContainer.insertBefore(banniere, entete.nextSibling);

    // FIX 3 : Déclarée sur window pour être accessible depuis deleteProduit
    window.afficherMesProduits = function() {
      const mesProduits = document.getElementById('mes-produits');
      const produits = ProduitManager.getByEntrepreneur(user.id);

      document.getElementById('nb-produits').textContent = produits.length;
      document.getElementById('nb-vues').textContent = produits.reduce((sum, p) => sum + (p.vues || 0), 0);

      // ✅ Compteurs animés
      Utils.countUp(document.getElementById('nb-produits'), produits.length, 900);
      Utils.countUp(document.getElementById('nb-vues'), produits.reduce((sum, p) => sum + (p.vues || 0), 0), 1200);

      if (produits.length === 0) {
        document.getElementById('message-vide').style.display = 'block';
        mesProduits.innerHTML = '';
        return;
      }
      document.getElementById('message-vide').style.display = 'none';

      mesProduits.innerHTML = produits.map(p => `
        <div class="ligne-produit">
          ${p.photo ? `<img src="${p.photo}" alt="${p.nom}">` : '📦'}
          <div class="info">
            <h4>${Utils.sanitize(p.nom)}</h4>
            <p>${p.prix} FCFA • ${p.vues || 0} vues</p>
          </div>
          <div class="actions">
            <button class="btn-modifier" onclick="editProduit(${p.id})">✏️ Modifier</button>
            <button class="btn-supprimer" onclick="deleteProduit(${p.id})">🗑️ Supprimer</button>
          </div>
        </div>
      `).join('');
      // FIX 2 : SUPPRIMÉ - ne plus incrémenter les vues à chaque visite du dashboard
    }

    window.afficherMesProduits();
  }
}

window.contacter = (whatsapp) => window.open(`https://wa.me/${whatsapp.replace(/[^0-9]/g, '')}`, '_blank');

window.changerPhoto = (produitId, index) => {
  const galerie = document.getElementById(`galerie-${produitId}`);
  if (!galerie) return;
  galerie.querySelectorAll('img').forEach((img, i) => img.classList.toggle('active', i === index));
  galerie.querySelectorAll('.galerie-dot').forEach((dot, i) => dot.classList.toggle('active', i === index));
};

window.deleteProduit = (id) => {
  if (confirm('Supprimer ce produit ?')) {
    ProduitManager.delete(id);
    // FIX 3 : utiliser window.afficherMesProduits pour que ça fonctionne
    if (typeof window.afficherMesProduits === 'function') window.afficherMesProduits();
  }
};

window.editProduit = (id) => {
  const produit = ProduitManager.getAll().find(p => p.id === id);
  if (produit) window.location.href = `publier.html?edit=${id}`;
};

// ======================================
// 5. LOGIN (connexion.html) ✅ NOUVEAU
// ======================================
if (document.getElementById('btn-login')) {
  document.getElementById('btn-login').addEventListener('click', () => {
    const email = document.getElementById('email-login').value.trim();
    const password = document.getElementById('password-login').value;
    const msg = document.getElementById('message-login');

    if (!email || !password) {
      msg.textContent = 'Remplissez tous les champs';
      msg.className = 'erreur';
      return;
    }

    const result = UserManager.login(email, password);
    if (result.success) {
      msg.textContent = '✅ Connexion réussie ! Redirection...';
      msg.className = 'succes';
      setTimeout(() => window.location.href = 'tableau-bord.html', 1500);
    } else {
      msg.textContent = '❌ ' + result.reason;
      msg.className = 'erreur';
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  // FIX 6 : Mettre à jour le nav selon l'état de connexion
  const user = UserManager.getCurrent();
  const nav = document.querySelector('nav');
  if (nav) {
    const loginLink = nav.querySelector('.nav-login');
    const monEspaceLink = nav.querySelector('.nav-monespace');
    if (user) {
      if (loginLink) loginLink.style.display = 'none';
      if (monEspaceLink) monEspaceLink.style.display = 'inline';
    } else {
      if (loginLink) loginLink.style.display = 'inline';
      if (monEspaceLink) monEspaceLink.style.display = 'none';
    }
  }

  const logoutBtn = document.getElementById('btn-deconnexion');
  if (logoutBtn) logoutBtn.addEventListener('click', UserManager.logout);
});
// ======================================
// 7. PAGE VÉRIFICATION (verification.html)
// ======================================
if (document.getElementById('form-verification')) {
  const userV = UserManager.getCurrent();
  if (!userV) window.location.href = 'connexion.html';

  if (userV && userV.statut === 'approuve') window.location.href = 'tableau-bord.html';

  if (userV && userV.statut === 'en_attente') {
    document.getElementById('form-verification').style.display = 'none';
    const m = document.getElementById('msg-verification');
    m.textContent = '🕐 Votre dossier est en cours de vérification. Réponse sous 24-48h.';
    m.className = 'succes'; m.style.display = 'block';
  }

  if (userV && userV.statut === 'rejete' && userV.verification?.motifRejet) {
    const motifDiv = document.getElementById('motif-rejet');
    if (motifDiv) { motifDiv.textContent = '❌ Dossier rejeté : ' + userV.verification.motifRejet; motifDiv.style.display = 'block'; }
  }

  const typePaiement = document.getElementById('type-paiement');
  if (typePaiement) {
    typePaiement.addEventListener('change', () => {
      document.getElementById('champ-mobile').style.display = ['mtn','moov'].includes(typePaiement.value) ? 'block' : 'none';
      document.getElementById('champ-visa').style.display = typePaiement.value === 'visa' ? 'block' : 'none';
    });
  }

  document.getElementById('form-verification').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('msg-verification');
    const u = UserManager.getCurrent();
    const photoCNIFile = document.getElementById('photo-cni').files[0];
    if (!photoCNIFile) { msg.textContent = 'Fournissez une photo de pièce d\'identité'; msg.className = 'erreur'; msg.style.display='block'; return; }
    const type = document.getElementById('type-paiement').value;
    if (!type) { msg.textContent = 'Choisissez un moyen de paiement'; msg.className = 'erreur'; msg.style.display='block'; return; }
    let numeroPaiement = '', banque = '';
    if (type === 'mtn' || type === 'moov') {
      numeroPaiement = document.getElementById('numero-mobile').value.trim();
      if (!/^\+229\d{8}$/.test(numeroPaiement)) { msg.textContent = 'Numéro mobile invalide (+229 suivi 8 chiffres)'; msg.className = 'erreur'; msg.style.display='block'; return; }
    } else if (type === 'visa') {
      numeroPaiement = document.getElementById('numero-visa').value.trim();
      banque = document.getElementById('banque-visa').value.trim();
      if (!numeroPaiement || !banque) { msg.textContent = 'Remplissez les infos Visa'; msg.className = 'erreur'; msg.style.display='block'; return; }
    }
    const adresse = document.getElementById('adresse-boutique').value.trim();
    if (!adresse) { msg.textContent = 'Indiquez l\'adresse de votre boutique'; msg.className = 'erreur'; msg.style.display='block'; return; }
    try {
      const photoCNIBase64 = await Utils.readImage(photoCNIFile);
      const ok = VerificationManager.submit(u.id, { typePaiement: type, numeroPaiement, banque, adresseBoutique: Utils.sanitize(adresse), photoCNI: photoCNIBase64 });
      if (ok) {
        msg.textContent = '✅ Dossier soumis ! Réponse sous 24-48h.'; msg.className = 'succes'; msg.style.display='block';
        document.getElementById('form-verification').style.display = 'none';
        setTimeout(() => window.location.href = 'tableau-bord.html', 3000);
      }
    } catch(err) { msg.textContent = 'Erreur envoi. Réessayez.'; msg.className = 'erreur'; msg.style.display='block'; }
  });
}

// ======================================
// 8. PAGE ADMIN (admin.html)
// ======================================
if (document.getElementById('admin-login')) {
  document.getElementById('btn-admin-login').addEventListener('click', () => {
    const pwd = document.getElementById('admin-password').value;
    const msg = document.getElementById('msg-admin-login');
    if (VerificationManager.checkAdmin(pwd)) {
      document.getElementById('admin-login').style.display = 'none';
      document.getElementById('admin-dashboard').style.display = 'block';
      afficherDossiers();
    } else {
      msg.textContent = '❌ Mot de passe incorrect';
      msg.className = 'erreur'; msg.style.display = 'block';
    }
  });

  function afficherDossiers() {
    const filtre = document.getElementById('filtre-statut')?.value || 'en_attente';
    let liste = VerificationManager.getAll();
    if (filtre !== 'tous') liste = liste.filter(u => u.statut === filtre);
    document.getElementById('nb-en-attente').textContent = VerificationManager.getPending().length;
    const container = document.getElementById('liste-dossiers');
    if (liste.length === 0) { container.innerHTML = '<p style="text-align:center;color:#666;padding:2rem;">Aucun dossier dans cette catégorie.</p>'; return; }
    container.innerHTML = liste.map(u => {
      const v = u.verification || {};
      const date = v.dateSubmission ? new Date(v.dateSubmission).toLocaleDateString('fr-FR') : 'N/A';
      const badges = { non_verifie:'<span class="badge badge-gris">Non vérifié</span>', en_attente:'<span class="badge badge-bleu">En attente</span>', approuve:'<span class="badge badge-vert">Approuvé</span>', rejete:'<span class="badge badge-rouge">Rejeté</span>' };
      return `<div class="dossier-card" id="dossier-${u.id}">
        <div class="dossier-header">
          <div><strong>${Utils.sanitize(u.nom)}</strong> ${badges[u.statut]||''}
            <p style="color:#666;font-size:0.9rem;">${u.email} • ${u.ville||''} • soumis le ${date}</p></div>
          ${v.photoCNI ? `<img src="${v.photoCNI}" alt="CNI" class="cni-preview" onclick="agrandirPhoto('${v.photoCNI}')">` : '<span style="color:#999">Pas de photo</span>'}
        </div>
        <div class="dossier-infos">
          <p><strong>Entreprise :</strong> ${Utils.sanitize(u.entreprise||'N/A')}</p>
          <p><strong>Paiement :</strong> ${(v.typePaiement||'').toUpperCase()} — ${Utils.sanitize(v.numeroPaiement||'')} ${v.banque?'('+Utils.sanitize(v.banque)+')':''}</p>
          <p><strong>Adresse :</strong> ${Utils.sanitize(v.adresseBoutique||'N/A')}</p>
          ${v.motifRejet?`<p style="color:#E8112D"><strong>Motif rejet :</strong> ${Utils.sanitize(v.motifRejet)}</p>`:''}
        </div>
        ${u.statut==='en_attente'?`<div class="dossier-actions">
          <button class="btn-approuver" onclick="approuverDossier(${u.id})">✅ Approuver</button>
          <div style="display:flex;gap:0.5rem;flex:1;">
            <input type="text" id="motif-${u.id}" placeholder="Motif du rejet..." style="flex:1;padding:0.5rem;border:1px solid #ddd;border-radius:5px;">
            <button class="btn-rejeter" onclick="rejeterDossier(${u.id})">❌ Rejeter</button>
          </div></div>`:''}
      </div>`;
    }).join('');
  }

  document.getElementById('filtre-statut')?.addEventListener('change', afficherDossiers);

  window.approuverDossier = (id) => { if (confirm('Approuver cet entrepreneur ?')) { VerificationManager.approve(id); afficherDossiers(); } };
  window.rejeterDossier = (id) => {
    const motif = document.getElementById(`motif-${id}`)?.value.trim();
    if (!motif) { alert('Indiquez un motif de rejet.'); return; }
    if (confirm('Rejeter ce dossier ?')) { VerificationManager.reject(id, motif); afficherDossiers(); }
  };
  window.agrandirPhoto = (src) => {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.85);display:flex;align-items:center;justify-content:center;z-index:9999;cursor:pointer;';
    const img = document.createElement('img');
    img.src = src; img.style.cssText = 'max-width:90%;max-height:90%;border-radius:8px;';
    overlay.appendChild(img); overlay.onclick = () => overlay.remove();
    document.body.appendChild(overlay);
  };
}
