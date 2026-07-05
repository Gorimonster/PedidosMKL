// ============================================================
// 1) CONFIGURACIÓN — pega aquí los datos de TU proyecto Firebase
// (ver README.md, Paso 1 y 2)
// ============================================================
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyC9GkXF7cPGz2Zx1HPzKVOQFTPnJKUpqsk",
  authDomain: "pedidos-mi-negocio-94d58.firebaseapp.com",
  projectId: "pedidos-mi-negocio-94d58",
  storageBucket: "pedidos-mi-negocio-94d58.firebasestorage.app",
  messagingSenderId: "263256628979",
  appId: "1:263256628979:web:14fa93b0e7c4dd8b7ce186",
};

// Datos de tu negocio — aparecen en el encabezado del PDF del ticket
const BUSINESS_NAME = "Mi-k-EL";
const BUSINESS_PHONE = "712-444-1004";
const BUSINESS_ADDRESS = "Santiago Coachochitlan, Temascalcingo, EdoMex";
const BUSINESS_WEBSITE = ""; // déjalo vacío ("") si no tienes página web

// Otros productos que manejas — aparecen como aviso al final del PDF
const OTHER_PRODUCTS = [
  "Sillas Acapulco",
  "Cordón plástico PVC",
  "Figuras navideñas",
  "Base para maceta",
  "Mesas de fundición",
  "Armazón de sillas Acapulco",
];

// PIN de 4 dígitos para editar la lista de "Quién atiende" en Configuración.
// Cámbialo aquí una sola vez y anótalo en un lugar seguro — vive solo en
// este archivo, así que mientras tengas acceso a tu código, siempre lo
// puedes volver a ver aquí mismo.
const CONFIG_PIN = "7526";
// ============================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore, collection, doc, addDoc, updateDoc, deleteDoc,
  onSnapshot, query, orderBy, serverTimestamp, runTransaction, arrayUnion
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, signInAnonymously, onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const configured = !Object.values(FIREBASE_CONFIG).some((v) => v.includes("PEGA_AQUI"));

if (!configured) {
  document.getElementById("setupGate").classList.remove("hidden");
} else {
  const app = initializeApp(FIREBASE_CONFIG);
  const db = getFirestore(app);
  const auth = getAuth(app);
  window.__db = db;

  signInAnonymously(auth).catch((err) => toast("Error de conexión: " + err.message));
  onAuthStateChanged(auth, (user) => {
    if (user) { document.getElementById("headerSub").textContent = "Conectado ✓"; initApp(db); }
  });
}

// ============================================================
// 2) ESTADO EN MEMORIA
// ============================================================
let products = [];
let orders = [];
let staff = [];
let productLog = [];
let cart = {};              // { productId: { qty, price, notes, showNote, editPrice } }
let currentType = "pedido";
let currentSaleType = "menudeo";
let currentFilter = "todos";
let settingsUnlocked = false;
let editingProductId = null;

const STATUS_LABEL = { pendiente: "Pendiente", aprobada: "Aprobada", preparacion: "En preparación", listo: "Listo", entregado: "Entregado", cancelado: "Cancelado" };
const COLUMNS = [
  { key: "pendiente", label: "Pendientes" },
  { key: "aprobada", label: "Cotizaciones aprobadas" },
  { key: "preparacion", label: "En preparación" },
  { key: "listo", label: "Listo" },
  { key: "entregado", label: "Entregado" },
  { key: "cancelado", label: "Cancelado" },
];

function pad(n, len) { return String(n).padStart(len, "0"); }
function priceFor(p, saleType) { return saleType === "mayoreo" ? (p.priceMayoreo ?? p.priceMenudeo) : p.priceMenudeo; }
function currentEmployeeName() { return localStorage.getItem("currentEmployee") || ""; }

