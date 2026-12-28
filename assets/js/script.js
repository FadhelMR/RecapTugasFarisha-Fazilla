const SUPABASE_URL = "https://btwfpoinlcpnsaormbgs.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_B1kyFrBV-jqyJ4Or2jEweQ_Dk9rfxyh";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const isLoginPage = Boolean(document.getElementById("login-form"));
const isTaskDetailPage = Boolean(document.getElementById("task-sections"));

if (isLoginPage) {
  const form = document.getElementById("login-form");
  const errorEl = document.getElementById("error-msg");
  const passwordInput = document.getElementById("password");
  const togglePasswordBtn = document.getElementById("toggle-password");

  if (togglePasswordBtn && passwordInput) {
    togglePasswordBtn.addEventListener("click", () => {
      const isHidden = passwordInput.type === "password";
      passwordInput.type = isHidden ? "text" : "password";
      togglePasswordBtn.textContent = isHidden ? "Sembunyi" : "Lihat";
    });
  }

  const {
    data: { session },
  } = await sb.auth.getSession();
  if (session) {
    window.location.href = "dashboard.html";
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.textContent = "";

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;

    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
      errorEl.textContent = "Login gagal: " + error.message;
      return;
    }

    window.location.href = "dashboard.html";
  });
} else {
  const {
    data: { session },
  } = await sb.auth.getSession();
  if (!session) {
    window.location.href = "index.html";
  } else if (isTaskDetailPage) {
    initTaskDetailPage(session.user);
  } else {
    initDashboard(session.user);
  }
}

async function getUserProfile(userId) {
  const { data: profile, error } = await sb
    .from("profiles")
    .select("full_name, role")
    .eq("id", userId)
    .single();

  if (error || !profile) {
    return null;
  }
  return profile;
}

function setupNavbarAndLogout(profile) {
  const logoutBtn = document.getElementById("logout-btn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      await sb.auth.signOut();
      window.location.href = "index.html";
    });
  }

  if (profile.role !== "admin") {
    document.querySelectorAll("[data-role-link]").forEach((link) => {
      if (link.dataset.roleLink !== profile.role) {
        link.classList.add("hidden");
      }
    });
  }
}

async function ensureDailyRoutineTasks() {
  const { data: routines, error: routineErr } = await sb
    .from("routine_tasks")
    .select("id, title, target_role, task_type")
    .eq("is_active", true);

  if (routineErr || !routines || !routines.length) {
    return;
  }

  const todayStr = getLocalDateKey(new Date());

  const { data: existingTasks, error: taskErr } = await sb
    .from("tasks")
    .select("owner_role, title, created_at");

  if (taskErr) {
    return;
  }

  const existingSet = new Set(
    (existingTasks || []).map((t) => {
      const dateKey = getLocalDateKey(t.created_at);
      return `${t.owner_role}__${t.title.trim().toLowerCase()}__${dateKey}`;
    }),
  );

  const rowsToInsert = [];

  routines.forEach((r) => {
    const roles =
      r.target_role === "semua" ? ["farisha", "fazilla"] : [r.target_role];
    const cleanTitle = r.title.trim();

    roles.forEach((owner_role) => {
      const key = `${owner_role}__${cleanTitle.toLowerCase()}__${todayStr}`;
      if (!existingSet.has(key)) {
        existingSet.add(key);
        rowsToInsert.push({
          owner_role,
          title: cleanTitle,
          task_type: r.task_type || "checkbox",
          note_value: null,
          is_done: false,
        });
      }
    });
  });

  if (rowsToInsert.length) {
    await sb.from("tasks").insert(rowsToInsert);
  }
}

