"use strict";

var STORAGE_KEY = "arusku-data-v1";

var EXPENSE_CATEGORIES = ["Makanan", "Transportasi", "Belanja", "Tagihan", "Kesehatan", "Hiburan", "Lainnya"];
var INCOME_CATEGORIES = ["Gaji", "Bonus", "Usaha", "Lainnya"];

function defaultState() {
  return { wallets: [], transactions: [], budgets: [] };
}

function loadState() {
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    var parsed = JSON.parse(raw);
    return {
      wallets: Array.isArray(parsed.wallets) ? parsed.wallets : [],
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      budgets: Array.isArray(parsed.budgets) ? parsed.budgets : []
    };
  } catch (e) {
    return defaultState();
  }
}

var state = loadState();
var txType = "expense";

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function formatRp(n) {
  var sign = n < 0 ? "-" : "";
  var abs = Math.abs(Math.round(n));
  return sign + "Rp" + abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function escapeHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function walletById(id) {
  for (var i = 0; i < state.wallets.length; i++) {
    if (state.wallets[i].id === id) return state.wallets[i];
  }
  return null;
}

function walletBalance(wallet) {
  var total = Number(wallet.initialBalance) || 0;
  state.transactions.forEach(function (tx) {
    if (tx.walletId !== wallet.id) return;
    total += tx.type === "income" ? tx.amount : -tx.amount;
  });
  return total;
}

function isThisMonth(dateStr) {
  var now = new Date();
  var prefix = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
  return String(dateStr || "").indexOf(prefix) === 0;
}

function monthTotals() {
  var income = 0, expense = 0, count = 0;
  state.transactions.forEach(function (tx) {
    if (!isThisMonth(tx.date)) return;
    count++;
    if (tx.type === "income") income += tx.amount; else expense += tx.amount;
  });
  return { income: income, expense: expense, diff: income - expense, count: count };
}

function totalBalance() {
  return state.wallets.reduce(function (sum, w) { return sum + walletBalance(w); }, 0);
}

function spentThisMonth(category) {
  var total = 0;
  state.transactions.forEach(function (tx) {
    if (tx.type === "expense" && tx.category === category && isThisMonth(tx.date)) total += tx.amount;
  });
  return total;
}

function el(id) { return document.getElementById(id); }

function showToast(message) {
  var toast = el("toast");
  toast.textContent = message;
  toast.hidden = false;
  setTimeout(function () { toast.hidden = true; }, 2600);
}

function txItemHtml(tx, withDelete) {
  var wallet = walletById(tx.walletId);
  var sign = tx.type === "income" ? "+" : "-";
  var cls = tx.type === "income" ? "income" : "expense";
  var title = escapeHtml(tx.category) + (tx.note ? " &middot; " + escapeHtml(tx.note) : "");
  var meta = escapeHtml(tx.date) + (wallet ? " &middot; " + escapeHtml(wallet.name) : "");
  var del = withDelete
    ? '<button class="delete-btn" data-delete-tx="' + tx.id + '">Hapus</button>'
    : "";
  return '<div class="tx-item"><div><div class="tx-title">' + title + '</div>' +
    '<div class="tx-meta">' + meta + '</div></div>' +
    '<div class="tx-right"><div class="amount ' + cls + '">' + sign + formatRp(tx.amount) + "</div>" + del + "</div></div>";
}

function budgetHtml(budget) {
  var spent = spentThisMonth(budget.category);
  var pct = budget.limit > 0 ? Math.min(100, Math.round((spent / budget.limit) * 100)) : 0;
  var over = spent > budget.limit;
  return '<div class="list-item" style="display:block">' +
    '<div style="display:flex;justify-content:space-between;gap:12px">' +
    '<div class="tx-title">' + escapeHtml(budget.category) + "</div>" +
    '<div class="amount">' + formatRp(spent) + " / " + formatRp(budget.limit) + "</div></div>" +
    '<div class="progress-track"><div class="progress-fill' + (over ? " over" : "") + '" style="width:' + pct + '%"></div></div>' +
    '<div class="tx-meta">' + (over
      ? '<span class="over-text">Melebihi anggaran</span>'
      : pct + "% terpakai &middot; Sisa " + formatRp(budget.limit - spent)) + "</div></div>";
}

function render() {
  var totals = monthTotals();

  el("totalBalance").textContent = formatRp(totalBalance());
  el("monthIncome").textContent = "+" + formatRp(totals.income);
  el("monthExpense").textContent = "-" + formatRp(totals.expense);
  el("monthDiff").textContent = (totals.diff < 0 ? "-" : "") + formatRp(Math.abs(totals.diff));

  var stepsDone = 0;
  var hasWallet = state.wallets.length > 0;
  var hasTx = state.transactions.length > 0;
  var hasBudget = state.budgets.length > 0;
  if (hasWallet) stepsDone++;
  if (hasTx) stepsDone++;
  if (hasBudget) stepsDone++;
  el("starterProgress").textContent = stepsDone + "/3";
  el("stepWallet").className = hasWallet ? "done" : "";
  el("stepTx").className = hasTx ? "done" : "";
  el("stepBudget").className = hasBudget ? "done" : "";
  el("starterCard").style.display = stepsDone === 3 ? "none" : "";

  var sorted = state.transactions.slice().sort(function (a, b) {
    return (b.date + b.createdAt).localeCompare(a.date + a.createdAt);
  });

  el("recentTx").innerHTML = sorted.length
    ? sorted.slice(0, 5).map(function (tx) { return txItemHtml(tx, false); }).join("")
    : '<div class="empty">Belum ada transaksi. Tambahkan transaksi pertama untuk melihat riwayat di sini.</div>';

  el("txCount").textContent = state.transactions.length + " transaksi";
  el("txList").innerHTML = sorted.length
    ? sorted.map(function (tx) { return txItemHtml(tx, true); }).join("")
    : '<div class="empty">Belum ada transaksi.</div>';

  el("dashboardBudget").innerHTML = state.budgets.length
    ? state.budgets.map(budgetHtml).join("")
    : '<div class="empty">Belum ada anggaran. Buat anggaran untuk membatasi pengeluaran per kategori.</div>';
  el("budgetList").innerHTML = state.budgets.length
    ? state.budgets.map(budgetHtml).join("")
    : '<div class="empty">Belum ada anggaran.</div>';

  el("reportIncome").textContent = "+" + formatRp(totals.income);
  el("reportExpense").textContent = "-" + formatRp(totals.expense);
  el("reportDiff").textContent = (totals.diff < 0 ? "-" : "") + formatRp(Math.abs(totals.diff));
  el("reportCount").textContent = String(totals.count);

  var byCategory = {};
  state.transactions.forEach(function (tx) {
    if (tx.type === "expense" && isThisMonth(tx.date)) {
      byCategory[tx.category] = (byCategory[tx.category] || 0) + tx.amount;
    }
  });
  var catNames = Object.keys(byCategory).sort(function (a, b) { return byCategory[b] - byCategory[a]; });
  el("reportCategories").innerHTML = catNames.length
    ? catNames.map(function (name) {
        return '<div class="list-item"><div class="tx-title">' + escapeHtml(name) +
          '</div><div class="amount expense">-' + formatRp(byCategory[name]) + "</div></div>";
      }).join("")
    : '<div class="empty">Belum ada pengeluaran bulan ini.</div>';

  el("reportWallets").innerHTML = state.wallets.length
    ? state.wallets.map(function (w) {
        return '<div class="list-item"><div class="tx-title">' + escapeHtml(w.name) +
          '</div><div class="amount">' + formatRp(walletBalance(w)) + "</div></div>";
      }).join("")
    : '<div class="empty">Belum ada dompet.</div>';

  el("walletList").innerHTML = state.wallets.length
    ? state.wallets.map(function (w) {
        return '<div class="list-item"><div><div class="tx-title">' + escapeHtml(w.name) +
          '</div><div class="tx-meta">Saldo awal ' + formatRp(w.initialBalance) +
          '</div></div><div class="amount">' + formatRp(walletBalance(w)) + "</div></div>";
      }).join("")
    : '<div class="empty">Belum ada dompet.</div>';

  document.querySelectorAll("[data-delete-tx]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var id = btn.getAttribute("data-delete-tx");
      state.transactions = state.transactions.filter(function (tx) { return tx.id !== id; });
      saveState();
      render();
      showToast("Transaksi dihapus");
    });
  });
}