// ============================================================
// 3) INICIALIZACIÓN
// ============================================================
function initApp(db) {
  const productsCol = collection(db, "products");
  const ordersCol = collection(db, "orders");
  const staffCol = collection(db, "staff");
  const productLogCol = collection(db, "productLog");
  window.__productLogCol = productLogCol;

  onSnapshot(productsCol, (snap) => {
    products = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderProductAdmin();
  }, (err) => toast("Error leyendo productos: " + err.message));

  onSnapshot(query(ordersCol, orderBy("createdAt", "desc")), (snap) => {
    orders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderPedidosContainer();
  }, (err) => toast("Error leyendo pedidos: " + err.message));

  onSnapshot(staffCol, (snap) => {
    staff = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderEmployeeSelect();
    renderStaffList();
  }, (err) => toast("Error leyendo empleados: " + err.message));

  onSnapshot(query(productLogCol, orderBy("at", "desc")), (snap) => {
    productLog = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderProductLog();
  }, (err) => toast("Error leyendo historial de productos: " + err.message));

  document.getElementById("typeToggle").addEventListener("click", (e) => {
    const b = e.target.closest("[data-type]"); if (!b) return;
    currentType = b.dataset.type;
    document.querySelectorAll("#typeToggle .type-btn").forEach((x) => x.classList.toggle("active", x === b));
  });

  document.getElementById("saleTypeToggle").addEventListener("click", (e) => {
    const b = e.target.closest("[data-sale]"); if (!b) return;
    currentSaleType = b.dataset.sale;
    document.querySelectorAll("#saleTypeToggle .type-btn").forEach((x) => x.classList.toggle("active", x === b));
    renderOrderItems(); renderOrderSummary();
  });

  document.getElementById("employeeSelect").addEventListener("change", (e) => {
    localStorage.setItem("currentEmployee", e.target.value);
  });

  document.getElementById("addProdBtn").addEventListener("click", () => addProduct(productsCol));
  document.getElementById("submitOrderBtn").addEventListener("click", () => submitOrder(db, ordersCol));

  document.getElementById("filterRow").addEventListener("click", (e) => {
    const btn = e.target.closest(".filter-chip"); if (!btn) return;
    currentFilter = btn.dataset.status;
    document.querySelectorAll(".filter-chip").forEach((c) => c.classList.toggle("active", c === btn));
    renderPedidosContainer();
  });

  document.getElementById("productAdminList").addEventListener("click", (e) => {
    const delBtn = e.target.closest("[data-delprod]");
    if (!delBtn || !settingsUnlocked) return;
    const p = products.find((x) => x.id === delBtn.dataset.delprod);
    if (!p) return;
    if (confirm(`¿Quitar "${p.name}" del catálogo?`)) {
      deleteDoc(doc(db, "products", p.id)).then(() => logProductMovement("Quitado", p.name, p.clave));
    }
  });

  // Buscador de productos (agregar al pedido)
  document.getElementById("openAddProductBtn").addEventListener("click", () => {
    document.getElementById("productSearch").value = "";
    renderPickerList("");
    document.getElementById("pickerOverlay").classList.add("show");
    document.getElementById("productSearch").focus();
  });
  document.getElementById("closePickerBtn").addEventListener("click", closePicker);
  document.getElementById("pickerOverlay").addEventListener("click", (e) => { if (e.target.id === "pickerOverlay") closePicker(); });
  document.getElementById("productSearch").addEventListener("input", (e) => renderPickerList(e.target.value));

  // Configuración / PIN / empleados
  function unlockSettings() {
    settingsUnlocked = true;
    document.getElementById("staffLockedCard").style.display = "none";
    document.getElementById("staffUnlockedCard").style.display = "block";
    document.getElementById("productsLockedCard").style.display = "none";
    document.getElementById("productsUnlockedCard").style.display = "block";
    renderStaffList();
    renderProductAdmin();
    renderProductLog();
    toast("Desbloqueado ✓");
  }
  document.getElementById("unlockPinBtn").addEventListener("click", () => {
    if (document.getElementById("pinInput").value === CONFIG_PIN) unlockSettings();
    else toast("PIN incorrecto");
    document.getElementById("pinInput").value = "";
  });
  document.getElementById("unlockProductsPinBtn").addEventListener("click", () => {
    if (document.getElementById("productsPinInput").value === CONFIG_PIN) unlockSettings();
    else toast("PIN incorrecto");
    document.getElementById("productsPinInput").value = "";
  });
  document.getElementById("addStaffBtn").addEventListener("click", () => {
    const name = document.getElementById("newStaffName").value.trim();
    if (!name) return toast("Escribe un nombre");
    addDoc(staffCol, { name, active: true, createdAt: serverTimestamp() })
      .then(() => { document.getElementById("newStaffName").value = ""; toast("Empleado agregado"); })
      .catch((err) => toast("Error: " + err.message));
  });
  document.getElementById("staffList").addEventListener("click", (e) => {
    const delBtn = e.target.closest("[data-delstaff]");
    if (delBtn && confirm("¿Quitar este empleado de la lista?")) deleteDoc(doc(db, "staff", delBtn.dataset.delstaff));
  });

  initTabs();
  renderOrderItems();
}

function initTabs() {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
      document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + tab.dataset.view));
      const titles = { nuevo: ["Nuevo", "Arma el pedido y envíalo"], pedidos: ["Pedidos", "Toca uno para ver el detalle"], productos: ["Productos", "Administra tu catálogo"], config: ["Configuración", "Quién atiende, protegido con PIN"] };
      document.getElementById("headerTitle").textContent = titles[tab.dataset.view][0];
      document.getElementById("headerSub").textContent = titles[tab.dataset.view][1];
    });
  });
}

// ============================================================
// 4) FOLIO AUTOMÁTICO — OR-DDMMAA-XX, reinicia cada día
// ============================================================
async function generateFolio(db) {
  const now = new Date();
  const ddmmaa = pad(now.getDate(), 2) + pad(now.getMonth() + 1, 2) + pad(now.getFullYear() % 100, 2);
  const counterRef = doc(db, "counters", ddmmaa);
  const next = await runTransaction(db, async (tx) => {
    const snap = await tx.get(counterRef);
    const n = (snap.exists() ? snap.data().count : 0) + 1;
    tx.set(counterRef, { count: n }, { merge: true });
    return n;
  });
  return `OR-${ddmmaa}-${pad(next, 2)}`;
}