async function initDashboard(user) {
  const greetingEl = document.getElementById("user-greeting");
  const roleEl = document.getElementById("user-role");
  const adminPanel = document.getElementById("admin-panel");
  const addTaskForm = document.getElementById("add-task-form");
  const addRoutineForm = document.getElementById("add-routine-form");
  const adminRecapEl = document.getElementById("admin-recap");
  const adminCreatedTableEl = document.getElementById("admin-created-table");
  const adminCreatedCountEl = document.getElementById("admin-created-count");
  const boardsEl = document.getElementById("boards");

  const profile = await getUserProfile(user.id);
  if (!profile) {
    greetingEl.textContent = "Profil tidak ditemukan";
    boardsEl.innerHTML = `<p class="error">Pastikan akun ini sudah terdaftar di tabel profiles.</p>`;
    return;
  }

  greetingEl.textContent = `Halo, ${profile.full_name}`;
  roleEl.textContent = profile.role.toUpperCase();
  setupNavbarAndLogout(profile);

  await ensureDailyRoutineTasks();

  if (profile.role === "admin") {
    adminPanel.classList.remove("hidden");
    boardsEl.innerHTML = "";

    addTaskForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const selectedTarget = document.getElementById("target-role").value;
      const taskType = document.getElementById("task-type").value;
      const title = document.getElementById("task-title").value.trim();
      if (!title) return;

      const targetRoles =
        selectedTarget === "semua" ? ["farisha", "fazilla"] : [selectedTarget];

      const rowsToInsert = targetRoles.map((owner_role) => ({
        owner_role,
        title,
        task_type: taskType,
        note_value: null,
      }));

      const { error } = await sb.from("tasks").insert(rowsToInsert);
      if (error) {
        alert("Gagal menambah tugas: " + error.message);
        return;
      }

      document.getElementById("task-title").value = "";
      await refreshAdminDashboard(
        adminRecapEl,
        adminCreatedTableEl,
        adminCreatedCountEl,
      );

      const labelTarget =
        selectedTarget === "semua"
          ? "Farisha & Fazilla"
          : capitalize(selectedTarget);
      alert(`Tugas untuk ${labelTarget} berhasil ditambahkan.`);
    });

    if (addRoutineForm) {
      addRoutineForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const target_role = document.getElementById(
          "routine-target-role",
        ).value;
        const task_type = document.getElementById("routine-task-type").value;
        const title = document
          .getElementById("routine-task-title")
          .value.trim();
        if (!title) return;

        const { error } = await sb.from("routine_tasks").insert({
          target_role,
          task_type,
          title,
          is_active: true,
        });

        if (error) {
          alert("Gagal menyimpan rutinitas: " + error.message);
          return;
        }

        document.getElementById("routine-task-title").value = "";
        await ensureDailyRoutineTasks();
        await refreshAdminDashboard(
          adminRecapEl,
          adminCreatedTableEl,
          adminCreatedCountEl,
        );
        alert(
          "Tugas rutin harian berhasil disimpan dan dibuat untuk hari ini.",
        );
      });
    }

    await refreshAdminDashboard(
      adminRecapEl,
      adminCreatedTableEl,
      adminCreatedCountEl,
    );
  } else {
    window.location.href = `tugas.html?role=${profile.role}`;
  }
}