function gotoView(name) {
  document.querySelectorAll(".view").forEach(function (v) { v.classList.remove("active"); });
  el("view-" + name).classList.add("active");
  document.querySelectorAll(".bottom-nav button[data-goto]").forEach(function (btn) {
    btn.classList.toggle("active", btn.getAttribute("data-goto") === name);
  });
  window.scrollTo(0, 0);
}

function fillCategoryOptions() {
  var categories = txType === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  el("txCategory").innerHTML = categories.map(function (c) {
    return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + "</option>";
  }).join("");
}

function fillWalletOptions() {
  var hasWallet = state.wallets.length > 0;
  el("txWallet").innerHTML = hasWallet
    ? state.wallets.map(function (w) {
        return '<option value="' + w.id + '">' + escapeHtml(w.name) + "</option>";
      }).join("")
    : '<option value="">Belum ada dompet</option>';
  el("txWallet").disabled = !hasWallet;
  el("inlineWallet").hidden = hasWallet;
}

function setTxType(type) {
  txType = type;
  el("typeExpense").classList.toggle("active", type === "expense");
  el("typeIncome").classList.toggle("active", type === "income");
  fillCategoryOptions();
}

function startReceiptScan() {
  if (window.ArusKuNative && window.ArusKuNative.scanReceiptCamera && window.ArusKuNative.scanReceiptGallery) {
    openScanSheet();
  } else {
    showToast("Scan struk tersedia di aplikasi Android");
  }
}