// ============================================================
// 5) EMPLEADOS (quién atiende) — combobox + admin con PIN
// ============================================================
function renderEmployeeSelect() {
  const sel = document.getElementById("employeeSelect");
  const current = localStorage.getItem("currentEmployee") || sel.value;
  sel.innerHTML = `<option value="">Selecciona…</option>` + staff.map((s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)}</option>`).join("");
  if (current) sel.value = current;
}

function renderStaffList() {
  const wrap = document.getElementById("staffList");
  if (staff.length === 0) { wrap.innerHTML = `<div class="empty" style="padding:20px 10px;"><div class="icon">🙋</div>Todavía no hay empleados.</div>`; return; }
  wrap.innerHTML = staff.map((s) => `
    <div class="staff-row">
      <span style="font-weight:600; font-size:14px;">${escapeHtml(s.name)}</span>
      ${settingsUnlocked ? `<button class="btn btn-ghost btn-sm" data-delstaff="${s.id}">Quitar</button>` : ""}
    </div>`).join("");
}

// ============================================================
// 6) PRODUCTOS (catálogo con 2 precios)
// ============================================================
function addProduct(productsCol) {
  const name = document.getElementById("newProdName").value.trim();
  const clave = document.getElementById("newProdClave").value.trim();
  const priceMenudeo = parseFloat(document.getElementById("newProdPriceMenudeo").value);
  let priceMayoreo = parseFloat(document.getElementById("newProdPriceMayoreo").value);
  const category = document.getElementById("newProdCategory").value.trim();
  if (!settingsUnlocked) return toast("Ingresa el PIN primero");
  if (!name) return toast("Ponle un nombre al producto");
  if (!clave) return toast("Ponle una clave al producto");
  if (isNaN(priceMenudeo) || priceMenudeo < 0) return toast("Ponle un precio de menudeo válido");
  if (isNaN(priceMayoreo)) priceMayoreo = priceMenudeo;

  addDoc(productsCol, { name, clave, priceMenudeo, priceMayoreo, category: category || null, active: true, createdAt: serverTimestamp() })
    .then(() => {
      logProductMovement("Agregado", name, clave);
      document.getElementById("newProdName").value = "";
      document.getElementById("newProdClave").value = "";
      document.getElementById("newProdPriceMenudeo").value = "";
      document.getElementById("newProdPriceMayoreo").value = "";
      document.getElementById("newProdCategory").value = "";
      toast("Producto agregado");
    })
    .catch((err) => toast("Error: " + err.message));
}

function logProductMovement(action, name, clave) {
  addDoc(window.__productLogCol, { action, productName: name, clave: clave || "", by: currentEmployeeName() || "Sin identificar", at: serverTimestamp() }).catch(() => {});
}

function renderProductLog() {
  const wrap = document.getElementById("productLogWrap");
  const list = document.getElementById("productLogList");
  if (!settingsUnlocked) { wrap.style.display = "none"; return; }
  wrap.style.display = "block";
  if (productLog.length === 0) { list.innerHTML = `<div class="empty" style="padding:16px 10px;"><div class="icon">📋</div>Sin movimientos todavía.</div>`; return; }
  list.innerHTML = productLog.map((l) => {
    const when = l.at?.toDate ? l.at.toDate().toLocaleString("es-MX", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
    return `<div class="history-entry"><b>${escapeHtml(l.by)}</b> · ${escapeHtml(l.action)} "${escapeHtml(l.productName)}"${l.clave ? ` (${escapeHtml(l.clave)})` : ""} · ${when}</div>`;
  }).join("");
}

function renderProductAdmin() {
  const wrap = document.getElementById("productAdminList");
  if (products.length === 0) { wrap.innerHTML = `<div class="empty"><div class="icon">📦</div>Todavía no hay productos.</div>`; return; }
  wrap.innerHTML = products.map((p) => {
    if (editingProductId === p.id) return productEditRowHtml(p);
    return `
    <div class="prod-admin-row">
      <div class="product-info">
        <div class="name">${escapeHtml(p.name)} <span style="font-family:var(--mono); font-size:11px; color:var(--ink-soft);">· ${escapeHtml(p.clave || "")}</span></div>
        <div class="price">Menudeo $${Number(p.priceMenudeo).toFixed(2)} · Mayoreo $${Number(p.priceMayoreo ?? p.priceMenudeo).toFixed(2)}${p.category ? " · " + escapeHtml(p.category) : ""}</div>
      </div>
      ${settingsUnlocked ? `<div style="display:flex; gap:6px; flex:none;"><button class="btn btn-ghost btn-sm" data-editprod="${p.id}">Editar</button><button class="btn btn-ghost btn-sm" data-delprod="${p.id}">Quitar</button></div>` : ""}
    </div>`;
  }).join("");

  wrap.querySelectorAll("[data-editprod]").forEach((b) => b.addEventListener("click", () => { editingProductId = b.dataset.editprod; renderProductAdmin(); }));
  wrap.querySelectorAll("[data-canceledit]").forEach((b) => b.addEventListener("click", () => { editingProductId = null; renderProductAdmin(); }));
  wrap.querySelectorAll("[data-saveedit]").forEach((b) => b.addEventListener("click", () => saveProductEdit(b.dataset.saveedit)));
}

function productEditRowHtml(p) {
  return `
    <div class="prod-admin-row" style="flex-direction:column; align-items:stretch; gap:8px;">
      <label class="field" style="margin-bottom:0;"><span>Nombre</span><input type="text" id="editName_${p.id}" value="${escapeHtml(p.name)}" /></label>
      <label class="field" style="margin-bottom:0;"><span>Clave</span><input type="text" id="editClave_${p.id}" value="${escapeHtml(p.clave || "")}" /></label>
      <label class="field" style="margin-bottom:0;"><span>Precio menudeo</span><input type="number" step="0.01" min="0" id="editMenudeo_${p.id}" value="${Number(p.priceMenudeo).toFixed(2)}" /></label>
      <label class="field" style="margin-bottom:0;"><span>Precio mayoreo</span><input type="number" step="0.01" min="0" id="editMayoreo_${p.id}" value="${Number(p.priceMayoreo ?? p.priceMenudeo).toFixed(2)}" /></label>
      <label class="field" style="margin-bottom:0;"><span>Categoría</span><input type="text" id="editCategory_${p.id}" value="${escapeHtml(p.category || "")}" /></label>
      <div style="display:flex; gap:8px;">
        <button class="btn btn-dark btn-sm" style="flex:1;" data-saveedit="${p.id}">Guardar</button>
        <button class="btn btn-ghost btn-sm" style="flex:1;" data-canceledit="${p.id}">Cancelar</button>
      </div>
    </div>`;
}

async function saveProductEdit(id) {
  const p = products.find((x) => x.id === id);
  if (!p) return;
  const name = document.getElementById(`editName_${id}`).value.trim();
  const clave = document.getElementById(`editClave_${id}`).value.trim();
  const priceMenudeo = parseFloat(document.getElementById(`editMenudeo_${id}`).value);
  const priceMayoreo = parseFloat(document.getElementById(`editMayoreo_${id}`).value);
  const category = document.getElementById(`editCategory_${id}`).value.trim();
  if (!name) return toast("Ponle un nombre");
  if (!clave) return toast("Ponle una clave");
  if (isNaN(priceMenudeo) || priceMenudeo < 0) return toast("Precio de menudeo inválido");

  try {
    await updateDoc(doc(window.__db, "products", id), {
      name, clave, priceMenudeo, priceMayoreo: isNaN(priceMayoreo) ? priceMenudeo : priceMayoreo,
      category: category || null,
    });
    logProductMovement("Editado", name, clave);
    editingProductId = null;
    toast("Producto actualizado ✓");
  } catch (err) { toast("Error: " + err.message); }
}

// ============================================================
// 7) BUSCADOR PARA AGREGAR PRODUCTOS AL PEDIDO
// ============================================================
function closePicker() { document.getElementById("pickerOverlay").classList.remove("show"); }

function renderPickerList(q) {
  const wrap = document.getElementById("pickerList");
  const query = q.trim().toLowerCase();
  const filtered = products.filter((p) => p.name.toLowerCase().includes(query) || (p.clave || "").toLowerCase().includes(query));
  if (filtered.length === 0) { wrap.innerHTML = `<div class="empty" style="padding:24px 10px;"><div class="icon">🔍</div>Sin resultados.</div>`; return; }
  wrap.innerHTML = filtered.map((p) => `
    <div class="pick-row" data-pick="${p.id}">
      <div><div class="name">${escapeHtml(p.name)} <span style="font-family:var(--mono); font-size:10.5px; color:var(--ink-soft);">· ${escapeHtml(p.clave || "")}</span></div><div class="price">$${priceFor(p, currentSaleType).toFixed(2)} (${currentSaleType === "mayoreo" ? "mayoreo" : "menudeo"})</div></div>
      <div class="pick-add">+</div>
    </div>`).join("");
  wrap.querySelectorAll("[data-pick]").forEach((r) => r.addEventListener("click", () => {
    const id = r.dataset.pick;
    const p = products.find((x) => x.id === id);
    if (cart[id]) cart[id].qty += 1;
    else cart[id] = { qty: 1, price: priceFor(p, currentSaleType), notes: "", showNote: false, editPrice: false };
    renderOrderItems(); renderOrderSummary(); closePicker();
    toast("Producto agregado");
  }));
}

// ============================================================
// 8) RENGLONES DEL PEDIDO EN CONSTRUCCIÓN
// ============================================================
function renderOrderItems() {
  const wrap = document.getElementById("orderItemsList");
  const ids = Object.keys(cart);
  if (ids.length === 0) {
    wrap.innerHTML = `<div class="empty" style="padding:20px 10px;"><div class="icon">🛒</div>Aún no agregas productos.</div>`;
  } else {
    wrap.innerHTML = ids.map((id) => {
      const p = products.find((x) => x.id === id);
      const d = cart[id];
      if (!p) return "";
      const discountPct = currentSaleType === "mayoreo" && p.priceMenudeo > 0 ? Math.round((1 - d.price / p.priceMenudeo) * 100) : 0;
      const badge = discountPct > 0 ? `<span class="discount-badge">-${discountPct}%</span>` : "";
      return `<div class="order-item-row">
        <div class="product-info">
          <div class="name">${escapeHtml(p.name)}</div>
          ${d.editPrice ? `
            <div class="price-edit-wrap"><span class="currency">$</span><input type="number" step="0.01" min="0" value="${d.price.toFixed(2)}" data-priceinput="${id}" /><span class="currency">c/u</span>
              <button class="item-note-toggle" data-priceclose="${id}" style="padding:0;">Listo</button></div>` : `
            <div class="price">$${d.price.toFixed(2)} c/u${badge} <button class="item-note-toggle" data-priceedit="${id}" style="padding:0; margin-left:4px;" title="Editar precio">✏️</button></div>`}
          <button class="item-note-toggle" data-notetoggle="${id}">${d.notes ? "Editar especificación" : "+ Agregar especificación"}</button>
          <div class="item-note-input" style="display:${d.showNote ? "block" : "none"}">
            <textarea placeholder="Ej. sin cebolla, término medio, extra grande…" data-noteinput="${id}">${d.notes || ""}</textarea>
          </div>
          <button class="order-item-remove" data-remove="${id}" title="Quitar producto">🗑️</button>
        </div>
        <div class="stepper"><button data-dec="${id}">−</button><span class="qty">${d.qty}</span><button data-inc="${id}">+</button></div>
      </div>`;
    }).join("");
  }
  wrap.querySelectorAll("[data-inc]").forEach((b) => b.addEventListener("click", () => changeQty(b.dataset.inc, 1)));
  wrap.querySelectorAll("[data-dec]").forEach((b) => b.addEventListener("click", () => changeQty(b.dataset.dec, -1)));
  wrap.querySelectorAll("[data-remove]").forEach((b) => b.addEventListener("click", () => { delete cart[b.dataset.remove]; renderOrderItems(); renderOrderSummary(); }));
  wrap.querySelectorAll("[data-notetoggle]").forEach((b) => b.addEventListener("click", () => { cart[b.dataset.notetoggle].showNote = !cart[b.dataset.notetoggle].showNote; renderOrderItems(); }));
  wrap.querySelectorAll("[data-noteinput]").forEach((t) => t.addEventListener("input", (e) => { cart[t.dataset.noteinput].notes = e.target.value; renderOrderSummary(); }));
  wrap.querySelectorAll("[data-priceinput]").forEach((t) => t.addEventListener("input", (e) => { const v = parseFloat(e.target.value); cart[t.dataset.priceinput].price = isNaN(v) ? 0 : v; renderOrderSummary(); }));
  wrap.querySelectorAll("[data-priceedit]").forEach((b) => b.addEventListener("click", () => { cart[b.dataset.priceedit].editPrice = true; renderOrderItems(); }));
  wrap.querySelectorAll("[data-priceclose]").forEach((b) => b.addEventListener("click", () => { cart[b.dataset.priceclose].editPrice = false; renderOrderItems(); }));
}

function changeQty(id, delta) {
  const next = Math.max(1, (cart[id]?.qty || 1) + delta);
  cart[id] = { ...(cart[id] || {}), qty: next };
  renderOrderItems(); renderOrderSummary();
}

function renderOrderSummary() {
  const wrap = document.getElementById("orderSummaryWrap");
  const items = Object.entries(cart);
  const submitBtn = document.getElementById("submitOrderBtn");
  if (items.length === 0) { wrap.style.display = "none"; submitBtn.disabled = true; return; }
  wrap.style.display = "block"; submitBtn.disabled = false;
  let total = 0;
  items.forEach(([, d]) => { total += d.price * d.qty; });
  document.getElementById("orderTotal").textContent = "$" + total.toFixed(2);
}

// ============================================================
// 9) LEVANTAR PEDIDO / COTIZACIÓN
// ============================================================
async function submitOrder(db, ordersCol) {
  const employee = document.getElementById("employeeSelect").value;
  const customer = document.getElementById("customerName").value.trim();
  const phone = document.getElementById("customerPhone").value.trim();
  const deliveryLocal = document.getElementById("deliveryDate").value;
  const generalNotes = document.getElementById("generalNotes").value.trim();

  if (!employee) return toast("Selecciona quién atiende");
  if (!customer) return toast("Escribe el nombre del cliente");
  if (Object.keys(cart).length === 0) return toast("Agrega al menos un producto");

  const items = Object.entries(cart).map(([id, d]) => {
    const p = products.find((x) => x.id === id);
    return { productId: id, name: p.name, price: d.price, qty: d.qty, notes: d.notes || "" };
  });
  const total = items.reduce((sum, it) => sum + it.price * it.qty, 0);

  const submitBtn = document.getElementById("submitOrderBtn");
  submitBtn.disabled = true; submitBtn.textContent = "Generando folio…";

  try {
    const folio = await generateFolio(db);
    submitBtn.textContent = "Enviando…";
    await addDoc(ordersCol, {
      folio, type: currentType, saleType: currentSaleType, employee, customer,
      phone: phone || "", delivery: deliveryLocal || "",
      items, generalNotes, total, status: "pendiente",
      createdAt: serverTimestamp(),
      changeLog: [{ action: "Pedido creado", by: employee, at: new Date() }],
    });
    localStorage.setItem("currentEmployee", employee);
    cart = {};
    document.getElementById("customerName").value = "";
    document.getElementById("customerPhone").value = "";
    document.getElementById("deliveryDate").value = "";
    document.getElementById("generalNotes").value = "";
    renderOrderItems(); renderOrderSummary();
    toast(`${currentType === "pedido" ? "Pedido" : "Cotización"} ${folio} levantado ✓`);
  } catch (err) {
    toast("Error: " + err.message);
  } finally {
    submitBtn.textContent = "Levantar pedido";
    submitBtn.disabled = Object.keys(cart).length === 0;
  }
}

// ============================================================
// 10) LISTA DE PEDIDOS — filtros + secciones agrupadas
// ============================================================
function matchesFilter(o) {
  if (currentFilter === "todos") return true;
  if (currentFilter === "cotizacion") return o.type === "cotizacion";
  return o.status === currentFilter;
}

function orderCardHtml(o) {
  const when = formatDelivery(o.delivery);
  const saleTag = o.saleType === "mayoreo" ? "MYO" : "MEN";
  return `<div class="order-card" data-open="${o.id}">
    <div class="order-top">
      <div><div class="order-name">${escapeHtml(o.customer)}</div><div class="order-meta">${o.folio || ""} · ${o.type === "pedido" ? "Pedido" : "Cotización"} · ${saleTag} · Entrega ${when}</div></div>
      <span class="badge badge-${o.status}">${STATUS_LABEL[o.status]}</span>
    </div>
    <div class="order-bottom"><span class="count">${o.items.length} producto(s)</span><span class="total">$${Number(o.total).toFixed(2)}</span></div>
  </div>`;
}

function renderPedidosContainer() {
  const wrap = document.getElementById("pedidosContainer");
  const filtered = orders.filter(matchesFilter);
  if (filtered.length === 0) { wrap.innerHTML = `<div class="empty"><div class="icon">🧾</div>No hay nada aquí todavía.</div>`; return; }
  wrap.innerHTML = COLUMNS.map((col) => {
    const items = filtered.filter((o) => o.status === col.key);
    if (items.length === 0) return "";
    return `<div class="group-section">
      <div class="group-head"><span class="group-title">${col.label}</span><span class="group-count">${items.length}</span></div>
      ${items.map(orderCardHtml).join("")}
    </div>`;
  }).join("") || `<div class="empty"><div class="icon">🧾</div>Nada por aquí todavía.</div>`;
  wrap.querySelectorAll("[data-open]").forEach((c) => c.addEventListener("click", () => openModal(c.dataset.open)));
}

function formatDelivery(val) {
  if (!val) return "sin fecha";
  const d = new Date(val);
  if (isNaN(d)) return "sin fecha";
  return d.toLocaleString("es-MX", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

// ============================================================
// 11) BITÁCORA DE CAMBIOS (interno, nunca en el PDF)
// ============================================================
async function logChange(orderId, action) {
  try {
    await updateDoc(doc(window.__db, "orders", orderId), {
      changeLog: arrayUnion({ action, by: currentEmployeeName() || "Sin identificar", at: new Date() }),
    });
  } catch (err) { /* no bloquear la acción principal por un fallo aquí */ }
}

function historyHtml(o) {
  const log = o.changeLog || [];
  if (log.length === 0) return "";
  const entries = log.slice().reverse().map((h) => {
    const when = h.at?.toDate ? h.at.toDate() : (h.at instanceof Date ? h.at : new Date(h.at));
    const whenStr = isNaN(when) ? "" : when.toLocaleString("es-MX", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    return `<div class="history-entry"><b>${escapeHtml(h.by)}</b> · ${escapeHtml(h.action)} · ${whenStr}</div>`;
  }).join("");
  return `
    <button class="history-toggle" id="historyToggleBtn">Ver historial (${log.length}) — solo uso interno</button>
    <div class="history-list" id="historyList">${entries}</div>`;
}

// ============================================================
// 12) MODAL DE DETALLE — teléfono, fecha, precios editables + acciones
// ============================================================
function actionsFor(o) {
  const actions = [];
  if (o.type === "cotizacion") {
    if (o.status === "pendiente") { actions.push(["Aprobar", "aprobada"]); actions.push(["Cancelar", "cancelado"]); }
    if (o.status === "aprobada") { actions.push(["Convertir a pedido", "convertir"]); actions.push(["Cancelar", "cancelado"]); }
  } else {
    if (o.status === "pendiente") { actions.push(["Marcar en preparación", "preparacion"]); actions.push(["Cancelar", "cancelado"]); }
    if (o.status === "preparacion") { actions.push(["Marcar listo", "listo"]); actions.push(["Cancelar", "cancelado"]); }
    if (o.status === "listo") { actions.push(["Marcar entregado", "entregado"]); actions.push(["Cancelar", "cancelado"]); }
  }
  return actions;
}

function openModal(id) {
  const o = orders.find((x) => x.id === id);
  if (!o) return;
  const when = formatDelivery(o.delivery);
  const saleTag = o.saleType === "mayoreo" ? "Mayoreo" : "Menudeo";

  document.getElementById("modalContent").innerHTML = `
    <div class="modal-top">
      <div><div style="font-weight:700; font-size:16px;">${escapeHtml(o.customer)}</div>
      <div style="font-family:var(--mono); font-size:11px; color:var(--ink-soft);">${o.folio || ""} · ${o.type === "pedido" ? "Pedido" : "Cotización"} · ${saleTag} · atendió ${escapeHtml(o.employee)}</div></div>
      <button class="modal-close" id="closeDetailBtn">&times;</button>
    </div>
    <span class="badge badge-${o.status}" style="margin-bottom:12px; display:inline-block;">${STATUS_LABEL[o.status]}</span>
    <div class="card" style="font-size:13px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;" id="phoneRow">
        <span style="color:var(--ink-soft);">Teléfono</span>
        <span style="display:flex; align-items:center; gap:6px;">
          <span style="font-weight:600;">${escapeHtml(o.phone) || "No especificado"}</span>
          <button class="item-note-toggle" id="editPhoneBtn" style="padding:0;" title="Editar teléfono">✏️</button>
        </span>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center;" id="deliveryRow">
        <span style="color:var(--ink-soft);">Fecha de entrega</span>
        <span style="display:flex; align-items:center; gap:6px;">
          <span style="font-weight:600;">${when}</span>
          <button class="item-note-toggle" id="editDeliveryBtn" style="padding:0;" title="Editar fecha de entrega">✏️</button>
        </span>
      </div>
    </div>
    <div class="card" id="itemsCard">
      ${o.items.map((it, idx) => `<div class="mini-item" data-itemrow="${idx}">
        <span>${it.qty} × ${escapeHtml(it.name)}${it.notes ? `<span class="note">${escapeHtml(it.notes)}</span>` : ""}</span>
        <span style="display:flex; align-items:center; gap:6px;">
          <span data-itemtotal="${idx}">$${(it.price * it.qty).toFixed(2)}</span>
          <button class="item-note-toggle" data-itempriceedit="${idx}" style="padding:0;" title="Editar precio">✏️</button>
        </span>
      </div>`).join("")}
      <div class="total-row" style="font-size:15px; margin-top:8px; padding-top:8px; border-top:2px solid var(--ink);"><span>Total</span><span id="modalTotal">$${Number(o.total).toFixed(2)}</span></div>
    </div>
    ${o.generalNotes ? `<div class="card" style="font-size:13px; color:var(--ink-soft);">📝 ${escapeHtml(o.generalNotes)}</div>` : ""}
    <div class="modal-actions">
      ${actionsFor(o).map(([label, val]) => `<button class="btn ${val === "cancelado" ? "btn-ghost" : "btn-dark"} btn-sm" data-action="${val}">${label}</button>`).join("")}
    </div>
    <button class="btn btn-primary btn-block btn-sm" style="margin-top:8px;" id="downloadPdfBtn">Descargar / compartir PDF</button>
    ${historyHtml(o)}
  `;
  document.getElementById("modalOverlay").classList.add("show");

  document.getElementById("closeDetailBtn").addEventListener("click", closeModal);
  document.getElementById("downloadPdfBtn").addEventListener("click", () => downloadTicketPdf(o));

  const historyBtn = document.getElementById("historyToggleBtn");
  if (historyBtn) historyBtn.addEventListener("click", () => document.getElementById("historyList").classList.toggle("show"));

  // Editar teléfono
  document.getElementById("editPhoneBtn").addEventListener("click", () => {
    const row = document.getElementById("phoneRow");
    row.innerHTML = `
      <span style="color:var(--ink-soft);">Teléfono</span>
      <span style="display:flex; align-items:center; gap:6px;">
        <input type="text" id="phoneEditInput" value="${escapeHtml(o.phone) || ""}" placeholder="Ej. 55 8877 2211" style="width:130px; padding:5px 7px; border:1.5px solid var(--line); border-radius:7px; font-size:12.5px;" />
        <button class="item-note-toggle" id="savePhoneBtn" style="padding:0;">Guardar</button>
      </span>`;
    document.getElementById("phoneEditInput").focus();
    document.getElementById("savePhoneBtn").addEventListener("click", async () => {
      const newPhone = document.getElementById("phoneEditInput").value.trim();
      try {
        await updateDoc(doc(window.__db, "orders", o.id), { phone: newPhone });
        await logChange(o.id, `Teléfono cambiado a "${newPhone}"`);
        toast("Teléfono actualizado ✓");
        openModal(id);
      } catch (err) { toast("Error: " + err.message); }
    });
  });

  // Editar fecha de entrega
  document.getElementById("editDeliveryBtn").addEventListener("click", () => {
    const row = document.getElementById("deliveryRow");
    row.innerHTML = `
      <span style="color:var(--ink-soft);">Fecha de entrega</span>
      <span style="display:flex; align-items:center; gap:6px;">
        <input type="datetime-local" id="deliveryEditInput" value="${o.delivery || ""}" style="padding:5px 7px; border:1.5px solid var(--line); border-radius:7px; font-size:12.5px;" />
        <button class="item-note-toggle" id="saveDeliveryBtn" style="padding:0;">Guardar</button>
      </span>`;
    document.getElementById("saveDeliveryBtn").addEventListener("click", async () => {
      const newDelivery = document.getElementById("deliveryEditInput").value;
      try {
        await updateDoc(doc(window.__db, "orders", o.id), { delivery: newDelivery });
        await logChange(o.id, `Fecha de entrega cambiada a "${formatDelivery(newDelivery)}"`);
        toast("Fecha de entrega actualizada ✓");
        openModal(id);
      } catch (err) { toast("Error: " + err.message); }
    });
  });

  // Editar precio de un producto ya en el pedido
  document.querySelectorAll("[data-itempriceedit]").forEach((b) => b.addEventListener("click", () => {
    const idx = Number(b.dataset.itempriceedit);
    const row = document.querySelector(`[data-itemrow="${idx}"]`);
    const it = o.items[idx];
    row.querySelector("span:last-child").innerHTML = `
      <input type="number" step="0.01" min="0" value="${it.price.toFixed(2)}" id="itemPriceInput${idx}" style="width:80px; padding:5px 7px; border:1.5px solid var(--line); border-radius:7px; font-family:var(--mono); font-size:12.5px;" />
      <button class="item-note-toggle" id="itemPriceSave${idx}" style="padding:0;">Guardar</button>`;
    document.getElementById(`itemPriceSave${idx}`).addEventListener("click", async () => {
      const newPrice = parseFloat(document.getElementById(`itemPriceInput${idx}`).value);
      if (isNaN(newPrice) || newPrice < 0) return toast("Precio inválido");
      const newItems = o.items.map((x, i) => i === idx ? { ...x, price: newPrice } : x);
      const newTotal = newItems.reduce((s, x) => s + x.price * x.qty, 0);
      try {
        await updateDoc(doc(window.__db, "orders", o.id), { items: newItems, total: newTotal });
        await logChange(o.id, `Precio de "${it.name}" cambiado de $${it.price.toFixed(2)} a $${newPrice.toFixed(2)}`);
        toast("Precio actualizado ✓");
        openModal(id);
      } catch (err) { toast("Error: " + err.message); }
    });
  }));

  // Acciones de estado (con confirmación)
  document.querySelectorAll("[data-action]").forEach((b) => b.addEventListener("click", async () => {
    const val = b.dataset.action;
    const label = b.textContent.trim();
    if (!confirm(`¿Seguro que quieres "${label}"?`)) return;
    try {
      if (val === "convertir") await updateDoc(doc(window.__db, "orders", o.id), { type: "pedido", status: "pendiente" });
      else await updateDoc(doc(window.__db, "orders", o.id), { status: val });
      await logChange(o.id, label);
      toast("Estado actualizado ✓");
      closeModal();
    } catch (err) { toast("Error: " + err.message); }
  }));
}

function closeModal() { document.getElementById("modalOverlay").classList.remove("show"); }

// ============================================================
// 13) DESCARGAR / COMPARTIR PDF DEL TICKET
// ============================================================
function slugify(str) {
  return String(str).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

async function downloadTicketPdf(o) {
  const { jsPDF } = window.jspdf;
  const widthMM = 80;
  const lineH = 5.2, noteH = 4.2;
  const itemsHeight = o.items.reduce((h, it) => h + lineH + (it.notes ? noteH : 0), 0);
  const promoLines = OTHER_PRODUCTS.length ? OTHER_PRODUCTS.length * 3.6 + 10 : 0;
  const heightMM = 92 + itemsHeight + 34 + promoLines;

  const doc_ = new jsPDF({ unit: "mm", format: [widthMM, heightMM] });
  const ink = "#1C1B19", soft = "#6B6459", tomato = "#C1440E";
  const cx = widthMM / 2;
  let y = 8;

  doc_.setTextColor(tomato); doc_.setFont("helvetica", "bold"); doc_.setFontSize(9.5);
  doc_.text(BUSINESS_NAME, cx, y, { align: "center" }); y += 4.5;

  doc_.setTextColor(soft); doc_.setFont("helvetica", "normal"); doc_.setFontSize(6.8);
  if (BUSINESS_PHONE) { doc_.text(`Tel. ${BUSINESS_PHONE}`, cx, y, { align: "center" }); y += 3.6; }
  if (BUSINESS_ADDRESS) { doc_.text(BUSINESS_ADDRESS, cx, y, { align: "center" }); y += 3.6; }
  if (BUSINESS_WEBSITE) { doc_.text(BUSINESS_WEBSITE, cx, y, { align: "center" }); y += 3.6; }
  y += 2;

  doc_.setTextColor(ink); doc_.setFont("helvetica", "bold"); doc_.setFontSize(9);
  doc_.text(o.type === "pedido" ? "PEDIDO" : "COTIZACIÓN", cx, y, { align: "center" }); y += 6;

  doc_.setTextColor(soft); doc_.setFont("helvetica", "normal"); doc_.setFontSize(7.5);
  doc_.text(o.folio || "", 5, y);
  const createdStr = o.createdAt?.toDate ? o.createdAt.toDate().toLocaleString("es-MX") : new Date().toLocaleString("es-MX");
  doc_.text(createdStr, widthMM - 5, y, { align: "right" }); y += 5;
  doc_.setDrawColor(221, 213, 196); doc_.line(5, y, widthMM - 5, y); y += 5;

  const field = (label, value) => {
    doc_.setTextColor(soft); doc_.setFontSize(7.5); doc_.text(label, 5, y);
    doc_.setTextColor(ink); doc_.setFont("helvetica", "bold"); doc_.setFontSize(8.5);
    doc_.text(String(value), widthMM - 5, y, { align: "right" });
    doc_.setFont("helvetica", "normal");
    y += 5;
  };
  field("Cliente", o.customer);
  if (o.phone) field("Teléfono", o.phone);
  field("Fecha de entrega", formatDelivery(o.delivery));
  field("Atendió", o.employee);
  doc_.setDrawColor(221, 213, 196); doc_.line(5, y, widthMM - 5, y); y += 5;

  doc_.setTextColor(soft); doc_.setFont("helvetica", "bold"); doc_.setFontSize(7.5);
  doc_.text("CANT  PRODUCTO", 5, y);
  doc_.text("IMPORTE", widthMM - 5, y, { align: "right" }); y += 4.5;
  doc_.setLineDashPattern([1, 1], 0); doc_.line(5, y, widthMM - 5, y); doc_.setLineDashPattern([], 0); y += 4.5;

  o.items.forEach((it) => {
    doc_.setTextColor(ink); doc_.setFont("helvetica", "bold"); doc_.setFontSize(8.5);
    doc_.text(`${it.qty} x  ${it.name}`, 5, y);
    doc_.setFont("helvetica", "normal");
    doc_.text(`$${(it.qty * it.price).toFixed(2)}`, widthMM - 5, y, { align: "right" });
    y += lineH;
    if (it.notes) {
      doc_.setTextColor(tomato); doc_.setFont("helvetica", "italic"); doc_.setFontSize(7.5);
      doc_.text(`* ${it.notes}`, 8, y);
      doc_.setFont("helvetica", "normal");
      y += noteH;
    }
  });

  y += 1;
  doc_.setDrawColor(221, 213, 196); doc_.line(5, y, widthMM - 5, y); y += 6;
  doc_.setTextColor(ink); doc_.setFont("helvetica", "bold"); doc_.setFontSize(11);
  doc_.text("TOTAL", 5, y);
  doc_.text(`$${Number(o.total).toFixed(2)}`, widthMM - 5, y, { align: "right" }); y += 6;
  doc_.line(5, y, widthMM - 5, y); y += 5.5;

  if (o.generalNotes) {
    doc_.setTextColor(soft); doc_.setFont("helvetica", "normal"); doc_.setFontSize(7.5);
    doc_.text("Notas:", 5, y); y += 4;
    doc_.setTextColor(ink); doc_.setFont("helvetica", "italic"); doc_.setFontSize(8);
    doc_.splitTextToSize(o.generalNotes, widthMM - 10).forEach((line) => { doc_.text(line, 5, y); y += 3.8; });
    y += 2;
  }

  doc_.setFillColor(ink); doc_.roundedRect(cx - 20, y - 4.5, 40, 6.5, 3, 3, "F");
  doc_.setTextColor("#FFFFFF"); doc_.setFont("helvetica", "bold"); doc_.setFontSize(8);
  doc_.text(`ESTADO: ${STATUS_LABEL[o.status].toUpperCase()}`, cx, y - 0.3, { align: "center" });
  y += 9;

  if (OTHER_PRODUCTS.length) {
    doc_.setDrawColor(221, 213, 196); doc_.line(5, y, widthMM - 5, y); y += 5;
    doc_.setTextColor(tomato); doc_.setFont("helvetica", "bold"); doc_.setFontSize(7.5);
    doc_.text("TAMBIÉN MANEJAMOS:", cx, y, { align: "center" }); y += 4.5;
    doc_.setTextColor(soft); doc_.setFont("helvetica", "normal"); doc_.setFontSize(7);
    OTHER_PRODUCTS.forEach((line) => { doc_.text(`• ${line}`, cx, y, { align: "center" }); y += 3.6; });
  }

  const filename = `${o.folio || "ticket"}_${slugify(o.customer)}.pdf`;
  const blob = doc_.output("blob");
  const file = new File([blob], filename, { type: "application/pdf" });

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return;
    } catch (err) { /* si cancela el share, seguimos a la descarga normal */ }
  }
  doc_.save(filename);
}

// ============================================================
// 14) UTILIDADES
// ============================================================
function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

let toastTimer;
function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg; el.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("sw.js").catch(() => {}); });
}