async function refreshAdminDashboard(recapEl, createdTableEl, createdCountEl) {
  const { data: tasks, error } = await sb
    .from("tasks")
    .select("id, owner_role, title, task_type, is_done, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    recapEl.innerHTML = `<p class="error">Gagal memuat rekap: ${error.message}</p>`;
    createdTableEl.innerHTML = `<p class="error">Gagal memuat daftar tugas: ${error.message}</p>`;
    return;
  }

  const totalTasks = tasks.length;
  const totalDone = tasks.filter((t) => t.is_done).length;
  const totalPending = totalTasks - totalDone;

  recapEl.innerHTML = `
    <section class="recap-grid">
      <div class="recap-card total">
        <span class="recap-number">${totalTasks}</span>
        <span class="recap-label">Total Tugas</span>
      </div>
      <div class="recap-card done">
        <span class="recap-number">${totalDone}</span>
        <span class="recap-label">Sudah Dilakukan</span>
      </div>
      <div class="recap-card pending">
        <span class="recap-number">${totalPending}</span>
        <span class="recap-label">Belum Dilakukan</span>
      </div>
    </section>
  `;

  // Gabungkan tugas identik (judul & tipe sama, dibuat di menit yang sama) untuk Farisha & Fazilla menjadi "Semua"
  const groupedMap = new Map();
  tasks.forEach((t) => {
    const minuteKey = t.created_at ? t.created_at.slice(0, 16) : "";
    const groupKey = `${t.title.trim().toLowerCase()}__${t.task_type || "checkbox"}__${minuteKey}`;

    if (!groupedMap.has(groupKey)) {
      groupedMap.set(groupKey, {
        ids: [t.id],
        roles: [t.owner_role],
        title: t.title,
        task_type: t.task_type || "checkbox",
        created_at: t.created_at,
      });
    } else {
      const existing = groupedMap.get(groupKey);
      existing.ids.push(t.id);
      if (!existing.roles.includes(t.owner_role)) {
        existing.roles.push(t.owner_role);
      }
    }
  });

  const displayRows = Array.from(groupedMap.values()).map((item) => {
    const hasBoth =
      item.roles.includes("farisha") && item.roles.includes("fazilla");
    return {
      ...item,
      targetLabel: hasBoth
        ? "Semua"
        : item.roles.map((r) => capitalize(r)).join(", "),
    };
  });

  if (createdCountEl) {
    createdCountEl.textContent = `${displayRows.length} tugas`;
  }

  if (!displayRows.length) {
    createdTableEl.innerHTML = `<p class="muted">Belum ada tugas yang dibuat.</p>`;
    return;
  }

  createdTableEl.innerHTML = `
    <div class="table-wrap">
      <table class="sheet-table">
        <thead>
          <tr>
            <th>No</th>
            <th>Untuk</th>
            <th>Tugas</th>
            <th>Minggu</th>
            <th>Tanggal</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          ${displayRows
            .map((row, idx) => {
              const idsAttr = escapeAttr(row.ids.join(","));
              const typeLabel =
                row.task_type === "input_text"
                  ? `<small class="muted"> (Ketik Catatan)</small>`
                  : "";
              return `
                <tr>
                  <td>${idx + 1}</td>
                  <td><span class="chip-role">${escapeHtml(row.targetLabel)}</span></td>
                  <td class="cell-title">${escapeHtml(row.title)}${typeLabel}</td>
                  <td>${getWeekOfMonth(row.created_at)}</td>
                  <td>${formatDate(row.created_at)}</td>
                  <td class="action-cell">
                    <button type="button" class="edit-btn" data-edit-ids="${idsAttr}" data-title="${escapeAttr(row.title)}">Edit</button>
                    <button type="button" class="delete-btn" data-del-ids="${idsAttr}">Hapus</button>
                  </td>
                </tr>
              `;
            })
            .join("")}
        </tbody>
      </table>
    </div>
  `;

  createdTableEl.querySelectorAll(".edit-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const ids = (btn.dataset.editIds || "")
        .split(",")
        .map(Number)
        .filter(Boolean);
      const currentTitle = btn.dataset.title || "";
      const nextTitle = prompt("Ubah judul tugas:", currentTitle);

      if (nextTitle === null || !ids.length) return;
      const trimmed = nextTitle.trim();
      if (!trimmed) {
        alert("Judul tugas tidak boleh kosong.");
        return;
      }

      const { error: updErr } = await sb
        .from("tasks")
        .update({ title: trimmed })
        .in("id", ids);

      if (updErr) {
        alert("Gagal mengedit tugas: " + updErr.message);
        return;
      }

      await refreshAdminDashboard(recapEl, createdTableEl, createdCountEl);
    });
  });

  createdTableEl.querySelectorAll(".delete-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const ids = (btn.dataset.delIds || "")
        .split(",")
        .map(Number)
        .filter(Boolean);
      if (!ids.length) return;
      if (!confirm("Yakin ingin menghapus tugas ini?")) return;

      const { error: delErr } = await sb.from("tasks").delete().in("id", ids);
      if (delErr) {
        alert("Gagal menghapus tugas: " + delErr.message);
        return;
      }

      await refreshAdminDashboard(recapEl, createdTableEl, createdCountEl);
    });
  });
}