function openScanSheet() {
  var sheet = el("scanSheet");
  sheet.hidden = false;
  // Paksa reflow agar transisi masuk berjalan.
  void sheet.offsetWidth;
  sheet.classList.add("open");
}

function closeScanSheet() {
  var sheet = el("scanSheet");
  sheet.classList.remove("open");
  setTimeout(function () {
    if (!sheet.classList.contains("open")) sheet.hidden = true;
  }, 220);
}

function chooseScanSource(source) {
  closeScanSheet();
  if (!window.ArusKuNative) return;
  if (source === "camera" && window.ArusKuNative.scanReceiptCamera) {
    window.ArusKuNative.scanReceiptCamera();
  } else if (source === "gallery" && window.ArusKuNative.scanReceiptGallery) {
    window.ArusKuNative.scanReceiptGallery();
  }
}

window.onReceiptScanStatus = function (message) {
  showToast(message);
};

window.onReceiptScanError = function (message) {
  showToast(message || "Pemindaian dibatalkan.");
};

window.onReceiptScanResult = function (payloadJson) {
  var data;
  try { data = JSON.parse(payloadJson); } catch (e) { data = {}; }
  openTxModal();
  setTxType("expense");
  var filled = [];
  if (data.amount && Number(data.amount) > 0) {
    el("txAmount").value = Number(data.amount);
    filled.push("nominal " + formatRp(Number(data.amount)));
  }
  if (data.date) {
    el("txDate").value = data.date;
    filled.push("tanggal");
  }
  if (data.store) {
    el("txNote").value = data.store;
    filled.push("nama toko");
  }
  var hint = el("scanHint");
  hint.hidden = false;
  hint.textContent = filled.length
    ? "Hasil scan: " + filled.join(", ") + " terisi otomatis. Periksa dan koreksi bila perlu sebelum menyimpan."
    : "Struk terbaca, tetapi nominal tidak ditemukan. Isi jumlah secara manual, lalu simpan.";
  showToast("Struk terbaca, periksa sebelum menyimpan");
};

function openTxModal() {
  el("txError").hidden = true;
  el("scanHint").hidden = true;
  el("txAmount").value = "";
  el("txNote").value = "";
  el("inlineWalletName").value = "";
  el("inlineWalletBalance").value = "";
  var today = new Date();
  el("txDate").value = today.getFullYear() + "-" +
    String(today.getMonth() + 1).padStart(2, "0") + "-" +
    String(today.getDate()).padStart(2, "0");
  setTxType("expense");
  fillWalletOptions();
  el("txModal").hidden = false;
}

function createWallet(name, initialBalance) {
  var wallet = { id: uid(), name: name, initialBalance: initialBalance, createdAt: new Date().toISOString() };
  state.wallets.push(wallet);
  return wallet;
}

