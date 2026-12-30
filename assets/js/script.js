const SUPABASE_URL = "https://btwfpoinlcpnsaormbgs.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_B1kyFrBV-jqyJ4Or2jEweQ_Dk9rfxyh";
const PAGE_SIZE = 10;

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const isLoginPage = Boolean(document.getElementById("login-form"));
const isTaskDetailPage = Boolean(document.getElementById("task-sections"));

const adminPageState = {
  page: 1,
  editingIds: [],
  editingTitle: "",
  editingTargetLabel: "",
};

const detailPageState = {
  selectedDate: "",
  page: 1,
};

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
    document
      .querySelectorAll(
        'a[href*="dashboard.html"], [data-admin-link], [data-role-link="admin"]',
      )
      .forEach((el) => {
        el.remove();
      });

    document.querySelectorAll("[data-role-link]").forEach((link) => {
      if (link.dataset.roleLink !== profile.role) {
        link.remove();
      }
    });
  }
}

async function ensureDailyRoutineTasks(targetRoleFilter = null) {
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
      if (targetRoleFilter && owner_role !== targetRoleFilter) {
        return;
      }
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

function setRoutineFormEditMode(isEditing, targetLabel = "") {
  const targetRoleSelect = document.getElementById("routine-target-role");
  const submitBtn = document.getElementById("submit-routine-btn");
  const cancelBtn = document.getElementById("cancel-edit-routine-btn");

  if (targetRoleSelect) {
    targetRoleSelect.disabled = isEditing;
  }

  if (submitBtn) {
    submitBtn.textContent = isEditing
      ? `Simpan Edit${targetLabel ? ` (${targetLabel})` : ""}`
      : "Simpan Rutinitas";
  }

  if (cancelBtn) {
    cancelBtn.classList.toggle("hidden", !isEditing);
  }
}

function resetRoutineForm() {
  const titleInput = document.getElementById("routine-task-title");
  const taskTypeSelect = document.getElementById("routine-task-type");
  if (titleInput) titleInput.value = "";
  if (taskTypeSelect) taskTypeSelect.value = "checkbox";

  adminPageState.editingIds = [];
  adminPageState.editingTitle = "";
  adminPageState.editingTargetLabel = "";
  setRoutineFormEditMode(false);
}

async function initDashboard(user) {
  const greetingEl = document.getElementById("user-greeting");
  const roleEl = document.getElementById("user-role");
  const adminPanel = document.getElementById("admin-panel");
  const addRoutineForm = document.getElementById("add-routine-form");
  const cancelEditBtn = document.getElementById("cancel-edit-routine-btn");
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

  if (profile.role === "admin") {
    adminPanel.classList.remove("hidden");
    boardsEl.innerHTML = "";
    setRoutineFormEditMode(false);

    if (cancelEditBtn) {
      cancelEditBtn.addEventListener("click", () => {
        resetRoutineForm();
      });
    }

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

        if (adminPageState.editingIds.length > 0) {
          const updatePayload = {
            title,
            task_type,
          };
          if (task_type === "checkbox") {
            updatePayload.note_value = null;
          }

          const { error: taskErr } = await sb
            .from("tasks")
            .update(updatePayload)
            .in("id", adminPageState.editingIds);

          if (taskErr) {
            alert("Gagal menyimpan perubahan tugas: " + taskErr.message);
            return;
          }

          if (adminPageState.editingTitle) {
            await sb
              .from("routine_tasks")
              .update({ title, task_type })
              .ilike("title", adminPageState.editingTitle);
          }

          resetRoutineForm();
          await refreshAdminDashboard(
            adminRecapEl,
            adminCreatedTableEl,
            adminCreatedCountEl,
          );
          alert("Perubahan tugas rutin berhasil disimpan.");
          return;
        }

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

        const roles =
          target_role === "semua" ? ["farisha", "fazilla"] : [target_role];
        const rowsToInsert = roles.map((owner_role) => ({
          owner_role,
          title,
          task_type,
          note_value: null,
          is_done: false,
        }));

        await sb.from("tasks").insert(rowsToInsert);

        resetRoutineForm();
        adminPageState.page = 1;
        await refreshAdminDashboard(
          adminRecapEl,
          adminCreatedTableEl,
          adminCreatedCountEl,
        );
        alert("Tugas rutin harian berhasil disimpan.");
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
  const { data: allTasks, error } = await sb
    .from("tasks")
    .select("id, owner_role, title, task_type, is_done, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    recapEl.innerHTML = `<p class="error">Gagal memuat rekap: ${error.message}</p>`;
    createdTableEl.innerHTML = `<p class="error">Gagal memuat daftar tugas: ${error.message}</p>`;
    return;
  }

  const todayKey = getLocalDateKey(new Date());
  const todayTasks = (allTasks || []).filter(
    (t) => getLocalDateKey(t.created_at) === todayKey,
  );

  const totalTasks = todayTasks.length;
  const totalDone = todayTasks.filter((t) => t.is_done).length;
  const totalPending = totalTasks - totalDone;

  recapEl.innerHTML = `
    <section class="recap-grid">
      <div class="recap-card total">
        <span class="recap-number">${totalTasks}</span>
        <span class="recap-label">Total Tugas (Hari Ini)</span>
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

  const groupedMap = new Map();
  todayTasks.forEach((t) => {
    const dayKey = getLocalDateKey(t.created_at);
    const groupKey = `${t.title.trim().toLowerCase()}__${t.task_type || "checkbox"}__${dayKey}`;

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
    createdTableEl.innerHTML = `<p class="muted">Belum ada tugas untuk hari ini (${escapeHtml(formatDate(new Date()))}).</p>`;
    return;
  }

  const totalPages = Math.max(1, Math.ceil(displayRows.length / PAGE_SIZE));
  if (adminPageState.page > totalPages) {
    adminPageState.page = totalPages;
  }
  const startIdx = (adminPageState.page - 1) * PAGE_SIZE;
  const pageRows = displayRows.slice(startIdx, startIdx + PAGE_SIZE);

  createdTableEl.innerHTML = `
    <div class="table-wrap">
      <table class="sheet-table">
        <thead>
          <tr>
            <th>No</th>
            <th>Untuk</th>
            <th>Tugas</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          ${pageRows
            .map((row, idx) => {
              const idsAttr = escapeAttr(row.ids.join(","));
              const typeLabel =
                row.task_type === "input_text"
                  ? `<small class="muted"> (Ketik Catatan)</small>`
                  : "";
              return `
                <tr>
                  <td>${startIdx + idx + 1}</td>
                  <td><span class="chip-role">${escapeHtml(row.targetLabel)}</span></td>
                  <td class="cell-title">${escapeHtml(row.title)}${typeLabel}</td>
                  <td class="action-cell">
                    <button
                      type="button"
                      class="edit-btn"
                      data-edit-ids="${idsAttr}"
                      data-title="${escapeAttr(row.title)}"
                      data-task-type="${escapeAttr(row.task_type || "checkbox")}"
                      data-target-label="${escapeAttr(row.targetLabel)}"
                    >Edit</button>
                    <button
                      type="button"
                      class="delete-btn"
                      data-del-ids="${idsAttr}"
                      data-title="${escapeAttr(row.title)}"
                    >Hapus</button>
                  </td>
                </tr>
              `;
            })
            .join("")}
        </tbody>
      </table>
    </div>
    ${renderPaginationControls(adminPageState.page, totalPages, displayRows.length, "admin")}
  `;

  bindAdminPagination(recapEl, createdTableEl, createdCountEl, totalPages);

  createdTableEl.querySelectorAll(".edit-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const ids = (btn.dataset.editIds || "")
        .split(",")
        .map((v) => Number(v.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
      if (!ids.length) return;

      const currentTitle = btn.dataset.title || "";
      const currentType =
        btn.dataset.taskType === "input_text" ? "input_text" : "checkbox";
      const targetLabel = btn.dataset.targetLabel || "";

      const titleInput = document.getElementById("routine-task-title");
      const taskTypeSelect = document.getElementById("routine-task-type");
      const addRoutineForm = document.getElementById("add-routine-form");

      if (titleInput) titleInput.value = currentTitle;
      if (taskTypeSelect) taskTypeSelect.value = currentType;

      adminPageState.editingIds = ids;
      adminPageState.editingTitle = currentTitle;
      adminPageState.editingTargetLabel = targetLabel;
      setRoutineFormEditMode(true, targetLabel);

      if (addRoutineForm) {
        addRoutineForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      if (titleInput) {
        titleInput.focus();
      }
    });
  });

  createdTableEl.querySelectorAll(".delete-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const ids = (btn.dataset.delIds || "")
        .split(",")
        .map((v) => Number(v.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
      const taskTitle = (btn.dataset.title || "").trim();
      if (!ids.length) return;

      const deleteAllDates = confirm(
        `Hapus "${taskTitle || "tugas ini"}" di SEMUA tanggal (termasuk hari sebelumnya dan rutinitas hariannya)?\n\nKlik OK untuk hapus di semua tanggal & hentikan rutinitasnya, atau Cancel untuk batal.`,
      );
      if (!deleteAllDates) return;

      const { error: delErr } = await sb
        .from("tasks")
        .delete()
        .ilike("title", taskTitle);

      if (delErr) {
        alert("Gagal menghapus tugas: " + delErr.message);
        return;
      }

      if (taskTitle) {
        await sb.from("routine_tasks").delete().ilike("title", taskTitle);
      }

      if (adminPageState.editingIds.some((editId) => ids.includes(editId))) {
        resetRoutineForm();
      }

      await refreshAdminDashboard(recapEl, createdTableEl, createdCountEl);
    });
  });
}

function bindAdminPagination(
  recapEl,
  createdTableEl,
  createdCountEl,
  totalPages,
) {
  const prevBtn = createdTableEl.querySelector('[data-page-dir="prev"]');
  const nextBtn = createdTableEl.querySelector('[data-page-dir="next"]');

  if (prevBtn) {
    prevBtn.addEventListener("click", async () => {
      if (adminPageState.page > 1) {
        adminPageState.page -= 1;
        await refreshAdminDashboard(recapEl, createdTableEl, createdCountEl);
      }
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener("click", async () => {
      if (adminPageState.page < totalPages) {
        adminPageState.page += 1;
        await refreshAdminDashboard(recapEl, createdTableEl, createdCountEl);
      }
    });
  }
}

async function initTaskDetailPage(user) {
  const navTitleEl = document.getElementById("nav-title");
  const roleEl = document.getElementById("user-role");
  const headingEl = document.getElementById("target-heading");
  const summaryEl = document.getElementById("target-summary");
  const sectionsEl = document.getElementById("task-sections");
  const filterDateInput = document.getElementById("filter-date");
  const clearDateBtn = document.getElementById("clear-date-filter");

  const profile = await getUserProfile(user.id);
  if (!profile) {
    headingEl.textContent = "Profil tidak ditemukan";
    sectionsEl.innerHTML = `<p class="error">Pastikan akun ini sudah terdaftar di tabel profiles.</p>`;
    return;
  }

  navTitleEl.textContent = `Halo, ${profile.full_name}`;
  roleEl.textContent = profile.role.toUpperCase();
  setupNavbarAndLogout(profile);

  const params = new URLSearchParams(window.location.search);
  let targetRole = params.get("role");

  if (profile.role !== "admin") {
    targetRole = profile.role;
  } else if (!["farisha", "fazilla"].includes(targetRole)) {
    targetRole = "farisha";
  }

  await ensureDailyRoutineTasks(targetRole);

  headingEl.textContent = `Tugas ${capitalize(targetRole)}`;
  detailPageState.selectedDate = "";
  detailPageState.page = 1;

  if (filterDateInput) {
    filterDateInput.addEventListener("change", async () => {
      detailPageState.selectedDate = filterDateInput.value;
      detailPageState.page = 1;
      await renderMonthlySpreadsheet(
        targetRole,
        profile.role,
        summaryEl,
        sectionsEl,
      );
    });
  }

  if (clearDateBtn && filterDateInput) {
    clearDateBtn.addEventListener("click", async () => {
      filterDateInput.value = "";
      detailPageState.selectedDate = "";
      detailPageState.page = 1;
      await renderMonthlySpreadsheet(
        targetRole,
        profile.role,
        summaryEl,
        sectionsEl,
      );
    });
  }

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
  const selectedDate = detailPageState.selectedDate;

  const { data: allTasks, error } = await sb
    .from("tasks")
    .select("id, owner_role, title, task_type, note_value, is_done, created_at")
    .eq("owner_role", targetRole)
    .order("created_at", { ascending: false });

  if (error) {
    sectionsEl.innerHTML = `<p class="error">Gagal memuat tugas: ${error.message}</p>`;
    return;
  }

  const filteredTasks = selectedDate
    ? allTasks.filter((t) => getLocalDateKey(t.created_at) === selectedDate)
    : allTasks;

  const doneCount = filteredTasks.filter((t) => t.is_done).length;
  const pendingCount = filteredTasks.length - doneCount;
  const dateLabel = selectedDate ? ` (${formatDate(selectedDate)})` : "";
  summaryEl.textContent = `Total${dateLabel}: ${filteredTasks.length} tugas | Sudah dilakukan: ${doneCount} | Belum dilakukan: ${pendingCount}`;

  if (!filteredTasks.length) {
    sectionsEl.innerHTML = `<section class="board"><p class="muted">Tidak ada tugas untuk ${escapeHtml(capitalize(targetRole))}${dateLabel}.</p></section>`;
    return;
  }

  const totalPages = Math.max(1, Math.ceil(filteredTasks.length / PAGE_SIZE));
  if (detailPageState.page > totalPages) {
    detailPageState.page = totalPages;
  }
  const startIdx = (detailPageState.page - 1) * PAGE_SIZE;
  const pageTasks = filteredTasks.slice(startIdx, startIdx + PAGE_SIZE);

  const dayMap = new Map();
  pageTasks.forEach((task) => {
    const dayKey = getLocalDateKey(task.created_at) || "tanpa-tanggal";
    if (!dayMap.has(dayKey)) {
      dayMap.set(dayKey, {
        dayKey,
        label: formatFullDayDate(task.created_at),
        weekLabel: getWeekOfMonth(task.created_at),
        items: [],
      });
    }
    dayMap.get(dayKey).items.push(task);
  });

  const dayTablesHtml = Array.from(dayMap.values())
    .map((dayGroup) => {
      const dDone = dayGroup.items.filter((t) => t.is_done).length;
      const dPending = dayGroup.items.length - dDone;

      const rowsHtml = dayGroup.items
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
        <section class="board month-card">
          <div class="board-header">
            <h2>${escapeHtml(dayGroup.label)} <small class="muted">(${escapeHtml(dayGroup.weekLabel)})</small></h2>
            <span class="badge-summary">Selesai: ${dDone} | Belum: ${dPending}</span>
          </div>
          <div class="table-wrap">
            <table class="sheet-table">
              <thead>
                <tr>
                  <th class="col-center">Isi / Cek</th>
                  <th>No</th>
                  <th>Tugas</th>
                  <th>Status</th>
                  ${viewerRole === "admin" ? "<th>Aksi</th>" : ""}
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </section>
      `;
    })
    .join("");

  sectionsEl.innerHTML = `
    ${dayTablesHtml}
    ${renderPaginationControls(detailPageState.page, totalPages, filteredTasks.length, "detail")}
  `;

  const prevBtn = sectionsEl.querySelector('[data-page-dir="prev"]');
  const nextBtn = sectionsEl.querySelector('[data-page-dir="next"]');

  if (prevBtn) {
    prevBtn.addEventListener("click", async () => {
      if (detailPageState.page > 1) {
        detailPageState.page -= 1;
        await renderMonthlySpreadsheet(
          targetRole,
          viewerRole,
          summaryEl,
          sectionsEl,
        );
      }
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener("click", async () => {
      if (detailPageState.page < totalPages) {
        detailPageState.page += 1;
        await renderMonthlySpreadsheet(
          targetRole,
          viewerRole,
          summaryEl,
          sectionsEl,
        );
      }
    });
  }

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

function renderPaginationControls(currentPage, totalPages, totalItems, scope) {
  if (totalItems <= PAGE_SIZE) {
    return "";
  }

  const startItem = (currentPage - 1) * PAGE_SIZE + 1;
  const endItem = Math.min(totalItems, currentPage * PAGE_SIZE);

  return `
    <div class="pagination-bar" data-pagination-scope="${escapeAttr(scope)}">
      <button type="button" class="page-btn" data-page-dir="prev" ${currentPage <= 1 ? "disabled" : ""}>
        Sebelumnya
      </button>
      <span class="page-info">
        Halaman ${currentPage} dari ${totalPages} (${startItem}–${endItem} dari ${totalItems})
      </span>
      <button type="button" class="page-btn" data-page-dir="next" ${currentPage >= totalPages ? "disabled" : ""}>
        Berikutnya
      </button>
    </div>
  `;
}

function getLocalDateKey(dateInput) {
  if (!dateInput) return "";
  const d = new Date(dateInput);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatFullDayDate(dateString) {
  if (!dateString) return "-";
  return new Date(dateString).toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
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
  return String(str)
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