async function initTaskDetailPage(user) {
  const navTitleEl = document.getElementById("nav-title");
  const roleEl = document.getElementById("user-role");
  const headingEl = document.getElementById("target-heading");
  const summaryEl = document.getElementById("target-summary");
  const sectionsEl = document.getElementById("task-sections");

  const profile = await getUserProfile(user.id);
  if (!profile) {
    headingEl.textContent = "Profil tidak ditemukan";
    sectionsEl.innerHTML = `<p class="error">Pastikan akun ini sudah terdaftar di tabel profiles.</p>`;
    return;
  }

  navTitleEl.textContent = `Halo, ${profile.full_name}`;
  roleEl.textContent = profile.role.toUpperCase();
  setupNavbarAndLogout(profile);

  await ensureDailyRoutineTasks();

  const params = new URLSearchParams(window.location.search);
  let targetRole = params.get("role");

  if (profile.role !== "admin") {
    targetRole = profile.role;
  } else if (!["farisha", "fazilla"].includes(targetRole)) {
    targetRole = "farisha";
  }

  headingEl.textContent = `Tugas ${capitalize(targetRole)}`;
  await renderMonthlySpreadsheet(
    targetRole,
    profile.role,
    summaryEl,
    sectionsEl,
  );
}

async function renderMonthlySpreadsheet(
  targetRole,
  viewerRole,
  summaryEl,
  sectionsEl,
) {
  const { data: tasks, error } = await sb
    .from("tasks")
    .select("id, owner_role, title, task_type, note_value, is_done, created_at")
    .eq("owner_role", targetRole)
    .order("created_at", { ascending: false });

  if (error) {
    sectionsEl.innerHTML = `<p class="error">Gagal memuat tugas: ${error.message}</p>`;
    return;
  }

  const doneCount = tasks.filter((t) => t.is_done).length;
  const pendingCount = tasks.length - doneCount;
  summaryEl.textContent = `Total: ${tasks.length} tugas | Sudah dilakukan: ${doneCount} | Belum dilakukan: ${pendingCount}`;

  if (!tasks.length) {
    sectionsEl.innerHTML = `<section class="board"><p class="muted">Belum ada tugas untuk ${escapeHtml(capitalize(targetRole))}.</p></section>`;
    return;
  }

  const monthMap = new Map();
  tasks.forEach((task) => {
    const key = getMonthKey(task.created_at);
    if (!monthMap.has(key)) {
      monthMap.set(key, {
        label: formatMonthLabel(task.created_at),
        items: [],
      });
    }
    monthMap.get(key).items.push(task);
  });

  sectionsEl.innerHTML = Array.from(monthMap.values())
    .map((monthGroup) => {
      const mDone = monthGroup.items.filter((t) => t.is_done).length;
      const mPending = monthGroup.items.length - mDone;

      const weeksHtml = [1, 2, 3, 4]
        .map((weekNum) => {
          const weekTasks = monthGroup.items.filter(
            (t) => getWeekNumber(t.created_at) === weekNum,
          );
          if (!weekTasks.length) return "";

          const rowsHtml = weekTasks
            .map((t, idx) => {
              const isTextTask = t.task_type === "input_text";
              const controlHtml = isTextTask
                ? `
                  <div class="note-input-box">
                    <input
                      type="text"
                      class="note-input"
                      data-note-id="${t.id}"
                      value="${escapeAttr(t.note_value || "")}"
                      placeholder="Ketik surah & ayat..."
                    />
                    <button type="button" class="save-note-btn" data-save-note="${t.id}">Simpan</button>
                  </div>
                `
                : `<input type="checkbox" data-id="${t.id}" ${t.is_done ? "checked" : ""} />`;

              const detailText =
                isTextTask && t.note_value
                  ? `<div class="note-preview">Catatan: ${escapeHtml(t.note_value)}</div>`
                  : "";

              return `
                <tr class="${t.is_done ? "row-done" : ""}">
                  <td class="col-center">${controlHtml}</td>
                  <td>${idx + 1}</td>
                  <td class="cell-title ${t.is_done ? "done-text" : ""}">
                    ${escapeHtml(t.title)}
                    ${detailText}
                  </td>
                  <td>
                    <span class="status-pill ${t.is_done ? "pill-done" : "pill-pending"}">
                      ${t.is_done ? "Sudah Dilakukan" : "Belum Dilakukan"}
                    </span>
                  </td>
                  <td>${formatDate(t.created_at)}</td>
                  ${
                    viewerRole === "admin"
                      ? `<td><button type="button" class="delete-btn" data-del="${t.id}">Hapus</button></td>`
                      : ""
                  }
                </tr>
              `;
            })
            .join("");

          return `
            <div class="week-block">
              <div class="week-title">Minggu ke-${weekNum} (${weekTasks.length} tugas)</div>
              <div class="table-wrap">
                <table class="sheet-table">
                  <thead>
                    <tr>
                      <th class="col-center">Isi / Cek</th>
                      <th>No</th>
                      <th>Tugas</th>
                      <th>Status</th>
                      <th>Tanggal</th>
                      ${viewerRole === "admin" ? "<th>Aksi</th>" : ""}
                    </tr>
                  </thead>
                  <tbody>${rowsHtml}</tbody>
                </table>
              </div>
            </div>
          `;
        })
        .join("");

      return `
        <section class="board month-card">
          <div class="board-header">
            <h2>Bulan ${escapeHtml(monthGroup.label)}</h2>
            <span class="badge-summary">Selesai: ${mDone} | Belum: ${mPending}</span>
          </div>
          ${weeksHtml}
        </section>
      `;
    })
    .join("");

  sectionsEl.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
    cb.addEventListener("change", async () => {
      const id = Number(cb.dataset.id);
      const { error: updErr } = await sb
        .from("tasks")
        .update({ is_done: cb.checked })
        .eq("id", id);

      if (updErr) {
        alert("Gagal menyimpan checklist: " + updErr.message);
        cb.checked = !cb.checked;
        return;
      }

      await renderMonthlySpreadsheet(
        targetRole,
        viewerRole,
        summaryEl,
        sectionsEl,
      );
    });
  });

  sectionsEl.querySelectorAll(".save-note-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.saveNote);
      const inputEl = sectionsEl.querySelector(`input[data-note-id="${id}"]`);
      const noteText = inputEl ? inputEl.value.trim() : "";
      const markDone = noteText.length > 0;

      const { error: noteErr } = await sb
        .from("tasks")
        .update({
          note_value: noteText || null,
          is_done: markDone,
        })
        .eq("id", id);

      if (noteErr) {
        alert("Gagal menyimpan catatan: " + noteErr.message);
        return;
      }

      await renderMonthlySpreadsheet(
        targetRole,
        viewerRole,
        summaryEl,
        sectionsEl,
      );
    });
  });

  if (viewerRole === "admin") {
    sectionsEl.querySelectorAll(".delete-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = Number(btn.dataset.del);
        const { error: delErr } = await sb.from("tasks").delete().eq("id", id);
        if (delErr) {
          alert("Gagal menghapus tugas: " + delErr.message);
          return;
        }
        await renderMonthlySpreadsheet(
          targetRole,
          viewerRole,
          summaryEl,
          sectionsEl,
        );
      });
    });
  }
}

function getLocalDateKey(dateInput) {
  if (!dateInput) return "";
  const d = new Date(dateInput);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getWeekNumber(dateString) {
  if (!dateString) return 1;
  const day = new Date(dateString).getDate();
  if (day <= 7) return 1;
  if (day <= 14) return 2;
  if (day <= 21) return 3;
  return 4;
}

function getWeekOfMonth(dateString) {
  return `Minggu ke-${getWeekNumber(dateString)}`;
}

function getMonthKey(dateString) {
  if (!dateString) return "0000-00";
  const d = new Date(dateString);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function formatMonthLabel(dateString) {
  if (!dateString) return "-";
  return new Date(dateString).toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
  });
}

function formatDate(dateString) {
  if (!dateString) return "-";
  return new Date(dateString).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function capitalize(str) {
  if (!str) return "";
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function escapeHtml(str) {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeAttr(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
