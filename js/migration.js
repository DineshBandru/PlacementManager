/* Phase 1 LocalStorage Migration helper (Developer 2).
   Reads legacy LocalStorage keys ONLY for migration; never deletes legacy data. */

"use strict";

(function attachLegacyMigration(global) {
  const LEGACY_KEYS = Object.freeze({
    students: "placementmanager_students",
    shortlisted: "placementmanager_shortlisted",
    limit: "placementmanager_shortlist_limit"
  });

  function readLegacyLocalStorage() {
    try {
      const rawStudents = global.localStorage.getItem(LEGACY_KEYS.students);
      if (rawStudents === null) {
        return null;
      }

      const students = JSON.parse(rawStudents);
      if (!Array.isArray(students) || students.length === 0) {
        return null;
      }

      const rawShortlisted = global.localStorage.getItem(LEGACY_KEYS.shortlisted);
      const rawLimit = global.localStorage.getItem(LEGACY_KEYS.limit);

      const shortlistedStudentIds = rawShortlisted ? JSON.parse(rawShortlisted) : [];
      const shortlistLimit = rawLimit ? JSON.parse(rawLimit) : null;

      return {
        students,
        shortlistedStudentIds: Array.isArray(shortlistedStudentIds) ? shortlistedStudentIds : [],
        shortlistLimit: shortlistLimit === null ? null : Number(shortlistLimit)
      };
    } catch {
      return null;
    }
  }

  async function submitMigrationPayload(payload) {
    if (global.api && typeof global.api.importLegacyData === "function") {
      return global.api.importLegacyData(payload);
    }
    if (global.api && typeof global.api.post === "function") {
      return global.api.post("/import", payload);
    }

    const response = await fetch("/api/v1/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok || json.success === false) {
      throw new Error(json?.error?.message || `Import failed (${response.status})`);
    }
    return json.data;
  }

  function parseMigrationInput(rawText) {
    const trimmed = String(rawText || "").trim();
    if (!trimmed) {
      throw new Error("Paste a Phase 1 migration JSON payload first.");
    }

    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      return {
        students: parsed,
        shortlistedStudentIds: [],
        shortlistLimit: null
      };
    }

    if (!parsed || typeof parsed !== "object") {
      throw new Error("Migration payload must be a JSON object or students array.");
    }

    return {
      students: Array.isArray(parsed.students)
        ? parsed.students
        : Array.isArray(parsed.placementmanager_students)
          ? parsed.placementmanager_students
          : [],
      shortlistedStudentIds: Array.isArray(parsed.shortlistedStudentIds)
        ? parsed.shortlistedStudentIds
        : Array.isArray(parsed.placementmanager_shortlisted)
          ? parsed.placementmanager_shortlisted
          : [],
      shortlistLimit:
        parsed.shortlistLimit !== undefined
          ? parsed.shortlistLimit
          : parsed.placementmanager_shortlist_limit !== undefined
            ? parsed.placementmanager_shortlist_limit
            : null
    };
  }

  function renderMigrationBanner(onMigrated) {
    const banner = document.getElementById("migrationBanner");
    if (!banner) return;

    const legacy = readLegacyLocalStorage();
    if (!legacy) {
      banner.classList.add("d-none");
      banner.replaceChildren();
      return;
    }

    banner.classList.remove("d-none");
    banner.replaceChildren();

    const alert = document.createElement("div");
    alert.className = "alert alert-info d-flex flex-wrap justify-content-between align-items-center gap-2 mb-0";

    const text = document.createElement("span");
    text.textContent = `Found ${legacy.students.length} legacy Phase 1 student(s) in LocalStorage. You can migrate them safely to MongoDB without deleting your browser copy.`;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-sm btn-primary";
    btn.textContent = "Migrate Now";
    btn.addEventListener("click", async () => {
      try {
        btn.disabled = true;
        btn.textContent = "Migrating...";
        const result = await submitMigrationPayload(legacy);
        if (typeof showMessage === "function") {
          showMessage(
            `Migration complete: ${result.imported} imported, ${result.skipped} skipped, shortlistImported=${result.shortlistImported}.`,
            "success"
          );
        }
        if (typeof onMigrated === "function") {
          await onMigrated();
        }
      } catch (err) {
        if (typeof showMessage === "function") {
          showMessage(err.message || "Migration failed.", "danger");
        }
      } finally {
        btn.disabled = false;
        btn.textContent = "Migrate Now";
      }
    });

    alert.append(text, btn);
    banner.appendChild(alert);
  }

  function initMigrationUI(onMigrated) {
    renderMigrationBanner(onMigrated);

    const openModalBtn = document.getElementById("openMigrationModalBtn");
    const loadLocalBtn = document.getElementById("loadLocalMigrationBtn");
    const submitBtn = document.getElementById("submitMigrationBtn");
    const modalEl = document.getElementById("migrationModal");
    const jsonInput = document.getElementById("migrationJsonInput");
    const resultBox = document.getElementById("migrationResultBox");

    let modalInstance = null;
    if (openModalBtn && modalEl && global.bootstrap) {
      openModalBtn.addEventListener("click", () => {
        const legacy = readLegacyLocalStorage();
        if (legacy && jsonInput && !jsonInput.value.trim()) {
          jsonInput.value = JSON.stringify(legacy, null, 2);
        }
        if (!modalInstance) {
          modalInstance = new global.bootstrap.Modal(modalEl);
        }
        modalInstance.show();
      });
    }

    if (loadLocalBtn && jsonInput) {
      loadLocalBtn.addEventListener("click", () => {
        const legacy = readLegacyLocalStorage();
        if (!legacy) {
          if (resultBox) {
            resultBox.className = "small text-warning";
            resultBox.textContent = "No legacy Phase 1 keys found on this origin. Paste exported JSON above if Phase 1 ran on another origin.";
          }
          return;
        }
        jsonInput.value = JSON.stringify(legacy, null, 2);
        if (resultBox) {
          resultBox.className = "small text-success";
          resultBox.textContent = `Loaded ${legacy.students.length} student(s) from current origin LocalStorage.`;
        }
      });
    }

    if (submitBtn && jsonInput) {
      submitBtn.addEventListener("click", async () => {
        try {
          submitBtn.disabled = true;
          submitBtn.textContent = "Importing...";
          const payload = parseMigrationInput(jsonInput.value);
          const result = await submitMigrationPayload(payload);
          if (resultBox) {
            resultBox.className = "small text-success";
            resultBox.textContent = `Imported: ${result.imported}, Skipped: ${result.skipped}, Shortlist Imported: ${result.shortlistImported}`;
          }
          if (typeof showMessage === "function") {
            showMessage(
              `Migration finished: ${result.imported} imported, ${result.skipped} skipped.`,
              "success"
            );
          }
          if (typeof onMigrated === "function") {
            await onMigrated();
          }
        } catch (err) {
          if (resultBox) {
            resultBox.className = "small text-danger";
            resultBox.textContent = err.message || "Import failed.";
          }
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = "Run Import";
        }
      });
    }
  }

  global.StudentMigration = {
    LEGACY_KEYS,
    readLegacyLocalStorage,
    submitMigrationPayload,
    initMigrationUI
  };
})(window);