function saveTransaction() {
  var error = el("txError");
  var amount = Number(el("txAmount").value);
  var category = el("txCategory").value;
  var date = el("txDate").value;
  var note = el("txNote").value.trim();

  function fail(message) {
    error.textContent = message;
    error.hidden = false;
  }

  if (!amount || amount <= 0) return fail("Jumlah harus lebih dari Rp0.");
  if (!category) return fail("Kategori wajib dipilih.");
  if (!date) return fail("Tanggal wajib diisi.");

  var walletId = el("txWallet").value;
  if (!walletId) {
    var name = el("inlineWalletName").value.trim();
    if (!name) return fail("Isi nama dompet baru terlebih dahulu.");
    var initial = Number(el("inlineWalletBalance").value) || 0;
    if (initial < 0) return fail("Saldo awal tidak boleh negatif.");
    walletId = createWallet(name, initial).id;
  }

  state.transactions.push({
    id: uid(),
    type: txType,
    amount: amount,
    category: category,
    walletId: walletId,
    date: date,
    note: note,
    createdAt: new Date().toISOString()
  });
  saveState();
  el("txModal").hidden = true;
  gotoView("dashboard");
  render();
  showToast("Transaksi tercatat");
}

function openWalletModal() {
  el("walletError").hidden = true;
  el("walletName").value = "";
  el("walletBalance").value = "";
  el("walletModal").hidden = false;
}

function saveWallet() {
  var name = el("walletName").value.trim();
  var initial = Number(el("walletBalance").value) || 0;
  var error = el("walletError");
  if (!name) {
    error.textContent = "Nama dompet wajib diisi.";
    error.hidden = false;
    return;
  }
  if (initial < 0) {
    error.textContent = "Saldo awal tidak boleh negatif.";
    error.hidden = false;
    return;
  }
  createWallet(name, initial);
  saveState();
  el("walletModal").hidden = true;
  render();
  showToast("Dompet dibuat");
}

function saveBudget() {
  var category = el("budgetCategory").value;
  var limit = Number(el("budgetLimit").value);
  if (!category || !limit || limit <= 0) {
    showToast("Isi kategori dan batas anggaran yang valid");
    return;
  }
  var existing = null;
  state.budgets.forEach(function (b) { if (b.category === category) existing = b; });
  if (existing) {
    existing.limit = limit;
  } else {
    state.budgets.push({ id: uid(), category: category, limit: limit });
  }
  saveState();
  el("budgetLimit").value = "";
  render();
  showToast("Anggaran tersimpan");
}

function init() {
  el("budgetCategory").innerHTML = EXPENSE_CATEGORIES.map(function (c) {
    return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + "</option>";
  }).join("");

  document.querySelectorAll("[data-goto]").forEach(function (btn) {
    btn.addEventListener("click", function () { gotoView(btn.getAttribute("data-goto")); });
  });
  document.querySelectorAll("[data-open-tx]").forEach(function (btn) {
    btn.addEventListener("click", openTxModal);
  });
  document.querySelectorAll("[data-scan-receipt]").forEach(function (btn) {
    btn.addEventListener("click", startReceiptScan);
  });
  el("btnScanCamera").addEventListener("click", function () { chooseScanSource("camera"); });
  el("btnScanGallery").addEventListener("click", function () { chooseScanSource("gallery"); });
  el("btnScanCancel").addEventListener("click", closeScanSheet);
  el("scanSheet").addEventListener("click", function (event) {
    if (event.target === el("scanSheet")) closeScanSheet();
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !el("scanSheet").hidden) closeScanSheet();
  });
  el("btnSettingsTop").addEventListener("click", function () { gotoView("settings"); });
  el("btnCloseTx").addEventListener("click", function () { el("txModal").hidden = true; });
  el("btnSaveTx").addEventListener("click", saveTransaction);
  el("typeExpense").addEventListener("click", function () { setTxType("expense"); });
  el("typeIncome").addEventListener("click", function () { setTxType("income"); });
  el("btnNewWallet").addEventListener("click", openWalletModal);
  el("btnNewWallet2").addEventListener("click", openWalletModal);
  el("btnCloseWallet").addEventListener("click", function () { el("walletModal").hidden = true; });
  el("btnSaveWallet").addEventListener("click", saveWallet);
  el("btnSaveBudget").addEventListener("click", saveBudget);
  el("btnReset").addEventListener("click", function () {
    if (window.confirm("Hapus semua data ArusKu di perangkat ini?")) {
      state = defaultState();
      saveState();
      gotoView("dashboard");
      render();
      showToast("Semua data dihapus");
    }
  });

  render();
}

document.addEventListener("DOMContentLoaded", init);
