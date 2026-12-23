(() => {
  const key = "astra.planner.v1";
  const localDate = (d) =>
    [
      String(d.getFullYear()).padStart(4, "0"),
      String(d.getMonth() + 1).padStart(2, "0"),
      String(d.getDate()).padStart(2, "0"),
    ].join("-");
  const today = () => localDate(new Date());
  const noon = (day) => new Date(day + "T12:00:00");
  const validDate = (day) =>
    typeof day === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(day) &&
    day >= "0001-01-01" &&
    localDate(noon(day)) === day;
  const template = {
    version: 1,
    sections: ["Personal", "School", "Work"].map((name) => ({
      id: name.toLowerCase(),
      name,
    })),
    blocks: [],
  };
  let plan = JSON.parse(localStorage.getItem(key) || "null") || template;
  let day = today(),
    editing;
  const uuid = () => crypto.randomUUID();
  const block = (kind, text, section, date, time = "") => ({
    id: uuid(),
    kind,
    text,
    section,
    date,
    time,
    done: false,
    source: "local",
  });
  const nameOf = (id) => plan.sections.find((s) => s.id === id).name;
  function save(next) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      alert("Unable to save. Check browser storage.");
      return false;
    }
    plan = next;
    draw();
    return true;
  }
  function update(fn) {
    const next = structuredClone(plan);
    fn(next);
    return save(next);
  }
  function view(planner) {
    $("planner").hidden = !planner;
    $("mission").hidden = planner;
    for (const id of ["dayTab", "missionTab"]) {
      const active = (id === "dayTab") === planner;
      $(id).classList.toggle("active", active);
      $(id).setAttribute("aria-pressed", active);
    }
    history.replaceState(null, "", planner ? "#planner" : "#mission");
  }
  $("dayTab").onclick = () => view(true);
  $("missionTab").onclick = () => view(false);
  function go(value) {
    if (validDate(value)) day = value;
    draw();
  }
  function shift(n) {
    const d = noon(day);
    d.setDate(d.getDate() + n);
    go(localDate(d));
  }
  $("day").onchange = (e) => go(e.target.value);
  $("today").onclick = () => go(today());
  $("back").onclick = () => shift(-1);
  $("forward").onclick = () => shift(1);
  function item(b, index, list) {
    const pin = b.kind === "reminder";
    return `<div class="line item" data-id="${b.id}"><input aria-label="${pin ? "Acknowledge" : "Complete"} ${esc(b.text)}" type="checkbox" ${b.done ? "checked" : ""}><button class="text" title="Edit">${pin ? "<small>" + esc(nameOf(b.section)) + " · " + (b.time || "All day") + "</small>" : ""}${esc(b.text)}</button>${pin ? "" : `<button class="move" data-step="-1" aria-label="Move up" ${index ? "" : "disabled"}>↑</button><button class="move" data-step="1" aria-label="Move down" ${index + 1 === list.length ? "disabled" : ""}>↓</button>`}</div>`;
  }
  const drafts = new Map();
  $("groups").oninput = (e) =>
    drafts.set(day + e.target.form.dataset.group, e.target.value);
  function draw() {
    $("day").value = day;
    $("dateTitle").textContent = noon(day).toLocaleDateString(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
    $("dayTitle").textContent = day === today() ? "My day" : "Daily plan";
    const goals = plan.blocks.filter(
      (b) => b.date === day && b.kind === "goal",
    );
    const done = goals.filter((b) => b.done).length;
    $("score").textContent = done + " of " + goals.length + " completed";
    $("progress").max = goals.length || 1;
    $("progress").value = done;
    $("badge").textContent =
      plan.blocks.filter(
        (b) => b.date === today() && !b.done && b.kind === "goal",
      ).length || "";
    $("groups").innerHTML = plan.sections
      .map((s, i) => {
        const entries = goals.filter((b) => b.section === s.id);
        return `<div class="group" style="--tint:${["#85e4cd", "#b6a3ff", "#80c5ff", "#ffbd98"][i % 4]}"><div class="line heading"><button data-section="${s.id}" title="Edit section">${esc(s.name)}</button><small class="push">${entries.filter((b) => b.done).length} / ${entries.length}</small></div>${entries.map(item).join("")}<form class="line quick" data-group="${s.id}"><button aria-label="Add goal">＋</button><input aria-label="New goal in ${esc(s.name)}" value="${esc(drafts.get(day + s.id))}" placeholder="Add a goal…" maxlength="500" required autocomplete="off"></form></div>`;
      })
      .join("");
    const pins = plan.blocks
      .filter((b) => b.date === day && b.kind === "reminder")
      .sort((a, b) => a.time.localeCompare(b.time));
    $("pins").innerHTML =
      pins.map(item).join("") || "<p>What do you want to remember?</p>";
    due();
  }
  $("groups").onsubmit = (e) => {
    e.preventDefault();
    const form = e.target,
      id = form.dataset.group,
      text = form.querySelector("input").value.trim();
    drafts.delete(day + id);
    if (text && update((p) => p.blocks.push(block("goal", text, id, day))))
      $("groups")
        .querySelector('[data-group="' + id + '"] input')
        .focus();
  };
  $("planner").addEventListener("click", (e) => {
    const el = e.target;
    if (el.dataset.section)
      return edit(
        "section",
        plan.sections.find((s) => s.id === el.dataset.section),
      );
    const row = el.closest(".item");
    if (!row) return;
    const b = plan.blocks.find((b) => b.id === row.dataset.id);
    if (el.type === "checkbox")
      update((p) => (p.blocks.find((x) => x.id === b.id).done = el.checked));
    else if (el.dataset.step) {
      const sibling =
        Number(el.dataset.step) > 0
          ? row.nextElementSibling
          : row.previousElementSibling;
      update(({ blocks }) => {
        const i = blocks.findIndex((x) => x.id === b.id),
          j = blocks.findIndex((x) => x.id === sibling.dataset.id);
        if (j >= 0) [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
      });
    } else if (el.closest(".text")) edit(b.kind, b);
  });
  function edit(kind, b) {
    editing = { kind, b };
    const section = kind === "section";
    $("editTitle").textContent = (b ? "Edit " : "New ") + kind;
    $("entry").value = b?.name || b?.text || "";
    $("entryOptions").hidden = section;
    $("area").innerHTML = plan.sections
      .map((s) => `<option value="${s.id}">${esc(s.name)}</option>`)
      .join("");
    if (b && !section) $("area").value = b.section;
    $("when").value = b?.date || day;
    $("clockLabel").hidden = kind !== "reminder";
    $("clock").value = b?.time || "";
    $("remove").hidden = !b;
    $("editor").showModal();
    $("entry").focus();
  }
  $("cancel").onclick = () => $("editor").close();
  $("addSection").onclick = () => edit("section");
  $("addPin").onclick = () => edit("reminder");
  $("remove").onclick = () => {
    const { kind, b } = editing;
    if (
      kind === "section" &&
      (plan.sections.length === 1 ||
        plan.blocks.some((x) => x.section === b.id))
    )
      return alert(
        "Keep at least one section. Move or delete its entries across all dates first.",
      );
    if (!confirm("Delete this " + kind + "?")) return;
    if (
      update((p) => {
        const k = kind === "section" ? "sections" : "blocks";
        p[k] = p[k].filter((x) => x.id !== b.id);
      })
    )
      $("editor").close();
  };
  $("editForm").onsubmit = (e) => {
    e.preventDefault();
    const { kind, b } = editing,
      text = $("entry").value.trim();
    if (!text) return $("entry").focus();
    const section = kind === "section";
    if (
      section &&
      plan.sections.some(
        (s) => s.id !== b?.id && s.name.toLowerCase() === text.toLowerCase(),
      )
    )
      return alert("That section already exists.");
    const record = section
      ? { id: b?.id || uuid(), name: text }
      : {
          ...(b || block(kind, text, $("area").value, day)),
          text,
          section: $("area").value,
          date: $("when").value,
          time: $("clock").value,
        };
    if (
      b &&
      kind === "reminder" &&
      (b.date !== record.date || b.time !== record.time)
    )
      record.done = false;
    if (
      update((p) => {
        const list = section ? p.sections : p.blocks;
        if (b) list[list.findIndex((x) => x.id === b.id)] = record;
        else list.push(record);
      })
    ) {
      $("editor").close();
      if (!section) go(record.date);
    }
  };
  let reviewed = "";
  function due() {
    const now = new Date(),
      time = now.toTimeString().slice(0, 5);
    const due = plan.blocks.filter(
      (b) =>
        b.date === today() &&
        b.kind === "reminder" &&
        b.time &&
        b.time <= time &&
        !b.done,
    );
    const signature = JSON.stringify(
      due.map((b) => [b.id, b.date, b.time, b.text]),
    );
    $("alertBar").dataset.signature = signature;
    $("alertBar").hidden = !due.length || signature === reviewed;
    $("readAlert").textContent = due.length
      ? "Reminder · " +
        due[0].text.slice(0, 90) +
        (due.length > 1 ? " +" + (due.length - 1) : "") +
        " · Review →"
      : "";
  }
  $("readAlert").onclick = () => {
    go(today());
    view(true);
    $("pins").scrollIntoView({ block: "center" });
    reviewed = $("alertBar").dataset.signature;
    $("alertBar").hidden = true;
  };
  let last = today();
  setInterval(() => {
    if (last !== today()) {
      if (
        day === last &&
        !$("planner").contains(document.activeElement) &&
        !$("editor").open
      )
        go(today());
      last = today();
    }
    due();
  }, 15000);
  $("download").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(plan, null, 2)], { type: "application/json" }),
    );
    a.download = "astra-planner-" + today() + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  function merge(incoming) {
    const next = structuredClone(plan);
    const id = (v) => typeof v === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(v);
    const text = (v) => typeof v === "string" && v.trim() && v.length <= 500;
    function requireValid(v) {
      if (!v) throw Error("Invalid planner data");
    }
    requireValid(
      incoming.version === 1 &&
        Array.isArray(incoming.sections) &&
        Array.isArray(incoming.blocks),
    );
    for (const { id: key, name } of incoming.sections) {
      requireValid(id(key) && text(name));
      if (!next.sections.some((s) => s.id === key))
        next.sections.push({ id: key, name });
    }
    const ids = new Set(next.blocks.map((b) => b.id));
    for (const {
      id: key,
      kind,
      text: title,
      section,
      date,
      time,
      done,
      source,
    } of incoming.blocks) {
      requireValid(
        id(key) &&
          text(title) &&
          ["goal", "reminder"].includes(kind) &&
          next.sections.some((s) => s.id === section) &&
          validDate(date) &&
          typeof done === "boolean" &&
          id(source) &&
          typeof time === "string" &&
          (!time ||
            (kind === "reminder" && /^([01]\d|2[0-3]):[0-5]\d$/.test(time))),
      );
      if (!ids.has(key))
        next.blocks.push({
          id: key,
          kind,
          text: title,
          section,
          date,
          time,
          done,
          source,
        });
      ids.add(key);
    }
    return next;
  }
  $("upload").onclick = () => $("jsonFile").click();
  $("jsonFile").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = "";
    try {
      const next = merge(JSON.parse(await file.text()));
      const n = next.blocks.length - plan.blocks.length,
        m = next.sections.length - plan.sections.length;
      if (
        confirm(
          "Add " +
            n +
            " entries and " +
            m +
            " sections? Existing IDs will be kept.",
        ) &&
        save(next)
      )
        $("transfer").textContent =
          "Added " + n + " entries and " + m + " sections.";
    } catch {
      $("transfer").textContent =
        "Invalid Astra planner file. No entries imported.";
    }
  };
  window.addEventListener("storage", (e) => {
    if (e.key === key && e.newValue) {
      plan = JSON.parse(e.newValue);
      draw();
    }
  });
  view(location.hash === "#planner");
  draw();
})();
